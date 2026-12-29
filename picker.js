// Installs a user-initiated in-page picker in Chrome's isolated extension world.
// The panel uses its own Shadow DOM and never submits or follows a retailer control.
globalThis.__btStartPicker=function(mode="section",initialText=""){
  if(/(?:^|\/)(?:account|my-account|checkout|cart|login|sign-in|orders|profile)(?:\/|$)/i.test(location.pathname||""))throw Error("Account, cart, checkout and login pages are not monitored.");
  if(/\b(?:403 forbidden|access denied|site unavailable|verify (?:you are|you.re) (?:a )?human|age verification|are you (?:at least )?21)\b/i.test(document.title+" "+(document.body?.innerText||"").slice(0,500)))throw Error("The site requires verification or denies access. Open the public page normally first.");
  if(globalThis.__bourbonPickerCleanup)globalThis.__bourbonPickerCleanup();
  const text=el=>(el?.innerText||"").replace(/\s+/g," ").trim();
  const host=document.createElement("div");host.setAttribute("data-bt-picker","");Object.assign(host.style,{position:"fixed",top:"14px",right:"14px",zIndex:"2147483647",width:"min(380px, calc(100vw - 28px))"});
  const shadow=host.attachShadow({mode:"closed"});
  shadow.innerHTML=`<style>
  :host{all:initial;color-scheme:dark}*{box-sizing:border-box}.panel{font:14px/1.4 system-ui,sans-serif;background:#172127;color:#eff6f6;border:1px solid #dea55d;border-radius:15px;box-shadow:0 10px 36px #0008;overflow:hidden;padding:16px}.head{display:flex;align-items:center;gap:11px;margin-bottom:12px}.logo{width:34px;height:34px;border-radius:9px;border:1px solid #e9b56e;color:#f9cb89;display:grid;place-items:center;font-weight:800}h1{font-size:17px;margin:0;color:#fff}.hint{color:#c4d0d2;font-size:13px;margin:0 0 10px}.preview{background:#0e171b;border:1px solid #4b5c64;border-radius:8px;max-height:130px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;padding:10px;margin:11px 0;font-size:13px}.label{font-size:12px;color:#c5d2d4;display:block;margin:11px 0 4px}input,select{font:14px system-ui;width:100%;padding:9px;border-radius:7px;border:1px solid #64747b;background:#101a20;color:#f7f7f7}button{font:600 13px system-ui;padding:9px 12px;border:0;border-radius:8px;cursor:pointer;background:#314048;color:#f7f7f7}button:hover{background:#50616a}button.primary{background:#eeb671;color:#21160c}button:disabled{opacity:.45;cursor:not-allowed}button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid #ffc981;outline-offset:2px}.actions{display:flex;gap:7px;flex-wrap:wrap;margin-top:12px}.actions .primary{flex:1}.msg{font-size:12px;color:#ffd09e;margin-top:7px;min-height:1em}.close{margin-left:auto;background:none;color:#c5d2d4;padding:4px 7px}.preview[hidden],label[hidden],input[hidden],button[hidden]{display:none!important}
  </style><section class="panel" aria-label="BourbonTracker selection"><div class="head"><div class="logo">BT</div><h1 id="title"></h1><button id="cancelIcon" class="close" aria-label="Cancel selection">✕</button></div><p class="hint" id="hint"></p>
  <div id="preview" class="preview" hidden></div><div class="actions"><button id="parent" hidden>Wider section</button><button id="again" hidden>Choose again</button></div>
  <label class="label" for="name">Monitor name</label><input id="name" maxlength="120">
  <label class="label" for="rule">Alert when</label><select id="rule"><option value="change">Text changes</option><option value="contains">Text contains</option><option value="notContains">Text does not contain</option><option value="equals">Text equals</option></select>
  <label id="phraseLabel" for="phrase" class="label" hidden>Alert text</label><input id="phrase" maxlength="120" placeholder="e.g. In stock" hidden>
  <div id="msg" class="msg" role="status" aria-live="polite"></div><div class="actions"><button id="cancel">Cancel</button><button id="save" class="primary" disabled>Save monitor</button></div></section>`;
  const $=id=>shadow.getElementById(id);
  const box=document.createElement("div");box.setAttribute("data-bt-picker","");Object.assign(box.style,{position:"fixed",zIndex:"2147483646",pointerEvents:"none",border:"3px solid #efb66d",background:"#efb66d20",display:"none",boxSizing:"border-box"});
  document.documentElement.append(host,box);
  let selected=null,baseline="",selector="",saving=false;
  $("title").textContent=mode==="page"?"Watch public page":"Watch page section";
  $("hint").textContent=mode==="page"?"Review the visible public page text.":"Hover over the stock label or section, then click it once to preview. Esc cancels.";
  $("name").value=(document.title||location.hostname).slice(0,120);
  function own(e){return e.composedPath().includes(host);}
  function stop(e){e.preventDefault();e.stopImmediatePropagation();}
  function allowed(el){
    if(!(el instanceof HTMLElement)||el===host||el===box||el.matches("html,body,form,input,textarea,select,[contenteditable]")||el.closest("[contenteditable], [data-bt-picker]")||el.querySelector("input,textarea,select,[contenteditable]"))return false;
    const r=el.getBoundingClientRect(),s=getComputedStyle(el),value=text(el);
    return r.width>0&&r.height>0&&s.visibility!=="hidden"&&s.display!=="none"&&value.length>0&&value.length<=3500;
  }
  function candidate(target){
    for(let el=target,n=0;el&&n<7;el=el.parentElement,n++)if(allowed(el))return el;
    return null;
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
    const s=parts.join(" > ");return s&&document.querySelectorAll(s).length===1?s:null;
  }
  function highlight(el){
    if(!el){box.style.display="none";return;}
    const r=el.getBoundingClientRect();Object.assign(box.style,{display:"block",left:r.left+"px",top:r.top+"px",width:r.width+"px",height:r.height+"px"});
  }
  function validForm(){
    const need=$("rule").value!=="change";
    $("phraseLabel").hidden=!need;$("phrase").hidden=!need;
    $("save").disabled=saving||!selector||!baseline||(need&&!$("phrase").value.trim());
  }
  function choose(el){
    if(!el)return;
    const css=selectorFor(el);
    if(!css){$("msg").textContent="This element is not unique. Choose another part.";return;}
    selected=el;selector=css;baseline=text(el);
    highlight(el);$("preview").hidden=false;$("preview").textContent=baseline;$("parent").hidden=false;$("again").hidden=false;
    $("hint").textContent="Selected text. Choose your alert and save the monitor.";
    $("msg").textContent="";validForm();
  }
  function move(e){if(mode!=="section"||selected||own(e))return;highlight(candidate(e.target));}
  function pointer(e){
    if(mode!=="section"||own(e))return;
    // Select on pointer-down so a retailer's click or submit is not needed.
    if(e.type==="pointerdown"&&e.button===0){stop(e);if(!selected){const el=candidate(e.target);if(el)choose(el);else $("msg").textContent="Choose a visible public text section.";}}
    else if(e.type!=="pointerdown")stop(e);
  }
  function key(e){if(e.key==="Escape"){e.preventDefault();e.stopImmediatePropagation();cleanup();}}
  function redraw(){if(selected)highlight(selected);}
  function cleanup(){
    window.removeEventListener("pointermove",move,true);window.removeEventListener("pointerdown",pointer,true);window.removeEventListener("pointerup",pointer,true);window.removeEventListener("click",pointer,true);window.removeEventListener("keydown",key,true);window.removeEventListener("scroll",redraw,true);window.removeEventListener("resize",redraw);
    host.remove();box.remove();delete globalThis.__bourbonPickerCleanup;
  }
  $("parent").addEventListener("click",()=>{const wider=selected&&candidate(selected.parentElement);if(wider)choose(wider);else $("msg").textContent="No larger safe text section is available.";});
  $("again").addEventListener("click",()=>{selected=null;selector="";baseline="";highlight(null);$("preview").hidden=true;$("parent").hidden=true;$("again").hidden=true;$("hint").textContent="Hover over a section, then click to preview.";validForm();});
  $("rule").addEventListener("change",validForm);$("phrase").addEventListener("input",validForm);
  $("cancel").addEventListener("click",cleanup);$("cancelIcon").addEventListener("click",cleanup);
  $("save").addEventListener("click",async()=>{
    if(saving||!selector||!baseline)return;
    saving=true;validForm();$("msg").textContent="Saving locally…";
    try{
      const r=await chrome.runtime.sendMessage({type:"picked",url:location.href,title:document.title,name:$("name").value,selector,baseline,mode,ruleMode:$("rule").value,matchText:$("phrase").value});
      if(!r?.ok)throw Error(r?.error||"Selection not saved.");
      cleanup();const toast=document.createElement("div");toast.setAttribute("data-bt-picker","");toast.textContent="BourbonTracker: monitor saved. Open the extension to enable monitoring.";
      Object.assign(toast.style,{position:"fixed",top:"12px",right:"12px",background:"#16392e",color:"#fff",padding:"12px 18px",borderRadius:"9px",zIndex:"2147483647",font:"bold 14px system-ui",pointerEvents:"none"});
      document.documentElement.append(toast);setTimeout(()=>toast.remove(),4500);
    }catch(e){saving=false;$("msg").textContent=String(e.message||e);validForm();}
  });
  globalThis.__bourbonPickerCleanup=cleanup;
  if(mode==="page"){
    selector="__bt_public_page__";baseline=String(initialText||"").trim();$("preview").hidden=false;$("preview").textContent=baseline;
  }else{
    window.addEventListener("pointermove",move,true);window.addEventListener("pointerdown",pointer,true);window.addEventListener("pointerup",pointer,true);window.addEventListener("click",pointer,true);window.addEventListener("scroll",redraw,true);window.addEventListener("resize",redraw);
  }
  window.addEventListener("keydown",key,true);validForm();
  return true;
};
