const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const {webcrypto}=require("node:crypto");
const registered=[],injections=[],store={},events={},tabs=new Map(),notifications=[];
const url="https://example.com/products/whiskey";
let nextId=1,sectionText="Out of stock",pageText="Example product Coming soon";
const chrome={
  runtime:{id:"test",onMessage:{addListener(){}},onInstalled:{addListener(fn){events.install=fn;}},onStartup:{addListener(){}},lastError:null},
  contextMenus:{removeAll(cb){registered.length=0;cb();},create(item,cb){registered.push(item);cb();},onClicked:{addListener(fn){events.click=fn;}}},
  storage:{local:{get:async key=>({[key]:structuredClone(store[key])}),set:async x=>Object.assign(store,structuredClone(x))}},
  alarms:{clear:async()=>{},create:async()=>{},onAlarm:{addListener(){}}},
  permissions:{contains:async()=>true},action:{setBadgeBackgroundColor:async()=>{},setBadgeText:async()=>{}},notifications:{create:async o=>notifications.push(o)},
  tabs:{create:async opts=>{const t={id:nextId++,url:opts.url,status:"complete"};tabs.set(t.id,t);return t;},get:async id=>tabs.get(id),remove:async id=>tabs.delete(id)},
  scripting:{executeScript:async q=>{injections.push({files:q.files||null,fn:q.func?.name,args:q.args});if(q.func?.name==="scanSectionPage")return [{result:{text:q.args[1]==="page"?pageText:sectionText}}];return [{result:true}];}}
};
const ctx=vm.createContext({chrome,console,crypto:webcrypto,URL,setTimeout,clearTimeout,importScripts:(...names)=>names.forEach(n=>vm.runInContext(fs.readFileSync(n,"utf8"),ctx,{filename:n}))});
vm.runInContext(fs.readFileSync("worker.js","utf8"),ctx);
function hand(message,sender){ctx.message=message;ctx.sender=sender;return vm.runInContext("handle(message,sender)",ctx);}
(async()=>{
  await events.install();assert(registered.find(x=>x.id==="bt-pick-section"&&x.parentId==="bt-menu"));
  assert(registered.find(x=>x.id==="bt-pick-page"&&x.parentId==="bt-menu"));
  await events.click({menuItemId:"bt-pick-section",frameId:0,pageUrl:url},{id:7,url});
  assert.equal(injections[0].files[0],"picker.js");assert.equal(injections[1].args[0],"section");
  await events.click({menuItemId:"bt-pick-page",frameId:0,pageUrl:url},{id:7,url});
  assert.equal(injections[2].fn,"scanSectionPage");assert.equal(injections[4].args[0],"page");assert.equal(injections[4].args[1],pageText);
  await hand({type:"picked",url,title:"Example",name:"Stock badge",selector:"#stock",baseline:"Out of stock",ruleMode:"notContains",matchText:"Out of stock"},{url});
  await hand({type:"picked",url,title:"Example",name:"Main page",selector:"__bt_public_page__",mode:"page",baseline:pageText,ruleMode:"contains",matchText:"New arrival"},{url});
  let s=await hand({type:"state"});assert.equal(s.watchlist.length,2);assert.equal(s.watchlist[0].title,"Stock badge");assert.equal(s.watchlist[1].mode,"page");
  sectionText="In stock";pageText="Example product New arrival";
  await hand({type:"scan"});await vm.runInContext("processNext()",ctx);
  s=await hand({type:"state"});assert.equal(s.results[s.watchlist[0].id].state,"matched");assert.equal(s.results[s.watchlist[1].id].state,"matched");assert.equal(notifications.length,2);
  console.log("PASS: context-menu setup, arbitrary public HTTPS site picker launch, full-content preview, confirmed save, and scheduled alerts.");
})().catch(e=>{console.error(e);process.exitCode=1;});
