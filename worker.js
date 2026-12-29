"use strict";
importScripts("parser.js","scanner.js");

const HOSTS=["https://www.totalwine.com/*","https://totalwine.com/*"];
const KEY="bourbonTrackerV2", NEXT="bt-next", CYCLE="bt-cycle";
const defaults=()=>({watchlist:[],results:{},radius:50,interval:30,enabled:false,run:null,active:null,notice:"Ready",updatedAt:null});
let serial=Promise.resolve(), busy=false;
function transact(fn){
  const result=serial.then(async()=>{
    const current={...defaults(),...(await chrome.storage.local.get(KEY))[KEY]};
    const value=await fn(current);
    await chrome.storage.local.set({[KEY]:current});
    return value;
  });
  serial=result.catch(()=>{});
  return result;
}
async function getState(){return {...defaults(),...(await chrome.storage.local.get(KEY))[KEY]};}
function validUrl(raw){
  try{
    const u=new URL(raw);
    if(u.protocol!=="https:"||!["www.totalwine.com","totalwine.com"].includes(u.hostname)||!(/\/p\/[^/]+\/?$/i.test(u.pathname)))return null;
    return "https://www.totalwine.com"+u.pathname.replace(/\/$/,"");
  }catch{return null;}
}
function normalizeTitle(title,url){
  const t=String(title||"").replace(/\s*[-|]\s*Total Wine.*$/i,"").trim();
  if(t&&t.length<180)return t;
  return decodeURIComponent(new URL(url).pathname.split("/").filter(Boolean).slice(-3,-2)[0]||"Bottle").replace(/-/g," ");
}
function dataResult(raw,radius,url,label){
  const capturedAt=raw?.capturedAt||new Date().toISOString();
  if(!raw||raw.error)return {url,bottle:label,capturedAt,state:raw?.blocked?"blocked":"unverified",error:raw?.error||"No response from the retailer."};
  const data=parseInventory(raw.text,radius);
  const incomplete=data.missing>0||(data.declaredRadius!==null&&data.declaredRadius<radius)||(!data.zero&&(!data.stores.length||data.stores.some(r=>r.distance===null||r.status==="Unverified")));
  return {...data,url,bottle:data.bottle||raw.bottle||label,capturedAt,automaticallyOpened:!!raw.automaticallyOpened,state:data.known.length?"available":incomplete?"unverified":data.zero||data.stores.length?"no-match":"unverified",
    error:incomplete?"Some inventory rows could not be verified. Inspect the captured text.":undefined};
}
async function execute(tabId,radius,url,label){
  try{
    const [response]=await chrome.scripting.executeScript({target:{tabId},func:scanNearbyPage});
    return dataResult(response?.result,radius,url,label);
  }catch(e){return dataResult({error:"Could not read the page: "+(e.message||e)},radius,url,label);}
}
async function waitLoad(tabId){
  const until=Date.now()+20000;
  while(Date.now()<until){
    const tab=await chrome.tabs.get(tabId);
    if(tab.status==="complete")return true;
    await new Promise(r=>setTimeout(r,500));
  }
  return false;
}
async function refreshBadge(){
  const s=await getState();
  const found=s.watchlist.reduce((n,item)=>n+((s.results[item.url]?.state==="available")?1:0),0);
  await chrome.action.setBadgeBackgroundColor({color:"#19845d"});
  await chrome.action.setBadgeText({text:found?String(found):""});
}
async function notifyResult(result){
  if(result.state!=="available")return;
  const first=result.known[0], more=result.known.length-1;
  try{
    await chrome.notifications.create({type:"basic",iconUrl:"icon.png",title:result.bottle,message:first.name+" · "+first.distance+" mi · "+first.status+(more?(" + "+more+" other store"+(more===1?"":"s")):"")});
  }catch(e){console.warn("Desktop notification unavailable",e);}
}
async function scheduleNextCycle(){
  await chrome.alarms.clear(CYCLE);
  const s=await getState();
  if(s.enabled&&s.watchlist.length&&!s.run)await chrome.alarms.create(CYCLE,{delayInMinutes:s.interval});
}
async function stopAll(message="Monitoring paused."){
  const tab=await transact(s=>{
    const tab=s.run?.tabId;s.enabled=false;s.run=null;s.active=null;s.notice=message;s.updatedAt=Date.now();return tab;
  });
  await chrome.alarms.clear(NEXT);await chrome.alarms.clear(CYCLE);
  if(Number.isInteger(tab))try{await chrome.tabs.remove(tab);}catch{}
}
async function processNext(){
  if(busy)return;
  busy=true;
  let tabId=null, keepTab=false, token=null;
  try{
    const item=await transact(s=>{
      if(!s.run)return null;
      if(s.run.index>=s.run.queue.length){s.run=null;s.notice="Scan complete.";return null;}
      const url=s.run.queue[s.run.index], item=s.watchlist.find(x=>x.url===url);
      s.notice="Checking "+(item?.title||url)+" ("+(s.run.index+1)+"/"+s.run.queue.length+")…";
      return {token:s.run.token,url,item,radius:s.run.radius};
    });
    if(!item){await scheduleNextCycle();return;}
    token=item.token;
    if(!item.item){await advance(token);return;}
    if(!(await chrome.permissions.contains({origins:HOSTS}))){await stopAll("Total Wine browser permission is missing. Grant it before scanning.");return;}
    const tab=await chrome.tabs.create({url:item.url,active:false});
    tabId=tab.id;
    const accepted=await transact(s=>{if(s.run?.token!==token)return false;s.run.tabId=tabId;return true;});
    if(!accepted)return;
    let result;
    if(!(await waitLoad(tabId)))result=dataResult({error:"The product page did not finish loading. No stock result."},item.radius,item.url,item.item.title);
    else {
      const loaded=await chrome.tabs.get(tabId);
      if(!loaded.url||!validUrl(loaded.url))result=dataResult({blocked:true,error:"The retailer redirected away from its product page. Scan paused for review."},item.radius,item.url,item.item.title);
      else result=await execute(tabId,item.radius,item.url,item.item.title);
    }
    keepTab=result.state==="blocked";
    const outcome=await transact(s=>{
      if(s.run?.token!==token)return {accepted:false};
      s.results[item.url]=result;s.updatedAt=Date.now();s.run.tabId=null;
      if(result.state==="blocked"){
        s.run=null;s.enabled=false;s.notice=result.error;return {accepted:true,blocked:true};
      }
      s.run.index++;
      if(s.run.index>=s.run.queue.length){s.run=null;s.notice="Scan complete.";return {accepted:true,done:true};}
      s.notice="Next bottle in about 30 seconds.";return {accepted:true};
    });
    if(outcome.accepted){
      await refreshBadge();await notifyResult(result);
      if(outcome.blocked){await chrome.alarms.clear(NEXT);await chrome.alarms.clear(CYCLE);}
      else if(outcome.done)await scheduleNextCycle();
      else await chrome.alarms.create(NEXT,{delayInMinutes:0.5});
    }else keepTab=false;
  }catch(e){
    const s=await getState();
    if(s.run?.token===token)await stopAll("Scan stopped: "+String(e.message||e));
  }finally{
    if(Number.isInteger(tabId)&&!keepTab)try{await chrome.tabs.remove(tabId);}catch{}
    busy=false;
  }
}
async function advance(token){
  const more=await transact(s=>{if(s.run?.token!==token)return false;s.run.index++;if(s.run.index>=s.run.queue.length){s.run=null;s.notice="Scan complete.";return false;}return true;});
  if(more)await chrome.alarms.create(NEXT,{delayInMinutes:0.5});else await scheduleNextCycle();
}
async function startRun(enable=false){
  const allowed=await chrome.permissions.contains({origins:HOSTS});
  if(!allowed)throw Error("Grant Total Wine browser permission to scan saved bottles.");
  const shouldStart=await transact(s=>{
    if(!s.watchlist.length)throw Error("Add at least one Total Wine bottle first.");
    if(enable)s.enabled=true;
    if(s.run||s.active||busy)return false;
    s.run={token:crypto.randomUUID(),queue:s.watchlist.map(x=>x.url),index:0,tabId:null,radius:s.radius};
    s.notice="Starting watchlist scan…";return true;
  });
  if(shouldStart){await chrome.alarms.clear(CYCLE);await processNext();}
}
async function checkActive(m){
  const url=validUrl(m.url);
  if(!url)throw Error("Open a Total Wine bottle product page first.");
  const token=crypto.randomUUID();
  const go=await transact(s=>{
    if(s.run||s.active||busy)return false;
    s.active=token;s.notice="Opening nearby-store inventory…";return true;
  });
  if(!go)throw Error("Another check is already running.");
  const s=await getState();
  const result=await execute(m.tabId,s.radius,url,normalizeTitle(m.title,url));
  const accepted=await transact(state=>{
    if(state.active!==token)return false;
    state.active=null;state.results[url]=result;state.lastActive=url;state.updatedAt=Date.now();
    state.notice=result.error||(result.state==="available"?"Nearby stores found.":"Inventory check complete.");
    if(result.state==="blocked")state.enabled=false;
    return true;
  });
  if(accepted){if(result.state==="blocked")await chrome.alarms.clear(CYCLE);await refreshBadge();}
  return result;
}
async function handle(m){
  if(m.type==="add"){
    const url=validUrl(m.url);
    if(!url)throw Error("Paste a real Total Wine bottle product link ending in /p/[product number].");
    await transact(s=>{if(s.watchlist.some(x=>x.url===url))return;if(s.watchlist.length>=100)throw Error("Watchlist is limited to 100 products.");s.watchlist.push({url,title:normalizeTitle(m.title,url)});s.notice="Bottle added."});
    await scheduleNextCycle();
  }else if(m.type==="remove"){
    await transact(s=>{s.watchlist=s.watchlist.filter(x=>x.url!==m.url);delete s.results[m.url];s.notice="Bottle removed.";});
    await refreshBadge();await scheduleNextCycle();
  }else if(m.type==="settings"){
    const radius=Number(m.radius), interval=Number(m.interval);
    if(!Number.isFinite(radius)||radius<1||radius>60||![30,60,120].includes(interval))throw Error("Invalid monitoring settings.");
    await transact(s=>{s.radius=radius;s.interval=interval;});await scheduleNextCycle();
  }else if(m.type==="active")return await checkActive(m);
  else if(m.type==="scan")await startRun(false);
  else if(m.type==="enable")await startRun(true);
  else if(m.type==="pause")await stopAll();
  else if(m.type==="state")return await getState();
  else throw Error("Unrecognized action.");
  return await getState();
}
chrome.runtime.onMessage.addListener((m,sender,send)=>{
  if(sender.id!==chrome.runtime.id)return false;
  handle(m).then(value=>send({ok:true,value}),e=>send({ok:false,error:String(e.message||e)}));
  return true;
});
chrome.alarms.onAlarm.addListener(alarm=>{
  if(alarm.name===NEXT)processNext();
  else if(alarm.name===CYCLE)getState().then(s=>{if(s.enabled&&!s.run)return startRun();}).catch(e=>stopAll(String(e.message||e)));
});
chrome.runtime.onStartup.addListener(async()=>{
  await transact(s=>{if(s.run||s.active){s.run=null;s.active=null;s.notice="Previous scan interrupted when Chrome closed.";}});await chrome.alarms.clear(NEXT);await scheduleNextCycle();
});
chrome.runtime.onInstalled.addListener(async()=>{
  await transact(s=>{s.run=null;s.active=null;s.enabled=false;s.notice="Ready. Add bottles and enable monitoring when ready.";});
  await chrome.alarms.clear(NEXT);await chrome.alarms.clear(CYCLE);
});
