"use strict";
importScripts("parser.js","scanner.js","sites.js","rules.js");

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
    const rule=evaluateRule(item,value);
    return {...common,...rule,raw:value,previous:item.baseline,mode:item.mode||"section"};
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
    const [response]=await chrome.scripting.executeScript({target:{tabId},func,...(item.kind==="section"?{args:[item.selector,item.mode||"section"]}:{})});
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
    message=(result.state==="matched"?"Alert condition met: ":"Selected text changed: ")+String(result.raw||"").slice(0,160);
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
async function launchPicker(tabId,rawUrl,mode="section"){
  const url=secureUrl(rawUrl);
  if(!Number.isInteger(tabId)||!url)throw Error("Open a public HTTPS page first.");
  if(/(?:^|\/)(?:account|my-account|checkout|cart|login|sign-in|orders|profile)(?:\/|$)/i.test(url.pathname))throw Error("Account, cart, checkout and login pages are not monitored.");
  if(!["section","page"].includes(mode))throw Error("Invalid monitor mode.");
  let baseline="";
  if(mode==="page"){
    const [capture]=await chrome.scripting.executeScript({target:{tabId},func:scanSectionPage,args:["__bt_public_page__","page"]});
    if(capture?.result?.blocked){await stopAll(capture.result.error);throw Error(capture.result.error);}
    if(!capture?.result?.text)throw Error(capture?.result?.error||"Could not read public page content.");
    baseline=capture.result.text;
  }
  await chrome.scripting.executeScript({target:{tabId},files:["picker.js"]});
  await chrome.scripting.executeScript({target:{tabId},func:(type,value)=>globalThis.__btStartPicker(type,value),args:[mode,baseline]});
  return true;
}
const BT_MENU="bt-menu",BT_SECTION="bt-pick-section",BT_PAGE="bt-pick-page",BT_BOTTLE="bt-add-bottle";
async function registerMenus(){
  if(!chrome.contextMenus)return;
  const pattern=["https://*/*"],contexts=["page","selection","link","image"];
  const remove=()=>new Promise(resolve=>chrome.contextMenus.removeAll(()=>resolve()));
  const create=details=>new Promise((resolve,reject)=>chrome.contextMenus.create(details,()=>{
    if(chrome.runtime.lastError)reject(Error(chrome.runtime.lastError.message));else resolve();
  }));
  await remove();
  await create({id:BT_MENU,title:"BourbonTracker",contexts,documentUrlPatterns:pattern});
  await create({id:BT_SECTION,parentId:BT_MENU,title:"Choose a section to watch",contexts,documentUrlPatterns:pattern});
  await create({id:BT_PAGE,parentId:BT_MENU,title:"Watch public page content",contexts,documentUrlPatterns:pattern});
  await create({id:BT_BOTTLE,parentId:BT_MENU,title:"Add retailer bottle",contexts,documentUrlPatterns:["https://www.totalwine.com/*","https://totalwine.com/*","https://specsonline.com/*","https://www.specsonline.com/*"]});
}
if(chrome.contextMenus?.onClicked)chrome.contextMenus.onClicked.addListener(async(info,tab)=>{
  try{
    if(info.frameId)throw Error("Choose the main webpage, not an embedded frame.");
    const url=tab?.url||info.pageUrl;
    if(info.menuItemId===BT_SECTION||info.menuItemId===BT_PAGE)await launchPicker(tab?.id,url,info.menuItemId===BT_PAGE?"page":"section");
    else if(info.menuItemId===BT_BOTTLE){
      await handle({type:"add",url,title:tab?.title});
      await launchNotice(tab?.id,"BourbonTracker: retailer bottle saved. Open the extension to scan.");
    }
  }catch(error){
    const message=String(error.message||error);
    await transact(s=>{s.notice=message;});
    try{await launchNotice(tab?.id,"BourbonTracker: "+message);}catch{}
  }
});
async function launchNotice(tabId,message){
  if(!Number.isInteger(tabId))return;
  await chrome.scripting.executeScript({target:{tabId},func:value=>{
    const toast=document.createElement("div");toast.textContent=value;Object.assign(toast.style,{position:"fixed",top:"12px",right:"12px",zIndex:"2147483647",maxWidth:"min(420px,90vw)",background:"#20282e",color:"#fff",border:"1px solid #efb66d",padding:"12px 18px",borderRadius:"9px",font:"bold 14px system-ui",pointerEvents:"none"});document.documentElement.append(toast);setTimeout(()=>toast.remove(),6000);
  },args:[message]});
}
async function handle(m,sender){
  if(m.type==="launchPicker")return await launchPicker(m.tabId,m.url,m.mode||"section");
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
    const mode=m.mode==="page"?"page":"section",selector=String(m.selector||""),baseline=String(m.baseline||"").replace(/\s+/g," ").trim();
    if(!selector||selector.length>1500||!baseline||baseline.length>(mode==="page"?20000:3500)||mode==="page"&&selector!=="__bt_public_page__")throw Error("Choose a smaller public text section.");
    const rule=normalizeRule(m.ruleMode,m.matchText);
    const name=String(m.name||"").trim().slice(0,120)||titleFor(m.title,u.href,"section");
    await transact(s=>{
      const existing=s.watchlist.find(x=>x.kind==="section"&&x.url===u.href&&x.selector===selector);
      if(!existing&&s.watchlist.length>=100)throw Error("Watchlist is limited to 100 pages.");
      const id=existing?.id||crypto.randomUUID(),entry={id,url:u.href,kind:"section",title:name,selector,baseline,mode,...rule};
      if(existing)Object.assign(existing,entry);else s.watchlist.push(entry);
      s.results[id]={kind:"section",url:u.href,bottle:name,state:"unchanged",capturedAt:new Date().toISOString(),raw:baseline,mode};
      s.notice="Monitor saved. Scan now or enable monitoring.";
    });
    // A new host requires user permission, so pause existing scheduled scans until re-enabled.
    const s=await getState();
    if(s.enabled&&!(await chrome.permissions.contains({origins:sitePermissions(s.watchlist)})))await stopAll("New website added. Enable monitoring to grant its permission.");
    else await scheduleNextCycle();
  }else if(m.type==="rule"){
    await transact(s=>{
      const item=s.watchlist.find(x=>x.id===m.id&&x.kind==="section");if(!item)throw Error("Page section not found.");
      Object.assign(item,normalizeRule(m.ruleMode,m.matchText));
      s.notice=item.ruleMode==="change"?"Change-only rule saved.":"Text alert rule saved.";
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
  try{await registerMenus();}catch(e){console.warn("Could not register context menu",e);}
  await transact(s=>{if(s.run||s.active){s.run=null;s.active=null;s.notice="Previous scan interrupted when Chrome closed.";}});await chrome.alarms.clear(NEXT);await scheduleNextCycle();
});
chrome.runtime.onInstalled.addListener(async()=>{
  try{await registerMenus();}catch(e){console.warn("Could not register context menu",e);}
  await transact(s=>{s.run=null;s.active=null;s.enabled=false;s.notice="Ready. Add bottles or page sections, then enable monitoring.";});
  await chrome.alarms.clear(NEXT);await chrome.alarms.clear(CYCLE);
});
