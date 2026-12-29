const assert=require("node:assert/strict");
const {scanNearbyPage}=require("./scanner.js");
const {parseInventory}=require("./parser.js");
const makeEl=(innerText,visible=true)=>({innerText,visible,childElementCount:0,disabled:false,getAttribute:()=>null,getBoundingClientRect(){return {width:this.visible?100:0,height:this.visible?20:0};}});
function setup({open=false,zero=false,denied=false,age=false}={}){
  let clicks=0;
  const row=zero?"0 Stores found within 60 miles":"1 Stores found within 60 miles\nTest Store\n123 Example Rd\n23 miles\nIn Stock\nChange Store";
  const modal=makeEl("TEST BOTTLE\nis available in these nearby stores.\n"+row,open);
  const heading=makeEl(denied?"Access denied":age?"Age verification":"Test bottle");
  const button=makeEl("Check nearby stores");
  button.click=()=>{clicks++;modal.visible=true;};
  const body=makeEl(heading.innerText+"\nCheck nearby stores");
  global.location={hostname:"www.totalwine.com",origin:"https://www.totalwine.com",pathname:"/spirits/bourbon/test/p/1234"};
  global.getComputedStyle=el=>({visibility:"visible",display:el.visible?"block":"none",opacity:"1"});
  global.document={title:heading.innerText,body,documentElement:{},querySelector:()=>heading,querySelectorAll:selector=>{
    if(selector==="button,a,[role=button],[role=link]")return [button];
    if(selector==="dialog,[role=dialog],[aria-modal=true]")return [modal];
    if(selector==="h1,[role=alert],dialog,[role=dialog]")return [heading,modal];
    return [heading];
  }};
  return ()=>clicks;
}
(async()=>{
  let count=setup(), r=await scanNearbyPage();
  assert.equal(count(),1);assert.equal(r.automaticallyOpened,true);assert.equal(parseInventory(r.text,50).known[0].distance,23);
  count=setup({open:true});r=await scanNearbyPage();assert.equal(count(),0);assert.equal(r.automaticallyOpened,false);
  count=setup({zero:true});r=await scanNearbyPage();assert.equal(count(),1);assert.equal(parseInventory(r.text,50).zero,true);
  count=setup({denied:true});r=await scanNearbyPage();assert.equal(count(),0);assert.equal(r.blocked,true);
  count=setup({age:true});r=await scanNearbyPage();assert.equal(count(),0);assert.equal(r.blocked,true);
  console.log("PASS: mocked DOM automatic click, already-open modal, zero stores, access denial stop, age gate stop.");
})().catch(e=>{console.error(e);process.exitCode=1;});
