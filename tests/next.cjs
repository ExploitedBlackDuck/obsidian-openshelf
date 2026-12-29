const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs');
const notices=[];
const {clearBaseline,listingPrice,remindDue,priceWatchLabel,mergeStores,catalogLinks,due,checkWatch,preferences,recordOffer,extractOffer,scanBars,changePrice,priceLine,manualOffer,stores}=new Function('module','require',fs.readFileSync('openshelf/main.js','utf8')+'\nreturn {clearBaseline,listingPrice,remindDue,priceWatchLabel,mergeStores,catalogLinks,due,checkWatch,preferences,recordOffer,extractOffer,scanBars,changePrice,priceLine,manualOffer,stores}')({},()=>({Plugin:class{},PluginSettingTab:class{},Modal:class{},Notice:class{constructor(s){notices.push(s)}}}));
const isbn='9780525559474',book={isbn,title:'Test'},watch=()=>({...book,source:'river',target:2000,days:1}),q={store:'Test',amount:'19.99',condition:'New',stock:'In stock'};
test('1,000 custom sites, legacy preferences, duplicate removal, HTTPS and library links',()=>{
 const raw=Array.from({length:1000},(_,i)=>'Shop '+i+' | https://store'+i+'.example/search?q={query}').join('\n');
 const old=preferences([['Store','https://shop.example/']]);
 const list=mergeStores(old.custom,raw+'\n'+raw);
 assert.equal(list.length,1001);assert.ok(stores(book,list).some(x=>x.url==='https://store999.example/search?q='+isbn));
 assert.throws(()=>mergeStores([],raw+'\nhttp://example.org'));
 assert.equal(catalogLinks({title:'A & B'},'https://example.org/find/{query}')[0].url,'https://example.org/find/A%20%26%20B');
});
test('no polling by default, daily and weekly deadlines',()=>{
 const t=10000;
 for(const days of [1,7]){
   const w={...watch(),days,checked:t};
   assert.ok(!due(w,t+days*86400000-1));assert.ok(due(w,t+days*86400000));
 }
 assert.ok(!due({...watch(),source:''},t));assert.ok(!due({...watch(),source:'custom'},t));
});
test('threshold, repeated prices, rental and stock exclusions',()=>{
 const w=watch();
 for(const offer of [{...q,amount:28},{...q,condition:'Rental'},{...q,stock:'Out of stock'}])assert.equal(recordOffer(w,offer),null);
 assert.equal(recordOffer(w,q).message,'Price drop · $28.00 → $19.99 · Target $20.00');
 assert.equal(recordOffer(w,q),null);assert.equal(recordOffer(w,{...q,amount:20}),null);
 assert.match(recordOffer(w,{...q,store:'Other',amount:20}).message,/Target reached/);
});
test('exact edition and unambiguous price only',()=>{
 const html='<span>ISBN: '+isbn+'</span> Current price: $19.99 In stock';
 assert.equal(extractOffer(html,isbn).amount,'19.99');
 assert.throws(()=>extractOffer(html+html,isbn));
 assert.throws(()=>extractOffer(html,'9780143127741'));
 assert.equal(extractOffer(html+' Sold out',isbn).stock,'Out of stock');
});
test('blocked requests keep previous price and stopped watch drops results',async()=>{
 const w=watch(),p={controller:new AbortController(),config:preferences({watches:{[isbn]:w}}),saveData:async()=>{}};
 await checkWatch(p,w,async()=>q);
 assert.equal(p.config.alerts.length,1);
 await checkWatch(p,w,async()=>{throw Error('HTTP 403')});
 assert.equal(w.error,'HTTP 403');assert.equal(w.offer,q);assert.ok(!due(w,Date.now()));
 await checkWatch(p,w,async()=>{delete p.config.watches[isbn];return {...q,amount:'10'}});
 assert.equal(w.offer,q);assert.equal(p.config.alerts.length,1);
});
test('new, used and rental coexist at one seller and manual saves alert immediately',async()=>{
 const f={openshelf:true,isbn},p={config:preferences({watches:{[isbn]:watch()}}),saveData:async()=>{}};
 for(const c of ['New','Used','Rental']){
   const line=priceLine(18,c,'In stock','2026-12-26','Shop');
   changePrice(f,book,'Shop',undefined,line);await manualOffer(p,book,line);
 }
 assert.equal(f.openshelf_prices.length,3);assert.equal(p.config.alerts.length,2);
 changePrice(f,book,'Shop',f.openshelf_prices[1],undefined);assert.equal(f.openshelf_prices.length,2);
});
test('EAN-13 synthetic horizontal scan, reverse and wrong checksum',()=>{
 const bits='101'+'0111011'+'0001001'+'0100111'+'0110001'+'0011011'+'0110001'+'01010'+'1001110'+'1001110'+'1110100'+'1011100'+'1000100'+'1011100'+'101';
 const row=s=>[...'0000000000'+s+'0000000000'].flatMap(x=>Array(4).fill(x==='1'?0:255));
 assert.equal(scanBars(row(bits)),isbn);assert.equal(scanBars(row(bits).reverse()),isbn);
 assert.equal(scanBars(row(bits.slice(0,-10)+'1001110101')),'');
});
test('standalone dollar format and labeled price match only one ISBN',()=>{
 const page='$28.00\nFormat: Hardcover\nPublish Date: September 29, 2020\nPublisher: Viking\nISBN:\n9780525559474';
 assert.equal(listingPrice(page,isbn).amount,'28.00');
 assert.equal(listingPrice('Price: $19.99 ISBN-13: 978-0-525-55947-4',isbn).amount,'19.99');
 for(const bad of ['CAD ','Rent ','Was ','List price: ','Shipping ','Member price: ','$9.99 ','ISBN: 9780143127741 '])
   assert.throws(()=>listingPrice(bad+page,isbn));
 assert.throws(()=>listingPrice(page,'9780143127741'));
 assert.equal(listingPrice(page+' Not available to order',isbn).stock,'Out of stock');
});
test('blocked and reminder-only watches never poll and reminders respect the last check',()=>{
 for(const days of [1,7])for(const error of ['HTTP 403 · Check in browser','HTTP 429','HTTP 401','']){
   const w={...watch(),days,checked:1000,source:error?'river':'remind',error};
   assert.equal(due(w,Number.MAX_SAFE_INTEGER),false);
   assert.match(priceWatchLabel(w),/reminder/);
   const now=1000+86400000*days;
   assert.ok(!remindDue(w,now-1));assert.ok(remindDue(w,now));
   w.reminded=now;assert.ok(!remindDue(w,now+1));
 }
});
test('newer saved quote wins over an outstanding network response',async()=>{
 const w=watch(),p={controller:new AbortController(),config:preferences({watches:{[isbn]:w}}),saveData:async()=>{}};
 await checkWatch(p,w,async()=>{
   await manualOffer(p,book,priceLine(28,'New','In stock','2026-12-26','Test'));
   return q;
 });
 assert.equal(w.seen['Test / New'],2800);assert.equal(p.config.alerts.length,0);
});
test('declined request leaves a review task until the user records a price',async()=>{
 const w=watch(),p={controller:new AbortController(),config:preferences({watches:{[isbn]:w}}),saveData:async()=>{}};
 await checkWatch(p,w,async()=>{throw Error('HTTP 403')});
 assert.equal(w.needsReview,true);
 await manualOffer(p,book,priceLine(28,'New','In stock','2026-12-26','Test'));
 assert.equal(w.needsReview,false);assert.equal(due(w,Date.now()+864000000),false);
});
test('shop pause survives reload across titles and clears only on successful manual retry',async()=>{
 const w=watch(),second={...watch(),isbn:'9780143127741'},other={...watch(),source:'julia',isbn:'9780000000002'};
 const p={controller:new AbortController(),config:preferences({watches:{[isbn]:w,[second.isbn]:second,[other.isbn]:other}}),saveData:async()=>{}};
 await checkWatch(p,w,async()=>{throw Error('HTTP 403')});
 assert.equal(due(second,Date.now()),false);
 assert.ok(due(other,Date.now()));
 p.config=preferences(JSON.parse(JSON.stringify(p.config)));
 assert.equal(due(p.config.watches[second.isbn],Date.now()),false);
 await checkWatch(p,p.config.watches[isbn],async()=>q);
 assert.ok(due(p.config.watches[second.isbn],Date.now()));
});
test('temporary failures retry after an hour and six hours, then revert to normal schedule',async()=>{
 const w={...watch(),days:7},p={controller:new AbortController(),config:preferences({watches:{[isbn]:w}}),saveData:async()=>{}};
 for(const hours of [1,6,168]){
   await checkWatch(p,w,async()=>{throw Error('HTTP 503')});
   assert.ok(!due(w,w.checked+hours*3600000-1));
   assert.ok(due(w,Date.now()+hours*3600000));
 }
});
test('removing an incorrect baseline allows a subsequent target alert',async()=>{
 const w=watch(),p={config:preferences({watches:{[isbn]:w}}),saveData:async()=>{}};
 const line=priceLine(1.99,'New','In stock','2026-12-26','Test');
 await manualOffer(p,book,line);
 await clearBaseline(p,book,line);
 assert.ok(recordOffer(w,q));
});
test('Successful checks retain only changed online offers, separate from manual prices',async()=>{
 const w=watch(),p={config:preferences({watches:{[isbn]:w}}),controller:new AbortController(),saveData:async()=>{}};
 for(const amount of ['22.00','22.00','21.00','20.50'])await checkWatch(p,w,async()=>({...q,amount}));
 assert.deepEqual(w.history.map(x=>x.amount),['22.00','21.00']);
 assert.equal(w.offer.amount,'20.50');
});
test('Removed or duplicate ISBNs suspend background checks',()=>{
 const eligible=new Function('module','require',fs.readFileSync('openshelf/main.js','utf8')+'\nreturn watchableBooks')({},()=>({Plugin:class{},PluginSettingTab:class{},Modal:class{}}));
 const files=[],app={vault:{getAbstractFileByPath:()=>({children:files})},metadataCache:{getFileCache:()=>({frontmatter:{...book,openshelf:true}})}};
 assert(!eligible(app)(watch()));files.push({extension:'md',stat:{ctime:1}});assert(eligible(app)(watch()));
 files.push({extension:'md',stat:{ctime:2}});assert(!eligible(app)(watch()));
});

test('Duplicate ISBN never starts a check or records an attempt',async()=>{
 const w=watch(),f={openshelf:true,isbn,title:'Sample'};
 const app={vault:{getAbstractFileByPath:()=>({children:[{extension:'md',stat:{ctime:1}},{extension:'md',stat:{ctime:2}}]})},metadataCache:{getFileCache:()=>({frontmatter:f})}};
 let writes=0,reads=0;
 const p={app,controller:new AbortController(),config:preferences({watches:{[isbn]:w}}),saveData:async()=>writes++};
 assert.equal(await checkWatch(p,w,async()=>{reads++;return q}),false);
 assert.equal(reads+writes,0);assert.equal(w.checked,undefined);assert.equal(p.busy,false);
});
test('Failure to persist a check leaves it eligible for retry',async()=>{
 const w=watch(),p={config:preferences({watches:{[isbn]:w}}),saveData:async()=>{throw Error('Disk full')}};
 await assert.rejects(checkWatch(p,w),/Disk full/);
 assert.equal(w.checked,undefined);assert.equal(p.busy,false);
});
test('Editing an alert uses saved prices and alerts only once on the next drop',()=>{
 const seed=new Function('module','require',fs.readFileSync('openshelf/main.js','utf8')+'\nreturn seedPrices')({},()=>({Plugin:class{},Modal:class{},PluginSettingTab:class{}}));
 const current=watch(),next=watch();recordOffer(current,{...q,amount:15});
 seed(next,current,[priceLine(19,'New','In stock','2026-12-27','Test')]);
 assert.equal(recordOffer(next,{...q,amount:19}),null);
 assert.match(recordOffer(next,{...q,amount:18}).message,/Price drop/);
 assert.equal(recordOffer(next,{...q,amount:18}),null);
});
