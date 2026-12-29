/* An editable starting list derived from the user's stated preferences, not an exhaustive historical list. */
(function(root){
"use strict";
const STARTER=[
"Weller Full Proof","Weller Antique 107","Weller 12 Year","Weller CYPB","Weller Special Reserve","Weller Single Barrel",
"Blanton's","Eagle Rare","E.H. Taylor Single Barrel","E.H. Taylor Cured Oak","E.H. Taylor Barrel Proof",
"Stagg","Frey Ranch 10 Year","Heaven Hill Phoenix","Heaven Hill Grain to Glass",
"Still Austin Tanager","Still Austin Blue Corn","Still Austin Bottled in Bond Rye","Still Austin Limited Edition Rye",
"Penelope 7 Year","Penelope 10 Year","Penelope Havana","Penelope Rio","Penelope Marshmallow","Penelope Creme Brulee","Penelope Rosé Cask",
"Wood Hat","Orphan Barrel","Old Fitzgerald","Russell's Reserve 13 Year","Russell's Reserve 15 Year",
"Michter's 10 Year","Michter's 20 Year","Michter's 25 Year","Jack Daniel's 10 Year","Jack Daniel's 12 Year","Jack Daniel's 14 Year","Jack Daniel's Special Release"
];
const normalize=s=>String(s||"").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[’']/g,"").replace(/\b(?:yrs?|years?)\b/g,"year").replace(/\be\s*\.\s*h\s*\.?\s*/g,"eh ").replace(/[^a-z0-9]+/g," ").trim();
function cleanMaster(input){
 const lines=Array.isArray(input)?input:String(input||"").split(/\r?\n/);
 const seen=new Set(),out=[];
 for(const x of lines){const name=String(x).trim().slice(0,120),n=normalize(name);if(n&&!seen.has(n)){out.push(name);seen.add(n);}}
 return out.slice(0,100);
}
function initialMaster(state){
 if(Array.isArray(state.master))return cleanMaster(state.master);
 return cleanMaster([...STARTER,...(state.watchlist||[]).filter(x=>["totalwine","specs"].includes(x.kind)).map(x=>x.title)]);
}
function buildProfile(raw,sample,name){
 const u=secureUrl(raw);if(!u)throw Error("Open a normal public HTTPS search results page.");
 const q=String(sample||"").trim();if(q.length<2||q.length>120)throw Error("Enter the exact search text that you just used on the retailer.");
 const matches=[...u.searchParams.entries()].filter(([k,v])=>normalize(v)===normalize(q));
 if(matches.length!==1)throw Error("I couldn't identify one matching search parameter. Search once on the retailer and enter exactly the text you searched.");
 const key=matches[0][0];if(!key||u.searchParams.getAll(key).length!==1)throw Error("The retailer search URL is ambiguous.");
 if(/^(?:s|store|storeid)$/i.test(key)&&/^\d+$/.test(q))throw Error("A numeric store parameter is not a bottle search.");
 if(/arcadia/i.test(u.hostname))throw Error("Arcadia is excluded from your tracker.");
 u.searchParams.set(key,"__BOURBON_QUERY__");
 const kind=/^(?:www\.)?totalwine\.com$/i.test(u.hostname)?"totalwine":/^(?:www\.)?specsonline\.com$/i.test(u.hostname)?"specs":"generic";
 return {id:u.origin,origin:u.origin,url:u.origin,kind,template:u.href,key,name:String(name||u.hostname).trim().slice(0,100)||u.hostname,example:q};
}
function queryUrl(profile,term){
 const u=secureUrl(profile.template);if(!u||u.origin!==profile.origin||u.searchParams.get(profile.key)!=="__BOURBON_QUERY__")throw Error("Saved search pattern is invalid.");
 u.searchParams.set(profile.key,String(term).trim());return u.href;
}
function sameSite(a,b){try{return new URL(a).hostname.replace(/^www\./,"")===new URL(b).hostname.replace(/^www\./,"");}catch{return false;}}
function matchBottle(term,title){
 const q=normalize(term),t=normalize(title);
 const words=q.split(" ").filter(w=>w&&!["bourbon","whiskey","whisky","straight","kentucky","tennessee"].includes(w));
 const ts=new Set(t.split(" "));if(!words.length||!words.every(w=>ts.has(w)))return false;
 if(/\b(?:cigar|ashtray|glassware|cocktail|liqueur|whiskey glass|tasting glass|gift card|poster|shirt)\b/.test(t))return false;
 if(/\b(?:store pick|store select|store selection|private barrel|private select|private selection|specs sngl brl|total wine select|retailer pick)\b/.test(t))return false;
 if(/\bpenelope\b/.test(t)&&/\b(?:cancer|awareness|foundation)\b/.test(t))return false;
 if(/\bsingle barrel\b/.test(t)&&!/\bsingle barrel\b/.test(q)&&!/\b(?:blantons|frey ranch 10 year|eh taylor|heaven hill phoenix)\b/.test(t))return false;
 return true;
}
function chooseCandidates(term,links,site){
 const seen=new Set(),out=[];
 for(const row of links||[]){
   if(!row?.title||!matchBottle(term,row.title))continue;
   const u=secureUrl(row.url);if(!u||!sameSite(site.origin,u.origin)||/\/(?:search|cart|checkout|account|login)(?:\/|$)/i.test(u.pathname))continue;
   const p=product(u.href);
   if(["totalwine","specs"].includes(site.kind)&&!p)continue;
   if(!p&&u.origin!==site.origin)continue;
   if(!p&&!/\/(?:p|products?|shop|item|spirits|catalog|whiskey|bourbon|liquor)(?:\/|$)/i.test(u.pathname))continue;
   if(p?.kind==="totalwine"&&site.template){const saved=new URL(site.template),found=new URL(p.url);for(const key of ["s","igrules"]){if(!found.searchParams.has(key)&&saved.searchParams.has(key))found.searchParams.set(key,saved.searchParams.get(key));}p.url=product(found.href).url;}
   const url=p?.url||u.href;if(seen.has(url))continue;seen.add(url);out.push({title:String(row.title).trim().slice(0,180),url,kind:p?.kind||"generic"});
 }
 return {candidates:out.slice(0,8),total:out.length};
}
const api={STARTER,normalize,cleanMaster,initialMaster,buildProfile,queryUrl,sameSite,matchBottle,chooseCandidates};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else Object.assign(root,api);
})(typeof window==="undefined"?globalThis:window);
