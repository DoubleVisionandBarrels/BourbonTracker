# BourbonTracker v0.4 — right-click website monitoring

Local stock checks for Total Wine and Spec's, plus a universal public-page text monitor. All scheduling, saved results and desktop alerts run in your own Chrome profile. No AI API or monitoring subscription, no credential collection, no remote reporting server.

## Update without losing your watchlist
1. Download this repository using **Code → Download ZIP**, and extract it.
2. Copy the **new files into your existing unpacked BourbonTracker folder**, replacing the old files. Do not uninstall or create a second copy if you want to retain your local watchlist.
3. Open `chrome://extensions`, click **Reload** on BourbonTracker, and confirm the popup shows **0.4**. The updated extension adds Chrome's contextMenus permission. Re-enable the extension if Chrome asks.
4. Refresh the website you want to monitor. Monitoring remains paused after an update until you enable it.

## Monitor any supported public HTTPS page
For example, open an individual bottle or inventory listing on an independent retailer's website.

1. **Right-click the page → BourbonTracker → Choose a section to watch.** Alternatively, click BourbonTracker's toolbar icon and the prominent Choose a section to watch button.
2. An amber outline and BourbonTracker control panel appear on the page. Hover over the stock label or another visible public section, then click once. The control panel previews the actual text.
3. Choose **Wider section** if the selected element is too narrow, or **Choose again** to pick a different element.
4. Choose an alert rule and click **Save monitor**. The page's links and purchase controls are not activated by the selection action.
5. Open the extension, choose **Scan watchlist** once to test it, then **Enable monitoring**. Grant the exact saved website origins when prompted. There is no product URL format restriction for a custom monitor.

### Alert rules
- **Text changes:** alert when selected text differs from the last successful read.
- **Text contains:** alert each scan when the specified phrase is present.
- **Text does not contain:** alert each scan when the specified phrase is absent from a successfully read section.
- **Text equals:** alert each scan when the selected text exactly matches the specified phrase, ignoring case and extra whitespace.

For a stock label that says "Out of stock," try Text changes, or Text does not contain → Out of stock. If the website removes the element entirely, it is unverified rather than an automatic in-stock alert. For a definitive label like "In stock," Text equals avoids accidentally matching "Not in stock." The page preview must be refreshed if the retailer restructures its markup.

### Watch public page content
Choose **BourbonTracker → Watch public page content** from the right-click menu, or use the toolbar button. A preview of the main public content appears; choose an alert rule and save it. This is useful for product listing or release pages. It reads visible main text, ignoring navigation, headers, footers, forms and dialogs, to a maximum of 20,000 characters. Use the section picker for text inside a product form or for longer pages. It does not monitor hidden data or screenshots.

## Dedicated inventory
- **Total Wine:** On a bottle's regular product page, click Check this bottle now. It opens the visible nearby-store control, collects regional stock and applies the retailer-reported 50-mile radius (adjustable).
- **Spec's:** Set the desired in-store pickup branch in the retailer's normal UI, then check a product. It reads an explicit stock status for that selected branch and records the branch. It does not cycle through DFW locations.
- Add current retailer bottle, paste a Total Wine or Spec's product link, or use the retailer-only right-click **Add retailer bottle** command.

## Automatic checks
Scan watchlist checks saved items sequentially, with about 30 seconds between pages. Enable monitoring starts a scan and schedules another 30, 60 or 120 minutes after completing it. Chrome must remain running; sleeping or closing the computer delays the scan. Repeat stock and phrase matches produce local desktop alerts where allowed. The watchlist and reports persist locally.

If a site denies access, challenges the browser, or unexpectedly redirects, the monitor stops and pauses. It will not try to bypass verification, alter browser/network identity, or make purchases. A missing or ambiguous section is Needs verification, not out of stock or in stock.

## Test status and scope
The parser, mocked DOM selection, context-menu registration, public-content capture, alert rules, watchlist migration and scheduling fixtures pass. These are synthetic test pages; live Total Wine, Spec's, Liquor King, Liquor Depot and other site compatibility must be confirmed on actual local browser pages. Generic monitors work on public HTTPS pages with readable visible text, not embedded frames or protected pages. Account, cart, checkout, login and tokenized URLs are excluded. Only saved origins are requested from Chrome, never blanket host permission. Arcadia is not preconfigured. No emails, independent store distance check for Spec's, or store-specific price parser yet.

## Local tests
Run the following in Node:
```sh
node parser.test.js
node scanner.mock.test.js
node specs.mock.test.js
node sites.test.js
node rules.test.js
node worker.test.js
node multiretailer.test.js
node contextmenu.test.js
node picker.mock.test.js
node page.mock.test.js
```
The optional `scanner.test.js` uses a synthetic browser fixture with Playwright and Chromium when installed. None of these tests fetch a live retailer.
