# BourbonTracker v0.5 — master bottle list and retailer searches

Local stock checks for Total Wine and Spec's, plus a universal public-page text monitor. All scheduling, saved results and desktop alerts run in your own Chrome profile. No AI API or monitoring subscription, no credential collection, no remote reporting server.

## Update without losing your watchlist
1. Download this repository using **Code → Download ZIP**, and extract it.
2. Copy the **new files into your existing unpacked BourbonTracker folder**, replacing the old files. Do not uninstall or create a second copy if you want to retain your local watchlist.
3. Open `chrome://extensions`, click **Reload** on BourbonTracker, and confirm the popup shows **0.5**. Re-enable the extension if Chrome asks.
4. Refresh the website you want to monitor. Monitoring remains paused after an update until you enable it.

## Run my list on a retailer website
1. Open a retailer and use its ordinary search, e.g. search for a bottle name.
2. Open the BourbonTracker extension, expand **Save a retailer website**, enter the exact search text, and save. This saves the website's actual search URL pattern, including any store selection parameters in that URL.
3. Open the extension on that site anytime and click **Run my list on this website**. Grant that saved domain's permission when prompted.
4. Repeat the setup for other retailers. **Run my list on all saved websites** scans every saved retailer.
5. **Manage bottle list & websites** opens the dashboard. Edit the shared list (one bottle or search term per line), save, and inspect the latest results. The starting list reflects stated preferences and imported saved dedicated product titles; it is not guaranteed to be a complete historic master list.

Searches reuse an explicitly learned search URL, read visible matching product links, and verify the first eight appropriate links per term. Searches that do not expose the search term in a URL parameter cannot be configured by this method; use the existing page/section monitor until a site-specific adapter is available. Pagination and dynamically loaded results can limit coverage. A matching link is not verified stock. The same bottle may appear in multiple searches. Generic retailer stock is not necessarily local pickup stock or within any particular radius.

## Store stock vs online ordering
Total Wine store numbers (such as `s=523`) and valid `igrules` flags are preserved when supplied. A positive explicit selected-store stock label or nearby-store inventory entry is reported even if Add to Cart is disabled. “Pick up in store” alone is a fulfillment method, not a positive stock count; if no explicit inventory exists, the result is Needs verification. Cart state is a distinct field and is not proof that a purchase can be completed. Nearby inventory is filtered by the 50-mile radius shown by the retailer; selected-store results are separately labeled and may not have a distance. Spec's remains selected-store only. Other retailers get generic visible stock-label verification, not automatic multi-branch inventory.

## Monitor any supported public HTTPS page
For example, open an individual bottle or inventory listing on an independent retailer's website.

1. **Right-click the page → BourbonTracker → Choose a section to watch.** Alternatively, click BourbonTracker's toolbar icon and the prominent Choose a section to watch button.
2. An amber outline and BourbonTracker control panel appear on the page. Hover over the stock label or another visible public section, then click once. The control panel previews the actual text.
3. Choose **Wider section** if the selected element is too narrow, or **Choose again** to pick a different element.
4. Choose an alert rule and click **Save monitor**. The page's links and purchase controls are not activated by the selection action.
5. Open the extension, choose **Scan watchlist** once to test it, then **Enable recurring checks**. Grant the exact saved website origins when prompted. There is no product URL format restriction for a custom monitor.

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
Scan watchlist checks saved individual pages sequentially, with about 30 seconds between pages. The recurring cycle also includes the master list on every saved website. Enable recurring checks starts a scan and schedules another 30, 60 or 120 minutes after completing it. Chrome must remain running; sleeping or closing the computer delays the scan. Repeat stock and phrase matches produce local desktop alerts where allowed. The watchlist and reports persist locally.

If a site denies access, challenges the browser, or unexpectedly redirects, the monitor stops and pauses. It will not try to bypass verification, alter browser/network identity, or make purchases. A missing or ambiguous section is Needs verification, not out of stock or in stock.

## Test status and scope
The parser, mocked DOM selection, context-menu registration, public-content capture, alert rules, watchlist migration and scheduling fixtures pass. These are synthetic test pages; live Total Wine, Spec's, Liquor King, Liquor Depot and other site compatibility must be confirmed on actual local browser pages. Generic monitors work on public HTTPS pages with readable visible text, not embedded frames or protected pages. Account, cart, checkout, login and tokenized URLs are excluded. Only saved origins are requested from Chrome, never blanket host permission. Arcadia is excluded from saved retailer searches. No emails, independent store distance check for Spec's, or store-specific price parser yet.

## Local tests
Run the following in Node:
```sh
node catalog.test.js
node master.test.js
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
