const assert=require("node:assert/strict");
const {scanSpecsPage,scanSectionPage}=require("./scanner.js");
const makeEl=(innerText,extra={})=>({innerText,childElementCount:0,getAttribute:()=>null,getBoundingClientRect:()=>({width:100,height:20}),matches:()=>false,closest:()=>null,querySelector:()=>null,...extra});
function setupSpecs(stock="In Stock AT Irving",denied=false){
 const label=makeEl(stock), header=makeEl("In-Store Pickup", {getAttribute:()=> "Your order type is In-Store Pickup at Irving Open dialog to change order type or store."});
 const h=makeEl(denied?"Access Denied":"Example Bourbon"),main=makeEl("",{querySelectorAll:()=>[label]});h.closest=()=>main;
 global.location={hostname:"specsonline.com"};global.getComputedStyle=()=>({visibility:"visible",display:"block",opacity:"1"});
 global.document={title:h.innerText,body:makeEl(h.innerText+"\n"+stock),querySelector:()=>h,querySelectorAll:sel=>sel==="button,[role=button]"?[header]:[h]};
}
function setupSection(value,denied=false){
 const h=makeEl(denied?"Access Denied":"Public product"), target=makeEl(value);
 global.getComputedStyle=()=>({visibility:"visible",display:"block",opacity:"1"});
 global.document={title:h.innerText,body:makeEl(h.innerText),querySelectorAll:sel=>sel==="#stock"?[target]:[h]};
}
(async()=>{
 setupSpecs();let r=await scanSpecsPage();assert.equal(r.store,"Irving");assert.equal(r.status,"In stock");
 setupSpecs("Low Stock AT Irving");r=await scanSpecsPage();assert.equal(r.status,"Low stock");
 setupSpecs("Out of Stock AT Irving");r=await scanSpecsPage();assert.equal(r.status,"Out of stock");
 setupSpecs("In Stock AT Irving",true);r=await scanSpecsPage();assert.equal(r.blocked,true);
 setupSection("New   release");r=await scanSectionPage("#stock");assert.equal(r.text,"New release");
 setupSection("Available",true);r=await scanSectionPage("#stock");assert.equal(r.blocked,true);
 console.log("PASS: Spec's selected-store stock labels and denial; universal selected-section text and denial.");
})().catch(e=>{console.error(e);process.exitCode=1;});
