/* Parses only the text visibly displayed in a user-opened inventory window. */
(function(root) {
  "use strict";
  function parseInventory(raw, radius=50) {
    const text=String(raw||"").replace(/\r/g,"").trim();
    const declared=text.match(/(\d+)\s+stores?\s+found\s+within\s+(\d+(?:\.\d+)?)\s+miles?/i);
    const heading=text.match(/(?:^|\n)([^\n]+)\s*\n\s*is available in these nearby stores/i);
    const zero=Boolean((declared&&Number(declared[1])===0)||/\b(?:no (?:nearby )?stores (?:found|have (?:this|the) (?:item|product))|no stores (?:are )?available)\b/i.test(text));
    const body=declared ? text.slice(declared.index+declared[0].length) : text.replace(/^.*?is available in these nearby stores/is,"");
    const rows=body.split(/\bchange\s+store\b/ig);
    const stores=[];
    for (const block of rows) {
      const lines=block.split(/\n/).map(x=>x.trim()).filter(Boolean);
      const dist=block.match(/\b(\d+(?:\.\d+)?)\s*(?:miles?\b|mi\b)/i);
      const status= /\bout of stock\b|\bnot in stock\b|\bunavailable\b/i.test(block) ? "Out of stock" :
        /\blow stock\b|\blimited stock\b/i.test(block) ? "Low stock" :
        /\bin stock\b/i.test(block) ? "In stock" : "Unverified";
      if (!dist && status==="Unverified") continue;
      const candidates=lines.filter(x=>!/^(?:\d|\(|\$)|\b(?:miles?|mi)\b|\b(?:in stock|out of stock|low stock|limited stock|unavailable)\b|^close$|^x$|^stores? found/i.test(x));
      const name=candidates[0]||"Unidentified store";
      const distance=dist?Number(dist[1]):null;
      const address=lines.filter(x=>x!==name&&!/^(?:close|x)$/i.test(x)&&!/^\$/.test(x)&&!(/\b(?:miles?|mi|in stock|out of stock|low stock|limited stock|unavailable)\b/i.test(x))).join("\n");
      stores.push({name,distance,status,address,withinRadius:distance!==null&&distance<=radius});
    }
    const known=stores.filter(x=>x.withinRadius&&["In stock","Low stock"].includes(x.status));
    const missing=declared?Math.max(0,Number(declared[1])-stores.length):null;
    return {bottle:heading?heading[1].trim():null,radius,declaredCount:declared?Number(declared[1]):null,declaredRadius:declared?Number(declared[2]):null,zero,stores,known,missing,raw:text};
  }
  if(typeof module!=="undefined"&&module.exports)module.exports={parseInventory};
  else root.parseInventory=parseInventory;
})(typeof window==="undefined"?globalThis:window);
