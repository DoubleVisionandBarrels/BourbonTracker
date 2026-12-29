const assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm");
const {webcrypto}=require("node:crypto");
const a="https://www.totalwine.com/spirits/bourbon/test/p/12345",b="https://specsonline.com/shop/spirits/example/",g="https://example.com/bourbon?store=1";
const storage={bourbonTrackerV2:{watchlist:[{url:a,title:"Existing TW bottle"}],results:{},radius:50,interval:30,enabled:false}}, alarms=new Map(),tabs=new Map(),notifications=[],permissionRequests=[];
let nextId=1, sectionText="NEW RELEASE",blocked=false;
const fixture={bottle:"Example Bourbon",automaticallyOpened:true,text:"EXAMPLE BOURBON\nis available in these nearby stores.\n1 Stores found within 60 miles\nTest Store\n23 miles\nIn Stock\nChange Store"};
const chrome={
 storage:{local:{get:async key=>({[key]:structuredClone(storage[key])}),set:async values=>Object.assign(storage,structuredClone(values))}},
 alarms:{clear:async name=>alarms.delete(name),create:async(name,details)=>alarms.set(name,details),onAlarm:{addListener(){}}},
 permissions:{contains:async options=>{permissionRequests.push(options.origins);return true;}},
 action:{setBadgeBackgroundColor:async()=>{},setBadgeText:async()=>{}},notifications:{create:async info=>notifications.push(info)},
 runtime:{id:"test",onMessage:{addListener(){}},onStartup:{addListener(){}},onInstalled:{addListener(){}}},
 tabs:{create:async opts=>{const t={id:nextId++,url:opts.url,status:"complete"};tabs.set(t.id,t);return t;},get:async id=>tabs.get(id),remove:async id=>tabs.delete(id)},
 scripting:{executeScript:async({func})=>[{result:blocked?{blocked:true,error:"Access denied"}:func.name==="scanSpecsPage"?{bottle:"Spec's test",store:"Irving",status:"Low stock",raw:"Low Stock AT Irving"}:func.name==="scanSectionPage"?{text:sectionText}:fixture}]}
};
const ctx=vm.createContext({chrome,console,crypto:webcrypto,URL,setTimeout,clearTimeout,importScripts:(...names)=>names.forEach(n=>vm.runInContext(fs.readFileSync(n,"utf8"),ctx,{filename:n}))});
vm.runInContext(fs.readFileSync("worker.js","utf8"),ctx);
const hand=(message,sender)=>{ctx.message=message;ctx.sender=sender;return vm.runInContext("handle(message,sender)",ctx);};
const next=()=>vm.runInContext("processNext()",ctx);
(async()=>{
 let s=await hand({type:"state"});assert.equal(s.watchlist[0].kind,"totalwine");assert.equal(s.watchlist[0].id,a);
 await hand({type:"add",url:b,title:"Spec's example"});
 await hand({type:"picked",url:g,title:"Generic example",selector:"#stock",baseline:"Coming soon"},{url:g,tab:{url:g}});
 s=await hand({type:"state"});const id=s.watchlist[2].id;assert.equal(s.watchlist.length,3);assert.equal(s.results[id].state,"unchanged");
 await hand({type:"scan"});await next();await next();
 s=await hand({type:"state"});assert.equal(s.results[a].state,"available");assert.equal(s.results[b].state,"available");assert.equal(s.results[b].store,"Irving");assert.equal(s.results[b].known[0].distance,null);
 assert.equal(s.results[id].state,"changed");assert.equal(s.watchlist[2].baseline,"NEW RELEASE");assert.equal(notifications.length,3);
 await hand({type:"scan"});await next();await next();s=await hand({type:"state"});assert.equal(s.results[id].state,"unchanged");assert.equal(notifications.length,5);
 await hand({type:"rule",id,matchText:"new release"});await hand({type:"enable"});await next();await next();
 s=await hand({type:"state"});assert.equal(s.results[id].state,"matched");assert.equal(notifications.length,8);assert.equal(s.enabled,true);assert.equal(alarms.get("bt-cycle").delayInMinutes,30);
 assert(permissionRequests.every(origins=>origins.every(origin=>origin!=="https://*/*")));
 await hand({type:"pause"});blocked=true;await hand({type:"scan"});
 s=await hand({type:"state"});assert.equal(s.results[a].state,"blocked");assert.equal(s.enabled,false);assert.equal(s.run,null);
 console.log("PASS: existing monitor migration; Total Wine and Spec's results; section change, unchanged, matched alerts; repeat notifications; exact site permissions; denial stop.");
})().catch(e=>{console.error(e);process.exitCode=1;});
