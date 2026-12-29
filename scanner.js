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
  let clicked=false, deadline=Date.now()+18000;
  while(Date.now()<deadline){
    const blocked=checkBlocked();
    if(blocked)return {blocked:true,error:blocked};
    const modal=readModal();
    if(modal)return {...modal,automaticallyOpened:clicked};
    if(!clicked){
      const target=controls().find(isNearby);
      if(target){
        clicked=true;
        target.click();
      }
    }
    await sleep(350);
  }
  return {error:clicked?"The nearby-store control was opened, but no readable stock window appeared.":"No visible Check nearby stores control was found. This bottle's availability is unverified.",automaticallyOpened:clicked};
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
