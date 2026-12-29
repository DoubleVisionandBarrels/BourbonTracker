// This function runs only on the ordinary retailer page, in Chrome's isolated extension world.
// It clicks the site's recognized, visible nearby-store control at most once per check.
async function scanNearbyPage() {
  const allowed = /^(?:www\.)?totalwine\.com$/i.test(location.hostname);
  if (!allowed) return {blocked:true,error:"Not a Total Wine page."};
  const text = el => (el?.innerText||"").trim();
  const shown = el => {
    const r=el.getBoundingClientRect(),s=getComputedStyle(el);
    return r.width>0&&r.height>0&&s.visibility!=="hidden"&&s.display!=="none"&&s.opacity!=="0";
  };
  const marker=/\bstores?\s+found\s+within\s+\d+(?:\.\d+)?\s+miles?|\bis available in these nearby stores\b|\bno (?:nearby )?stores (?:found|have (?:this|the) (?:item|product))\b/i;
  const complete=/\bchange\s+store\b|\bno (?:nearby )?stores\b|\b0\s+stores?\s+found\b/i;
  const denied=/\b(?:403\s+forbidden|access denied|site unavailable|request blocked|verify (?:that )?(?:you are|you're) (?:a )?human|captcha|too many requests|robot check)\b/i;
  const ageGate=/\b(?:are you (?:at least )?21|age verification|verify your age|enter your date of birth)\b/i;
  const controls = () => [...document.querySelectorAll("button,a,[role=button],[role=link]")].filter(shown);
  const isNearby=el=>{
    if(el.disabled||el.getAttribute("aria-disabled")==="true")return false;
    const label=(el.getAttribute("aria-label")||text(el)).replace(/\s+/g," ").trim();
    return /^(?:check\s+nearby\s+stores?|see\s+nearby\s+stores?|view\s+nearby\s+stores?|check\s+availability\s+at\s+nearby\s+stores?)\s*[›»→]?$/i.test(label);
  };
  function readPickup(){
    const nodes=controls(),nearby=nodes.find(isNearby);
    let store=null,scope=null;
    if(nearby){
      const nearbyText=text(nearby);const parent=text(nearby.parentElement);
      const pos=nearbyText?parent.indexOf(nearbyText):-1;
      if(pos>0){const before=parent.slice(0,pos).trim().split(/\n/).at(-1).trim();if(before.length>1&&before.length<75&&!/pick up|pickup|in stock|out of stock|aisle|delivery/i.test(before))store=before;}
      for(let node=nearby.parentElement,i=0;node&&i<6;node=node.parentElement,i++){
        const t=text(node);if(t.length>600)break;
        if(/\bpick\s*up\b/i.test(t)&&/\b(?:in stock|out of stock|low stock|available in store|available for in.store purchase)\b/i.test(t)){scope=t;break;}
      }
    }
    if(!scope){
      const t=nodes.map(text).find(t=>t.length<180&&/\bpick\s*up\b/i.test(t)&&/\b(?:in stock|out of stock|low stock|available in store|available for in.store purchase)\b/i.test(t));if(t)scope=t;
    }
    let status="Unverified";
    if(scope){
      if(/\b(?:out of stock|not in stock|sold out)\b/i.test(scope))status="Out of stock";
      else if(/\b(?:low stock|limited stock)\b/i.test(scope))status="Low stock";
      else if(/\b(?:in stock|available in store|available for in.store purchase)\b/i.test(scope))status="In stock";
    }
    const cart=nodes.find(el=>/^add to cart$/i.test((el.getAttribute("aria-label")||text(el)).trim()));
    const onlineCart=cart?(cart.disabled||cart.getAttribute("aria-disabled")==="true"?"Disabled":"Enabled"):"Not shown";
    const method=nodes.some(el=>/^pick\s*up in store$/i.test(text(el)))||/\bpick\s*up in store\b/i.test(scope||"")?"Pick up in store":null;
    return {store,status,onlineCart,method,raw:scope||""};
  }
  const checkBlocked=()=>{
    const headings=[document.title,...[...document.querySelectorAll("h1,[role=alert],dialog,[role=dialog]")].filter(shown).map(text)].join("\n");
    const top=text(document.body).slice(0,500);
    if(denied.test(headings)||denied.test(top)||/^403\b/.test(top))return "The retailer denied access or asked for verification. Monitoring stopped; no retry.";
    if(ageGate.test(headings)||ageGate.test(top))return "Age confirmation is required. Open the retailer normally and complete it yourself.";
    return null;
  };
  function readModal(){
    const candidates=[...document.querySelectorAll("dialog,[role=dialog],[aria-modal=true]")].filter(shown).filter(el=>marker.test(text(el))&&complete.test(text(el)));
    if(!candidates.length){
      const source=[...document.querySelectorAll("h1,h2,h3,h4,p,span,div")].filter(el=>shown(el)&&el.childElementCount<3&&marker.test(text(el))&&text(el).length<600);
      for(const el of source){
        for(let node=el,depth=0;node&&node!==document.body&&node!==document.documentElement&&depth<12;node=node.parentElement,depth++){
          const t=text(node);
          if(t.length>8000)break;
          if(marker.test(t)&&complete.test(t)){candidates.push(node);break;}
        }
      }
    }
    if(!candidates.length)return null;
    // Prefer a semantic dialog encompassing every row; otherwise detect the visible section.
    const modal=candidates.sort((a,b)=>text(a).length-text(b).length)[0], raw=text(modal);
    if(raw.length>8000)return {error:"The inventory window is too large to capture safely."};
    return {text:raw,bottle:text(document.querySelector("h1"))||null,url:location.origin+location.pathname,capturedAt:new Date().toISOString()};
  }
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  let clicked=false, pickup=null, deadline=Date.now()+18000;
  while(Date.now()<deadline){
    const blocked=checkBlocked();
    if(blocked)return {blocked:true,error:blocked};
    if(!pickup||(!clicked&&pickup.status==="Unverified"))pickup=readPickup();
    const modal=readModal();
    if(modal)return {...modal,pickup,automaticallyOpened:clicked};
    if(!clicked){
      const target=controls().find(isNearby);
      if(target){
        clicked=true;
        target.click();
      }
    }
    await sleep(350);
  }
  return {text:"",pickup,nearbyError:clicked?"The nearby-store control was opened, but no readable stock window appeared.":"No visible Check nearby stores control was found.",bottle:text(document.querySelector("h1"))||null,automaticallyOpened:clicked};
}
if(typeof module!=="undefined"&&module.exports)module.exports={scanNearbyPage};

// Spec's: reads only explicit local pickup stock. The normal selected-store session is preserved.
async function scanSpecsPage(){
  if(!/^(?:www\.)?specsonline\.com$/i.test(location.hostname))return {blocked:true,error:"Not a Spec's page."};
  const text=el=>(el?.innerText||"").trim();
  const shown=el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return r.width>0&&r.height>0&&s.visibility!=="hidden"&&s.display!=="none"&&s.opacity!=="0";};
  const deny=/\b(?:403\s+forbidden|access denied|site unavailable|request blocked|verify (?:that )?(?:you are|you're) (?:a )?human|captcha|too many requests|robot check|age verification|are you (?:at least )?21)\b/i;
  function blocked(){
    const focus=[document.title,text(document.body).slice(0,600),...[...document.querySelectorAll("h1,dialog,[role=dialog],[role=alert]")].filter(shown).map(text)].join("\n");
    return deny.test(focus)||/^403\b/.test(text(document.body))?"Spec's requires access or age verification. Monitoring stopped; no retry.":null;
  }
  function selectedStore(){
    for(const el of [...document.querySelectorAll("button,[role=button]")].filter(shown)){
      const label=(el.getAttribute("aria-label")||text(el)).replace(/\s+/g," ");
      const m=label.match(/(?:Your order type is\s*)?In[- ]Store Pickup\s+at\s+(.+?)(?:\s+Open dialog to change order type or store\.|$)/i);
      if(m)return m[1].trim();
    }
    return null;
  }
  const statusPattern=/^(Out of stock|Low stock|In stock)\s*(?:at\b\s*(.*))?$/i;
  function findStatus(){
    const h=document.querySelector("h1"), scope=h?.closest("main")||document.querySelector("main")||document.body;
    const list=[...scope.querySelectorAll("span,p,div,strong,section")].filter(el=>shown(el)&&el.childElementCount<=3);
    const matched=[];
    for(const el of list){
      const line=text(el).replace(/\s+/g," ").trim();
      if(line.length>160)continue;
      const m=line.match(statusPattern);
      if(m)matched.push({el,label:m[1],branch:m[2]||null,explicit:/\bat\b/i.test(line),raw:line});
    }
    const explicit=matched.filter(m=>m.explicit&&m.branch), selected=selectedStore();
    // If duplicated retailer recommendations make the source ambiguous, report unverified.
    const choices=explicit.length?explicit:matched.filter(m=>m.explicit||selected);
    const distinct=[...new Map(choices.map(m=>[m.label.toLowerCase()+"|"+(m.branch||selected||"").toLowerCase(),m])).values()];
    if(distinct.length!==1)return null;
    const item=distinct[0], store=item.branch||selected;
    if(!store)return null;
    if(selected&&item.branch&&selected.toLowerCase()!==item.branch.toLowerCase())return null;
    const status=item.label.toLowerCase()==="out of stock"?"Out of stock":item.label.toLowerCase()==="low stock"?"Low stock":"In stock";
    return {store,status,raw:item.raw};
  }
  const sleep=ms=>new Promise(r=>setTimeout(r,ms)),deadline=Date.now()+12000;
  while(Date.now()<deadline){
    const denial=blocked();if(denial)return {blocked:true,error:denial};
    const result=findStatus();
    if(result)return {...result,bottle:text(document.querySelector("h1"))||null,capturedAt:new Date().toISOString()};
    await sleep(350);
  }
  return {error:"No unambiguous Spec's pickup-store stock label was found. Check that a pickup store is selected."};
}

// A section or public main-page text, never form input values or account pages.
async function scanSectionPage(selector,mode="section"){
  const text=el=>(el?.innerText||"").replace(/\s+/g," ").trim();
  const shown=el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return r.width>0&&r.height>0&&s.visibility!=="hidden"&&s.display!=="none"&&s.opacity!=="0";};
  const deny=/\b(?:403\s+forbidden|access denied|site unavailable|request blocked|verify (?:that )?(?:you are|you're) (?:a )?human|captcha|too many requests|age verification|are you (?:at least )?21)\b/i;
  const privateArea=/(?:^|\/)(?:account|my-account|checkout|cart|login|sign-in|orders|profile)(?:\/|$)/i;
  if(privateArea.test(location.pathname||""))return {error:"Account, cart, checkout and login pages are not monitored."};
  const sleep=ms=>new Promise(r=>setTimeout(r,ms)),deadline=Date.now()+10000;
  function publicMainText(){
    const main=document.querySelector("main,[role=main]")||document.body;
    if(!main||!shown(main))return "";
    // Read rendered text nodes, excluding navigation, footer, forms, and account chrome.
    const walker=document.createTreeWalker(main,NodeFilter.SHOW_TEXT);
    const parts=[];let count=0,node;
    while((node=walker.nextNode())){
      const parent=node.parentElement,value=node.textContent.replace(/\s+/g," ").trim();
      if(!parent||!value||parent.closest("script,style,noscript,template,header,nav,footer,aside,form,input,textarea,select,[contenteditable], [hidden],[aria-hidden=true],[data-bt-picker],[role=navigation],[role=dialog]"))continue;
      if(!shown(parent))continue;
      count+=value.length+1;if(count>20000)return null;
      parts.push(value);
    }
    return parts.join(" ");
  }
  while(Date.now()<deadline){
    const signs=[document.title,text(document.body).slice(0,500),...[...document.querySelectorAll("h1,dialog,[role=dialog],[role=alert]")].filter(shown).map(text)].join("\n");
    if(deny.test(signs)||/^403\b/.test(text(document.body)))return {blocked:true,error:"The site requires verification or denies access. Monitoring stopped; no retry."};
    if(mode==="page"){
      const value=publicMainText();
      if(value===null)return {error:"Public page content exceeds the 20,000-character limit. Track a smaller section instead."};
      if(value)return {text:value,capturedAt:new Date().toISOString()};
    }else{
      let nodes;
      try{nodes=document.querySelectorAll(selector);}catch{return {error:"The saved page selector is no longer valid."};}
      if(nodes.length>1)return {error:"The selection is no longer unique. Select the section again."};
      if(nodes.length===1){
        const node=nodes[0];
        if(node.matches("html,body,form,input,textarea,select,[contenteditable=true]")||node.closest("[contenteditable=true]")||node.querySelector("input,textarea,select,[contenteditable=true]"))return {error:"The saved selection now includes a form or editable field and was not read."};
        if(shown(node)){
          const value=text(node);
          if(value.length>3500)return {error:"The selected section is too large. Select a smaller public section."};
          if(value)return {text:value,capturedAt:new Date().toISOString()};
        }
      }
    }
    await sleep(350);
  }
  return {error:"The selected text was not found or is empty. The page may have changed; select the section again."};
}
if(typeof module!=="undefined"&&module.exports)module.exports={scanNearbyPage,scanSpecsPage,scanSectionPage};

// Reads normal search-result links only. No retailer API calls, hidden data or guessed product links.
async function scanSearchPage(term){
 const norm=x=>String(x||"").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[’']/g,"").replace(/\b(?:yrs?|years?)\b/g,"year").replace(/\be\s*\.\s*h\s*\.?\s*/g,"eh ").replace(/[^a-z0-9]+/g," ").trim();
 const tokens=norm(term).split(" ").filter(x=>x&&!["bourbon","whiskey","whisky","straight","kentucky","tennessee"].includes(x));
 const text=el=>(el?.innerText||"").trim();
 const shown=el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return r.width>0&&r.height>0&&s.visibility!=="hidden"&&s.display!=="none";};
 const deny=/\b(?:403\s+forbidden|access denied|site unavailable|request blocked|verify (?:that )?(?:you are|you're) (?:a )?human|captcha|too many requests|age verification|are you (?:at least )?21)\b/i;
 const noResults=/\b(?:no products found|no results found|no matching products|0 results|no search results|we couldn.t find any products)\b/i;
 const sleep=ms=>new Promise(r=>setTimeout(r,ms)),until=Date.now()+12000;
 let lastLinks=[];
 while(Date.now()<until){
   const signs=[document.title,text(document.body).slice(0,600),...[...document.querySelectorAll("h1,dialog,[role=dialog],[role=alert]")].filter(shown).map(text)].join("\n");
   if(deny.test(signs)||/^403\b/.test(text(document.body)))return {blocked:true,error:"Search page requires verification or denies access. Monitoring paused."};
   const main=document.querySelector("main,[role=main]")||document.body;
   const out=[];
   for(const a of [...main.querySelectorAll("a[href]")].filter(shown)){
     if(a.closest("header,nav,footer,aside,[role=navigation]"))continue;
     const visible=text(a).split(/\n/).map(x=>x.trim()).filter(Boolean);
     let title=visible.find(line=>tokens.every(x=>norm(line).split(" ").includes(x)))||a.getAttribute("aria-label")||a.querySelector("img[alt]")?.getAttribute("alt")||"";
     title=title.trim();if(!title||title.length>180||!tokens.every(x=>norm(title).split(" ").includes(x)))continue;
     let u;try{u=new URL(a.href,location.href);}catch{continue;}
     if(u.protocol!=="https:"||u.hostname.replace(/^www\./,"")!==location.hostname.replace(/^www\./,""))continue;
     out.push({title,url:u.href});if(out.length>=100)break;
   }
   lastLinks=out;
   if(out.length){await sleep(300);return {links:out,capturedAt:new Date().toISOString(),explicitEmpty:false};}
   if(noResults.test(text(main).slice(0,8000)))return {links:[],explicitEmpty:true,capturedAt:new Date().toISOString()};
   await sleep(400);
 }
 return {links:lastLinks,explicitEmpty:false,capturedAt:new Date().toISOString(),warning:"No matching product links appeared in the visible search results. Search layout or pagination may limit coverage."};
}

// Site-agnostic verification. Explicit status is required; a cart control alone is not evidence of store stock.
async function scanGenericProductPage(){
 const text=el=>(el?.innerText||"").replace(/\s+/g," ").trim();
 const shown=el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return r.width>0&&r.height>0&&s.visibility!=="hidden"&&s.display!=="none";};
 const deny=/\b(?:403\s+forbidden|access denied|site unavailable|request blocked|verify (?:that )?(?:you are|you're) (?:a )?human|captcha|too many requests|age verification|are you (?:at least )?21)\b/i;
 const signs=[document.title,text(document.body).slice(0,600),...[...document.querySelectorAll("h1,dialog,[role=dialog],[role=alert]")].filter(shown).map(text)].join("\n");
 if(deny.test(signs)||/^403\b/.test(text(document.body)))return {blocked:true,error:"The product page denied access or requires verification."};
 const h1=document.querySelector("h1"); if(!h1||!shown(h1))return {error:"A product heading could not be verified."};
 const main=h1.closest("main,[role=main]")||document.querySelector("main,[role=main]")||document.body;
 const controls=[...main.querySelectorAll("button,[role=button]")].filter(shown);
 const cart=controls.find(el=>/^add to cart$/i.test(el.getAttribute("aria-label")||text(el)));
 const onlineCart=cart?(cart.disabled||cart.getAttribute("aria-disabled")==="true"?"Disabled":"Enabled"):"Not shown";
 const statuses=new Map();
 for(const el of [...main.querySelectorAll("span,p,div,strong,button")].filter(shown)){
   if(el.childElementCount>2)continue;
   const t=text(el);if(t.length>95)continue;
   if(/^(?:availability:\s*)?(?:in stock|available in store|available for in.store purchase|low stock|limited stock|out of stock|sold out|not in stock)(?:[.!])?$/i.test(t)){
     const status=/out of stock|sold out|not in stock/i.test(t)?"Out of stock":/low stock|limited stock/i.test(t)?"Low stock":"In stock";statuses.set(status,t);
   }
 }
 const status=statuses.size===1?[...statuses.keys()][0]:"Unverified";
 return {bottle:text(h1),status,onlineCart,raw:[...statuses.values()].join(" | "),capturedAt:new Date().toISOString()};
}
if(typeof module!=="undefined"&&module.exports)module.exports={scanNearbyPage,scanSpecsPage,scanSectionPage,scanSearchPage,scanGenericProductPage};
