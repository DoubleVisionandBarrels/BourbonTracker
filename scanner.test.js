const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const {scanNearbyPage}=require("./scanner.js");
const {parseInventory}=require("./parser.js");
const URL="https://www.totalwine.com/spirits/bourbon/test-bottle/p/12345";
const fixture=(opts={})=>{
  const rows=opts.zero?"0 Stores found within 60 miles":'1 Stores found within 60 miles<br>Test Store<br>123 Example Rd<br>23 miles<br>In Stock<br><button>Change Store</button>';
  return `<!doctype html><title>Test bottle</title><h1>Test bottle</h1><button id="nearby">Check nearby stores</button><div role="dialog" id="modal" ${opts.open?"":"hidden"}><h2>TEST BOTTLE</h2><p>is available in these nearby stores.</p><div>${rows}</div></div><script>window.clicks=0;document.querySelector('#nearby').onclick=()=>{window.clicks++;setTimeout(()=>document.querySelector('#modal').hidden=false,100)}</script>`;
};
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||"/usr/bin/chromium",headless:true,args:["--no-sandbox"]});
  try{
    const page=await browser.newPage();
    let html=fixture();
    await page.route("**/*",route=>route.fulfill({status:200,contentType:"text/html",body:html}));
    await page.goto(URL);
    let r=await page.evaluate(scanNearbyPage);
    assert.equal(r.automaticallyOpened,true);
    assert.equal(await page.evaluate(()=>window.clicks),1);
    assert.equal(parseInventory(r.text,50).known[0].distance,23);
    html=fixture({open:true});await page.goto(URL);
    r=await page.evaluate(scanNearbyPage);
    assert.equal(r.automaticallyOpened,false);
    assert.equal(await page.evaluate(()=>window.clicks),0);
    html=fixture({zero:true});await page.goto(URL);
    r=await page.evaluate(scanNearbyPage);
    assert.equal(parseInventory(r.text,50).zero,true);
    assert.equal(await page.evaluate(()=>window.clicks),1);
    html='<title>403 Forbidden</title><h1>Access denied</h1><button id="nearby" onclick="window.clicks++">Check nearby stores</button><script>window.clicks=0</script>';await page.goto(URL);
    r=await page.evaluate(scanNearbyPage);assert.equal(r.blocked,true);assert.equal(await page.evaluate(()=>window.clicks),0);
    html='<title>Age verification</title><h1>Are you at least 21?</h1><button id="nearby" onclick="window.clicks++">Check nearby stores</button><script>window.clicks=0</script>';await page.goto(URL);
    r=await page.evaluate(scanNearbyPage);assert.equal(r.blocked,true);assert.equal(await page.evaluate(()=>window.clicks),0);
    console.log("PASS: automatic single click, pre-open modal, zero stores, denial stop, age confirmation stop (synthetic retailer pages).");
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
