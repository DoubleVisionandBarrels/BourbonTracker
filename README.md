# BourbonTracker v0.2 — automatic Total Wine watchlist
A local Chrome extension that opens a bottle page's ordinary **Check nearby stores** control itself, reads the visible inventory window, and saves the results. It does not use hidden APIs, collect credentials, alter checkout, or attempt to overcome retailer access restrictions.

## Install or update
1. Download this repository with **Code → Download ZIP** and extract it.
2. Open `chrome://extensions` in desktop Chrome 120+ and turn on Developer mode.
3. If v0.1 is installed, replace its extracted files with the new files (including scanner.js, worker.js and icon.png), then click Reload. Or remove that test extension and choose **Load unpacked** on the new folder containing manifest.json.
4. Pin BourbonTracker. Check that its popup says 0.2.

## Automatic check (no manual nearby-store click)
1. Open the regular Total Wine product page (for example Weller Full Proof), with your usual retailer location selected.
2. Click BourbonTracker → **Check this bottle now**. It opens the visible nearby-store control automatically and waits for its inventory.
3. Compare the saved store names and distances with the retailer. No purchase or change-store action is performed.
4. Click **Add current bottle page** for each bottle you want to keep. You may also paste exact product URLs. The watchlist is local; it is not prepopulated with guessed links.

## Build a watchlist and monitor it
- **Scan watchlist** checks every saved product automatically, one at a time. Grant the optional Total Wine site permission when Chrome prompts. It opens ordinary product tabs and closes its own tabs after each check. It waits roughly 30 seconds between products.
- **Enable monitoring** starts a scan and schedules another cycle 30, 60, or 120 minutes after the previous cycle completes. The schedule is off by default, runs only while Chrome is running, and may be delayed while asleep. Pause at any time. An already-running manual current-tab read may finish after pausing but its result is discarded.
- Successful stock matches display a toolbar badge and desktop notifications for watchlist scans, including repeat hits on later scans, where OS notifications are allowed.
- If the site denies access, requests verification, or redirects away from a product page, the monitor stops and pauses the schedule. It never tries to solve the verification or change the network/client. An unrecognized stock control or incomplete retailer result is marked **Needs verification**, not out of stock.
- Results and watchlist remain in local Chrome extension storage; Copy latest reports exports only the saved inventory results and bottle URLs. No retailer credentials or cookies are read, no reporting server is used.

## Important limitations
The 50-mile filter uses retailer-reported distance from the store/location you selected at Total Wine, not independent office coordinates. The product page must expose the retailer's nearby-stock control. The extension doesn't change retailer stores or login, doesn't parse store-specific prices yet, and doesn't send email. It works only for explicit Total Wine /p/ product links. Spec's remains planned. Test on a live product page before enabling long-running monitoring; website layout and site availability can change. No guarantee of fulfillment or stock freshness.

## Tests
Run `node parser.test.js` for stock/distance fixtures, `node scanner.mock.test.js` for mock UI click/denial behavior, and `node worker.test.js` for mock watchlist/schedule behavior. `scanner.test.js` exercises the automatic UI click using Playwright against synthetic test pages, not the live retailer. For local tests, Playwright and Chromium must be installed.
