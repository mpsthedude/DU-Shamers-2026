self.addEventListener("push", (event) => {
  event.waitUntil(
    self.registration.showNotification("DU Shamers Playoffs", {
      body:
        event.data?.json()?.event === "prediction"
          ? "New simulated wager"
          : "Playoff board updated",
      data: event.data?.json()?.event,
      icon: "./du192.png",
      tag:
        event.data?.json()?.event === "prediction"
          ? crypto.randomUUID()
          : "du-play-update",
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const url =
        self.registration.scope +
        (event.notification.data === "prediction" ? "?inbox" : "");
      const client = (await self.clients.matchAll({ type: "window" })).find(
        (c) => c.url.startsWith(self.registration.scope),
      );
      if (client) {
        await client.navigate(url);
        return client.focus();
      }
      return self.clients.openWindow(url);
    })(),
  );
});
