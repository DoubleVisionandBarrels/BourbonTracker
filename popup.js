"use strict";
const $=id=>document.getElementById(id),KEY="bourbonTrackerV2";
let current=null,localBusy=false,settingsDirty=false,currentTab=null;
const ruleDrafts=new Map();
function status(message,kind=""){$("status").textContent=message;$("status").className=kind;}
async function request(message){const r=await chrome.runtime.sendMessage(message);if(!r?.ok)throw Error(r?.error||"No response from tracker.");return r.value;}
function el(tag,className,text){const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node;}
function resultCard(item,r,canRemove){
  const card=el("article","store"),kind=item.kind||r?.kind||"totalwine";
  const head=el("div","storehead"),link=el("a",null,r?.bottle||item.title||"Saved page");
  link.href=item.url;link.target="_blank";link.rel="noopener noreferrer";head.append(link);
  if(canRemove){const del=el("button","remove","Remove");del.addEventListener("click",()=>perform(()=>request({type:"remove",id:item.id})));head.append(del);}
  card.append(head,el("span","kind",kind==="specs"?"Spec’s · selected store":kind==="totalwine"?"Total Wine · nearby":new URL(item.url).hostname+" · "+(item.mode==="page"?"public page":"selected section")));
  if(kind==="section"&&canRemove){
    const form=el("form","rule"),body=el("div","rule-body"),mode=el("select"),label=el("label",null,"Alert when"),input=el("input");
    for(const [value,name] of [["change","Text changes"],["contains","Text contains"],["notContains","Text does not contain"],["equals","Text equals"]]){const option=el("option",null,name);option.value=value;mode.append(option);}
    const saved=ruleDrafts.get(item.id)||{ruleMode:item.ruleMode||(item.matchText?"contains":"change"),matchText:item.matchText||""};
    mode.value=saved.ruleMode;input.value=saved.matchText;input.placeholder="Alert phrase";input.maxLength=120;
    const update=()=>{input.hidden=mode.value==="change";ruleDrafts.set(item.id,{ruleMode:mode.value,matchText:input.value});};
    mode.addEventListener("change",update);input.addEventListener("input",update);input.hidden=mode.value==="change";
    label.append(mode);body.append(label,input);
    const save=el("button","secondary","Save");save.type="submit";form.append(body,save);
    form.addEventListener("submit",e=>{e.preventDefault();perform(async()=>{await request({type:"rule",id:item.id,ruleMode:mode.value,matchText:input.value});ruleDrafts.delete(item.id);});});
    card.append(form);
  }
  if(!r){card.append(el("p","reading","Not checked yet"));return card;}
  const labels={available:kind==="specs"?"Available at selected pickup store":(r.known?.length||0)+" nearby stock match"+(r.known?.length===1?"":"es"),"no-match":kind==="specs"?"Out of stock at selected store":kind==="section"?"Alert condition not met":"No stock match in selected radius",unverified:"Needs verification",blocked:"Access blocked",changed:"Selected text changed",unchanged:"No text change",matched:"Alert condition met"};
  card.append(el("div","statusline "+(["available","changed","matched"].includes(r.state)?"good":["unverified","blocked"].includes(r.state)?"bad":""),labels[r.state]||"Unknown status"));
  card.append(el("p","reading",new Date(r.capturedAt).toLocaleString()+(r.radius?" · "+r.radius+" mi":"")+(r.automaticallyOpened?" · opened automatically":"")));
  if(r.error)card.append(el("p","reading",r.error));
  if(kind==="totalwine"&&r.pickup){card.append(el("p","reading","Selected store: "+(r.pickup.store||"Unidentified")+" · "+r.pickup.status),el("p","reading","Cart button on checked page: "+(r.onlineCart||"Not shown")+" (separate from stock)"));}
  if(kind==="specs"&&r.store)card.append(el("p","reading",r.store+" · "+r.currentStoreStatus));
  if(kind!=="specs")for(const store of r.known||[]){const line=el("div","row");line.append(el("span",null,store.name+" · "+store.status),el("span","dist",store.distance!=null?store.distance+" mi":"Selected store"));card.append(line);}
  if(r.raw){const details=el("details");details.append(el("summary",null,kind==="section"?"View monitored text":"View inventory text"),el("pre",null,r.raw));card.append(details);}
  return card;
}
function render(s){
  current=hydrate(s);
  s=current;
  if(!settingsDirty){$("radius").value=s.radius;$("interval").value=s.interval;}
  const running=!!(s.run||s.active), monitor=s.enabled;
  $("capture").disabled=running||localBusy;$("scan").disabled=running||localBusy||!s.watchlist.length;
  $("enable").hidden=monitor;$("enable").disabled=running||localBusy||(!s.watchlist.length&&!(s.profiles?.length&&s.master?.length));
  const profiles=s.profiles||[],profile=profiles.find(p=>sameSite(p.origin,currentTab?.url));
  $("runCurrent").disabled=running||localBusy;
  $("runAll").disabled=running||localBusy||!profiles.length||!s.master?.length;
  $("siteSummary").textContent=(s.master?.length||0)+" bottle names · "+profiles.length+" saved website"+(profiles.length===1?"":"s")+(profile?" · "+profile.name+" ready":" · Current website not set up");
  $("saveSite").disabled=running||localBusy;
  $("pause").hidden=!monitor&&!running;
  $("count").textContent=s.watchlist.length+" item"+(s.watchlist.length===1?"":"s");
  status((monitor?"Monitoring enabled · ":"")+s.notice,(s.notice||"").match(/blocked|denied|unverified|failed|missing|error/i)?"warn":monitor?"ok":"");
  const available=s.watchlist.filter(x=>["available","changed","matched"].includes(s.results[x.id]?.state)).length;
  $("summary").textContent=s.watchlist.length?(available+" latest stock or text alert"+(available===1?"":"s")+"."):"Add retailer bottle links or select a public page section. Only saved pages are monitored.";
  $("watchlist").replaceChildren(...s.watchlist.map(x=>resultCard(x,s.results[x.id],true)));
  const active=s.lastActive&&s.results[s.lastActive];
  $("activeResult").hidden=!active||s.watchlist.some(x=>x.id===s.lastActive);
  if(active)$("activeCard").replaceChildren(resultCard({url:active.url,title:active.bottle,kind:active.kind},active,false));
}
async function refresh(){try{render(await request({type:"state"}));}catch(e){status(e.message,"warn");}}
async function settings(){const radius=Number($("radius").value),interval=Number($("interval").value);if(!Number.isFinite(radius)||radius<1||radius>60)throw Error("Choose a radius between 1 and 60 miles.");await request({type:"settings",radius,interval});settingsDirty=false;}
async function perform(action){
  if(localBusy)return;
  localBusy=true;if(current)render(current);
  let error;try{await action();await refresh();}catch(e){error=e.message;await refresh();}
  finally{localBusy=false;if(current)render(current);if(error)status(error,"warn");}
}
async function activeTab(){const [tab]=await chrome.tabs.query({active:true,currentWindow:true});if(!tab?.id||!tab.url)throw Error("Open the website first.");return tab;}
$("capture").addEventListener("click",()=>perform(async()=>{const tab=await activeTab();await settings();await request({type:"active",url:tab.url,title:tab.title,tabId:tab.id});}));
$("addCurrent").addEventListener("click",()=>perform(async()=>{const tab=await activeTab();await request({type:"add",url:tab.url,title:tab.title});}));
$("addForm").addEventListener("submit",e=>{e.preventDefault();perform(async()=>{await request({type:"add",url:$("url").value.trim()});$("url").value="";});});
async function openPicker(mode){
  try{
    const tab=await activeTab();if(!secureUrl(tab.url))throw Error("Open a public HTTPS webpage without login tokens in the URL.");
    status("Opening the on-page monitor…");
    await request({type:"launchPicker",tabId:tab.id,url:tab.url,mode});window.close();
  }catch(e){status(e.message,"warn");}
}
$("pick").addEventListener("click",()=>openPicker("section"));
$("pickPage").addEventListener("click",()=>openPicker("page"));
function start(kind){
  const origins=sitePermissions([...(current?.watchlist||[]),...(kind==="enable"?(current?.profiles||[]):[])]);
  if(!origins.length){status("Add a saved page first.","warn");return;}
  // Exact saved-site origins only, requested directly during this user gesture.
  const permission=chrome.permissions.request({origins});
  perform(async()=>{if(!(await permission))throw Error("Website permission was not granted. No background checks will run.");await settings();await request({type:kind});});
}
function runList(here){
  const profiles=current?.profiles||[],profile=here?profiles.find(p=>sameSite(p.origin,currentTab?.url)):null;
  if(here&&!profile){$("siteSetup").open=true;status("Save a normal search for this website first.","warn");return;}
  const selected=here?[profile]:profiles;
  if(!selected.length){status("Save a retailer website first.","warn");return;}
  const permission=chrome.permissions.request({origins:sitePermissions(selected)});
  perform(async()=>{if(!await permission)throw Error("Website permission was not granted.");await settings();await request({type:"runList",siteId:profile?.id});});
}
$("runCurrent").addEventListener("click",()=>runList(true));
$("runAll").addEventListener("click",()=>runList(false));
$("saveSite").addEventListener("click",()=>perform(async()=>{const tab=await activeTab();await request({type:"profile",url:tab.url,example:$("searchExample").value,name:$("siteName").value});$("siteSetup").open=false;$("searchExample").value="";$("siteName").value="";}));
$("openDashboard").addEventListener("click",()=>chrome.tabs.create({url:chrome.runtime.getURL("dashboard.html")}));
$("scan").addEventListener("click",()=>start("scan"));$("enable").addEventListener("click",()=>start("enable"));
$("pause").addEventListener("click",async()=>{try{await request({type:"pause"});await refresh();}catch(e){status(e.message,"warn");}});
for(const id of ["radius","interval"])$(id).addEventListener("input",()=>{settingsDirty=true;});
$("copy").addEventListener("click",async()=>{try{const s=await request({type:"state"});await navigator.clipboard.writeText(JSON.stringify({watchlist:s.watchlist,results:s.results,master:s.master,profiles:s.profiles,searchResults:s.searchResults,radius:s.radius,exportedAt:new Date().toISOString()},null,2));status("Reports copied.","ok");}catch(e){status("Could not copy reports: "+e.message,"warn");}});
chrome.storage.onChanged.addListener((changes,area)=>{if(area==="local"&&changes[KEY]?.newValue)render(changes[KEY].newValue);});
refresh();
activeTab().then(tab=>{currentTab=tab;if(current)render(current);}).catch(()=>{});
