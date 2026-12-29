"use strict";
const $=id=>document.getElementById(id);
let lastReport=null;
function status(message,kind=""){ $("status").textContent=message;$("status").className=kind; }
function readVisibleInventoryWindow(){
  const allowed=/^(?:www\.)?totalwine\.com$/i.test(location.hostname);
  if(!allowed)return {error:"Open a Total Wine product page first."};
  const shown=el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return r.width>0&&r.height>0&&s.visibility!=="hidden"&&s.display!=="none"&&s.opacity!=="0";};
  const visibleText=el=>(el.innerText||"").trim();
  const marker=/\bstores?\s+found\s+within\s+\d+(?:\.\d+)?\s+miles?|\bis available in these nearby stores\b|\bno (?:nearby )?stores (?:found|have (?:this|the) (?:item|product))\b/i;
  const action=/\bchange\s+store\b|\bno (?:nearby )?stores\b|\b0\s+stores?\s+found\b/i;
  const deny=/\b403\s*(?:forbidden)?\b|\baccess denied\b|\bsite unavailable\b|\bverify (?:you are|you're) (?:a )?human\b/i;
  if(deny.test(document.title)||deny.test((document.body?.innerText||"").slice(0,900)))return {error:"The retailer page is unavailable or requires verification. No inventory was read."};
  const dialogs=[...document.querySelectorAll("dialog,[role=dialog],[aria-modal=true]")].filter(shown);
  let modal=dialogs.filter(el=>marker.test(visibleText(el))&&action.test(visibleText(el))).sort((a,b)=>visibleText(a).length-visibleText(b).length)[0];
  if(!modal){
    const source=[...document.querySelectorAll("h1,h2,h3,h4,p,span,div")].filter(el=>shown(el)&&el.childElementCount<3&&marker.test(visibleText(el))&&visibleText(el).length<600);
    const possible=[];
    for(const el of source){
      let node=el;
      for(let depth=0;node&&depth<12;depth++,node=node.parentElement){
        if(node===document.body||node===document.documentElement)break;
        const t=visibleText(node);
        if(t.length<=8000&&marker.test(t)&&action.test(t)){
          possible.push(node);break;
        }
      }
    }
    modal=possible.sort((a,b)=>visibleText(a).length-visibleText(b).length)[0];
  }
  if(!modal)return {error:"No nearby-store inventory window was recognized. Open Check nearby stores and try again."};
  const text=visibleText(modal);
  if(text.length>8000)return {error:"The inventory window was larger than expected. No page-wide data was collected."};
  // If a semantic dialog was not found, the detected container can omit the heading.
  const heading=document.querySelector("h1");
  return {text,bottle:heading&&shown(heading)?visibleText(heading):null,url:location.origin+location.pathname,capturedAt:new Date().toISOString()};
}
function storeCard(row){
  const div=document.createElement("article");div.className="store";
  const title=document.createElement("strong");title.textContent=row.name;div.append(title);
  const detail=document.createElement("p");detail.textContent=[row.distance===null?"Distance not verified":row.distance+" miles",row.address].filter(Boolean).join("\n");div.append(detail);
  const tag=document.createElement("div");tag.className="stock "+(row.status==="Unverified"?"unknown":row.status==="Out of stock"?"out":"");tag.textContent=row.status;div.append(tag);
  return div;
}
$("capture").addEventListener("click",async()=>{
  const radius=Number($("radius").value);
  if(!Number.isFinite(radius)||radius<1||radius>60){status("Choose a distance from 1 to 60 miles.","warn");return;}
  $("capture").disabled=true;$("results").hidden=true;lastReport=null;status("Reading the open inventory window…");
  try{
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
    if(!tab?.id)throw Error("No active browser tab.");
    const [{result}={}]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:readVisibleInventoryWindow});
    if(!result||result.error){status(result?.error||"No inventory response from the page.","warn");return;}
    const data=parseInventory(result.text,radius);
    lastReport={version:"0.1.0",source:"Visible Total Wine nearby-store window",capturedAt:result.capturedAt,url:result.url,bottle:data.bottle||result.bottle||"Bottle name not identified",...data};
    // Preserve title from the product page when the dialog heading isn't found.
    lastReport.bottle=data.bottle||result.bottle||"Bottle name not identified";
    $("bottle").textContent=lastReport.bottle;$("count").textContent=data.known.length+" stock match"+(data.known.length===1?"":"es");
    $("meta").textContent=new Date(result.capturedAt).toLocaleString()+" · Selected radius "+radius+" mi"+(data.declaredRadius?" · Retailer lists up to "+data.declaredRadius+" mi":"");
    $("stores").replaceChildren(...data.known.map(storeCard));
    const outside=data.stores.filter(x=>!data.known.includes(x));
    $("outside").replaceChildren();
    if(outside.length){const h=document.createElement("p");h.textContent="Other parsed stores (outside radius, unavailable or unverified):";$("outside").append(h,...outside.map(storeCard));}
    $("raw").textContent=result.text;$("results").hidden=false;
    if(data.zero){status("Retailer window reports no matching nearby stores.","ok");}
    else if(data.missing>0||!data.stores.length){status("Inventory window captured; some rows could not be parsed. Review its visible text.","warn");}
    else if(data.stores.some(row=>row.distance===null||row.status==="Unverified")){status("Some distances or stock statuses are unverified. Review the captured text.","warn");}
    else{status("Inventory window captured. Check the results against the retailer.","ok");}
  }catch(error){status("Could not read this tab: "+String(error.message||error),"warn");}
  finally{$("capture").disabled=false;}
});
$("copy").addEventListener("click",async()=>{if(!lastReport)return;try{await navigator.clipboard.writeText(JSON.stringify(lastReport,null,2));status("Test report copied. You can paste it into ChatGPT.","ok");}catch{status("Clipboard unavailable; open Visible inventory text and copy it manually.","warn");}});
