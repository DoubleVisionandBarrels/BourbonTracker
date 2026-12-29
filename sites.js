/* Only HTTPS pages selected by the user are eligible. No wildcard host access is requested. */
(function(root){
  "use strict";
  function secureUrl(raw){
    try{
      const u=new URL(raw);
      if(u.protocol!=="https:"||u.username||u.password||u.port||!u.hostname.includes("."))return null;
      // Avoid storing obvious session or authentication parameters in the watchlist.
      if([...u.searchParams.keys()].some(k=>/token|auth|session|password|passwd|secret|api.?key|signature/i.test(k)))return null;
      u.hash="";return u;
    }catch{return null;}
  }
  function product(raw){
    const u=secureUrl(raw);if(!u)return null;
    if(["www.totalwine.com","totalwine.com"].includes(u.hostname)&&/\/p\/[^/]+\/?$/i.test(u.pathname)){
      const canonical=new URL("https://www.totalwine.com"+u.pathname.replace(/\/$/,""));
      if(/^\d+$/.test(u.searchParams.get("s")||""))canonical.searchParams.set("s",u.searchParams.get("s"));
      if(/^(true|false)$/i.test(u.searchParams.get("igrules")||""))canonical.searchParams.set("igrules",u.searchParams.get("igrules").toLowerCase());
      return {kind:"totalwine",url:canonical.href};
    }
    if(["www.specsonline.com","specsonline.com"].includes(u.hostname)&&/^\/shop\/spirits\/[^/]+\/?$/i.test(u.pathname))return {kind:"specs",url:"https://specsonline.com"+u.pathname.replace(/\/$/,"")+"/"};
    return null;
  }
  function originFor(url){const u=secureUrl(url);return u?u.origin+"/*":null;}
  function sitePermissions(items){
    const origins=new Set();
    for(const item of items){
      const origin=originFor(item.url);if(origin)origins.add(origin);
      // Retailer's regular www/non-www canonical redirects only.
      if(item.kind==="totalwine"){origins.add("https://www.totalwine.com/*");origins.add("https://totalwine.com/*");}
      if(item.kind==="specs"){origins.add("https://www.specsonline.com/*");origins.add("https://specsonline.com/*");}
    }
    return [...origins];
  }
  function matchesPage(entry,raw){
    if(entry.kind==="search"){
      const a=secureUrl(entry.url),b=secureUrl(raw);if(!a||!b||a.origin!==b.origin||a.pathname.replace(/\/$/,"")!==b.pathname.replace(/\/$/,""))return false;
      return [...a.searchParams].every(([key,value])=>b.searchParams.get(key)===value||key==="page"&&value==="1"&&!b.searchParams.has(key));
    }
    if(["section","generic"].includes(entry.kind)){
      const a=secureUrl(entry.url),b=secureUrl(raw);return Boolean(a&&b&&a.origin===b.origin&&a.pathname.replace(/\/$/,"")===b.pathname.replace(/\/$/,"")&&a.search===b.search);
    }
    const found=product(raw);if(!found||found.kind!==entry.kind)return false;
    if(entry.kind==="totalwine"){const a=new URL(entry.url),b=new URL(found.url);return a.pathname===b.pathname&&(!a.searchParams.get("s")||a.searchParams.get("s")===b.searchParams.get("s"));}
    return found.url===entry.url;
  }
  function titleFor(title,url,kind){
    const t=String(title||"").replace(/\s*[-|]\s*(?:Total Wine.*|Spec.s.*)$/i,"").trim();
    if(t&&t.length<180)return t;
    const parts=new URL(url).pathname.split("/").filter(Boolean);
    try{return decodeURIComponent((kind==="totalwine"?parts.at(-3):parts.at(-1))||new URL(url).hostname).replace(/-/g," ");}
    catch{return "Saved page";}
  }
  function hydrate(state){
    const list=(state.watchlist||[]).flatMap(item=>{
      if(item.kind==="section"&&secureUrl(item.url)&&item.id&&item.selector)return [item];
      const p=product(item.url);if(!p)return [];
      return [{...item,...p,id:item.id||item.url}];
    });
    return {...state,watchlist:list};
  }
  const api={secureUrl,product,originFor,sitePermissions,matchesPage,titleFor,hydrate};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else Object.assign(root,api);
})(typeof window==="undefined"?globalThis:window);
