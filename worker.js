"use strict";
importScripts("parser.js","scanner.js","sites.js");

const KEY="bourbonTrackerV2", NEXT="bt-next", CYCLE="bt-cycle";
const defaults=()=>({watchlist:[],results:{},radius:50,interval:30,enabled:false,run:null,active:null,notice:"Ready",updatedAt:null});
let serial=Promise.resolve(), busy=false;
function transact(fn){
  const result=serial.then(async()=>{
    const current=hydrate({...defaults(),...(await chrome.storage.local.get(KEY))[KEY]});
    const value=await fn(current);
    await chrome.storage.local.set({[KEY]:current});
    return value;
  });
  serial=result.catch(()=>{});
  return result;
}
async function getState(){return hydrate({...defaults(),...(await chrome.storage.local.get(KEY))[KEY]});}
function dataResult(raw,radius,item){
  const capturedAt=raw?.capturedAt||new Date().toISOString();
  const common={url:item.url,kind:item.kind,bottle:item.title,capturedAt};
  if(!raw||raw.error)return {...common,state:raw?.blocked?"blocked":"unverified",error:raw?.error||"No response from the website."};
  if(item.kind==="section"){
    const value=String(raw.text||"").replace(/\s+/g," ").trim();
    if(!value)return {...common,state:"unverified",error:"Selected text was empty."};
    const changed=item.baseline!==undefined&&item.baseline!==value;
    const matched=Boolean(item.matchText)&&value.toLowerCase().includes(item.matchText.toLowerCase());
    const state=item.matchText?(matched?"matched":"no-match"):(changed?"changed":"unchanged");
    return {...common,state,raw:value,previous:item.baseline,changed,matched,matchText:item.matchText||""};
  }
  if(item.kind==="specs"){
    const store=raw.store,status=raw.status;
    const available=store&&["In stock","Low stock"].includes(status);
    if(!store||!["In stock","Low stock","Out of stock"].includes(status))return {...common,state:"unverified",error:"Spec's selected pickup store or stock label could not be verified."};
    return {...common,bottle:raw.bottle||item.title,state:available?"available":"no-match",store,raw:raw.raw,currentStoreStatus:status,known:available?[{name:store,status,distance:null}]:[],radius:null};
  }
  const data=parseInventory(raw.text,radius);
  const incomplete=data.missing>0||(data.declaredRadius!==null&&data.declaredRadius<radius)||(!data.zero&&(!data.stores.length||data.stores.some(r=>r.distance===null||r.status==="Unverified")));
  return {...data,...common,bottle:data.bottle||raw.bottle||item.title,automaticallyOpened:!!raw.automaticallyOpened,state:data.known.length?"available":incomplete?"unverified":data.zero||data.stores.length?"no-match":"unverified",
    error:incomplete?"Some inventory rows could not be verified. Inspect the captured text.":undefined};
}
async function execute(tabId,radius,item){
  try{
    const func=item.kind==="section"?scanSectionPage:item.kind==="specs"?scanSpecsPage:scanNearbyPage;
    const [response]=await chrome.scripting.executeScript({target:{tabId},func,...(item.kind==="section"?{args:[item.selector]}:{})});
    return dataResult(response?.result,radius,item);
  }catch(e){return dataResult({error:"Could not read the page: "+(e.message||e)},radius,item);}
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
const alertState=r=>["available","changed","matched"].includes(r?.state);
async function refreshBadge(){
  const s=await getState();
  const found=s.watchlist.reduce((n,item)=>n+(alertState(s.results[item.id])?1:0),0);
  await chrome.action.setBadgeBackgroundColor({color:"#19845d"});
  await chrome.action.setBadgeText({text:found?String(found):""});
}
async function notifyResult(result){
  if(!alertState(result))return;
  let message;
  if(result.kind==="section"){
    message=(result.state==="matched"?"Alert text found: ":"Selected text changed: ")+String(result.raw||"").slice(0,160);
  }else{
    const first=result.known[0], more=result.known.length-1;
    message=first.name+(first.distance!==null?" · "+first.distance+" mi":" · selected pickup store")+" · "+first.status+(more?(" + "+more+" other store"+(more===1?"":"s")):"");
  }
  try{await chrome.notifications.create({type:"basic",iconUrl:"icon.png",title:result.bottle,message});}
  catch(e){console.warn("Desktop notification unavailable",e);}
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
      const id=s.run.queue[s.run.index], item=s.watchlist.find(x=>x.id===id); const url=item?.url;
      s.notice="Checking "+(item?.title||"removed item")+" ("+(s.run.index+1)+"/"+s.run.queue.length+")…";
      return {token:s.run.token,id,url,item,radius:s.run.radius};
    });
    if(!item){await scheduleNextCycle();return;}
    token=item.token;
    if(!item.item){await advance(token);return;}
    if(!(await chrome.permissions.contains({origins:sitePermissions([item.item])}))){await stopAll("Website permission is missing. Grant it before scanning.");return;}
    const tab=await chrome.tabs.create({url:item.url,active:false});
    tabId=tab.id;
    const accepted=await transact(s=>{if(s.run?.token!==token)return false;s.run.tabId=tabId;return true;});
    if(!accepted)return;
    let result;
    if(!(await waitLoad(tabId)))result=dataResult({error:"The page did not finish loading. No inventory result."},item.radius,item.item);
    else {
      const loaded=await chrome.tabs.get(tabId);
      if(!loaded.url||!matchesPage(item.item,loaded.url))result=dataResult({blocked:true,error:"The website redirected away from its saved page. Scan paused for review."},item.radius,item.item);
      else result=await execute(tabId,item.radius,item.item);
    }
    keepTab=result.state==="blocked";
    const outcome=await transact(s=>{
      if(s.run?.token!==token)return {accepted:false};
      const saved=s.watchlist.find(x=>x.id===item.id); if(saved)s.results[item.id]=result;s.updatedAt=Date.now();s.run.tabId=null; if(saved?.kind==="section"&&result.raw&&["changed","unchanged","matched","no-match"].includes(result.state))saved.baseline=result.raw;
      if(result.state==="blocked"){
        s.run=null;s.enabled=false;s.notice=result.error;return {accepted:true,blocked:true};
      }
      s.run.index++;
      if(s.run.index>=s.run.queue.length){s.run=null;s.notice="Scan complete.";return {accepted:true,done:true};}
      s.notice="Next page in about 30 seconds.";return {accepted:true};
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
  const saved=await getState(); const allowed=await chrome.permissions.contains({origins:sitePermissions(saved.watchlist)});
  if(!allowed)throw Error("Grant browser permission for the saved websites.");
  const shouldStart=await transact(s=>{
    if(!s.watchlist.length)throw Error("Add at least one bottle or page section first.");
    if(enable)s.enabled=true;
    if(s.run||s.active||busy)return false;
    s.run={token:crypto.randomUUID(),queue:s.watchlist.map(x=>x.id),index:0,tabId:null,radius:s.radius};
    s.notice="Starting watchlist scan…";return true;
  });
  if(shouldStart){await chrome.alarms.clear(CYCLE);await processNext();}
}
async function checkActive(m){
  const p=product(m.url);
  if(!p)throw Error("Open a Total Wine or Spec's product page. For another website, use Select a page section.");
  const token=crypto.randomUUID(),item={...p,id:p.url,title:titleFor(m.title,p.url,p.kind)};
  const go=await transact(s=>{
    if(s.run||s.active||busy)return false;
    s.active=token;s.notice="Checking retailer inventory…";return true;
  });
  if(!go)throw Error("Another check is already running.");
  const s=await getState();
  const result=await execute(m.tabId,s.radius,item);
  const accepted=await transact(state=>{
    if(state.active!==token)return false;
    state.active=null;state.results[item.id]=result;state.lastActive=item.id;state.updatedAt=Date.now();
    state.notice=result.error||(result.state==="available"?"Inventory found.":"Inventory check complete.");
    if(result.state==="blocked")state.enabled=false;
    return true;
  });
  if(accepted){if(result.state==="blocked")await chrome.alarms.clear(CYCLE);await refreshBadge();}
  return result;
}
async function handle(m,sender){
  if(m.type==="add"){
    const p=product(m.url);
    if(!p)throw Error("Paste a Total Wine or Spec's bottle product link. For another site, use the section picker.");
    await transact(s=>{if(s.watchlist.some(x=>x.id===p.url))return;if(s.watchlist.length>=100)throw Error("Watchlist is limited to 100 pages.");s.watchlist.push({...p,id:p.url,title:titleFor(m.title,p.url,p.kind)});s.notice="Bottle added.";});
    const saved=await getState();
    if(saved.enabled&&!(await chrome.permissions.contains({origins:sitePermissions(saved.watchlist)})))await stopAll("New website added. Enable monitoring to grant its permission.");
    else await scheduleNextCycle();
  }else if(m.type==="picked"){
    const u=secureUrl(m.url); const actual=secureUrl(sender?.url||sender?.tab?.url);
    if(!u||!actual||u.href!==actual.href)throw Error("Could not verify the selected page.");
    const selector=String(m.selector||""), baseline=String(m.baseline||"").replace(/\s+/g," ").trim();
    if(!selector||selector.length>1500||!baseline||baseline.length>3500)throw Error("Choose a smaller public text section.");
    await transact(s=>{
      if(s.watchlist.length>=100)throw Error("Watchlist is limited to 100 pages.");
      const existing=s.watchlist.find(x=>x.kind==="section"&&x.url===u.href&&x.selector===selector);
      if(existing){existing.baseline=baseline;s.notice="Selection refreshed.";return;}
      const id=crypto.randomUUID();s.watchlist.push({id,url:u.href,kind:"section",title:titleFor(m.title,u.href,"section"),selector,baseline,matchText:""});
      s.results[id]={kind:"section",url:u.href,bottle:titleFor(m.title,u.href,"section"),state:"unchanged",capturedAt:new Date().toISOString(),raw:baseline};
      s.notice="Page section added. Set an optional alert phrase.";
    });
    // A new host requires user permission, so pause existing scheduled scans until re-enabled.
    const s=await getState();
    if(s.enabled&&!(await chrome.permissions.contains({origins:sitePermissions(s.watchlist)})))await stopAll("New website added. Enable monitoring to grant its permission.");
    else await scheduleNextCycle();
  }else if(m.type==="rule"){
    await transact(s=>{
      const item=s.watchlist.find(x=>x.id===m.id&&x.kind==="section");if(!item)throw Error("Page section not found.");
      item.matchText=String(m.matchText||"").trim().slice(0,120);
      s.notice=item.matchText?"Text-match rule saved.":"Change-only rule saved.";
    });
  }else if(m.type==="remove"){
    await transact(s=>{s.watchlist=s.watchlist.filter(x=>x.id!==m.id);delete s.results[m.id];s.notice="Page removed.";});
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
  handle(m,sender).then(value=>send({ok:true,value}),e=>send({ok:false,error:String(e.message||e)}));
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
  await transact(s=>{s.run=null;s.active=null;s.enabled=false;s.notice="Ready. Add bottles or page sections, then enable monitoring.";});
  await chrome.alarms.clear(NEXT);await chrome.alarms.clear(CYCLE);
});
