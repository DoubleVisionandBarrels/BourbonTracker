# BourbonTracker – Total Wine proof of concept (0.1.0)
This is an original, manual diagnostic extension. It does not log in, fetch retailer APIs, make requests, click store controls, monitor in the background, buy anything, or bypass access restrictions. It reads the visible nearby-store window that you open in your normal desktop Chrome session. Only the report you explicitly copy leaves the popup; nothing is collected or sent to a server.

## Install in desktop Chrome
1. Download this repository using **Code → Download ZIP**, then extract it to a folder.
2. Open **chrome://extensions** and enable **Developer mode**.
3. Choose **Load unpacked** and choose the extracted repository folder (the folder containing `manifest.json`).
4. Pin BourbonTracker using Chrome's Extensions menu.

## Test Total Wine
1. In desktop Chrome, open the normal Total Wine product page for WL Weller Full Proof. Use your normal store setting; do not bypass any access denial.
2. Click **Check nearby stores** on the retailer page and wait for the list to display.
3. Click the BourbonTracker extension icon, set 50 miles, and select **Read open inventory window**.
4. Compare the store names, distances, and stock labels with the retailer's window. Select **Copy test report** and paste it into ChatGPT if you want help checking the test. The visible inventory text can also be inspected.
5. Repeat with a second bottle. If the retailer reports no stores, check that the result really says there are none. If the extension says unverified or cannot recognize the window, report the displayed error; it does not mean the bottle is sold out.

Distances are measured by Total Wine from its currently selected reference location, not independently from your office. Set the reference store appropriately before testing. The prototype does not switch stores or independently calculate distances. Prices are not parsed in this version. The parser is based on the supplied screenshot; the live page is not yet verified, and markup differences may require changes. It supports status text, distance and the store window only. No automated monitor or emails are enabled.

This repository contains the source for the unpacked extension. It is not a published Chrome Web Store extension.

## Local parser tests
Run `node parser.test.js` in this directory. Fixtures are illustrative, not real-time stock claims.
