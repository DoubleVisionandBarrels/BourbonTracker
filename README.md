# BourbonTracker v0.3 — local multi-retailer and webpage monitor

An original Chrome extension for checking Total Wine nearby-store inventory, Spec's selected pickup-store inventory, and monitoring a chosen public webpage section on other sites. All checks and stored results live on your computer; no paid monitoring service, AI API, login credentials, or upload server.

## Install / update
1. Download the repository with **Code → Download ZIP**, then extract it.
2. Open `chrome://extensions` in desktop Chrome 120+ with Developer mode on.
3. **To preserve the existing watchlist, replace the files in your existing unpacked extension folder with this version's files, then click Reload.** Do not remove the old extension or load a second copy if preserving local data matters.
4. Confirm the popup says **0.3**. Existing Total Wine bottle entries are migrated. Monitoring is paused when the extension updates; re-enable it after verifying a live check.

## Dedicated retailer checks
- **Total Wine:** Open the product page, click the extension, choose **Check this bottle now**. It opens the visible nearby-store inventory control and reads the result. The radius uses the retailer's reference location and defaults to 50 miles.
- **Spec's:** Select an in-store pickup branch on Spec's normally (for example Irving), then open a product page. Choose **Check this bottle now**. The tracker requires an explicit stock status and identifies the pickup branch. It uses the current site session, not a store independent of that session. This version does not rotate through branches or claim nearby availability or mileage for Spec's.
- For both retailers, click **Add current retailer bottle** or paste a product link into the watchlist. Dedicated product URL patterns are Total Wine /p/… and Spec's /shop/spirits/product-slug/.
- Unknown, ambiguous, inaccessible or incomplete stock is not marked sold out.

## Monitor another website
1. Open a public HTTPS page (for example a store's inventory listing, a distillery's release page, or an online bottle page).
2. Click BourbonTracker → **Select a section on any website**. The extension popup closes and an amber outline tracks your pointer. Click the public text/section to watch. Esc cancels. The click selects the section, rather than following a link or placing an order.
3. Reopen BourbonTracker. Its watchlist now contains the selected section and a baseline.
4. Default alert behavior is **any visible text change**. Optionally supply a literal phrase and save the rule (case-insensitive). That alerts on every future check containing the phrase, including repeated hits. Use unambiguous retailer wording: for example the phrase "In stock" also occurs in "Not in stock"; a literal phrase is not inventory verification.
5. Select additional sections, including multiple sections of the same page, as needed. A monitor can only read its saved unique element; if the website changes its markup, select the section again. Forms, editable fields, whole-page selections, tokenized URLs and empty text are rejected. Public site sections only.

## Run automatically
- **Scan watchlist** checks all saved items; **Enable monitoring** checks now and schedules another cycle 30, 60, or 120 minutes after completing that cycle. Chrome must remain running. Checks are spaced about 30 seconds apart, and Chrome can delay alarms while the computer sleeps.
- Grant the Chrome permission request for the exact saved domains. No blanket website permission is requested; new domains may require another approval.
- Stock and matching text/change alerts appear as desktop notifications where allowed, and results stay visible in the extension's watchlist with timestamps. Repeat available stock hits are reported every scan.
- **Pause monitoring** stops upcoming checks. If a retailer denies access, requests verification, or unexpectedly redirects, monitoring pauses and leaves the blocked tab for review. The extension does not solve challenges, retry denials, switch networks, alter the browser, submit orders, or store credentials.
- **Copy latest reports** exports saved website text and results to the clipboard only when clicked. No server sends or stores them. Arcadia is not preconfigured, nor are any guessed product links.

## Limitations and test status
The local parser, scanner mock tests and worker mock tests pass. These are synthetic fixtures, not confirmation that any live retailer page will match. Test the actual Total Wine automatic opening, a Spec's product with your selected store, and a generic section before enabling recurring runs. Site markup, browser state, and retailer access can change. No independent 50-mile distance calculation for Spec's, no store-specific price parsing, no fulfillment guarantee, no email or mobile delivery. Other domains can be monitored with the selector but do not yet have dedicated stock parsers.

## Tests
Run with Node:
```sh
node parser.test.js
node scanner.mock.test.js
node specs.mock.test.js
node sites.test.js
node worker.test.js
node multiretailer.test.js
```
`scanner.test.js` exercises the Total Wine click in a synthetic browser fixture when Playwright and Chromium are installed. No tests fetch a live retailer.
