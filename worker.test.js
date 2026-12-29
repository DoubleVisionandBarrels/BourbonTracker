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
  scripting:{executeScript:async()=>[{result:blocked?{blocked:true,error:"Access denied"}:fixture}]}
};
const ctx=vm.createContext({chrome,console,crypto:webcrypto,URL,setTimeout,clearTimeout,importScripts:(...names)=>names.forEach(n=>vm.runInContext(fs.readFileSync(n,"utf8"),ctx,{filename:n}))});
vm.runInContext(fs.readFileSync("worker.js","utf8"),ctx);
const hand=message=>{ctx.message=message;return vm.runInContext("handle(message)",ctx);};
const next=()=>vm.runInContext("processNext()",ctx);
(async()=>{
 const a="https://www.totalwine.com/spirits/bourbon/example-a/p/12345",b="https://www.totalwine.com/spirits/bourbon/example-b/p/67890";
 await hand({type:"add",url:a,title:"A"});await hand({type:"add",url:b,title:"B"});
 await hand({type:"add",url:a,title:"duplicate"});
 let s=await hand({type:"state"});assert.equal(s.watchlist.length,2);assert.equal(s.enabled,false);
 await hand({type:"enable"});
 s=await hand({type:"state"});assert.equal(s.enabled,true);assert.equal(s.results[a].state,"available");assert.equal(s.run.index,1);assert.equal(alarms.get("bt-next").delayInMinutes,.5);
 await next();
 s=await hand({type:"state"});assert.equal(s.results[b].state,"available");assert.equal(s.run,null);assert.equal(alarms.get("bt-cycle").delayInMinutes,30);assert.equal(notifications.length,2);assert.equal(removed.length,2);
 blocked=true;await hand({type:"scan"});
 s=await hand({type:"state"});assert.equal(s.results[a].state,"blocked");assert.equal(s.enabled,false);assert.equal(s.run,null);assert.equal(alarms.has("bt-cycle"),false);assert.equal(alarms.has("bt-next"),false);
 await hand({type:"pause"});s=await hand({type:"state"});assert.equal(s.enabled,false);
 assert.equal(s.watchlist.length,2);
 console.log("PASS: deduplicated watchlist, scan queue, delay, persistent results, repeated notifications, schedule, access denial halt, pause.");
})().catch(e=>{console.error(e);process.exitCode=1;});
