// Run with playwright-core on NODE_PATH. All API requests use synthetic data.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ channel: "msedge" });
  try {
    const p = await browser.newPage({
      viewport: { width: 375, height: 820 },
      serviceWorkers: "block",
    });
    p.setDefaultTimeout(8000);
    const errors = [],
      writes = [];
    p.on("pageerror", (e) => errors.push(e.message));
    let denied = false,
      auth = 0;
    await p.route("https://dushamers.com/**", (route) => {
      let file = new URL(route.request().url()).pathname;
      if (file.endsWith("/")) file += "index.html";
      return route.fulfill({ path: "_site" + file });
    });
    await p.route("https://*.supabase.co/**", async (route) => {
      const req = route.request();
      const send = (json, status = 200) =>
        route.fulfill({
          status,
          json,
          headers: {
            "Access-Control-Allow-Origin": "https://dushamers.com",
            "Access-Control-Allow-Headers": "authorization,apikey,content-type",
          },
        });
      if (req.method() === "OPTIONS") return send({});
      if (req.url().includes("/auth/")) {
        auth++;
        return send({ access_token: "test" });
      }
      assert.equal(req.headers().authorization, "Bearer test");
      const du = req.url().includes("/du-playoff-board");
      const body = req.postDataJSON();
      if (du && denied) return send({}, 403);
      if (body.action === "read")
        return send({
          publisher: true,
          board: { at: "2026-12-15T12:00:00Z" },
          shareUrl: "test",
        });
      if (body.action === "moderate") {
        writes.push([du, body.id, body.status]);
        return send({ ok: true });
      }
      return send({
        rows: (du ? ["championship", "consolation"] : [req.url().includes("hunt-ball-board") ? "consolation" : "championship"]).map(
          (group, i) => ({
            id: String(i),
            name: du ? "Orange" : "Blue",
            items: ["Team <A>"],
            week: 15,
            status: "new",
            created_at: "2026-12-15T" + (du ? 13 + i : 12) + ":00:00Z",
            ticket: { group, stake: 25, total: 50, odds: 100 },
          }),
        ),
      });
    });
    await p.goto("https://dushamers.com/playoffs/commissioner/");
    await p.fill("[type=email]", "test@example.com");
    await p.fill("[type=password]", "dummy");
    await p.click("form button");
    await p.waitForSelector("article");
    assert.equal(await p.locator("article").count(), 4);
    assert.match(
      await p.locator("article").first().innerText(),
      /DU Shamers · Consolation/,
    );
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await p.selectOption("#league", "hb");
    assert.equal(await p.locator("article").count(), 1);
    assert.match(await p.locator("article").first().innerText(), /Hunt Ball .*Consolation/);
    await p.selectOption("#league", "tl");
    await p.click("[data-set=reviewed]");
    await p.waitForSelector('.summary div:nth-child(2) b:text("1")');
    await p.selectOption("#league", "du");
    await p.selectOption("#bracket", "championship");
    await p.click("[data-set=hidden]");
    await p.click("[data-set=reviewed]");
    await p.waitForSelector('article small:text("REVIEWED")');
    assert.deepEqual(writes, [
      [false, "0", "reviewed"],
      [true, "0", "hidden"],
      [true, "0", "reviewed"],
    ]);
    for (const path of ["the-league", "du-shamers/playoffs", "hunt-ball"]) {
      await p.goto("https://dushamers.com/" + path + "/?inbox");
      await p.waitForSelector("article");
      assert.equal(await p.locator("article").count(), 4);
    }
    assert.equal(auth, 1);
    denied = true;
    await p.click("#refresh");
    await p.waitForSelector('#warning:text("unavailable")');
    assert.equal(await p.locator("article").count(), 2);
    await p.click("#out");
    assert.equal(await p.locator("article").count(), 0);
    assert.deepEqual(errors, []);
    console.log(
      "Combined inbox, all three board routes, filters, source-specific writes, partial access and sign-out PASS",
    );
  } finally {
    await browser.close();
  }
})();
