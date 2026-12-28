function mergeStores(existing,raw){
 const rows=[],seen=new Set(existing.map(([,u])=>new URL(u).href));
 for(const [i,line] of raw.split(/\r?\n/).entries()){
   if(!line.trim())continue;
   const pair=line.match(/^\s*(?:(.*?)\s*(?:\||\t)\s*)?(https:\/\/\S+)\s*$/i);
   if(!pair)throw Error('Check line '+(i+1)+'. Use Name | https://example.org/search?q={query}');
   const [,label,url]=pair;
   storeUrl(url,{title:'Book'});
   const u=new URL(url);
   if(seen.has(u.href))continue;
   seen.add(u.href);rows.push([clean(label||u.hostname,100),url]);
 }
 return [...rows,...existing];
}
function setupStores(plugin,el,refresh){
 el.createEl('p',{text:'Add as many HTTPS sites as you like. Paste one per line. Use {query} for an ISBN or title search. Custom sites open only when you choose them.'});
 const bulk=el.createEl('textarea',{cls:'os-bulk',attr:{rows:'3',placeholder:'My bookshop | https://example.org/search?q={query}\nhttps://example.org/','aria-label':'Bookstore websites'}});
 const add=el.createEl('button',{text:'Add websites',cls:'mod-cta'});
 add.onclick=async()=>{
   try{
     const next=mergeStores(plugin.custom,bulk.value);
     const diff=next.length-plugin.custom.length;
     if(!diff)return new Notice('No new websites found.');
     plugin.config.custom=plugin.custom=next;await persist(plugin);
     new Notice('Added '+diff+' websites.');refresh();
   }catch(e){new Notice(e.message)}
 };
 const filter=el.createEl('input',{cls:'os-bulk',attr:{type:'search',placeholder:'Find a saved bookstore'}});
 const list=el.createDiv();
 let limit=20;
 function draw(){
   list.empty();
   const matches=plugin.custom.filter(pair=>pair.join(' ').toLowerCase().includes(filter.value.toLowerCase()));
   list.createEl('small',{text:matches.length+' saved websites'});
   for(const pair of matches.slice(0,limit)){
     const row=new Setting(list).setName(pair[0]).setDesc(pair[1]);
     row.addButton(btn=>btn.setButtonText('Pin first').onClick(async()=>{
       plugin.custom.splice(plugin.custom.indexOf(pair),1);plugin.custom.unshift(pair);await persist(plugin);draw();
     }));
     row.addButton(btn=>btn.setButtonText('Remove').onClick(async()=>{
       plugin.custom.splice(plugin.custom.indexOf(pair),1);await persist(plugin);draw();
     }));
   }
   if(matches.length>limit)list.createEl('button',{text:'Show more'}).onclick=()=>{limit+=20;draw()};
 }
 filter.oninput=()=>{limit=20;draw()};draw();
}
function compareSection(modal,b){
 const el=modal.contentEl;
 borrowSection(modal,b);
 watchUI(modal,b);
 const fm=modal.file&&modal.app.metadataCache.getFileCache(modal.file)?.frontmatter;
 const raw=fm?.openshelf_prices;
 const box=el.createEl('details',{cls:'os-watch'});
 const history=el.createEl('details',{cls:'os-watch'});
 modal.refreshPrices=(lines,past)=>{
   const changes=Array.isArray(past)?past.slice(-100).map(readPrice).filter(Boolean).reverse():[];
   history.empty();history.hidden=!changes.length;
   if(changes.length){
     history.createEl('summary',{text:'Price history · '+changes.length+(changes.length===1?' previous offer':' previous offers')});
     history.createEl('small',{text:'Last 100 changes to saved prices. Dates show when you recorded each offer.'});
     for(const q of changes)history.createEl('p',{text:q.date+' · $'+q.amount+' · '+q.condition+' · '+q.stock+' · '+q.store});
   }
   const rows=Array.isArray(lines)?lines.map(readPrice).filter(Boolean):[];
   box.empty();box.hidden=!rows.length;
   if(!rows.length)return;
   box.createEl('summary',{text:'Compare saved prices · '+rows.length});
   box.createEl('small',{text:'USD before shipping and tax. Confirm rental period and return terms with the seller.'});
   for(const c of conditions){
     const group=rows.filter(x=>x.condition===c).sort((x,y)=>Number(x.amount)-Number(y.amount));
     if(group.length)box.createEl('h3',{text:c});
     for(const q of group){
       const old=changes.find(x=>x.condition===q.condition&&x.store===q.store);
       const delta=old?Math.round(q.amount*100)-Math.round(old.amount*100):0;
       const trend=delta?' · $'+(Math.abs(delta)/100).toFixed(2)+(delta<0?' less':' more')+' than previously recorded':'';
       box.createEl('p',{text:'$'+q.amount+' · '+q.store+' · '+q.stock+' · '+q.date+trend});
     }
   }
 };
 modal.refreshPrices(raw,fm?.openshelf_price_history);
}
class HighlightModal extends Modal{
 constructor(p,b){super(p.app);this.book=b}
 onOpen(){
   const b=this.book,el=this.contentEl;
   this.setTitle('Save a highlight');
   el.createEl('p',{text:b.title});
   const text=el.createEl('textarea',{cls:'os-bulk',attr:{rows:6,maxlength:4000,placeholder:'Passage or study note','aria-label':'Highlight'}});
   const location=el.createEl('input',{cls:'os-bulk',attr:{maxlength:120,placeholder:'Page, chapter or location','aria-label':'Location'}});
   if(b.page)location.value=b.percent?b.page+'%':'p. '+b.page;
   const save=el.createEl('button',{text:'Save to book note',cls:'mod-cta'});
   save.onclick=async()=>{
     if(!text.value.trim())return new Notice('Enter a passage.');
     save.disabled=true;
     try{
       await this.app.vault.process(b.file,md=>{
         const block=md.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
         const current=block&&require('obsidian').parseYaml(block[1]);
         if(current?.openshelf!==true||clean(current.title,200)!==b.title)throw Error('Reopen the book before saving.');
         return appendHighlight(md,text.value.trim(),location.value.trim());
       });
       this.close();new Notice('Highlight saved.');
     }catch(e){new Notice(e.message);save.disabled=false}
   };
   text.focus();
 }
}
class StatsModal extends Modal{
 constructor(p){super(p.app);this.p=p}
 onOpen(){
   const p=this.p,el=this.contentEl,year=new Date().getFullYear();
   const stats=readingStats(libraryBooks(p.app),year);
   this.setTitle('Reading in '+year);
   const goal=p.config.goal;
   el.createEl('h2',{text:stats.yearCount+(goal?' of '+goal:'')+' books finished this year'});
   if(goal){const bar=el.createEl('progress',{cls:'os-bulk'});bar.max=goal;bar.value=stats.yearCount}
   el.createEl('p',{text:stats.reading+' reading · '+stats.finished+' finished overall · '+stats.pages+' pages tracked'});
   el.createEl('small',{text:'Annual totals count dated completions. Page totals are based on recorded progress, excluding percentages.'});
   let value=String(goal||'');
   new Setting(el).setName('Annual book goal').setDesc('Clear to turn off.').addText(t=>t.setValue(value).onChange(v=>value=v.trim())).addButton(btn=>btn.setButtonText('Save goal').onClick(async()=>{
     if(value&&!/^[1-9]\d{0,4}$/.test(value))return new Notice('Enter a positive whole number.');
     p.config.goal=Number(value);await persist(p);el.empty();this.onOpen();
   }));
 }
}

function openGuide(plugin){
 const guide=new Modal(plugin.app);
 guide.setTitle('Your first shelf');
 const el=guide.contentEl;
 for(const [heading,text] of [
   ['1 · Add an edition','Choose Add book or capture a book with the Chrome extension. Check the ISBN and format. Cover downloads are optional.'],
   ['2 · Make a reading plan','Open a cover to choose a shelf and course. Enter total pages and a Read by date to see your daily pace. Set a yearly goal in Stats.'],
   ['3 · Borrow or buy','Use Libraries to save catalogs and pick a favorite. In Stores & prices, search by ISBN or title. Record a loan or hold for each library in the book editor. Use Loans & holds to filter by library.'],
   ['4 · Compare offers','Save a USD price per shop and condition. Changes appear in Price history. Save a target to see alerts. Custom sites open only when selected.'],
   ['5 · Choose what goes online','Online checks are optional. While Obsidian is open they share the ISBN with one supported store daily or weekly. A blocked shop switches to reminders. To use your own shops, open OpenShelf settings.']
 ]){
   el.createEl('h3',{text:heading});el.createEl('p',{text});
 }
 el.createEl('button',{text:'Add a book',cls:'mod-cta'}).onclick=()=>{guide.close();new ShelfModal(plugin,{}).open()};
 guide.open();
}
