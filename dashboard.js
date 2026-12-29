"use strict";
const $=id=>document.getElementById(id), KEY="bourbonTrackerV2";
let state,dirty=false,busy=false;
const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n;};
async function request(m){const r=await chrome.runtime.sendMessage(m);if(!r?.ok)throw Error(r?.error||"Tracker did not respond.");return r.value;}
function note(t,cls=""){ $("status").textContent=t;$("status").className=cls;}
function makeButton(text,fn,disabled=false,secondary=false){const b=el("button",text,secondary?"secondary":"");b.disabled=disabled;b.addEventListener("click",fn);return b;}
const stamp=t=>t?new Date(t).toLocaleString():"Not checked";
function candidateCard(c){
 const box=el("div",undefined,"candidate"),a=el("a",c.title);a.href=c.url;a.target="_blank";a.rel="noopener noreferrer";box.append(a);
 const r=c.inventory;
 if(!r){box.append(el("p","Matching listing — stock not yet verified"));return box;}
 const label=r.state==="available"?"Verified stock on retailer page":r.state==="no-match"?"No stock match":r.state==="blocked"?"Access blocked":"Needs verification";
 box.append(el("p",label,r.state==="available"?"good":r.state==="blocked"||r.state==="unverified"?"warn":""));
 if(r.pickup)box.append(el("p","Selected store: "+(r.pickup.store||"Unidentified")+" · "+r.pickup.status));
 if(r.stockStatus)box.append(el("p","Stock label: "+r.stockStatus));
 if(r.onlineCart)box.append(el("p","Cart button on checked page: "+r.onlineCart+" · not an inventory signal"));
 for(const row of r.known||[])box.append(el("p",row.name+" · "+row.status+(row.distance!=null?" · "+row.distance+" mi":" · selected store"),"good"));
 if(r.store&&!r.known?.length)box.append(el("p",r.store+" · "+r.currentStoreStatus));
 if(r.error)box.append(el("p",r.error,"warn"));
 box.append(el("p",stamp(r.capturedAt)));return box;
}
function render(s){
 state=s;const running=!!(s.run||s.active);
 if(!dirty)$("master").value=(s.master||[]).join("\n");
 $("count").textContent="("+s.master.length+")";
 $("save").disabled=running||busy;
 $("runAll").disabled=running||busy||!s.profiles.length||!s.master.length;
 $("pause").disabled=!running&&!s.enabled;
 note((s.enabled?"Recurring checks enabled · ":"")+s.notice+(s.run?" · "+(s.run.index+1)+"/"+s.run.queue.length+" queued pages":""));
 const sites=s.profiles.map(p=>{const c=el("div",undefined,"site");c.append(el("strong",p.name),el("p",p.origin+" · search: "+p.example));const actions=el("div",undefined,"actions");actions.append(makeButton("Run my list here",()=>run([p],p.id),running||busy||!s.master.length),makeButton("Remove",()=>act(()=>request({type:"removeProfile",id:p.id})),running||busy,true));c.append(actions);return c;});
 $("sites").replaceChildren(...(sites.length?sites:[el("p","No websites saved yet.","hint")]));
 const only=$("available").checked,rows=Object.values(s.searchResults||{}).sort((a,b)=>String(b.capturedAt).localeCompare(String(a.capturedAt)));
 const results=rows.flatMap(r=>{const cs=(r.candidates||[]).filter(c=>!only||c.inventory?.state==="available");if(only&&!cs.length)return [];
 const group=el("div",undefined,"result");group.append(el("strong",r.query+" · "+r.siteName),el("p",stamp(r.capturedAt)+" · "+(r.state==="matches"?r.total+" matching visible listing(s)":r.state==="no-match"?"No matching visible results":r.state==="blocked"?"Access blocked":"Search not verified"),"status"));
 if(r.warning||r.error)group.append(el("p",r.warning||r.error,"warn"));group.append(...cs.map(candidateCard));return [group];});
 $("results").replaceChildren(...(results.length?results:[el("p",only?"No verified stock results yet.":"No searches completed yet.","hint")]));
}
async function refresh(){try{render(await request({type:"state"}));}catch(e){note(e.message,"warn");}}
async function act(fn){if(busy)return;busy=true;let error;try{await fn();}catch(e){error=e.message;}finally{busy=false;await refresh();if(error)note(error,"warn");}}
function run(profiles,id){if(dirty){note("Save your edited bottle list first.","warn");return;}const grant=chrome.permissions.request({origins:sitePermissions(profiles)});act(async()=>{if(!await grant)throw Error("Website permission was not granted.");await request({type:"runList",siteId:id});});}
$("master").addEventListener("input",()=>{dirty=true;});
$("save").addEventListener("click",()=>act(async()=>{await request({type:"master",list:$("master").value});dirty=false;}));
$("runAll").addEventListener("click",()=>run(state.profiles));
$("pause").addEventListener("click",async()=>{try{await request({type:"pause"});await refresh();}catch(e){note(e.message,"warn");}});
$("available").addEventListener("change",()=>{if(state)render(state);});
chrome.storage.onChanged.addListener((changes,area)=>{if(area==="local"&&changes[KEY]?.newValue)refresh();});
refresh();
