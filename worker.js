"use strict";
importScripts("parser.js","scanner.js","sites.js","rules.js","catalog.js");

const KEY="bourbonTrackerV2", NEXT="bt-next", CYCLE="bt-cycle";
const defaults=()=>({watchlist:[],results:{},profiles:[],searchResults:{},radius:50,interval:30,enabled:false,run:null,active:null,notice:"Ready",updatedAt:null});
let serial=Promise.resolve(), busy=false;
function transact(fn){
  const result=serial.then(async()=>{
    const current=hydrate({...defaults(),...(await chrome.storage.local.get(KEY))[KEY]});current.master=initialMaster(current);
    const value=await fn(current);
    await chrome.storage.local.set({[KEY]:current});
    return value;
  });
  serial=result.catch(()=>{});
  return result;
}
async function getState(){const s=hydrate({...defaults(),...(await chrome.storage.local.get(KEY))[KEY]});s.master=initialMaster(s);return s;}
function dataResult(raw,radius,item){
  const capturedAt=raw?.capturedAt||new Date().toISOString();
  const common={url:item.url,kind:item.kind,bottle:item.title,capturedAt};
  if(!raw||raw.error)return {...common,state:raw?.blocked?"blocked":"unverified",error:raw?.error||"No response from the website."};
  if(item.kind==="search"){
    const chosen=chooseCandidates(item.query,raw.links,item.profile);
    return {...common,state:chosen.candidates.length?"matches":raw.explicitEmpty?"no-match":"unverified",candidates:chosen.candidates,total:chosen.total,warning:chosen.total>8?"Showing the first eight matching visible products; other results may exist.":raw.warning,query:item.query,siteId:item.siteId,siteName:item.profile.name};
  }
  if(item.discovery&&raw.bottle&&!matchBottle(item.query,raw.bottle))return {...common,state:"unverified",error:"Product heading does not match the master list term."};
  if(item.kind==="generic"){
    const positive=["In stock","Low stock"].includes(raw.status);
    return {...common,bottle:raw.bottle||item.title,state:positive?"available":raw.status==="Out of stock"?"no-match":"unverified",stockStatus:raw.status,onlineCart:raw.onlineCart,raw:raw.raw,
      known:[],error:raw.status==="Unverified"?"The page has no unambiguous stock label. Cart state is shown separately.":undefined};
  }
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
  const data=parseInventory(raw.text,radius),pickup=raw.pickup||null;
  const nearby=data.known;
  const selectedPositive=pickup&&["In stock","Low stock"].includes(pickup.status);
  const known=[...nearby];
  if(selectedPositive&&!known.some(row=>pickup.store&&row.name.toLowerCase()===pickup.store.toLowerCase()))known.unshift({name:pickup.store||"Selected Total Wine location",status:pickup.status,distance:null,selectedStore:true});
  const incomplete=Boolean(raw.nearbyError)||data.missing>0||(data.declaredRadius!==null&&data.declaredRadius<radius)||(!data.zero&&(!data.stores.length||data.stores.some(r=>r.distance===null||r.status==="Unverified")));
  return {...data,...common,known,pickup,onlineCart:pickup?.onlineCart,nearbyError:raw.nearbyError,bottle:data.bottle||raw.bottle||item.title,automaticallyOpened:!!raw.automaticallyOpened,state:known.length?"available":incomplete?"unverified":data.zero||data.stores.length?"no-match":"unverified",
    error:incomplete?"Nearby-store coverage is incomplete. Selected-store and cart status are separate.":undefined};
}
async function execute(tabId,radius,item){
  try{
    const func=item.kind==="section"?scanSectionPage:item.kind==="search"?scanSearchPage:item.kind==="generic"?scanGenericProductPage:item.kind==="specs"?scanSpecsPage:scanNearbyPage;
    const [response]=await chrome.scripting.executeScript({target:{tabId},func,...(item.kind==="section"?{args:[item.selector,item.mode||"section"]}:item.kind==="search"?{args:[item.query]}:{})});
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
  const found=s.watchlist.reduce((n,item)=>n+(alertState(s.results[item.id])?1:0),0)+Object.values(s.searchResults||{}).reduce((n,r)=>n+(r.candidates||[]).filter(c=>c.inventory?.state==="available").length,0);
  await chrome.action.setBadgeBackgroundColor({color:"#19845d"});
  await chrome.action.setBadgeText({text:found?String(found):""});
}
async function notifyResult(result){
  if(!alertState(result))return;
  let message;
  if(result.kind==="section"){
    message=(result.state==="matched"?"Alert condition met: ":"Selected text changed: ")+String(result.raw||"").slice(0,160);
  }else if(result.kind==="generic"){
    message="Explicit website stock: "+result.stockStatus+" · cart "+(result.onlineCart||"unverified");
  }else{
    const first=result.known[0], more=result.known.length-1;
    message=first.name+(first.distance!==null?" · "+first.distance+" mi":" · selected pickup store")+" · "+first.status+(result.onlineCart==="Disabled"?" · cart disabled on checked page":"")+(more?(" + "+more+" other store"+(more===1?"":"s")):"");
  }
  try{await chrome.notifications.create({type:"basic",iconUrl:"icon.png",title:result.bottle,message});}
  catch(e){console.warn("Desktop notification unavailable",e);}
}
async function scheduleNextCycle(){
  await chrome.alarms.clear(CYCLE);
  const s=await getState();
  if(s.enabled&&(s.watchlist.length||s.profiles.length&&s.master.length)&&!s.run)await chrome.alarms.create(CYCLE,{delayInMinutes:s.interval});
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
      const job=s.run.queue[s.run.index], item=typeof job==="string"?s.watchlist.find(x=>x.id===job):job; const id=item?.id,url=item?.url;
      s.notice="Checking "+(item?.title||"removed item")+" ("+(s.run.index+1)+"/"+s.run.queue.length+")…";
      return {token:s.run.token,id,url,item,radius:s.run.radius};
    });
    if(!item){await scheduleNextCycle();return;}
    token=item.token;
    if(!item.item){await advance(token);return;}
    if(!(await chrome.permissions.contains({origins:sitePermissions(item.item.kind==="search"?[item.item.profile]:[item.item])}))){await stopAll("Website permission is missing. Grant it before scanning.");return;}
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
      const saved=s.watchlist.find(x=>x.id===item.id); if(saved)s.results[item.id]=result;s.updatedAt=Date.now();s.run.tabId=null;
      if(saved?.kind==="section"&&result.raw&&["changed","unchanged","matched","no-match"].includes(result.state))saved.baseline=result.raw;
      if(item.item.kind==="search"){
        const key=item.item.id;
        s.searchResults[key]={...result,siteId:item.item.siteId,siteName:item.item.profile.name,query:item.item.query,candidates:result.candidates||[]};
        const follow=(result.candidates||[]).map((c,index)=>({...c,id:key+"::"+index,discovery:true,searchId:key,siteId:item.item.siteId,query:item.item.query}));
        // Verify visible matching product links one by one before the next search.
        if(follow.length)s.run.queue.splice(s.run.index+1,0,...follow);
      }else if(item.item.discovery){
        const parent=s.searchResults[item.item.searchId],candidate=parent?.candidates?.find(x=>x.url===item.item.url);
        if(candidate)candidate.inventory=result;
      }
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
function makeQueue(s,scope,siteId){
  const direct=(scope==="watchlist"||scope==="monitor")?s.watchlist.map(x=>x.id):[];
  if(scope==="watchlist")return direct;
  const profiles=scope==="site"?s.profiles.filter(x=>x.id===siteId):s.profiles;
  for(const profile of profiles)for(const query of s.master){
    const id="search:"+profile.id+"::"+query.toLowerCase();
    direct.push({id,kind:"search",url:queryUrl(profile,query),title:query+" — "+profile.name,query,siteId:profile.id,profile});
  }
  return direct;
}
function permissionsFor(s,scope,siteId){
  const direct=(scope==="watchlist"||scope==="monitor")?s.watchlist:[];
  const profiles=scope==="watchlist"?[]:scope==="site"?s.profiles.filter(x=>x.id===siteId):s.profiles;
  return sitePermissions([...direct,...profiles]);
}
async function startRun(enable=false,scope="monitor",siteId=null){
  const saved=await getState(),queue=makeQueue(saved,scope,siteId);
  if(!queue.length)throw Error("Add a bottle, or save a website search and master bottle list first.");
  const allowed=await chrome.permissions.contains({origins:permissionsFor(saved,scope,siteId)});
  if(!allowed)throw Error("Grant browser permission for the saved websites.");
  const shouldStart=await transact(s=>{
    if(s.run||s.active||busy)return false;
    if(enable)s.enabled=true;
    s.run={token:crypto.randomUUID(),queue,index:0,tabId:null,radius:s.radius};
    s.notice="Starting "+queue.length+" checks…";return true;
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
  if(m.type==="master"){
    const master=cleanMaster(m.list);if(!master.length)throw Error("Enter at least one bottle name.");
    await transact(s=>{s.master=master;s.notice="Master bottle list saved.";});
  }else if(m.type==="profile"){
    const profile=buildProfile(m.url,m.example,m.name);
    await transact(s=>{const existing=s.profiles.find(x=>x.id===profile.id);if(existing)Object.assign(existing,profile);else{if(s.profiles.length>=20)throw Error("Limit: 20 saved retailer searches.");s.profiles.push(profile);}s.notice="Website search saved.";});
    const s=await getState();if(s.enabled&&!(await chrome.permissions.contains({origins:sitePermissions(s.profiles)})))await stopAll("New website added. Re-enable monitoring after approving site permission.");
  }else if(m.type==="removeProfile"){
    await transact(s=>{s.profiles=s.profiles.filter(x=>x.id!==m.id);for(const [key,r] of Object.entries(s.searchResults))if(r.siteId===m.id)delete s.searchResults[key];s.notice="Website removed.";});
  }else if(m.type==="add"){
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
  else if(m.type==="scan")await startRun(false,"watchlist");
  else if(m.type==="runList")await startRun(false,m.siteId?"site":"all",m.siteId||null);
  else if(m.type==="enable")await startRun(true,"monitor");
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
