// Only these exact-ISBN endpoints can be polled. Custom links are always click-only.
const priceSources={river:['River Bend Bookshop',river],julia:['RJ Julia Booksellers',juliaBase]};
const dayMs=86400000;
function preferences(raw){
 const cfg=Array.isArray(raw)?{custom:raw}:raw||{};
 const record=x=>x&&typeof x==='object'&&!Array.isArray(x);
 if(!record(cfg)||
    (cfg.custom!=null&&(!Array.isArray(cfg.custom)||cfg.custom.some(row=>!Array.isArray(row)||typeof row[0]!=='string'||typeof row[1]!=='string')))||
    (cfg.watches!=null&&(!record(cfg.watches)||Object.entries(cfg.watches).some(([key,w])=>!record(w)||w.isbn!==key||!/^97[89]\d{10}$/.test(key))))||
    (cfg.alerts!=null&&(!Array.isArray(cfg.alerts)||cfg.alerts.some(x=>!record(x))))){
   throw Error('Unexpected OpenShelf settings');
 }
 const paused={...cfg.paused};
 const watches=cfg.watches||{};
 for(const w of Object.values(watches)){
   if(/^HTTP (401|403|429)\b/.test(w.error||'')&&Object.hasOwn(priceSources,w.source))paused[w.source]=w.error;
 }
 for(const w of Object.values(watches))if(paused[w.source])w.pause=paused[w.source];
 return {bookPaths:Array.isArray(cfg.bookPaths)?cfg.bookPaths.filter(validBookPath):[],paused,custom:Array.isArray(cfg.custom)?cfg.custom:[],goal:Number(cfg.goal)||0,
   watches,...libraryConfig(cfg),alerts:Array.isArray(cfg.alerts)?cfg.alerts:[]};
}
function persist(p){
 const snapshot=JSON.parse(JSON.stringify(p.config));
 p.pending=(p.pending||Promise.resolve()).catch(()=>{}).then(()=>p.saveData(snapshot));
 return p.pending;
}
function due(w,now){
 return !blocked(w)&&[1,7].includes(w.days)&&Object.hasOwn(priceSources,w.source)&&(w.retryAt?now>=w.retryAt:!w.checked||now-w.checked>=w.days*dayMs);
}
function recordOffer(w,q){
 const key=q.store+' / '+q.condition;
 if(!w.seen)w.seen={};
 const previous=w.seen[key],amount=Math.round(Number(q.amount)*100);
 if(!Number.isSafeInteger(amount)||amount<=0||q.stock==='Out of stock'||q.condition==='Rental')return null;
 w.seen[key]=amount;
 if(amount>w.target||(previous!==undefined&&amount>=previous))return null;
 const money=n=>'$'+(n/100).toFixed(2);
 return {title:w.title,isbn:w.isbn,store:q.store,condition:q.condition,stock:q.stock,
   message:(previous?'Price drop':'Target reached')+' · '+(previous?money(previous)+' → ':'')+money(amount)+' · Target '+money(w.target),date:q.date};
}
function notifyOffer(p,w,q){
 const item=recordOffer(w,q);
 if(!item)return;
 p.config.alerts.unshift(item);
 p.config.alerts.length=Math.min(p.config.alerts.length,100);
 new Notice([item.message,item.title+' · '+item.isbn,item.store+' · '+item.condition+' · '+item.stock].join('\n'),12000);
}
async function clearBaseline(p,b,line){
 const w=p?.config?.watches?.[b.isbn],q=readPrice(line);
 if(!w||!q)return;
 if(w.seen)delete w.seen[q.store+' / '+q.condition];
 w.revision=(w.revision||0)+1;
 await persist(p);
}
async function manualOffer(p,b,line){
 const w=p?.config?.watches?.[b.isbn],q=readPrice(line);
 if(!w||!q)return;
 if(blocked(w)||w.source==='remind'){w.reminded=Date.now();w.needsReview=false}
 w.revision=(w.revision||0)+1;
 notifyOffer(p,w,q);
 await persist(p);
}
// Parse one listing only. Never persist the original page text.
function listingPrice(raw,isbn){
 if(typeof raw!=='string'||raw.length>16000)throw Error('Copy just the price through the ISBN.');
 const text=raw.replace(/[\s\u00a0]+/g,' ').trim();
 const ids=[...text.matchAll(/\bISBN(?:-13)?\s*:?\s*(97[89](?:[ -]?\d){10})(?!\d)/gi)];
 if(!isbn||ids.length!==1||isbn13(ids[0][1])!==isbn||/\bISBN-10\b/i.test(text))
   throw Error('Include one matching ISBN-13 for this edition.');
 const amounts=[...text.matchAll(/(?:^|\s|:)\$\s*(\d{1,6}\.\d{2})(?=\s|$)/g)];
 if(amounts.length!==1||text.split('$').length!==2||Number(amounts[0][1])<=0||
    /\b(?:CAD|AUD|NZD|rent(?:al)?s?|per month|subscription|save|shipping|deposit|list price|msrp|from|was|starting at|monthly|installments?|member price|pre[- ]?order|used|e-?book|audiobook)\b/i.test(text))
   throw Error('Select just one USD purchase price and its ISBN, or enter the price manually.');
 const at=amounts[0].index;
 if(Math.abs(ids[0].index-at)>550)throw Error('Select a smaller section of the listing.');
 const before=text.slice(0,at+1).trim(),after=text.slice(at+amounts[0][0].length);
 if(!/(?:current |sale |our )?price\s*:?$/i.test(before)&&!/^\s*Format\s*:/i.test(after))
   throw Error('Include the price label or Format line with the price.');
 const stockText=text.slice(Math.max(0,Math.min(at,ids[0].index)-25),Math.max(at+amounts[0][0].length,ids[0].index+ids[0][0].length)+650)
    .split(/Related titles|You may also like|Staff reviews|Description\b/i)[0]
    .replace(/\bnot (?:in stock|on our shelves)\s*[-–—,·:]?\s*available to order\b/gi,'Available to order')
    .replace(/(?:pickup|delivery|shipping) (?:is )?(?:unavailable|not available)/gi,'');
 const stock=/out of stock|not in stock|sold out|unavailable|backordered|not available|not on our shelves/i.test(stockText)?'Out of stock':
   /available to order/i.test(stockText)?'Available to order':/\bin stock\b/i.test(stockText)?'In stock':'Check stock';
 return {amount:amounts[0][1],stock,condition:'Unspecified'};
}
function extractOffer(html,isbn){
 const text=html.replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,' ')
   .replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/\s+/g,' ');
 return listingPrice(text,isbn);
}
function pauseShop(p,w){
 if(!/^HTTP (401|403|429)\b/.test(w.error))return;
 p.config.paused[w.source]=w.error;
 for(const other of Object.values(p.config.watches)){
   if(other.source!==w.source)continue;
   other.pause=w.error;other.needsReview=true;other.reminded=Date.now();
 }
}
function resumeShop(p,source){
 delete p.config.paused[source];
 for(const other of Object.values(p.config.watches)){
   if(other.source!==source)continue;
   delete other.pause;
   if(/^HTTP (401|403|429)\b/.test(other.error||''))other.error='';
 }
}
function blocked(w){return !!w?.pause||/^HTTP (401|403|404|410|429)\b/.test(w?.error||'')}
function remindDue(w,now){
 return (blocked(w)||w.source==='remind')&&[1,7].includes(w.days)&&now-Math.max(w.reminded||0,w.checked||0)>=dayMs*w.days;
}
function priceWatchLabel(w){
 if(!w.days)return 'Saved prices only';
 const rate=w.days===7?'Weekly':'Daily';
 if(w.source==='remind')return rate+' reminder';
 if(blocked(w))return rate+' reminder · Online checks paused';
 return rate+' · '+(priceSources[w.source]?.[0]||'Unknown shop');
}
function requestOffer(source,isbn,signal){
 if(!Object.hasOwn(priceSources,source)||!isbn||isbn13(isbn)!==isbn)throw Error('Invalid edition');
 const [name,base]=priceSources[source];
 return new Promise((resolve,reject)=>{
   const req=require('https').get(base+isbn,{signal,headers:{'User-Agent':'OpenShelf/0.9.3','Accept':'text/html'}},res=>{
     if(res.statusCode!==200||!/^text\/html\b/i.test(res.headers['content-type']||'')){
       reject(Error('HTTP '+res.statusCode+' · Check in browser'));res.destroy();return;
     }
     let html='';
     res.setEncoding('utf8');res.on('error',reject);
     res.on('data',part=>{html+=part;if(html.length>2000000)res.destroy(Error('Page too large'))});
     res.on('end',()=>{
       try{resolve({...extractOffer(html,isbn),store:name+' ('+new URL(base).hostname+')',date:localDate()})}
       catch(e){reject(e)}
     });
   });
   const timer=setTimeout(()=>req.destroy(Error('Store timed out')),12000);
   req.on('error',reject);req.on('close',()=>clearTimeout(timer));
 });
}
function localDate(){return new Date().toLocaleDateString('sv-SE')}
async function checkWatch(p,w,read=requestOffer){
 if(p.busy||p.stopped||!Object.hasOwn(priceSources,w.source))return false;
 p.busy=true;
 try{
   const revision=w.revision;
   const valid=()=>!p.stopped&&p.config.watches[w.isbn]===w&&(!p.app||watchableBooks(p.app)(w));
   if(!valid())return false;
   const previous=w.checked;
   w.checked=Date.now();
   try{await persist(p)}catch(error){w.checked=previous;throw error}
   if(!valid()||w.revision!==revision)return false;
   try{
     const q=await read(w.source,w.isbn,p.controller.signal);
     if(!valid())return false;
     if(revision!==w.revision)return false;
     if(w.pause)resumeShop(p,w.source);
     w.retryAt=0;w.retries=0;w.needsReview=false;
     if(w.offer&&(w.offer.amount!==q.amount||w.offer.stock!==q.stock))
       w.history=[...(Array.isArray(w.history)?w.history:[]),w.offer].slice(-100);
     w.offer=q;w.error='';notifyOffer(p,w,q);
   }catch(err){if(!valid()||revision!==w.revision)return false;w.error=clean(err.message,110);
     pauseShop(p,w);
     w.retryAt=0;
     if(!blocked(w)&&/timed out|timeout|^HTTP 5\d\d|ENOTFOUND|EAI_AGAIN|ECONN|ENET|EHOST|socket hang up/i.test(w.error)){
       w.retries=(w.retries||0)+1;
       if(w.retries<=2)w.retryAt=Date.now()+[0,3600000,21600000][w.retries];
     }
     if(!w.retryAt)w.needsReview=true;
     if(blocked(w)){w.needsReview=true;new Notice('OpenShelf · '+priceSources[w.source][0]+' declined the lookup. Online checks paused. Review prices in Alerts.',12000)}}
   await persist(p);
   return true;
 }finally{p.busy=false}
}
function watchableBooks(app){
 const counts=new Map();
 for(const {isbn} of libraryBooks(app))if(isbn)counts.set(isbn,(counts.get(isbn)||0)+1);
 return w=>counts.get(w.isbn)===1;
}
function startChecks(p){
 p.controller=new AbortController();p.stopped=false;
 p.register(()=>{p.stopped=true;p.controller.abort()});
 function tick(){
   if(p.stopped||p.busy)return;
   const now=Date.now();
   const pending=Object.values(p.config.watches).filter(w=>remindDue(w,now)||due(w,now));
   if(!pending.length)return;
   const watches=pending.filter(watchableBooks(p.app));
   const reminders=watches.filter(w=>remindDue(w,now));
   if(reminders.length){
     for(const w of reminders){w.reminded=now;w.needsReview=true}
     persist(p).then(()=>{if(!p.stopped)new Notice('OpenShelf · Review prices for '+reminders.length+(reminders.length===1?' book':' books')+' in Alerts.',12000)}).catch(()=>new Notice('Unable to save reminder time.'));
   }
   const w=watches.find(w=>due(w,now));
   if(w)checkWatch(p,w).catch(()=>new Notice('Could not save price check settings.'));
 }
 p.registerInterval(setInterval(tick,60000));
 p.app.workspace.onLayoutReady(tick);
}
function seedPrices(next,current,prices){
 next.seen={...current?.seen};
 if(Array.isArray(prices))for(const line of prices){
   const q=readPrice(line);
   if(q)recordOffer(next,q);
 }
}
function watchUI(modal,b){
 if(!b.isbn)return;
 const p=modal.plugin,el=modal.contentEl;
 const box=el.createEl('details',{cls:'os-watch'});
 const summary=box.createEl('summary');
 const body=box.createDiv();
 function draw(){
   body.empty();
   const w=p.config.watches[b.isbn];
   summary.textContent=w?'Watching at $'+(w.target/100).toFixed(2)+' or less · '+priceWatchLabel(w):'Set a price alert';
   if(blocked(w))body.createEl('p',{text:'This shop declined the lookup. Open its book page below, then use Edit or Add price → Paste a bookstore listing. Your last price is unchanged.'});
   if(w?.retryAt)body.createEl('small',{text:'Next retry '+new Date(w.retryAt).toLocaleString()});
   if(w?.offer)body.createEl('p',{text:w.offer.store+' · $'+w.offer.amount+' · '+w.offer.stock+' · '+w.offer.date});
   if(Array.isArray(w?.history)&&w.history.length){
     const past=body.createEl('details');
     past.createEl('summary',{text:'Previous online checks · '+w.history.length});
     for(const q of w.history.slice().reverse())past.createEl('p',{text:q.date+' · $'+q.amount+' · '+q.stock+' · '+q.store});
   }
   if(w?.checked)body.createEl('small',{text:'Last attempt '+new Date(w.checked).toLocaleString()+(w.error?' · '+w.error:'')});
   let amount=w?(w.target/100).toFixed(2):'',source=w?.source||'',days=w?.days||1;
   new Setting(body).setName('Target in USD').setDesc('Purchase prices only. Excludes shipping, tax and rentals.').addText(t=>t.setPlaceholder('20.00').setValue(amount).onChange(v=>amount=v.trim()));
   new Setting(body).setName('Check prices').setDesc('Saved prices trigger immediately. Online checks send this ISBN to the selected shop while Obsidian is open. If blocked, OpenShelf switches to reminders. Reminders never contact a store.').addDropdown(d=>d.addOptions({'':'Saved prices only',remind:'Remind me to check',river:'River Bend Bookshop (experimental)',julia:'RJ Julia Booksellers (experimental)'}).setValue(source).onChange(v=>{source=v;frequency.settingEl.style.display=v?"":"none"}));
   const frequency=new Setting(body).setName('Frequency').addDropdown(d=>d.addOptions({'1':'Every 24 hours','7':'Every 7 days'}).setValue(String(days)).onChange(v=>days=Number(v)));
   frequency.settingEl.style.display=source?"":"none";
   const actions=new Setting(body);
   actions.addButton(btn=>btn.setButtonText('Save alert').setCta().onClick(async()=>{
     if(!/^\d{1,6}(?:\.\d{1,2})?$/.test(amount)||Number(amount)<=0)return new Notice('Enter a positive dollar amount.');
     const next={title:b.title,isbn:b.isbn,target:Math.round(Number(amount)*100),source,days:source?days:0,reminded:Date.now(),seen:{}};
     const prices=modal.priceLines??p.app.metadataCache.getFileCache(modal.file)?.frontmatter?.openshelf_prices;
     const current=p.config.watches[b.isbn];
     if(w!==current){draw();return new Notice('Alert changed. Review the latest settings.')}
     seedPrices(next,current,prices);
     if(source&&current?.source===source){
       for(const k of ['needsReview','checked','offer','history','error','retries','retryAt','reminded','revision'])next[k]=current[k];
     }
     if(p.config.paused[source]){next.pause=p.config.paused[source];next.needsReview=true}
     p.config.watches[b.isbn]=next;
     await persist(p);draw();new Notice('Price alert saved. Existing prices set the baseline.');
   }));
   if(w?.source&&Object.hasOwn(priceSources,w.source))actions.addButton(btn=>btn.setButtonText(w.pause?'Retry and resume shop on success':blocked(w)?'Retry once':'Check now').onClick(async()=>{
     if(Date.now()-(w.checked||0)<60000)return new Notice('Please wait one minute before checking again.');
     if(!await checkWatch(p,w))return new Notice('Another check is running.');
     draw();
   }));
   if(w)actions.addButton(btn=>btn.setButtonText('Stop watching').onClick(async()=>{delete p.config.watches[b.isbn];await persist(p);draw()}));
 }
 draw();
}
class AlertList extends Modal{
 constructor(p){super(p.app);this.p=p}
 onOpen(){
   this.setTitle('Price alerts');
   const p=this.p,el=this.contentEl;el.empty();
   new Setting(el).setName('Try a sample alert').setDesc('This example won’t save a watch or contact a store.').addButton(btn=>btn.setButtonText('Preview alert').onClick(()=>new Notice(['Example only','Price drop · $28.00 → $19.99 · Target $20.00','The Midnight Library · 9780525559474','River Bend Bookshop · New · In stock'].join('\n'),12000)));
   const watches=Object.values(p.config.watches).sort((a,b)=>Number(!!b.needsReview)-Number(!!a.needsReview));
   if(!watches.length)el.createEl('p',{text:'Open a book with an ISBN, choose Stores & prices, then set a target.'});
   const unique=watchableBooks(p.app);
   for(const w of watches){
     const row=new Setting(el).setName((!unique(w)?'Paused · Check ISBN · ':w.needsReview?'Review due · ':'')+w.title).setDesc('$'+(w.target/100).toFixed(2)+' or less · '+priceWatchLabel(w)+(w.error?' · '+w.error:''));
     row.addButton(btn=>btn.setButtonText('Review prices').onClick(()=>{
       const books=libraryBooks(p.app).filter(b=>b.isbn===w.isbn);
       if(books.length!==1)return new Notice('Open the matching book directly in your library.');
       this.close();new ShelfModal(p,books[0],true,books[0].file).open();
     }));
     row.addButton(btn=>btn.setButtonText('Stop').onClick(async()=>{delete p.config.watches[w.isbn];await persist(p);this.onOpen()}));
   }
   el.createEl('h3',{text:'Recent alerts'});
   for(const x of p.config.alerts){
     const row=new Setting(el).setName(x.message).setDesc([x.title,x.store,x.condition,x.stock,x.date].join(' · '));
     row.addButton(btn=>btn.setButtonText('View offers').onClick(()=>{
       const b=libraryBooks(p.app).find(b=>b.isbn===x.isbn);
       if(!b)return new Notice('This edition is no longer in the library.');
       this.close();new ShelfModal(p,b,true,b.file).open();
     }));
   }
 }
}
