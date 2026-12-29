const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const listeners=new Map(),messages=[];
let hostRef;
class E{
  constructor(tag="div",value=""){this.tagName=tag.toUpperCase();this.innerText=value;this.style={};this.id="";this.value="";this.hidden=false;this.disabled=false;this.events={};}
  setAttribute(){} matches(){return false;} closest(){return null;} querySelector(){return null;} getBoundingClientRect(){return {left:10,top:10,width:80,height:20};}
  addEventListener(t,f){this.events[t]=f;} remove(){} append(){}
  attachShadow(){hostRef=this;const nodes={};return this.shadow={innerHTML:"",getElementById(id){return nodes[id]||(nodes[id]=new E("input"));},nodes};}
}
const label=new E("span","Out of stock");label.id="stock";label.parentElement=new E("form");label.closest=sel=>sel==="form"?label.parentElement:null;
const body=new E("body","Example shop");
const document={title:"Example product",body,documentElement:new E("html"),createElement:tag=>new E(tag),querySelectorAll:sel=>sel==="#stock"?[label]:[]};
const win={addEventListener:(t,f)=>listeners.set(t,f),removeEventListener:t=>listeners.delete(t)};
const ctx=vm.createContext({document,window:win,HTMLElement:E,CSS:{escape:s=>s},location:{href:"https://example.com/whiskey",hostname:"example.com"},getComputedStyle:()=>({visibility:"visible",display:"inline"}),setTimeout:()=>{},chrome:{runtime:{sendMessage:async m=>{messages.push(structuredClone(m));return {ok:true};}}}});
vm.runInContext(fs.readFileSync("picker.js","utf8"),ctx);
(async()=>{
  vm.runInContext('__btStartPicker("section","")',ctx);
  let prevented=0,stopped=0;
  listeners.get("pointerdown")({type:"pointerdown",button:0,target:label,composedPath:()=>[label],preventDefault:()=>prevented++,stopImmediatePropagation:()=>stopped++});
  const nodes=hostRef.shadow.nodes;nodes.rule.value="notContains";nodes.phrase.value="Out of stock";nodes.rule.events.change();
  assert.equal(nodes.preview.textContent,"Out of stock");assert.equal(nodes.save.disabled,false);assert.equal(prevented,1);assert.equal(stopped,1);
  await nodes.save.events.click();assert.equal(messages[0].selector,"#stock");assert.equal(messages[0].baseline,"Out of stock");assert.equal(messages[0].ruleMode,"notContains");
  vm.runInContext('__btStartPicker("page","Public page preview")',ctx);const pageNodes=hostRef.shadow.nodes;pageNodes.rule.value="change";pageNodes.rule.events.change();
  assert.equal(pageNodes.preview.textContent,"Public page preview");assert.equal(pageNodes.save.disabled,false);
  await pageNodes.save.events.click();assert.equal(messages[1].mode,"page");assert.equal(messages[1].selector,"__bt_public_page__");
  console.log("PASS: section picker previews a public stock label inside a form; pointer action is suppressed; explicit Save; whole-page preview and save.");
})().catch(e=>{console.error(e);process.exitCode=1;});
