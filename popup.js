"use strict";
const $=id=>document.getElementById(id);
const HOSTS=["https://www.totalwine.com/*","https://totalwine.com/*"];
const KEY="bourbonTrackerV2";
let current=null,localBusy=false,settingsDirty=false;
function status(message,kind=""){$("status").textContent=message;$("status").className=kind;}
async function request(message){const r=await chrome.runtime.sendMessage(message);if(!r?.ok)throw Error(r?.error||"No response from tracker.");return r.value;}
function el(tag,className,text){const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node;}
function resultCard(item,r,canRemove){
  const card=el("article","store");
  const head=el("div","storehead"),link=el("a",null,r?.bottle||item.title||"Bottle");
  link.href=item.url;link.target="_blank";link.rel="noopener noreferrer";head.append(link);
  if(canRemove){const del=el("button","remove","Remove");del.addEventListener("click",()=>perform(()=>request({type:"remove",url:item.url})));head.append(del);}
  card.append(head);
  if(!r){card.append(el("p","reading","Not checked yet"));return card;}
  const stateLabels={available:(r.known?.length||0)+" nearby stock match"+(r.known?.length===1?"":"es"),"no-match":"No stock match in selected radius",unverified:"Needs verification",blocked:"Access blocked"};
  card.append(el("div","statusline "+(r.state==="available"?"good":r.state==="unverified"||r.state==="blocked"?"bad":""),stateLabels[r.state]||"Unknown status"));
  card.append(el("p","reading",new Date(r.capturedAt).toLocaleString()+(r.radius?" · "+r.radius+" mi":"")+(r.automaticallyOpened?" · opened automatically":"")));
  if(r.error)card.append(el("p","reading",r.error));
  for(const store of r.known||[]){const line=el("div","row");line.append(el("span",null,store.name+" · "+store.status),el("span","dist",store.distance+" mi"));card.append(line);}
  if(r.raw){const details=el("details");details.append(el("summary",null,"View inventory text"),el("pre",null,r.raw));card.append(details);}
  return card;
}
function render(s){
  current=s;
  if(!settingsDirty){$("radius").value=s.radius;$("interval").value=s.interval;}
  const running=!!(s.run||s.active), monitor=s.enabled;
  $("capture").disabled=running||localBusy;$("scan").disabled=running||localBusy||!s.watchlist.length;
  $("enable").hidden=monitor;$("enable").disabled=running||localBusy||!s.watchlist.length;
  $("pause").hidden=!monitor&&!running;
  $("count").textContent=s.watchlist.length+" bottle"+(s.watchlist.length===1?"":"s");
  status((monitor?"Monitoring enabled · ":"")+s.notice,(s.notice||"").match(/blocked|denied|unverified|failed|missing|error/i)?"warn":monitor?"ok":"");
  const available=s.watchlist.filter(x=>s.results[x.url]?.state==="available").length;
  $("summary").textContent=s.watchlist.length?(available+" bottle"+(available===1?"":"s")+" with nearby stock in latest saved checks."):"Add one or more Total Wine product pages. Only saved bottles are scanned.";
  $("watchlist").replaceChildren(...s.watchlist.map(x=>resultCard(x,s.results[x.url],true)));
  const active=s.lastActive&&s.results[s.lastActive];
  $("activeResult").hidden=!active||s.watchlist.some(x=>x.url===s.lastActive);
  if(active)$("activeCard").replaceChildren(resultCard({url:active.url,title:active.bottle},active,false));
}
async function refresh(){try{render(await request({type:"state"}));}catch(e){status(e.message,"warn");}}
async function settings(){const radius=Number($("radius").value),interval=Number($("interval").value);if(!Number.isFinite(radius)||radius<1||radius>60)throw Error("Choose a radius between 1 and 60 miles.");await request({type:"settings",radius,interval});settingsDirty=false;}
async function perform(action){
  if(localBusy)return;
  localBusy=true;
  if(current)render(current);
  try{await action();await refresh();}catch(e){await refresh();status(e.message,"warn");}
  finally{localBusy=false;if(current){$("capture").disabled=!!(current.run||current.active);$("scan").disabled=!!(current.run||current.active)||!current.watchlist.length;$("enable").disabled=!!(current.run||current.active)||!current.watchlist.length;}}
}
async function activeTab(){const [tab]=await chrome.tabs.query({active:true,currentWindow:true});if(!tab?.id||!tab.url)throw Error("Open a Total Wine product page first.");return tab;}
$("capture").addEventListener("click",()=>perform(async()=>{const tab=await activeTab();await settings();await request({type:"active",url:tab.url,title:tab.title,tabId:tab.id});}));
$("addCurrent").addEventListener("click",()=>perform(async()=>{const tab=await activeTab();await request({type:"add",url:tab.url,title:tab.title});}));
$("addForm").addEventListener("submit",e=>{e.preventDefault();perform(async()=>{await request({type:"add",url:$("url").value.trim()});$("url").value="";});});
function start(kind){
  // The permission request is directly inside the user's click event, before any awaited work.
  const permission=chrome.permissions.request({origins:HOSTS});
  perform(async()=>{if(!(await permission))throw Error("Total Wine permission was not granted. No background checks will run.");await settings();await request({type:kind});});
}
$("scan").addEventListener("click",()=>start("scan"));$("enable").addEventListener("click",()=>start("enable"));
$("pause").addEventListener("click",async()=>{try{await request({type:"pause"});await refresh();}catch(e){status(e.message,"warn");}});
for(const id of ["radius","interval"])$(id).addEventListener("input",()=>{settingsDirty=true;});
$("copy").addEventListener("click",async()=>{try{const s=await request({type:"state"});await navigator.clipboard.writeText(JSON.stringify({watchlist:s.watchlist,results:s.results,radius:s.radius,exportedAt:new Date().toISOString()},null,2));status("Reports copied.","ok");}catch(e){status("Could not copy reports: "+e.message,"warn");}});
chrome.storage.onChanged.addListener((changes,area)=>{if(area==="local"&&changes[KEY]?.newValue)render(changes[KEY].newValue);});
refresh();
