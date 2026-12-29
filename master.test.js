const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const {webcrypto}=require("node:crypto");
const storage={}, alarms=new Map(),tabs=new Map(),removed=[],notifications=[];
let nextId=1, blocked=false;
const fixture={bottle:"Example Bourbon",capturedAt:"2026-12-29T12:00:00Z",automaticallyOpened:true,text:"EXAMPLE BOURBON\nis available in these nearby stores.\n1 Stores found within 60 miles\nTest Store\n23 miles\nIn Stock\nChange Store"};
const chrome={
  storage:{local:{get:async key=>({[key]:structuredClone(storage[key])}),set:async values=>{Object.assign(storage,structuredClone(values));}},},
  alarms:{clear:async name=>alarms.delete(name),create:async(name,details)=>alarms.set(name,details),onAlarm:{addListener(){}}},
  permissions:{contains:async()=>true},
  action:{setBadgeBackgroundColor:async()=>{},setBadgeText:async()=>{}},
  notifications:{create:async info=>notifications.push(info)},
  runtime:{id:"test",onMessage:{addListener(){}},onStartup:{addListener(){}},onInstalled:{addListener(){}}},
  tabs:{create:async opts=>{const tab={id:nextId++,url:opts.url,status:"complete"};tabs.set(tab.id,tab);return tab;},get:async id=>tabs.get(id),remove:async id=>{removed.push(id);tabs.delete(id);}},
  scripting:{executeScript:async ({func})=>[{result:blocked?{blocked:true,error:"Access denied"}:func.name==="scanSearchPage"?{links:[{title:"Frey Ranch 10 Year Bourbon",url:"https://www.totalwine.com/spirits/bourbon/frey-ranch-10-year-bourbon-whiskey/p/2126286969"}]}:{...fixture,bottle:"Frey Ranch 10 Year Bourbon",pickup:{store:"Euless",status:"In stock",onlineCart:"Disabled",method:"Pick up in store"},text:"FREY RANCH 10 YEAR BOURBON\nis available in these nearby stores.\n1 Stores found within 60 miles\nPlano North\n23 miles\nIn Stock\nChange Store"}}]}
};
const ctx=vm.createContext({chrome,console,crypto:webcrypto,URL,setTimeout,clearTimeout,importScripts:(...names)=>names.forEach(n=>vm.runInContext(fs.readFileSync(n,"utf8"),ctx,{filename:n}))});
vm.runInContext(fs.readFileSync("worker.js","utf8"),ctx);
const hand=message=>{ctx.message=message;return vm.runInContext("handle(message)",ctx);};
const next=()=>vm.runInContext("processNext()",ctx);
(async()=>{
 await hand({type:"master",list:["Frey Ranch 10 Year"]});
 await hand({type:"profile",url:"https://www.totalwine.com/search?text=Frey+Ranch&s=523&igrules=true",example:"Frey Ranch",name:"Total Wine"});
 await hand({type:"runList",siteId:"https://www.totalwine.com"});
 let s=await hand({type:"state"});assert.equal(s.master.length,1);assert.equal(s.profiles.length,1);
 assert.equal(s.run.index,1);assert.equal(s.run.queue.length,2);
 let r=Object.values(s.searchResults)[0];assert.equal(r.state,"matches");assert.equal(r.candidates[0].inventory,undefined);
 assert.ok(r.candidates[0].url.endsWith("?s=523&igrules=true"));
 await next();s=await hand({type:"state"});r=Object.values(s.searchResults)[0];const inv=r.candidates[0].inventory;
 assert.equal(inv.state,"available");assert.equal(inv.onlineCart,"Disabled");assert.equal(inv.known.length,2);assert.equal(s.run,null);assert.equal(notifications.length,1);
 const result=(raw,kind="totalwine")=>{ctx.raw=raw;ctx.item={kind,url:"https://example.com/product",title:"Example"};return vm.runInContext("dataResult(raw,50,item)",ctx);};
 assert.equal(result({text:"",nearbyError:"No modal",pickup:{status:"Unverified",method:"Pick up in store",onlineCart:"Disabled"}}).state,"unverified");
 assert.equal(result({text:"",nearbyError:"No modal",pickup:{store:"Euless",status:"In stock",onlineCart:"Disabled"}}).state,"available");
 assert.equal(result({status:"Unverified",onlineCart:"Enabled"},"generic").state,"unverified");
 assert.equal(result({status:"In stock",onlineCart:"Disabled"},"generic").state,"available");
 console.log("PASS: persistent master and retailer profile, search-to-product queue, stock independent of cart, nearby checks, unknown status does not create stock match.");
})().catch(e=>{console.error(e);process.exitCode=1;});
