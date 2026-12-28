// This function is also serialized by chrome.scripting. Keep it self-contained.
function shopCapture(url,visible,probe=false){
 const u=new URL(url),host=u.hostname.replace(/^www\./,'');
 const source=host==='riverbendbookshop.com'?'river':host==='rjjulia.com'?'julia':'';
 const isbn=u.pathname.match(/^\/book\/(97[89]\d{10})\/?$/)?.[1];
 if(!source||u.protocol!=='https:'||u.port||u.username||u.password||!isbn||
    [...isbn].reduce((sum,d,i)=>sum+Number(d)*(i%2?3:1),0)%10)return null;
 if(probe)return {source,isbn};
 if(visible===undefined){
   if(location.href!==url||document.visibilityState!=='visible')return null;
   const area=document.querySelector('main,[role="main"]')||document.body;
   if(!area.getClientRects().length)return null;
   for(const el of area.querySelectorAll('s,del,strike,[style*="line-through"],[aria-hidden="true"],[class*="strike"],[class*="old-price"]')){
     if(el.getClientRects().length&&/[$\d]/.test(el.innerText))return null;
   }
   // A stylesheet can strike a price without using a del or s element.
   if(typeof document.createTreeWalker==='function'){
     const walker=document.createTreeWalker(area,NodeFilter.SHOW_TEXT);
     while(walker.nextNode()){
       if(!/[$\d]/.test(walker.currentNode.data))continue;
       for(let el=walker.currentNode.parentElement;el;el=el.parentElement){
         if(getComputedStyle(el).textDecorationLine.includes('line-through'))return null;
         if(el===area)break;
       }
     }
   }
   visible=area.innerText;
   if(visible.length>80000)return null;
 }
 const text=String(visible||'').replace(/\s+/g,' ').trim();
 const ids=[...text.matchAll(/\bISBN(?:-13)?\s*:?\s*(97[89](?:[ -]?\d){10})(?!\d)/gi)];
 if(ids.length!==1||ids[0][1].replace(/[ -]/g,'')!==isbn)return null;
 const lead=text.slice(Math.max(0,ids[0].index-550),ids[0].index);
 const matches=[...lead.matchAll(/(?:^|\s|:)\$\s*(\d{1,6}\.\d{2})\s+Format\s*:\s*(Hardcover|Paperback|Mass Market Paperback|Board Book|Hardback|Trade Paperback)\b/gi)];
 if(matches.length!==1||lead.split('$').length!==2||Number(matches[0][1])<=0||
    /\b(?:CAD|NZD|AUD|GBP|EUR|rental|rent|from|was|MSRP|used|member price|list price|save|deposit|monthly|subscription|installments?|pre[- ]?order)\b/i.test(lead.slice(Math.max(0,matches[0].index-32))))return null;
 if(/\b(?:e-?book|audiobook|other formats|also available|kindle)\b/i.test(lead.slice(Math.max(0,matches[0].index-55)))||(lead.match(/\bFormat\s*:/gi)||[]).length!==1||/\b(?:Other editions|Other formats|Related titles)\b/i.test(lead.slice(matches[0].index)))return null;
 const tail=text.slice(ids[0].index+ids[0][0].length).split(/Related titles|You may also like|Staff reviews|Description\b/i)[0].slice(0,650);
 if(tail.includes('$')||/\bFormat\s*:/i.test(tail))return null;
 const status=(lead.slice(matches[0].index)+tail).replace(/\bnot (?:in stock|on our shelves)\s*[-–—,·:]?\s*available to order\b/gi,'Available to order');
 const stock=/out of stock|not in stock|sold out|unavailable|backordered|not available|not on our shelves/i.test(status)?'Out of stock':/\bavailable to order\b/i.test(status)?'Available to order':'Check stock';
 return {source,isbn,amount:matches[0][1],format:matches[0][2],stock};
}
function priceLink(offer,vault){
 const params=new URLSearchParams({v:'2',format:offer.format,vault:vault.trim(),shelf:vault.trim(),source:offer.source,isbn:offer.isbn,amount:offer.amount,stock:offer.stock});
 return 'obsidian://openshelf-price?'+params.toString().replaceAll('+','%20');
}
if(typeof module!=='undefined')module.exports={shopCapture,priceLink};
