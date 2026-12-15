# The League Playoff Sportsbook

The 2026 playoff app is a separate private analysis experience at /the-league/. Entertainment simulation with 1 to 1,000 nonredeemable play points per slip. No money, entry fees or prizes. Do not upload .local, include private JSON in Pages or enable external access to the preview server.

## Local preview

From the DU project, run node scripts/build-site.cjs and python scripts/playoffs.py serve. Open http://127.0.0.1:8765/the-league/ on this computer only. The local preview bypasses sign-in on that loopback origin. Private ESPN data lives in the ignored .local/tl/board.json. The preview server can read only the listed static assets and the sanitized snapshot.

## Scheduled refresh

The 2026-playoff-optimal-lineups Supabase Cron job checks both leagues at 07:00 America/Chicago (13:00 UTC during the 2026 postseason), with a failure-only retry at 07:15. Its first run after January 4, 2027 removes the job. The schedule is postseason-specific. No member device or desktop session is needed.

The service reads each ESPN league directly using existing server-side settings. It checks playoff seeds, league scoring periods and kickoff data, and maximizes weekly projected points across distinct players eligible for the actual roster slots. It ignores manager slot assignments. Out, suspended, IR and bye players are excluded. It fills as many legal slots as possible and flags open slots. If fewer than seven starters have projections, keep the previous snapshot. Later rounds use optimized current strength until complete weekly forecasts arrive. The daily job never writes to ESPN or previous slips. After first kickoff it runs the checks but keeps the closed board frozen until the next ESPN scoring period.

Audit public.playoff_refresh_runs by created_at, league, state and details. Never log nonce values. For a manual check run select playoff_admin.dispatch(true,false) in the trusted database context. Set the first argument to false only to publish both boards. Each token is single use. The client detects fresh boards and the server rejects stale slip versions. A daily board older than 26 hours stops taking new slips. The Edge Function refresh-playoff-odds requires in-function nonce authentication and bundles optimizer.js, refresh.js, the-league/model.js and playoff-board/predictions.js. Redeploy it whenever those shared modules change. To stop scheduling use select cron.unschedule('2026-playoff-optimal-lineups').

## Manual fallback

Use the configured ESPN server environment. From this project run ..\ESPN-Fantasy-Football-MCP-public\.venv\Scripts\python.exe scripts/playoffs.py refresh. Requires the ESPN server's preconfigured credential context. The initial snapshot used connected MCP reads. For an offline import, python scripts/playoffs.py import .local/tl/raw.json accepts standings, history (weekly get_matchup_info results through the current week) and lineups (team_id, projection, starters with name, position and status). Only import immediately after collection. Refresh before kickoff and after finalized rounds. Confirm bracket and semifinal rules before publishing. This version projects pregame results, and does not adjust for live player scoring or determine a final champion after Week 17. Never treat in-progress scores as final. Verify ESPN advances current_week before updating rounds.

## Release checklist

1. Run node --test tests/playoff-model.test.cjs and node scripts/build-site.cjs. Verify no board.json under _site. Publish Pages only after approval.
2. Review and apply the 20261215143000_playoff_board.sql and 20261215150000_tl_predictions.sql and 20261215160000_tl_simulation.sql migrations in the correct Supabase project. Add explicitly approved confirmed Supabase Auth UUIDs to tl_members and set publisher only for the owner. No automatic DU memberships. No direct database access for anonymous users.
3. Apply the tl_sim_settings migration. The service initializes an isolated push keypair and private invite in a service-role-only table. Deploy playoff-board with gateway JWT verification disabled for guest requests. The function checks the shared secret or verified Auth user itself. Include both validation modules. The function verifies the caller using Auth getUser and a separate membership check. Test denied reads, nonpublisher writes, two approved accounts and revoked access in staging.
4. With explicit release approval and a short-lived publisher Supabase access token provided securely as TL_PUBLISHER_TOKEN, run node scripts/publish-playoffs.cjs. This publishes the private snapshot AND sends generic notifications to opted-in devices. Review the failed count. Manual publication is independent of the scheduled refresh.
5. Check /the-league/ and DU side by side on iOS 16.4+. Install using Safari Share, Add to Home Screen. Sign in, enable alerts, test locked screen delivery, tap to reopen, disable and confirm DU alerts remain unchanged. Verify new snapshot, stale state, expiry and sign-out.
6. Roll back by reverting Pages changes, disabling the new function and revoking its membership rows. Keep the DU tables intact. Preserve private history under the league's retention rules.

Local verification on December 15 used the connected ESPN MCP and private import. The standalone Python refresh did not have an active ESPN session in this shell. Verify authentication in the configured server environment before scheduling refreshes.


## Prediction access

Commissioners sign in at /the-league/?inbox and select Copy member link. The guest link grants access to the entire board and visible slips. Team names are self-reported. Rotate the invite on suspected sharing. Keep links out of source control. Local preview uses browser storage. Manual fixed simulations expire at kickoff. The scheduled job replaces them on its next open-round run. Test with node --test tests/playoff-*.test.cjs.

## DU Shamers Playoff Sportsbook

Use /du-shamers/playoffs/ and /du-shamers/playoffs/?inbox. The second page has its own manifest, service worker scope, icons, browser storage keys, isolated du_play_ tables and du-playoff-board function. The build copies only public interface code. Both function entrypoints pass fixed configuration to _shared/playoff-service.ts. Always deploy with the shared predictions and endpoint validators. Server code authenticates guest links or verified commissioner accounts before returning private data.

For DU use scripts/playoffs.py refresh --du in the configured ESPN environment, or scripts/playoffs.py import .local/du/raw.json --du with the league field set to 290466. Verify the twelve teams and the six playoff seeds, correct week and cutoff. To publish a subsequent round with authorization use node scripts/publish-playoffs.cjs --du with DU_PLAY_PUBLISHER_TOKEN and DU_PLAY_PICKS_CLOSE. The command notifies subscribed DU playoff commissioners only. No shared picks or transactions with the League Bank. To retire this experience remove the DU app build step and disable only the du-playoff-board function.

### DU consolation ladder

The same invitation supports both boards. Add ?consolation=1 before the link fragment to open the ladder directly. The three weekly games cover ranks 7 through 12. The model assumes one game of movement per week with the top winner and bottom loser retaining their positions. Confirm those assumptions against ESPN on each refresh. An unexpected pairing or past tie stops automated imports for review. The two boards keep separate draft slips and share the feed, push settings and commissioner access. Only the server assigns the consolation label and prices the ticket against the selected snapshot.

## Combined commissioner view

Open /playoffs/commissioner/ or either app's ?inbox link. One Supabase sign-in is checked independently by each league service. Only publisher-authorized feeds are included, and the UI indicates unavailable leagues. The combined inbox does not merge database tables, member identities or push subscriptions. Every action uses the source endpoint plus slip ID. The visible page refreshes once per minute. Use the league links under the feed to copy the appropriate invitation or manage that app's alerts. Test the built pages using tests/commissioner-inbox.browser.cjs with playwright-core and Edge.
