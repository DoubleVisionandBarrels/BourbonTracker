(function(root){
  "use strict";
  const MODES=["change","contains","notContains","equals"];
  function normalizeRule(mode,phrase){
    const matchText=String(phrase||"").replace(/\s+/g," ").trim().slice(0,120);
    const ruleMode=MODES.includes(mode)?mode:matchText?"contains":"change";
    if(ruleMode==="change")return {ruleMode,matchText:""};
    if(!matchText)throw Error("Enter the text for your alert rule.");
    return {ruleMode,matchText};
  }
  function evaluateRule(item,value){
    // Old monitors with a text phrase keep their existing contains behavior.
    const {ruleMode,matchText}=normalizeRule(item.ruleMode,item.matchText);
    const changed=item.baseline!==undefined&&item.baseline!==value;
    let matched=false;
    const haystack=value.toLowerCase(),needle=matchText.toLowerCase();
    if(ruleMode==="contains")matched=haystack.includes(needle);
    if(ruleMode==="notContains")matched=!haystack.includes(needle);
    if(ruleMode==="equals")matched=haystack===needle;
    return {state:ruleMode==="change"?(changed?"changed":"unchanged"):(matched?"matched":"no-match"),ruleMode,matchText,changed,matched};
  }
  const api={normalizeRule,evaluateRule};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else Object.assign(root,api);
})(typeof window==="undefined"?globalThis:window);
