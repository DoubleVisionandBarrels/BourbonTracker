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
