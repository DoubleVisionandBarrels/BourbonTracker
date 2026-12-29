const assert=require("node:assert/strict");
const {scanSectionPage}=require("./scanner");
function setup(path="/products/test",blocked=false){
  const element=(skip=false)=>({closest:()=>skip?{}:null,getBoundingClientRect:()=>({width:10,height:10})});
  const main={...element(),innerText:"Product In stock"};
  const nodes=[{parentElement:element(),textContent:"Product name"},{parentElement:element(true),textContent:"private form field"},{parentElement:element(),textContent:"In stock"}];
  let i=0;
  global.location={pathname:path};global.NodeFilter={SHOW_TEXT:4};
  global.getComputedStyle=()=>({visibility:"visible",display:"block",opacity:"1"});
  global.document={title:blocked?"Access denied":"Public shop",body:main,querySelector:()=>main,querySelectorAll:()=>[],createTreeWalker:()=>({nextNode:()=>nodes[i++]||null})};
}
(async()=>{
  setup();let r=await scanSectionPage("__bt_public_page__","page");assert.equal(r.text,"Product name In stock");
  setup("/checkout");r=await scanSectionPage("__bt_public_page__","page");assert.match(r.error,/not monitored/);
  setup("/product",true);r=await scanSectionPage("__bt_public_page__","page");assert.equal(r.blocked,true);
  console.log("PASS: whole public content excludes form/navigation nodes, rejects checkout and stops on denial.");
})().catch(e=>{console.error(e);process.exitCode=1;});
