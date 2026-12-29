// Point-and-click selection for public page text; no navigation or purchase is performed.
(function(){
  if(window.__bourbonPickerCleanup)window.__bourbonPickerCleanup();
  const text=el=>(el?.innerText||"").replace(/\s+/g," ").trim();
  const banner=document.createElement("div");
  banner.textContent="BourbonTracker: click the public text or section to monitor. Esc cancels.";
  Object.assign(banner.style,{position:"fixed",top:"12px",left:"50%",transform:"translateX(-50%)",padding:"12px 18px",background:"#20282e",color:"#fff",border:"2px solid #efb66d",borderRadius:"9px",zIndex:"2147483647",font:"bold 14px system-ui",pointerEvents:"none",boxShadow:"0 5px 20px #0007",maxWidth:"90vw",textAlign:"center"});
  const box=document.createElement("div");
  Object.assign(box.style,{position:"fixed",zIndex:"2147483646",pointerEvents:"none",border:"2px solid #efb66d",background:"#efb66d22",display:"none",boxSizing:"border-box"});
  document.documentElement.append(banner,box);
  function allowed(el){
    if(!(el instanceof HTMLElement)||el===banner||el===box||el.matches("html,body,form,input,textarea,select,[contenteditable=true]")||el.closest("form,[contenteditable=true]")||el.querySelector("input,textarea,select,[contenteditable=true]"))return false;
    const value=text(el);return value.length>0&&value.length<=3500;
  }
  function selectorFor(el){
    if(el.id){const s="#"+CSS.escape(el.id);if(document.querySelectorAll(s).length===1)return s;}
    for(const attr of ["data-testid","data-test","data-qa"]){
      const v=el.getAttribute(attr);if(v){const s="["+attr+"="+JSON.stringify(v)+"]";try{if(document.querySelectorAll(s).length===1)return s;}catch{}}
    }
    const parts=[];let cur=el;
    while(cur&&cur!==document.body){
      if(cur.id){const s="#"+CSS.escape(cur.id);if(document.querySelectorAll(s).length===1){parts.unshift(s);break;}}
      const tag=cur.tagName.toLowerCase(),siblings=cur.parentElement?[...cur.parentElement.children].filter(x=>x.tagName===cur.tagName):[];
      parts.unshift(tag+(siblings.length>1?":nth-of-type("+(siblings.indexOf(cur)+1)+")":""));
      cur=cur.parentElement;
    }
    if(cur===document.body)parts.unshift("body");
    const selector=parts.join(" > ");
    return selector&&document.querySelectorAll(selector).length===1?selector:null;
  }
  function move(e){
    const el=e.target;if(!allowed(el)){box.style.display="none";banner.textContent="Choose a smaller public text section. Esc cancels.";return;}
    const r=el.getBoundingClientRect();Object.assign(box.style,{display:"block",left:r.left+"px",top:r.top+"px",width:r.width+"px",height:r.height+"px"});
    banner.textContent="Monitor: "+text(el).slice(0,110)+"   ·   Click to select";
  }
  function intercept(e){e.preventDefault();e.stopImmediatePropagation();}
  let selecting=false;
  async function select(e){
    intercept(e);if(selecting)return;
    const el=e.target;if(!allowed(el)){banner.textContent="Choose a smaller public text section, not a form.";return;}
    const selector=selectorFor(el);if(!selector){banner.textContent="Could not identify a unique element. Choose another section.";return;}
    selecting=true;
    const payload={type:"picked",url:location.href,title:document.title,selector,baseline:text(el)};
    try{
      const r=await chrome.runtime.sendMessage(payload);
      if(!r?.ok)throw Error(r?.error||"Selection not saved.");
      cleanup();const toast=document.createElement("div");toast.textContent="BourbonTracker: section saved. Open the extension to set an alert rule.";
      Object.assign(toast.style,{position:"fixed",top:"12px",left:"50%",transform:"translateX(-50%)",background:"#16392e",color:"#fff",padding:"12px 18px",borderRadius:"9px",zIndex:"2147483647",font:"bold 14px system-ui",pointerEvents:"none"});
      document.documentElement.append(toast);setTimeout(()=>toast.remove(),4500);
    }catch(error){selecting=false;banner.textContent=String(error.message||error);}
  }
  function key(e){if(e.key==="Escape"){e.preventDefault();e.stopImmediatePropagation();cleanup();}}
  function cleanup(){
    document.removeEventListener("pointermove",move,true);document.removeEventListener("pointerdown",intercept,true);document.removeEventListener("pointerup",intercept,true);document.removeEventListener("click",select,true);document.removeEventListener("keydown",key,true);
    banner.remove();box.remove();delete window.__bourbonPickerCleanup;
  }
  window.__bourbonPickerCleanup=cleanup;
  document.addEventListener("pointermove",move,true);document.addEventListener("pointerdown",intercept,true);document.addEventListener("pointerup",intercept,true);document.addEventListener("click",select,true);document.addEventListener("keydown",key,true);
})();
