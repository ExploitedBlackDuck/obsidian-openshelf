const {Plugin, Modal, Notice, PluginSettingTab, Setting}=require('obsidian');
const clean=(s,n)=>String(s??'').replace(/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim().slice(0,n);
function isbn13(raw){
  const v=clean(raw,32).replace(/[ -]/g,'').toUpperCase();
  if(!v)return '';
  const check=s=>(10-[...s].reduce((a,c,i)=>a+Number(c)*(i%2?3:1),0)%10)%10;
  if(/^97[89]\d{10}$/.test(v)&&check(v.slice(0,12))===Number(v[12]))return v;
  if(/^\d{9}[0-9X]$/.test(v)&&[...v].reduce((a,c,i)=>a+(10-i)*(c==='X'?10:Number(c)),0)%11===0){
    const prefix='978'+v.slice(0,9);
    return prefix+check(prefix);
  }
  throw Error('Correct the ISBN or clear it to search by title.');
}
function sameEdition(original,current){
  try{return isbn13(original)===current}catch{return false}
}
function normalize(p){
  const title=clean(p.title,200);
  if(!title)throw Error('Enter a book title.');
  return {title,author:clean(p.author,140),format:clean(p.format,60),isbn:isbn13(p.isbn),asin:/^[A-Z0-9]{10}$/.test(p.asin)?p.asin:''};
}
function matchesShelf(p,name){
 const fields=['vault','shelf'].filter(k=>Object.hasOwn(p,k));
 return !!name&&fields.length>0&&fields.every(k=>p[k]===name);
}
function storeUrl(template,b){
  const q=b.isbn||[b.title,b.author].filter(Boolean).join(' ');
  const u=new URL(template);
  if(u.protocol!=='https:'||u.username||u.password||!/^https:\/\/[a-z0-9.-]+(\/|$)/i.test(template))throw Error('Use an HTTPS bookstore address.');
  if(template.includes('{query}')){
    const result=new URL(template.replaceAll('{query}',encodeURIComponent(q)));
    if(result.origin!==u.origin)throw Error('Invalid store address.');
    return result.href;
  }
  return u.href;
}
const river='https://riverbendbookshop.com/book/';
const juliaBase='https://rjjulia.com/book/';
function stores(b,custom){
  const local=[...custom,['River Bend Bookshop',river+'{query}']];
  const groups=[
    ['Local bookstores',local],
    ['Online bookstores',[
      ['Bookshop.org','https://bookshop.org/search?keywords={query}'],
      ['Powell’s Books','https://www.powells.com/searchresults?keyword={query}'],
      ['Barnes & Noble','https://www.barnesandnoble.com/s/{query}']]],
    ['Used and new copies',[
      ['ThriftBooks','https://www.thriftbooks.com/browse/?b.search={query}'],
      ['Better World Books','https://www.betterworldbooks.com/search/results?q={query}'],
      ['Half Price Books','https://www.hpb.com/search?q={query}'],
      ['AbeBooks',b.isbn?'https://www.abebooks.com/servlet/SearchResults?isbn={query}':'https://www.abebooks.com/servlet/SearchResults?kn={query}'],
      ['Alibris',b.isbn?'https://www.alibris.com/booksearch?isbn={query}':'https://www.alibris.com/booksearch?keyword={query}']]],
    ['Price comparison',[['BookFinder',b.isbn?'https://www.bookfinder.com/search/?isbn={query}&st=xl&ac=qr':'https://www.bookfinder.com/search/?keywords={query}&st=xl&ac=qr']]],
    ['Discover books and shops',[
      ['Book Riot','https://bookriot.com/?s={query}'],
      ['New England Bookstore Map','https://www.newenglandbooks.org/bookstoremap']]]
  ];
  const seen=new Set(),result=[];
  groups.forEach(([group,rows],index)=>{
    for(const [name,t] of rows){
      const edition=[river+'{query}',juliaBase+'{query}'].includes(t);
      const template=edition&&!b.isbn?new URL(t).origin:t;
      const url=storeUrl(template,index===4?{title:b.title,author:b.author}:b);
      if(seen.has(url))continue;
      seen.add(url);
      const mode=index===4?(name==='Book Riot'?'Articles':'Open map'):index===3?'Compare prices':
        !template.includes('{query}')?'Store website':edition?'Book page':'Search store';
      result.push({name,url,mode,group,online:index>0,seller:index<3});
    }
  });
  return result;
}
const conditions=['New','Used','Rental','Unspecified'];
const availability=['Check stock','Available to order','In stock','Out of stock'];
function priceLine(amount,condition,stock,date,store){
  const value=String(amount).trim();
  if(Number(value)<=0||!/^\d{1,6}(?:\.\d{1,2})?$/.test(value)||!conditions.includes(condition)||!availability.includes(stock))
    throw Error('Enter a USD price with up to two decimal places.');
  return [date,'USD '+Number(value).toFixed(2),condition,stock,store].join(' | ');
}
function readPrice(line){
  if(typeof line!=='string')return null;
  const [date,amount,condition,stock,...rest]=line.split(' | ');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^USD \d{1,6}\.\d{2}$/.test(amount)||!conditions.includes(condition)||!availability.includes(stock)||!rest.length)return null;
  return {date,amount:amount.slice(4),condition,stock,store:rest.join(' | ')};
}
function changePrice(f,b,store,prior,next){
  if(f.openshelf!==true||!b.isbn||isbn13(f.isbn)!==b.isbn)throw Error('Reopen the matching edition before saving.');
  const rows=f.openshelf_prices??[];
  if(!Array.isArray(rows))throw Error('Check the openshelf_prices property in this note.');
  const target=readPrice(next||prior);
  if(!target||target.store!==store)throw Error('Check the store and price.');
  const match=line=>{const q=readPrice(line);return q?.store===store&&q.condition===target.condition};
  const matches=rows.filter(match);
  if(matches.length>1||matches[0]!==prior)throw Error('Prices changed. Reopen this book.');
  if(next&&prior){
    const old=readPrice(prior);
    if(old.amount!==target.amount||old.stock!==target.stock){
      const history=f.openshelf_price_history===undefined?[]:f.openshelf_price_history;
      if(!Array.isArray(history)||history.some(item=>!readPrice(item)))throw Error('Check the price history in this note before saving.');
      f.openshelf_price_history=[...history,prior].slice(-100);
    }
  }
  const others=rows.filter(line=>!match(line));
  if(next)others.push(next);
  if(others.length)f.openshelf_prices=others;
  else delete f.openshelf_prices;
}
function quoteControls(modal,b,row,name,url){
  const file=modal.file;
  if(!file||!b.isbn)return;
  const store=clean(name,100)+' ('+new URL(url).hostname+')';
  const raw=modal.priceLines??modal.app.metadataCache.getFileCache(file)?.frontmatter?.openshelf_prices;
  let quotes=Array.isArray(raw)?raw.filter(line=>readPrice(line)?.store===store):[];
  let prior=quotes.at(-1);
  const price=row.nameEl.createSpan({cls:'openshelf-price'});
  const summary=row.descEl;
  const editor=row.settingEl.createEl('form',{cls:'openshelf-quote'});
  editor.hidden=true;
  const field=(tag,label)=>{
    const wrap=editor.createEl('label',{text:label});
    return wrap.createEl(tag,{attr:{'aria-label':label+' for '+name}});
  };
  const amount=field('input','Price (USD)');
  amount.inputMode='decimal';amount.placeholder='0.00';amount.maxLength=9;
  const condition=field('select','Condition'),stock=field('select','Availability');
  for(const c of conditions)condition.createEl('option',{text:c,value:c});
  for(const a of availability)stock.createEl('option',{text:a,value:a});
  const save=editor.createEl('button',{text:'Save price',cls:'mod-cta',attr:{type:'submit'}});
  const remove=editor.createEl('button',{text:'Clear price',attr:{type:'button'}});
  const toggle=row.controlEl.createEl('button',{attr:{'aria-label':'Price for '+name}});
  const paste=editor.createEl('details',{cls:'os-paste'});
  paste.createEl('summary',{text:'Paste a bookstore listing'});
  paste.createEl('small',{text:'Copy a single USD price, Format and ISBN from '+new URL(url).hostname+'. The text stays here and won’t be saved.'});
  const input=paste.createEl('textarea',{cls:'os-bulk',attr:{rows:4,maxlength:16000,'aria-label':'Listing from '+name}});
  const review=paste.createEl('button',{text:'Review price',attr:{type:'button'}});
  const feedback=paste.createEl('p',{attr:{role:'status'}});
  let pasted=false;
  input.oninput=()=>{pasted=false;feedback.textContent='';save.disabled=!!input.value.trim()};
  review.onclick=()=>{
    try{
      const offer=listingPrice(input.value,b.isbn);
      // Keep the existing condition when editing a purchase offer.
      if(condition.value==='Rental')condition.value=offer.condition;
      condition.onchange();
      amount.value=offer.amount;stock.value=offer.stock;
      feedback.textContent='ISBN '+b.isbn+' matches. Confirm $'+offer.amount+' at '+name+', condition and stock before saving.';
      input.value='';pasted=true;save.disabled=false;
      amount.focus();
    }catch(e){feedback.textContent=e.message}
  };
  function resetPaste(){pasted=false;save.disabled=false;input.value='';feedback.textContent='';paste.open=false}
  function display(){
    resetPaste();
    const q=readPrice(prior);
    price.textContent=q?'$'+q.amount:'';
    summary.textContent=q?[q.condition,q.stock,q.date].join(' · '):new URL(url).hostname;
    amount.value=q?.amount||'';condition.value=q?.condition||'Unspecified';stock.value=q?.stock||'Check stock';
    remove.hidden=!q;
    toggle.textContent=editor.hidden?(q?'Edit':'Add price'):'Cancel';
    toggle.setAttribute('aria-expanded',String(!editor.hidden));
  }
  toggle.onclick=()=>{editor.hidden=!editor.hidden;prior=quotes.at(-1);display();if(!editor.hidden)amount.focus()};
  condition.onchange=()=>{
    const c=condition.value;
    prior=quotes.find(line=>readPrice(line).condition===c);
    const q=readPrice(prior);
    if(pasted){remove.hidden=true;return}
    if(q){amount.value=q.amount;stock.value=q.stock}
    else if(quotes.length){amount.value='';stock.value='Check stock'}
    remove.hidden=!q;
  };
  async function write(clear){
    if(save.disabled||input.value.trim())return;
    save.disabled=remove.disabled=toggle.disabled=true;
    try{
      const today=new Date().toLocaleDateString('sv-SE');
      const next=clear?undefined:priceLine(amount.value,condition.value,stock.value,today,store);
      const original=prior;
      let lines,history;
      await modal.app.fileManager.processFrontMatter(file,f=>{
        changePrice(f,b,store,prior,next);
        lines=[...(f.openshelf_prices||[])];history=f.openshelf_price_history;
      });
      quotes=lines.filter(line=>readPrice(line)?.store===store);
      prior=quotes.at(-1);editor.hidden=true;display();
      modal.priceLines=lines;modal.refreshPrices?.(lines,history);
      if(next)await manualOffer(modal.plugin,b,next);
      else await clearBaseline(modal.plugin,b,original);
    }catch(err){new Notice(err.message)}
    finally{save.disabled=remove.disabled=toggle.disabled=false}
  }
  editor.onsubmit=e=>{e.preventDefault();write(false)};
  remove.onclick=()=>write(true);
  display();
}
function coverKey(s){
  return typeof s==='string'&&/^[A-Za-z0-9+-]{6,48}$/.test(s)?s:'';
}
function downloadCover(key){
  if(!coverKey(key))throw Error('Invalid cover reference');
  const limit=1500000;
  return new Promise((resolve,reject)=>{
    // No redirects, account cookies, referrers or arbitrary URLs.
    const request=require('https').get('https://m.media-amazon.com/images/I/'+key+'._SY600_.jpg',res=>{
      if(res.statusCode!==200||res.headers['content-type']?.split(';')[0]!=='image/jpeg'||Number(res.headers['content-length'])>limit){
        res.destroy();reject(Error('Unexpected cover response'));return;
      }
      const chunks=[];
      let bytes=0;
      res.on('error',reject);
      res.on('data',part=>{
        bytes+=part.length;
        if(bytes>limit){res.destroy(Error('Cover is too large'));return}
        chunks.push(part);
      });
      res.on('end',()=>{
        const data=Buffer.concat(chunks);
        if(data.length<512||data[0]!==255||data[1]!==216||data[2]!==255){reject(Error('Invalid JPEG'));return}
        resolve(data.buffer.slice(data.byteOffset,data.byteOffset+data.length));
      });
    });
    const timer=setTimeout(()=>request.destroy(Error('Cover timed out')),9000);
    request.on('error',reject);
    request.on('close',()=>clearTimeout(timer));
  });
}
function checkJpegSize(bytes){
  const a=new Uint8Array(bytes),word=i=>a[i]*256+a[i+1];
  if(word(0)!==0xffd8)throw Error('Invalid JPEG');
  let i=2;
  while(i<a.length&&a[i]===255){
    while(a[i]===255)i++;
    const marker=a[i++],length=word(i);
    if(marker===0xda||marker===0xd9||!(length>=2)||i+length>a.length)break;
    if(marker>=0xc0&&marker<=0xcf&&![0xc4,0xc8,0xcc].includes(marker)){
      const h=word(i+3),w=word(i+5);
      if(length<11||w<50||h<80||w*h>2000000)throw Error('Invalid dimensions');
      return;
    }
    i+=length;
  }
  throw Error('Invalid JPEG header');
}
const pendingCovers=new WeakMap();
function saveCover(v,key){
  if(!pendingCovers.has(v))pendingCovers.set(v,new Map());
  const pending=pendingCovers.get(v);
  if(!pending.has(key))pending.set(key,writeCover(v,key).finally(()=>pending.delete(key)));
  return pending.get(key);
}
async function writeCover(v,key){
  const path='OpenShelf/Covers/'+key+'.jpg';
  if(!coverKey(key))throw Error('Invalid image ID');
  if(!v.getAbstractFileByPath(path)){
    const bytes=await downloadCover(key);
    checkJpegSize(bytes);
    const img=await createImageBitmap(new Blob([bytes],{type:'image/jpeg'}));
    try{
      if(img.width<50||img.height<80||img.width*img.height>2000000)throw Error('Invalid dimensions');
    }finally{img.close()}
    if(!v.getAbstractFileByPath('OpenShelf/Covers')){
      try{await v.createFolder('OpenShelf/Covers')}
      catch(e){if(!v.getAbstractFileByPath('OpenShelf/Covers'))throw e}
    }
    if(!v.getAbstractFileByPath(path))await v.createBinary(path,bytes);
  }
  return path;
}
function note(b){
  const props={openshelf:true,status:'wishlist',...b};
  if(b.asin)props.source='https://www.amazon.com/dp/'+b.asin;
  return ['---',...Object.entries(props).map(([k,v])=>k+': '+JSON.stringify(v)),'---','','# '+b.title.replace(/[!#*_[\]<>~`|\\$]/g,'\\$&'),'',...(b.cover&&/^OpenShelf\/Covers\/[A-Za-z0-9+-]{6,48}\.jpg$/.test(b.cover)?['![['+b.cover+'|200]]','']:[]),'Use **OpenShelf: Find this book** from the command palette to search stores.','','## Notes',''].join('\n');
}
class ShelfModal extends Modal{
  onClose(){this.availability?.abort()}
  constructor(plugin,p,existing=false,file=null){super(plugin.app);this.plugin=plugin;this.book=p;this.existing=existing;this.file=file}
  onOpen(){
    const el=this.contentEl;
    if(this.existing)return this.results(normalize(this.book));
    this.setTitle('Save to '+this.app.vault.getName());
    const data={asin:this.book.asin};
    let isbnField;
    for(const k of ['title','author','isbn','format']){
      data[k]=clean(this.book[k],k==='title'?200:140);
      new Setting(el).setName(k==='isbn'?'ISBN':k[0].toUpperCase()+k.slice(1)).addText(t=>{if(k==='isbn')isbnField=t;t.setValue(data[k]).onChange(v=>data[k]=v)});
    }
    if(!this.book.asin)scanInput(el,isbnField,data);
    const key=coverKey(this.book.cover);
    const capturedISBN=data.isbn;
    let includeCover=false;
    if(key)new Setting(el).setName('Save cover art').setDesc('Download a JPEG from Amazon when you save. The cover stays in your vault for offline reading.').addToggle(t=>t.setValue(false).onChange(v=>includeCover=v));
    el.createEl('p',{text:'Save in OpenShelf/Wishlist. No store is contacted until you choose one.'});
    new Setting(el).addButton(btn=>btn.setButtonText('Save & find bookstores').setCta().onClick(async()=>{
      btn.setDisabled(true);
      try{
        const b=normalize(data);
        if(!sameEdition(capturedISBN,b.isbn)){
          b.asin='';
          if(includeCover&&key)new Notice('ISBN changed. The original cover was skipped.');
        }
        this.file=await this.plugin.saveBook(b,includeCover&&b.asin?key:null);
        this.results(b);
      }catch(e){new Notice(e.message);btn.setDisabled(false)}
    }));
  }
  results(b){
    const el=this.contentEl;el.empty();this.setTitle(b.title);
    el.createEl('p',{text:[b.author,b.format,b.isbn?'ISBN '+b.isbn:'Title search'].filter(Boolean).join(' · ')});
    this.modalEl.addClass('openshelf-compare');
    compareSection(this,b);
    el.createEl('small',{text:b.isbn?'Prices you record are saved in this note with today’s date. Check shipping and tax separately.':'Add an ISBN to compare prices for the same edition.'});
    const destinations=stores(b,this.plugin.custom);
    if(b.isbn&&!destinations.some(x=>x.url===juliaBase+b.isbn))
      destinations.splice(this.plugin.custom.length+1,0,{name:'RJ Julia Booksellers',url:juliaBase+b.isbn,mode:'Book page',group:'Local bookstores',seller:true});
    const search=el.createEl('input',{cls:'os-bulk',attr:{type:'search',placeholder:'Find a bookstore or website','aria-label':'Find a bookstore or website'}});
    const results=el.createDiv();
    let limit=25;
    const draw=()=>{
    results.empty();
    const selected=destinations.filter(x=>(x.name+' '+new URL(x.url).hostname).toLowerCase().includes(search.value.trim().toLowerCase()));
    const el=results;
    let section='';
    for(const {name,url,mode,group,seller} of selected.slice(0,limit)){
      if(section!==group){el.createEl('h3',{text:group});section=group}
      const row=new Setting(el).setName(name).setDesc(new URL(url).hostname);
      const link=row.controlEl.createEl('a',{text:mode,cls:'external-link openshelf-link',attr:{
        href:url,target:'_blank',rel:'noopener noreferrer',title:url,'aria-label':mode+' at '+name
      }});
      link.addEventListener('click',event=>{
        event.preventDefault();event.stopPropagation();
        window.open(url,'_blank','noopener,noreferrer');
      });
      if(seller)quoteControls(this,b,row,name,url);
      row.addButton(btn=>btn.setButtonText('Copy link').onClick(async()=>{
        try{await navigator.clipboard.writeText(url);new Notice('Copied link for '+name)}
        catch{new Notice('Select the address under Review search destinations.')}
      }));
    }
    if(!selected.length)el.createEl('p',{text:'No matching stores.'});
    if(selected.length>limit)el.createEl('button',{text:'Show more stores'}).onclick=()=>{limit+=25;draw()};
    const links=el.createEl('details');
    links.createEl('summary',{text:'Review search destinations'});
    for(const {name,url} of selected.slice(0,limit)){
      links.createEl('strong',{text:name});
      links.createEl('p',{text:url,cls:'openshelf-url'});
    }
    };
    search.oninput=()=>{limit=25;draw()};draw();
    el.createEl('small',{text:'Store website opens the homepage. Check the edition and pickup availability with the store.'});
  }
}
class StoreSettings extends PluginSettingTab{
  constructor(app,plugin){super(app,plugin);this.shelf=plugin}
  display(){
    const el=this.containerEl;el.empty();
    new Setting(el).setName('Library catalogs').setDesc('Choose your preferred library and manage catalog searches.').addButton(b=>b.setButtonText('My libraries').onClick(()=>new LibrariesModal(this.shelf).open()));
    el.createEl('h3',{text:'Your local bookstores'});
    setupStores(this.shelf,el,()=>this.display());
    const julia='https://rjjulia.com/book/{query}';
    if(!this.shelf.custom.some(([,u])=>u===julia)){
      new Setting(el).setName('RJ Julia Booksellers').setDesc('Madison, CT · Search by ISBN').addButton(btn=>btn.setButtonText('Add store').onClick(async()=>{
        this.shelf.custom.unshift(['RJ Julia Booksellers',julia]);
        await persist(this.shelf);this.display();
      }));
    }

  }
}
module.exports=class OpenShelf extends Plugin{
  async onload(){
    try{this.config=preferences(await this.loadData())}
    catch{
      new Notice('OpenShelf could not read its settings. Restore data.json and reload. No settings were overwritten.',12000);
      return;
    }
    this.custom=this.config.custom;
    startChecks(this);
    this.addCommand({id:'alerts',name:'Price alerts',callback:()=>new AlertList(this).open()});
    this.addCommand({id:'stats',name:'Reading statistics',callback:()=>new StatsModal(this).open()});
    registerLibrary(this);
    this.addCommand({id:'guide',name:'Quick start',callback:()=>openGuide(this)});
    this.addSettingTab(new StoreSettings(this.app,this));
    this.registerObsidianProtocolHandler('openshelf',p=>this.app.workspace.onLayoutReady(()=>this.review(p)));
    this.registerObsidianProtocolHandler('openshelf-price',params=>this.app.workspace.onLayoutReady(()=>reviewShop(this,params)));
    this.addCommand({id:'import',name:'Import copied book',callback:()=>{
      const modal=new Modal(this.app);
      modal.setTitle('Paste an OpenShelf link');
      const field=modal.contentEl.createEl('textarea',{attr:{rows:'5',placeholder:'obsidian://openshelf?…'}});
      new Setting(modal.contentEl).addButton(btn=>btn.setButtonText('Review').onClick(()=>{
        try{
          const {price,fields}=readImportLink(field.value);
          modal.close();
          if(price)reviewShop(this,fields);else this.review(fields);
        }catch{new Notice('Paste the link copied from OpenShelf.')}
      }));
      modal.open();
    }});
    this.addCommand({id:'add',name:'Add a book',callback:()=>new ShelfModal(this,{}).open()});
    this.addCommand({id:'find',name:'Find this book',callback:()=>{
      const f=this.app.workspace.getActiveFile();
      const b=f&&this.app.metadataCache.getFileCache(f)?.frontmatter;
      if(b?.openshelf!==true)return new Notice('Open a saved OpenShelf book first.');
      try{new ShelfModal(this,normalize(b),true,f).open()}catch(e){new Notice(e.message)}
    }});
  }
  review(p){
    if(p.v && p.v!=='1')return new Notice('Unsupported OpenShelf link version.');
    if(!matchesShelf(p,this.app.vault.getName()))return new Notice('Open the specified vault before importing.');
    new ShelfModal(this,p).open();
  }
  async saveBook(b,key){
    const v=this.app.vault, folder='OpenShelf/Wishlist';
    if(!v.getAbstractFileByPath(folder))await v.createFolder(folder);
    const id=b.isbn||b.asin||[b.title,b.author].join(' ').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim().slice(0,60).trim();
    if(!id)throw Error('Please add an ISBN or a more specific title.');
    const path=folder+'/Book '+id+'.md';
    let f=v.getAbstractFileByPath(path);
    if(f){
      const old=await v.read(f);
      const block=old.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
      const props=block&&require('obsidian').parseYaml(block[1]);
      const same=props?.openshelf===true&&(b.isbn?isbn13(props.isbn)===b.isbn:
        b.asin?String(props.asin)===b.asin:
        clean(props.title,200)===b.title&&clean(props.author,140)===b.author);
      if(!same)throw Error('A different note uses that filename. No changes made.');
      new Notice('Already saved. Opening the existing note.');
     }else{
      if(coverKey(key)){
        try{b.cover=await saveCover(v,key)}
        catch{new Notice('Cover unavailable. Saving the book without artwork.')}
      }
      f=await v.create(path,note(b));
    }
    const ws=this.app.workspace;
    await ws.getLeaf(ws.activeLeaf?.view?.getViewType()==='openshelf-library'?'tab':false).openFile(f);
    return f;
  }
};
module.exports.core={sameEdition,priceLine,readPrice,changePrice,coverKey,downloadCover,saveCover,isbn13,normalize,storeUrl,stores,note};

// Local illustrations. No book metadata is interpolated into SVG.
function illustration(content,box='0 0 200 300'){
  return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+box+'">'+content+'</svg>');
}
const repeatArt=(n,draw)=>Array.from({length:n},(_,i)=>draw(i)).join('');
const landscape=illustration(`
<defs><linearGradient id="sky" x2="0%" y2="100%"><stop stop-color="#295854"/><stop offset=".63" stop-color="#e9b978"/><stop offset="1" stop-color="#42706b"/></linearGradient>
<linearGradient id="veil"><stop stop-color="#153e39"/><stop offset=".58" stop-color="#153e39" stop-opacity="0"/></linearGradient>
<path id="fir" d="M0 0L-6 19 -3 18 -10 31 -5 30 -14 45 -2 44 -2 50 2 50 2 44 14 45 6 30 10 31 4 18 6 19Z"/></defs>
<path fill="url(#sky)" d="M0 0H700V300H0Z"/>
${repeatArt(52,i=>'<circle fill="#fff4cc" opacity=".7" cx="'+(i*137%700)+'" cy="'+(i*i*7%101)+'" r="'+(i%3*.4+.45)+'"/>')}
<circle cx="456" cy="111" r="53" fill="#ffe2a1"/>
<path fill="#789080" d="M0 90L290 89 365 134 420 118 482 147 579 78 700 128V205H0Z"/>
<path fill="#476f68" d="M0 110L200 77 325 135 454 168 540 135 586 140 700 83V199H0Z"/>
<path fill="#285551" d="M0 97L280 132 434 180 557 166 700 115V196H0Z"/>
<path fill="#6d9585" d="M0 194H700V300H0Z"/>
${repeatArt(66,i=>'<path stroke="#f7d799" opacity=".68" d="M'+(455+Math.sin(i*23)*i*1.6)+' '+(196+1.6*i)+'h'+(5+i%21)+'"/>')}
<g fill="#183f39"><path d="M700 150L470 213 700 232Z M0 130L402 224 0 262Z"/>
${repeatArt(95,i=>{let x=i*29%700,d=Math.max(0,Math.abs(x-442)-60);return '<use href="#fir" transform="translate('+x+' '+(222-d*.52-i%12)+') scale('+(.12+d*.007)+')"/>'})}</g>
<g fill="#0e302e"><path d="M700 191L445 300H700Z"/>
${repeatArt(31,i=>'<use href="#fir" transform="translate('+(490+i*7)+' '+(284-i*7-i%5*12)+') scale('+(.35+i*.08)+')"/>')}</g>
<path stroke="#193835" stroke-width="2" fill="none" d="M370 78q7 -1 11 5q4 -8 12 -9M395 59q6 0 9 4q4 -6 10 -7M407 93q4 -1 7 3q2 -5 8 -5"/>
<path fill="url(#veil)" d="M0 0H700V300H0Z"/>`,'0 0 700 300');
const jackets=[
 ['#193749','#ffe1a3','<circle cx="100" cy="169" r="49"/><path fill="#507d83" d="M0 210L66 145 99 185 161 128 200 174V300H0Z"/><path fill="#102c39" d="M0 181L56 215 136 167 200 193V300H0Z"/>'],
 ['#b44226','#fff0c9',repeatArt(23,i=>'<ellipse cx="100" cy="177" rx="34" ry="83" fill="none" stroke="currentColor" transform="rotate('+i*8+' 100 177)"/>')],
 ['#eed8a9','#203c35','<circle fill="#df743d" cx="135" cy="148" r="44"/>'+repeatArt(10,i=>'<path transform="translate(96 '+(250-i*13)+') scale('+(i%2?1:-1)+' 1)" d="M0 0Q-55 -8 -66 -60Q-9 -52 0 0"/>')+'<path stroke="currentColor" d="M96 250V108"/>'],
 ['#203579','#fff6df','<circle cx="100" cy="159" r="46" fill="#ffa76d"/>'+repeatArt(18,i=>'<path fill="none" stroke="currentColor" stroke-width="2" d="M-3 '+(162+i*5)+' q50 -36 98 0t112 -3"/>')],
 ['#603345','#f6cb85',repeatArt(12,i=>'<rect x="38" y="116" width="124" height="124" transform="rotate('+i*7.5+' 100 178)" stroke="currentColor" fill="none"/>')+'<circle cx="100" cy="178" r="25"/>'],
 ['#114c43','#e5ca87',repeatArt(18,i=>'<path stroke="currentColor" fill="none" transform="rotate('+i*20+' 100 177)" d="M100 177Q57 93 100 94Q142 94 100 177"/>')]
].map(([bg,fg,art])=>[fg,illustration('<rect width="200" height="300" fill="'+bg+'"/><g color="'+fg+'" fill="'+fg+'">'+art+'</g><rect x="12" y="9" width="179" height="282" stroke="'+fg+'" opacity=".6" fill="none"/>')]);

const shelfNames={wishlist:'Wishlist',queued:'To read',reading:'Reading',finished:'Finished'};
const loanNames={'':'No library record',available:'Available',unavailable:'Unavailable',hold:'On hold',borrowed:'Borrowed',returned:'Returned'};
function calendarDay(value){
 if(value instanceof Date&&Number.isFinite(+value))value=value.toISOString().slice(0,10);
 if(typeof value!=='string'||!/^\d{4}-\d\d-\d\d$/.test(value))return '';
 const dt=new Date(value+'T00:00:00Z');
 return Number.isFinite(+dt)&&dt.toISOString().slice(0,10)===value?value:'';
}
function isOpenLoan(row){return row.loan==='hold'||row.loan==='borrowed'}
function deadlines(b){
 const dates=[];
 if(b.status!=='finished'&&calendarDay(b.assignment))dates.push({date:b.assignment,label:'Read by'});
 if(b.loan==='borrowed'&&calendarDay(b.due))dates.push({date:b.due,label:'Return by'});
 for(const r of b.records||[])if(r.loan==='borrowed'&&calendarDay(r.due))dates.push({date:r.due,label:r.name+' · Return by'});
 return dates.sort((x,y)=>x.date.localeCompare(y.date));
}
function readingPlan(b,today){
 if(!calendarDay(today)||!calendarDay(b.assignment)||b.status==='finished'||!b.total||b.page>=b.total)return '';
 const days=(Date.parse(b.assignment)-Date.parse(today))/86400000+1;
 if(days<1)return 'Reading overdue';
 const pace=Math.ceil((b.total-(b.page||0))/days);
 return pace+(b.percent?'%':pace===1?' page':' pages')+' a day';
}
function mountLibrary(root,api){
 const doc=root.ownerDocument;
 const el=(parent,tag,cls='',text='')=>{
   const node=doc.createElement(tag);
   node.className=cls;node.textContent=text;parent.append(node);return node;
 };
 function button(parent,label,action,cls=''){
   const b=el(parent,'button',cls,label);
   b.type='button';b.onclick=action;return b;
 }
 function choice(parent,values,label){
   const select=el(parent,'select');select.setAttribute('aria-label',label);
   for(const [value,name] of Object.entries(values))el(select,'option','',name).value=value;
   return select;
 }
 function jacket(parent,b){
   const cover=el(parent,'span','os-cover');
   cover.setAttribute('aria-hidden','true');
   const [fg,image]=jackets[b.art??([...b.title].reduce((n,c)=>n+c.charCodeAt(0),0)%jackets.length)];
   cover.style.backgroundImage='url("'+image+'")';cover.style.color=fg;
   el(cover,'span','os-lettering',b.title);el(cover,'span','os-by',b.author);
   if(b.image){
     const img=el(cover,'img');img.alt='';img.loading='lazy';
     img.onerror=()=>img.remove();img.src=b.image;
   }
 }
 root.replaceChildren();root.classList.add('os-library');
 const layout=el(root,'div','os-shell'),side=el(layout,'nav'),main=el(layout,'section');
 side.setAttribute('aria-label','Shelves and filters');
 el(side,'strong','os-logo','OpenShelf');
 const nav=el(side,'div','os-nav');
 const head=el(main,'header'),heading=el(head,'h1');
 const search=el(head,'input');search.type='search';search.placeholder='Search title, author, ISBN';
 search.setAttribute('aria-label',search.placeholder);
 if(api.exit){
   button(head,'My library',api.exit,'os-primary');
   el(main,'p','os-practice','These 10 books are fictional. Try changing a shelf or your reading progress. Changes disappear when you leave.');
 }else button(head,'＋ Add book',()=>api.add?api.add():edit(null),'os-primary');
 const feature=el(main,'div'),tools=el(main,'div','os-tools');
 const count=el(tools,'strong');count.setAttribute('aria-live','polite');
 if(api.samples)button(tools,'Sample books',api.samples);
 if(api.manage)button(tools,'Libraries',api.manage);
 if(api.stats)button(tools,'Stats',api.stats);
 if(api.help)button(tools,'Guide',api.help);
 if(api.alerts)button(tools,'Alerts',api.alerts);
 const sort=choice(tools,{recent:'Recently added',title:'Title A–Z',author:'Author A–Z',due:'Next deadline'},'Sort books');
 const locationFilter=choice(tools,{'':'All libraries'},'Loans and holds by library');
 locationFilter.hidden=true;
 const toggle=button(tools,'☷  List',()=>{list=!list;render()});
 const gallery=el(main,'div','os-gallery');
 gallery.setAttribute('aria-label','Books');
 gallery.setAttribute('role','region');
 let loans=false,planned=false,active='',course='',purchased=false,list=false,books=[],limit=48,focus=0;
 const index=new WeakMap(),controls=new Map(),courseButtons=new Map();
 let clear;
 function reset(){
   planned=loans=purchased=false;
   active=course=search.value=locationFilter.value='';
 }
 function changed(){
   limit=48;focus=0;render();
 }
 function group(label){
   const section=el(nav,'div','os-group');
   section.setAttribute('role','group');section.setAttribute('aria-label',label);
   el(section,'small','os-caption',label);
   return section;
 }
 function filter(parent,key,name,fn){
   const b=button(parent,'',()=>{
     if(b.disabled)return;
     fn();changed();(b.disabled?search:b).focus();
   },key==='course'?'os-course':'');
   b.dataset.key=key;
   el(b,'span','',name);
   const badge=el(b,'small');
   const update=(n,selected)=>{
     if(badge.textContent!==String(n)){
       badge.textContent=String(n);
       b.setAttribute('aria-label',name+' ('+n+')');
     }
     b.setAttribute('aria-pressed',String(selected));
     b.disabled=key!==''&&!selected&&!n;
   };
   if(key==='course')courseButtons.set(name,update);else controls.set(key,update);
 }
 const shelves={'':'All books',reading:'Reading',queued:'To read',finished:'Finished',wishlist:'Wishlist'};
 function reindex(){
   const courses=new Set(),locations=new Map();
   const selected=locationFilter.value;
   const names=new Map((api.libraries?.()||[]).map(r=>[r.id,r.name]));
   for(const b of books){
     if(b.course)courses.add(b.course);
     const records=(b.records||[]).map(r=>({...r,name:names.get(r.id)||r.name}));
     const open=new Set();
     for(const r of records)if(isOpenLoan(r)){open.add(r.id);locations.set(r.id,r.name)}
     if(isOpenLoan(b)){const key='branch:'+b.branch;open.add(key);locations.set(key,b.branch||'Unassigned')}
     const dates=deadlines({...b,records});
     const text=[b.title,b.author,b.isbn,b.course,b.bookstore,b.branch,...records.flatMap(r=>[r.name,r.branch])].join(' ').toLowerCase();
     index.set(b,{text,records,open,dates,due:dates[0]?.date||''});
   }
   locationFilter.replaceChildren();
   el(locationFilter,'option','','All libraries').value='';
   for(const [id,name] of locations)el(locationFilter,'option','',name).value=id;
   locationFilter.value=locations.has(selected)?selected:'';
   locationFilter.hidden=!locations.size;
   if(!courses.has(course))course='';
   nav.replaceChildren();controls.clear();courseButtons.clear();
   const shelfGroup=group('Shelves');
   for(const [key,label] of Object.entries(shelves)){
     filter(shelfGroup,key,label,()=>{if(key)active=key;else reset()});
   }
   const filters=group('Filters');
   filter(filters,'purchased','Purchased',()=>purchased=!purchased);
   if(api.save&&!api.demo){
     filter(filters,'loans','Loans & holds',()=>{loans=!loans;if(!loans)locationFilter.value=''});
     filter(filters,'planned','Deadlines',()=>{planned=!planned;if(planned)sort.value='due'});
   }
   if(courses.size){
     const section=group('Courses');
     for(const c of [...courses].sort())filter(section,'course',c,()=>course=c===course?'':c);
   }
   clear=button(nav,'Clear All',()=>{if(clear.disabled)return;reset();changed();search.focus()},'os-clear');
 }
 function render(){
   const now=new Date(),today=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
   const q=search.value.toLowerCase().trim();
   const libraryId=locationFilter.value;
   const rows=[],counts=new Map(),byCourse=new Map();
   const add=(map,k)=>map.set(k,(map.get(k)||0)+1);
   // Each count predicts the result of selecting that control.
   for(const b of books){
     const entry=index.get(b);
     if(q&&!entry.text.includes(q))continue;
     if(purchased&&!b.purchased||loans&&!entry.open.size||planned&&!entry.due||libraryId&&!entry.open.has(libraryId))continue;
     const inCourse=!course||b.course===course;
     if(inCourse)add(counts,b.status);
     if(active&&b.status!==active)continue;
     if(b.course)add(byCourse,b.course);
     if(!inCourse)continue;
     rows.push(b);
     if(b.purchased)add(counts,'purchased');
     if(entry.open.size)add(counts,'loans');
     if(entry.due)add(counts,'planned');
   }
   for(const [key,update] of controls){
     const selected=key==='loans'?loans:key==='planned'?planned:key==='purchased'?purchased:key===active;
     update(key?counts.get(key)||0:books.length,selected);
   }
   for(const [name,update] of courseButtons)update(byCourse.get(name)||0,name===course);
   clear.disabled=!(active||course||purchased||loans||planned||search.value);
   heading.textContent=api.exit?'Sample books':shelfNames[active]||'My library';
   feature.replaceChildren();
   if(sort.value==='due')rows.sort((a,b)=>(index.get(a).due||'9999-99-99').localeCompare(index.get(b).due||'9999-99-99'));
   else if(sort.value!=='recent')rows.sort((a,b)=>(a[sort.value]||'').localeCompare(b[sort.value]||''));
   const reading=rows.filter(b=>b.status==='reading');
   if(!q&&!active&&reading.length){
     const b=reading[focus%reading.length];
     const hero=el(feature,'div','os-feature');
     hero.style.backgroundImage='url("'+landscape+'")';
     jacket(hero,b);
     const info=el(hero,'div','os-info');
     el(info,'small','os-caption','Continue reading');
     el(info,'h2','',b.title);el(info,'div','os-author',b.author);
     if(b.total){
       const pct=Math.round(100*b.page/b.total);
       el(info,'div','os-progress',b.percent?pct+'% read':'Page '+b.page+' of '+b.total+'   ·   '+pct+'%');
       const bar=el(info,'div','os-bar');bar.setAttribute('aria-hidden','true');el(bar,'div').style.width=pct+'%';
     }else if(b.page)el(info,'div','os-progress','Page '+b.page);
     button(info,'Update progress',()=>edit(b));
     if(reading.length>1)button(info,'Next ›',()=>{focus++;render();feature.querySelector('.os-next')?.focus()},'os-next');
   }
   gallery.replaceChildren();gallery.classList.toggle('os-list',list);
   toggle.textContent=list?'⊞  Grid':'☷  List';
   count.textContent=rows.length+(rows.length===1?' book':' books');
   if(!rows.length)el(gallery,'p','os-empty',books.length?'No books match this view. Try Clear All or change your search.':'Your first shelf starts here. Add a book or save one from Amazon.');
   function appendPage(start){
     let first;
     for(const b of rows.slice(start,limit)){
       const card=button(gallery,'',()=>edit(b),'os-book');
       first??=card;card.osFile=b.file;
       jacket(card,b);
       const copy=el(card,'span','os-copy');
       el(copy,'strong','',b.title);el(copy,'span','os-author',b.author);
       el(copy,'small','os-status',shelfNames[b.status]+(b.purchased?'  ·  Purchased':''));
       if(b.loan)el(copy,'small','os-loan',loanNames[b.loan]+(b.branch?' · '+b.branch:''));
       for(const r of index.get(b).records)el(copy,'small','os-loan',loanNames[r.loan]+' · '+r.name+(r.branch?' · '+r.branch:''));
       for(const d of index.get(b).dates)el(copy,'small','os-date'+(d.date<today?' os-late':''),(d.date<today?'Overdue · ':'')+d.label+' '+d.date);
       const pace=readingPlan(b,today);
       if(pace&&pace!=='Reading overdue')el(copy,'small','os-pace',pace);
       if(list&&b.course)el(copy,'small','',b.course);
       card.setAttribute('aria-label',Array.from(copy.children,x=>x.textContent).filter(Boolean).join(', '));
     }
     if(rows.length>limit){
       const more=button(gallery,'Show more',()=>{
         more.remove();const offset=limit;limit+=48;appendPage(offset)?.focus();
       },'os-empty');
     }
     return first;
   }
   appendPage(0);
 }
 function edit(book){
   const b=book||{status:active||'queued',course,purchased};
   const dialog=el(root,'dialog','os-dialog');
   dialog.onclose=()=>dialog.remove();
   const form=el(dialog,'form');
   const row=el(form,'div','os-intro');
   if(book)jacket(row,b);
   const title=el(row,'div');el(title,'h2','',b.title||'Add a book');el(title,'span','os-author',b.author);
   dialog.setAttribute('aria-label',b.title||'Add a book');
   function field(name,value='',type='text'){
     const label=el(form,'label','',name),input=el(label,'input');
     input.setAttribute('aria-label',name);input.type=type;input.value=value;input.maxLength=160;
     if(type==='number'){input.min=0;input.max=100000;input.step=1}
     return input;
   }
   let name,author;
   if(!book){name=field('Title');name.required=true;author=field('Author')}
   const status=choice(el(form,'label','','Shelf'),shelfNames,'Shelf');status.value=b.status;
   const group=field('Course',b.course);
   const unit=choice(el(form,'label','','Track by'),{pages:'Pages',percent:'Percentage'},'Track by');
   unit.value=b.percent?'percent':'pages';
   const page=field('Current page or %',b.page,'number'),total=field('Total pages',b.total||'','number');
   function units(){total.parentElement.hidden=unit.value==='percent';page.max=total.parentElement.hidden?100:100000}
   units();unit.onchange=()=>{page.value='';units()};
   const bought=field('Purchased','','checkbox');bought.checked=!!b.purchased;
   const shop=field('Bookstore',b.bookstore);
   bought.onchange=()=>shop.disabled=!bought.checked;bought.onchange();
   let assignment,loan,branch,due,collect;
   if(book&&!api.demo){
     assignment=field('Read by',b.assignment,'date');
     const more=el(form,'details','os-wide os-loans');
     const records=new Map((b.records||[]).map(r=>[r.id,r]));
     const libraries=new Map((api.libraries?.()||[]).map(r=>[r.id,r.name]));
     el(more,'summary','',records.size?'Library records ('+records.size+')':b.loan?loanNames[b.loan]+' · Library record':'Library availability & borrowing');
     el(more,'small','','Choose a library to record a status. Changes for each library are kept until you save. Holds and renewals happen on the library website.');
     const picker=choice(el(more,'label','','Library'),{},'Library');
     for(const [id,name] of libraries)el(picker,'option','',name).value=id;
     for(const [id,r] of records)if(!libraries.has(id))el(picker,'option','',r.name+' (removed)').value=id;
     el(picker,'option','','Other or previous record').value='';
     let id=b.loan?'':records.keys().next().value||libraries.keys().next().value||'';
     picker.value=id;
     const drafts=new Map(records);
     drafts.set('',b);
     loan=choice(el(more,'label','','Library status'),loanNames,'Library status');
     branch=field('Library or branch','');
     due=field('Return by','','date');
     more.append(branch.parentElement,due.parentElement);
     const checked=el(more,'small');
     loan.onchange=()=>{due.parentElement.hidden=loan.value!=='borrowed';branch.parentElement.hidden=!loan.value};
     function load(){
       const r=drafts.get(id)||{};
       loan.value=r.loan||'';branch.value=r.branch||'';due.value=r.due||'';
       checked.textContent=r.loanChecked?'Last recorded '+r.loanChecked:'';
       loan.onchange();
     }
     function stash(){
       const old=drafts.get(id)||{};
       const row={loan:loan.value,branch:loan.value?branch.value.trim():'',due:loan.value==='borrowed'?due.value:''};
       if((old.loan||'')===row.loan&&(old.branch||'')===row.branch&&(old.due||'')===row.due)return;
       if(!id)drafts.set('',row);
       else if(!row.loan)drafts.delete(id);
       else drafts.set(id,{id,name:libraries.get(id)||records.get(id).name,...row});
     }
     picker.onchange=()=>{stash();id=picker.value;load()};
     load();
     collect=update=>{
       stash();
       const legacy=drafts.get('');
       Object.assign(update,{assignment:assignment.value,loan:legacy.loan||'',branch:legacy.branch||'',due:legacy.due||''});
       const rows=[...drafts.values()].filter(r=>r.id);
       if(JSON.stringify(rows)!==JSON.stringify(b.records||[]))update.records=rows;
     };
   }
   let notes;
   if(api.demo)notes=el(el(form,'label','os-wide','Reading notes'),'textarea','',b.notes);
   const error=el(form,'div','os-wide');error.setAttribute('role','alert');
   const actions=el(form,'div','os-wide os-actions');
   if(book&&!api.demo){
     if(api.highlight)button(actions,'Highlight',()=>{dialog.close();api.highlight(b)});
     button(actions,'Open note',()=>{dialog.close();api.notes(b)});
     button(actions,'Stores & prices',()=>{dialog.close();api.shops(b)});
   }
   button(actions,'Cancel',()=>dialog.close());
   const save=el(actions,'button','os-primary','Save');save.type='submit';
   form.onsubmit=async e=>{
     e.preventDefault();if(save.disabled)return;
     const percent=unit.value==='percent',size=percent?100:Number(total.value);
     if(size&&Number(page.value)>size){error.textContent='Current page exceeds total pages.';return}
     if(name&&!name.value.trim()){error.textContent='Enter a title.';return}
     const update={status:status.value,course:group.value.trim(),purchased:bought.checked,bookstore:bought.checked?shop.value.trim():'',percent,page:Number(page.value),total:size};
     collect?.(update);
     if(notes)update.notes=notes.value;
     if(name)Object.assign(update,{title:name.value.trim(),author:author.value.trim()});
     save.disabled=true;
     try{const saved=await api.save(book,update);
       dialog.close();
       if(api.demo||!book)refresh();
       else{
         const current=books.find(row=>row.file===book.file);
         if(current)Object.assign(current,saved||update);
         reindex();render();
         (Array.from(gallery.children).find(x=>x.osFile===book.file)||search).focus();
       }}
     catch(err){error.textContent=err.message;save.disabled=false}
   };
   dialog.showModal();
 }
 function refresh(){
   const activeCard=doc.activeElement;
   const file=activeCard?.classList.contains('os-book')&&root.contains(activeCard)?activeCard.osFile:null;
   books=api.books();reindex();render();
   if(file)(Array.from(gallery.children).find(x=>x.osFile===file)||search).focus();
 }
 locationFilter.onchange=()=>{loans=!!locationFilter.value;changed()};
 search.oninput=sort.onchange=changed;
 refresh();return refresh;
}

function starterBooks(){return [
 ['The Quiet Atlas','Nora Vale','reading',true,'Geography',0,137,328],
 ['Forms of Light','Eli Mercer','queued',true,'Art History',1],
 ['Field Notes','Alma Torres','reading',true,'Ecology',2,36,100,true],
 ['A Sea of Hours','June Ellis','wishlist',false,'',3],
 ['The Glass Archive','Theo Bell','finished',true,'',4],
 ['Forest Lore','Iris Wells','queued',false,'Ecology',5],
 ['The Garden Path','Kit Linden','queued',true,'',3],
 ['Orbits','Ada Bloom','finished',false,'Physics',1],
 ['The Amber Trail','Anita Ross','wishlist',false,'Ecology',2],
 ['A Map of Winter','Robin Hill','queued',true,'',0],

].map(([title,author,status,purchased,course,art,page=0,total=0,percent=false])=>({title,author,status,purchased,course,art,page,total,percent}))}

// Keep practice data and all callbacks separate from real notes.
function mountShelf(root,api){
 let refresh,practice=false,startedEmpty=false;
 function show(demo){
   practice=demo;
   if(demo){
     const sample=starterBooks();
     refresh=mountLibrary(root,{
       demo:true,exit:()=>show(false),books:()=>sample.slice(),
       save:(book,values)=>{if(sample.includes(book))Object.assign(book,values)}
     });
   }else refresh=mountLibrary(root,{...api,samples:()=>show(true)});
 }
 startedEmpty=api.books().length===0;
 show(startedEmpty&&!api.skipSamples?.());
 return ()=>{
   if(!practice)return refresh();
   if(startedEmpty&&api.books().length&&!root.querySelector('dialog[open]')){
     startedEmpty=false;
     show(false);
   }
 };
}

// Store each named record as a string in a flat list for Obsidian Properties.
function readRecords(raw){
 if(raw==null)return [];
 if(!Array.isArray(raw))return null;
 const seen=new Set(),result=[];
 for(const line of raw){
   try{
     const r=JSON.parse(line);
     if(typeof r.id!=='string'||!r.id||seen.has(r.id)||typeof r.name!=='string'||!r.name||
        typeof r.branch!=='string'||!r.loan||!Object.hasOwn(loanNames,r.loan)||
        (r.due&&(!calendarDay(r.due)||r.loan!=='borrowed')))return null;
     seen.add(r.id);result.push(r);
   }catch{return null}
 }
 return result;
}
const readingGroups=[
 [['status'],['status','openshelf_finished']],
 [['page','total','percent'],['page','total','percent']],
 [['course'],['course']],
 [['purchased','bookstore'],['purchased','bookstore']],
 [['assignment'],['openshelf_read_by']],
 [['loan','due','branch'],['openshelf_loan','openshelf_due','openshelf_branch','openshelf_library_checked']]
];
const identityFields=['title','author','isbn','asin','format'];
const readingKeys=identityFields.concat(readingGroups.flatMap(([,keys])=>keys));
function readingSnapshot(f){
 const result={openshelf_libraries:JSON.stringify(f.openshelf_libraries)};
 for(const key of readingKeys){
   const value=f[key];
   result[key]=value instanceof Date?value.getTime():value;
 }
 return result;
}
function libraryRow(vault,file,f){
   if(f?.openshelf!==true||typeof f.title!=='string'||!clean(f.title,200))return null;
   const img=typeof f.cover==='string'&&/^OpenShelf\/Covers\/[A-Za-z0-9+-]{6,48}\.jpg$/.test(f.cover)&&vault.getAbstractFileByPath(f.cover);
   const valid=n=>Number.isInteger(n)&&n>=0&&n<=100000?n:0;
   let book;
   try{book=normalize(f)}
   catch{book=normalize({...f,isbn:''})}
   return {records:readRecords(f.openshelf_libraries)||[],snapshot:readingSnapshot(f),...book,file,image:img?vault.getResourcePath(img):null,
     assignment:calendarDay(f.openshelf_read_by),loan:Object.hasOwn(loanNames,f.openshelf_loan)?f.openshelf_loan:'',
     branch:clean(f.openshelf_branch,160),due:calendarDay(f.openshelf_due),loanChecked:calendarDay(f.openshelf_library_checked),
     finishedDate:calendarDay(f.openshelf_finished)||clean(f.openshelf_finished,10),status:Object.hasOwn(shelfNames,f.status)?f.status:'wishlist',purchased:f.purchased===true,
     course:clean(f.course,160),bookstore:clean(f.bookstore,160),page:valid(f.page),total:f.percent===true?100:valid(f.total),percent:f.percent===true};
}
function libraryBooks(app){
 const {vault,metadataCache}=app;
 const result=[];
 for(const file of vault.getMarkdownFiles()){
   const f=metadataCache.getFileCache(file)?.frontmatter;
   const row=libraryRow(vault,file,f);
   if(row)result.push(row);
 }
 return result.sort((a,b)=>b.file.stat.ctime-a.file.stat.ctime||String(a.file.path).localeCompare(String(b.file.path)));
}
async function saveReading(app,b,values){
 if(['page','total','percent'].some(k=>values[k]!==undefined&&values[k]!==b[k])){
   const page=values.page??b.page,total=(values.percent??b.percent)?100:values.total??b.total;
   if(![page,total].every(n=>Number.isInteger(n)&&n>=0&&n<=100000)||(total&&page>total))
     throw Error('Check the page number and total.');
 }
 let saved;
 await app.fileManager.processFrontMatter(b.file,f=>{
   const current=readingSnapshot(f);
   const stale=k=>current[k]!==b.snapshot?.[k];
   if(identityFields.some(stale)||readingGroups.some(([controls,keys])=>
       controls.some(k=>Object.hasOwn(values,k)&&values[k]!==b[k])&&keys.some(stale))){
     throw Error('This book changed in another editor. Reopen it before saving.');
   }
   if(f.openshelf!==true||clean(f.title,200)!==b.title)throw Error('The book changed. Reopen it and try again.');
   if(Object.hasOwn(values,'records')&&JSON.stringify(values.records)!==JSON.stringify(b.records)){
     if(stale('openshelf_libraries')||!readRecords(f.openshelf_libraries))throw Error('Library records changed or need repair. Reopen this book.');
     const lines=values.records.map(r=>JSON.stringify({...r,loanChecked:r.loanChecked||localDate()}));
     if(!readRecords(lines))throw Error('Check library statuses and dates.');
     if(lines.length)f.openshelf_libraries=lines;else delete f.openshelf_libraries;
   }
   if(Object.hasOwn(values,'loan')){
     if(!Object.hasOwn(loanNames,values.loan)||[values.assignment,values.due].some(v=>v&&!calendarDay(v))||
        (values.due&&values.loan!=='borrowed'))throw Error('Check the library status and dates.');
     const fields={assignment:'openshelf_read_by',loan:'openshelf_loan',branch:'openshelf_branch',due:'openshelf_due'};
     const changes=Object.keys(fields).filter(k=>values[k]!==b[k]);
     if(changes.some(k=>k!=='assignment')){
       if(values.loan)f.openshelf_library_checked=localDate();else delete f.openshelf_library_checked;
     }
     for(const k of changes)if(values[k])f[fields[k]]=values[k];else delete f[fields[k]];
   }
   if(Object.hasOwn(values,'status')&&values.status!==b.status){

     if(values.status==='finished')f.openshelf_finished=localDate();
     else if(b.status==='finished')delete f.openshelf_finished;
   }
   for(const k of ['status','course','purchased','bookstore','page','total','percent']){
     if(Object.hasOwn(values,k)&&values[k]!==b[k])f[k]=values[k];
   }
   saved=libraryRow(app.vault,b.file,f);
 });
 return saved;
}
function registerLibrary(plugin){
 const {ItemView}=require('obsidian');
 const type='openshelf-library',app=plugin.app,ws=app.workspace;
 class LibraryView extends ItemView{
   getViewType(){return type}
   getDisplayText(){return 'OpenShelf'}
   getIcon(){return 'book-open'}
   async onOpen(){
     const refresh=mountShelf(this.contentEl,{
       skipSamples:()=>{const skip=plugin.sawSamples;plugin.sawSamples=true;return skip},
       books:()=>{
         const rows=libraryBooks(app);
         this.known=new Set(rows.map(row=>row.file));
         return rows;
       },
       save:(book,update)=>saveReading(app,book,update),
       libraries:()=>preferredFirst(plugin.config),
       manage:()=>new LibrariesModal(plugin).open(),
       help:()=>openGuide(plugin),
       stats:()=>new StatsModal(plugin).open(),
       alerts:()=>new AlertList(plugin).open(),
       highlight:b=>new HighlightModal(plugin,b).open(),
       add:()=>new ShelfModal(plugin,{}).open(),
       notes:b=>ws.getLeaf('tab').openFile(b.file),
       shops:b=>new ShelfModal(plugin,normalize(b),true,b.file).open()
     });
     let timer;
     const schedule=()=>{clearTimeout(timer);timer=setTimeout(refresh,180)};
     this.register(()=>clearTimeout(timer));
     this.registerEvent(ws.on('openshelf:libraries',schedule));
     this.registerEvent(app.metadataCache.on('resolved',schedule));
     this.registerEvent(app.metadataCache.on('changed',(file,data,cache)=>{
       if(cache?.frontmatter?.openshelf===true||this.known.has(file))schedule();
     }));
     const changed=file=>{
       if(this.known?.has(file)||file.children||file.path?.startsWith('OpenShelf/Covers/'))schedule();
     };
     this.registerEvent(app.vault.on('delete',changed));
     this.registerEvent(app.vault.on('rename',(file,oldPath)=>{
       if(oldPath?.startsWith('OpenShelf/Covers/'))schedule();else changed(file);
     }));
     ws.onLayoutReady(()=>{if(this.contentEl.isConnected)schedule()});
   }
 }
 plugin.registerView(type,leaf=>new LibraryView(leaf));
 async function open(){
   let leaf=ws.getLeavesOfType(type)[0];
   if(!leaf){leaf=ws.getLeaf('tab');await leaf.setViewState({type,active:true})}
   await ws.revealLeaf(leaf);
 }
 plugin.addRibbonIcon('book-open','OpenShelf library',open);
 plugin.addCommand({id:'library',name:'Open library',callback:open});
}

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
 return {paused,custom:Array.isArray(cfg.custom)?cfg.custom:[],goal:Number(cfg.goal)||0,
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

function priceReviewData(p,vault,books){
 if(!['1','2'].includes(p.v)||!matchesShelf(p,vault)||!Object.hasOwn(priceSources,p.source)||
    !/^(?:0|[1-9]\d{0,5})\.\d{2}$/.test(p.amount)||Number(p.amount)<=0||
    !['Check stock','Out of stock','Available to order'].includes(p.stock)||!p.isbn||isbn13(p.isbn)!==p.isbn)
   throw Error('Check the vault name, ISBN and price. No price was saved.');
 const matches=books.filter(b=>b.isbn===p.isbn);
 if(matches.length!==1)throw Error(matches.length?'More than one note has this ISBN. Open the intended note and record the price there.':'Save this edition in OpenShelf before importing a price.');
 const canonical=f=>String(f||'').trim().toLowerCase().replace(/^hardback$/,'hardcover').replace(/^trade paperback$/,'paperback');
 if(p.v==='2'&&!/^(hardcover|paperback|mass market paperback|board book)$/.test(canonical(p.format)))throw Error('Check the print format before importing.');
 if(p.format&&matches[0].format&&canonical(matches[0].format)!==canonical(p.format))throw Error('The format differs from the saved edition. Check the book before saving.');
 const [name,base]=priceSources[p.source];
 const store=name+' ('+new URL(base).hostname+')';
 return {book:matches[0],format:p.format,store,url:base+p.isbn,amount:p.amount,stock:p.stock};
}
function readImportLink(text){
 const u=new URL(text.trim());
 if(u.protocol!=='obsidian:'||!['openshelf','openshelf-price'].includes(u.host)||u.username||u.password||u.hash||u.pathname)throw Error('Invalid OpenShelf link.');
 if(u.host==="openshelf-price"&&!u.searchParams.get("vault"))throw Error("Missing vault in price link.");
 if(new Set(u.searchParams.keys()).size!==u.searchParams.size)throw Error('Duplicate field.');
 return {price:u.host==='openshelf-price',fields:Object.fromEntries(u.searchParams)};
}
function reviewShop(p,params){
 try{
   const info=priceReviewData(params,p.app.vault.getName(),libraryBooks(p.app));
   new PriceReview(p,info).open();
 }catch(e){new Notice(e.message)}
}
class PriceReview extends Modal{
 constructor(p,info){super(p.app);this.p=p;this.info=info}
 onOpen(){
   const {book,store,url,amount,stock}=this.info;
   const el=this.contentEl,p=this.p;
   this.setTitle('Review bookstore price');
   el.createEl('h2',{text:book.title});
   el.createEl('p',{text:[book.author,book.format,'ISBN '+book.isbn].filter(Boolean).join(' · ')});
   el.createEl('small',{text:this.info.format?'Listing format · '+this.info.format:'Older link. Verify the format with the seller.'});
   el.createEl('a',{text:store,cls:'external-link',attr:{href:url,target:'_blank',rel:'noopener noreferrer'}});
   el.createEl('h2',{text:'$'+amount+' USD'});
   el.createEl('small',{text:'Confirm the listing and current availability before saving. This link is a suggested price.'});
   const raw=p.app.metadataCache.getFileCache(book.file)?.frontmatter?.openshelf_prices;
   const quotes=Array.isArray(raw)?raw.filter(line=>readPrice(line)?.store===store):[];
   let condition=quotes.some(line=>readPrice(line).condition==='New')&&!quotes.some(line=>readPrice(line).condition==='Unspecified')?'New':'Unspecified',availabilityValue=stock,prior;
   const preview=el.createEl('p');
   const render=()=>{
     prior=quotes.find(line=>readPrice(line).condition===condition);
     const old=readPrice(prior);
     preview.textContent=old?'Saved $'+old.amount+' on '+old.date+' → $'+amount:'New price for this condition';
   };
   new Setting(el).setName('Condition').addDropdown(d=>{
     for(const c of conditions.filter(x=>x!=='Rental'))d.addOption(c,c);
     d.setValue(condition).onChange(v=>{condition=v;render()});
   });
   new Setting(el).setName('Availability').addDropdown(d=>{
     for(const a of availability)d.addOption(a,a);
     d.setValue(stock).onChange(v=>availabilityValue=v);
   });
   render();
   new Setting(el).addButton(btn=>btn.setButtonText('Cancel').onClick(()=>this.close()))
   .addButton(btn=>btn.setButtonText('Save price').setCta().onClick(async()=>{
     btn.setDisabled(true);
     try{
       const matches=libraryBooks(p.app).filter(b=>b.isbn===book.isbn);
       if(matches.length!==1||matches[0].file!==book.file)throw Error('The edition changed. Reopen the listing.');
       const line=priceLine(amount,condition,availabilityValue,localDate(),store);
       const expected=prior;
       await p.app.fileManager.processFrontMatter(book.file,f=>changePrice(f,book,store,expected,line));
       this.close();
       try{await manualOffer(p,book,line);new Notice('Saved $'+amount+' for '+book.title)}
       catch{new Notice('Price saved. Could not update the alert history.')}
     }catch(e){new Notice(e.message);btn.setDisabled(false)}
   }));
 }
}

// Only reviewed public Library Connection hosts, never arbitrary catalog templates.
const branches=new Map([
 ['glastonbury.lcicatalog.org','Glastonbury - Welles-Turner Memorial Library'],
 ['avon.lcicatalog.org','Avon Free Public Library']
]);
const wellesHost='glastonbury.lcicatalog.org';
const unclear='Unconfirmed · open catalog';
function lciHost(url){
 const u=new URL(url);
 if(u.protocol!=='https:'||u.username||u.password||u.port)return '';
 if(u.hostname==='glastonbury-lci.na5.iiivega.com')return wellesHost;
 return branches.has(u.hostname)?u.hostname:'';
}
function lciSearch(host,isbn){
 if(!branches.has(host)||!isbn||isbn13(isbn)!==isbn)throw Error('Unsupported library or ISBN');
 return 'https://'+host+'/search?query='+isbn+'&searchType=everything&lang=en';
}
function availabilityTargets(cfg){
 const targets=new Map();
 for(const row of preferredFirst(cfg)){
   const host=lciHost(row.url);
   if(host&&!targets.has(host))targets.set(host,row.name);
 }
 if(!cfg.libraries?.length)targets.set(wellesHost,'Welles Turner Memorial Library');
 return targets;
}
function localStatus(s,isbn,host){
 if(!s||!branches.has(host)||s.url!==lciSearch(host,isbn))return unclear;
 if(s.count===0)return 'No match · try a title search';
 if(s.count>1)return 'Multiple matches · open catalog';
 if(s.count!==1||!s.book||!Array.isArray(s.labels))return unclear;
 const prefix='Find an available copy of '+s.book+' in';
 const hits=s.labels.filter(label=>label.startsWith(prefix)).map(label=>label.slice(prefix.length).trim())
   .filter(label=>label===branches.get(host)+', Available'||label===branches.get(host)+', Unavailable');
 if(hits.length!==1)return unclear;
 return hits[0].endsWith(', Available')?'Available':'Unavailable';
}
// Reads the public search result only. A Book tab is a format group, not an exact edition.
function readVega(){
 const text=document.body.innerText.replace(/\s+/g,' ');
 const isbn=new URL(location.href).searchParams.get('query');
 const match=text.match(/\b(\d+) results? found for (\d{13})\b/);
 const count=match&&match[2]===isbn?Number(match[1]):text.includes('No results found for '+isbn)?0:null;
 const tabs=Array.from(document.querySelectorAll('[role=tab][aria-selected=true]'));
 const titles=tabs.map(x=>(x.getAttribute('aria-label')||x.innerText).replace(/\s+/g,' ').trim().match(/^Book (?:Available|Unavailable) (.+)$/i)?.[1]).filter(Boolean);
 const labels=Array.from(document.querySelectorAll('[aria-label]'),e=>e.getAttribute('aria-label').replace(/\s+/g,' ').trim()).filter(s=>/^Find an available copy of /i.test(s));
 return {url:location.href,count,book:titles.length===1?titles[0]:'',labels};
}
function stableReading(isbn,host){
 let previous='';
 return snapshot=>{
   const status=localStatus(snapshot,isbn,host);
   const key=JSON.stringify([status,snapshot?.book,snapshot?.count]);
   const ready=status!==unclear&&previous===key;
   previous=key;
   return ready?status:null;
 };
}
function lookupVega(parent,host,isbn,signal){
 const url=lciSearch(host,isbn),stable=stableReading(isbn,host);
 if(signal.aborted)return Promise.resolve('Cancelled');
 return new Promise(resolve=>{
   const guest=parent.ownerDocument.createElement('webview');
   if(typeof guest.executeJavaScript!=='function')return resolve('Catalog view unavailable');
   let done=false,timer;
   const stop=()=>finish('Cancelled');
   function finish(value){
     if(done)return;
     done=true;clearTimeout(deadline);clearTimeout(timer);
     signal.removeEventListener('abort',stop);
     try{guest.stop()}catch{}
     guest.remove();resolve(value);
   }
   const deadline=setTimeout(()=>finish(unclear),22000);
   signal.addEventListener('abort',stop,{once:true});
   async function read(){
     if(done)return;
     try{
       if(guest.getURL()!==url)return finish(unclear);
       const result=await guest.executeJavaScript('('+readVega.toString()+')()');
       if(done)return;
       const status=stable(result);
       if(status)return finish(status);
       timer=setTimeout(read,750);
     }catch{finish(unclear)}
   }
   try{
     guest.setAttribute('partition','openshelf-'+crypto.randomUUID());
     guest.setAttribute('webpreferences','sandbox=yes,contextIsolation=yes,nodeIntegration=no,webSecurity=yes');
     guest.setAttribute('aria-hidden','true');guest.tabIndex=-1;
     guest.style.cssText='position:fixed;left:-1800px;top:0;width:1200px;height:800px;pointer-events:none';
     guest.addEventListener('did-fail-load',e=>{if(e.isMainFrame&&e.errorCode!==-3)finish('Could not load catalog')});
     guest.addEventListener('render-process-gone',()=>finish('Catalog view closed'));
     guest.addEventListener('did-navigate',e=>{if(e.url!==url)finish(unclear)});
     guest.addEventListener('dom-ready',read,{once:true});
     guest.src=url;
     parent.append(guest);
   }catch{finish(unclear)}
 });
}
function availabilityControls(modal,b,box){
 const cfg=modal.plugin.config,targets=availabilityTargets(cfg);
 if(!b.isbn||!targets.size){
   box.createEl('small',{text:!b.isbn?'Add a valid ISBN to check availability.':'Use the links below for manual checks. Automatic checks support Welles Turner and Avon Free Public Library.'});
   return;
 }
 const section=box.createDiv({cls:'os-availability'});
 section.createEl('small',{text:'Check sends ISBN '+b.isbn+' to the public catalogs below. Results are for print books and may include other editions. Other libraries use manual links.'});
 const list=section.createDiv(),rows=[];
 for(const host of targets.keys()){
   const row=list.createDiv();
   row.createEl('strong',{text:branches.get(host)});
   row.createEl('small',{text:host});
   rows.push([host,row.createDiv({text:'Not checked',attr:{role:'status'}})]);
 }
 const run=section.createEl('button',{text:'Check availability'});
 run.onclick=async()=>{
   if(modal.plugin.controller.signal.aborted)return;
   if(modal.availability){modal.availability.abort();return}
   const controller=new AbortController();
   modal.availability=controller;
   const unload=()=>controller.abort();
   modal.plugin.controller.signal.addEventListener('abort',unload,{once:true});
   run.textContent='Stop checking';
   try{
     for(const [,out] of rows)out.textContent='Waiting';
     for(const [host,out] of rows){
       if(controller.signal.aborted||!section.isConnected)break;
       out.textContent='Checking…';
       const result=await lookupVega(section,host,b.isbn,controller.signal);
       out.textContent=result+' · '+new Date().toLocaleTimeString();
     }
   }catch{for(const [,out] of rows)if(out.textContent==='Checking…')out.textContent=unclear}
   finally{
     modal.plugin.controller.signal.removeEventListener('abort',unload);
     for(const [,out] of rows)if(out.textContent==='Waiting')out.textContent='Not checked';
     if(modal.availability===controller)modal.availability=null;
     run.textContent='Check availability';
   }
 };
}

// Stable IDs let readers rename or remove a catalog without rewriting book notes.
function libraryConfig(cfg){
 const legacy=cfg.catalog;
 const rows=cfg.libraries??(legacy?[{id:'legacy',name:'My library',url:legacy}]:[]);
 if(!Array.isArray(rows))throw Error('Invalid library list.');
 const ids=new Set(),names=new Set(),urls=new Set();
 const libraries=rows.map(row=>{
   if(!row||typeof row.id!=='string'||!row.id||ids.has(row.id)||typeof row.name!=='string'||typeof row.url!=='string')throw Error('Invalid library.');
   const name=clean(row.name,120),url=row.url.trim();
   if(!name||names.has(name.toLowerCase()))throw Error('Use a unique library name.');
   if(/\s/.test(url))throw Error('Use an HTTPS catalog URL without spaces.');
   storeUrl(url,{title:'Test'});
   const key=new URL(url).href;
   if(urls.has(key))throw Error('That library website is already saved.');
   ids.add(row.id);names.add(name.toLowerCase());urls.add(key);
   return {id:row.id,name,url};
 });
 const preferredLibrary=ids.has(cfg.preferredLibrary)?cfg.preferredLibrary:libraries[0]?.id||'';
 return {libraries,preferredLibrary};
}
function preferredFirst(cfg){
 const rows=cfg.libraries||[],id=cfg.preferredLibrary;
 return [...rows.filter(x=>x.id===id),...rows.filter(x=>x.id!==id)];
}
function catalogLinks(b,config,mode='auto'){
 const cfg=typeof config==='string'?libraryConfig({catalog:config}):config||{};
 const isbn=mode==='title'?'':b.isbn||'';
 const rows=[...preferredFirst(cfg),
   {name:'Welles Turner Memorial Library',url:'https://glastonbury.lcicatalog.org/search?query={query}&searchType=everything&lang=en'},
   {name:'WorldCat',url:'https://search.worldcat.org/search?q='+(isbn?'bn%3A':'')+'{query}'}];
 const seen=new Set(),links=[];
 for(const row of rows){
   const url=storeUrl(row.url,{isbn,title:b.title});
   if(seen.has(url))continue;
   seen.add(url);
   links.push({name:row.name,url,preferred:!!row.id&&row.id===cfg.preferredLibrary,search:row.url.includes('{query}')});
 }
 return links;
}
function changeLibrary(cfg,action,id,entry){
 const libraries=cfg.libraries.slice();
 let preferredLibrary=cfg.preferredLibrary;
 const i=libraries.findIndex(x=>x.id===id);
 if(action!=='add'&&i<0)throw Error('Library no longer exists.');
 switch(action){
   case 'add':libraries.push({...entry,id});break;
   case 'edit':libraries[i]={...entry,id};break;
   case 'remove':libraries.splice(i,1);break;
   case 'prefer':preferredLibrary=id;break;
   case 'up':case 'down':{
     const j=i+(action==='up'?-1:1);
     if(j>=0&&j<libraries.length)[libraries[i],libraries[j]]=[libraries[j],libraries[i]];
     break;
   }
   default:throw Error('Unknown library action.');
 }
 return libraryConfig({libraries,preferredLibrary});
}
async function saveLibraries(plugin,base,next){
 if(plugin.savingLibraries||plugin.config.libraries!==base)throw Error('Library list changed. Reopen it and try again.');
 plugin.savingLibraries=true;
 const previous={libraries:base,preferredLibrary:plugin.config.preferredLibrary};
 try{
   Object.assign(plugin.config,next);
   await persist(plugin);
 }catch(e){
   Object.assign(plugin.config,previous);
   throw e;
 }finally{plugin.savingLibraries=false}
 plugin.app.workspace.trigger('openshelf:libraries');
}
function libraryManager(plugin,el){
 el.createEl('p',{text:'Add an HTTPS catalog link. Replace the search term with {query} for ISBN or title searches. A plain address opens the homepage. Your preferred library appears first when borrowing.'});
 const form=el.createEl('form',{cls:'os-library-form'});
 const field=(label,placeholder)=>form.createEl('input',{cls:'os-bulk',attr:{'aria-label':label,placeholder,required:'required'}});
 const name=field('Library name','Library name'),url=field('Catalog URL','https://library.example/search?q={query}');
 name.maxLength=120;url.type='url';
 const submit=form.createEl('button',{text:'Add library',cls:'mod-cta',attr:{type:'submit'}});
 const cancel=form.createEl('button',{text:'Cancel edit',attr:{type:'button'}});
 const message=el.createEl('div',{attr:{role:'status'}});
 const search=el.createEl('input',{cls:'os-bulk',attr:{type:'search',placeholder:'Find a library','aria-label':'Find a library'}});
 const list=el.createDiv();
 let edit='',limit=15,base=plugin.config.libraries,removing='';
 function reset(){edit=removing='';name.value=url.value='';submit.textContent='Add library';cancel.hidden=true}
 async function change(action,id,entry){
   try{
     const next=changeLibrary(plugin.config,action,id,entry);
     await saveLibraries(plugin,base,next);
     base=next.libraries;
     if(action==='edit'||action==='add'){reset();search.value=''}
     removing='';message.textContent='Library settings saved.';draw();
   }catch(e){message.textContent=e.message}
 }
 form.onsubmit=e=>{e.preventDefault();return change(edit?'edit':'add',edit||crypto.randomUUID(),{name:name.value,url:url.value})};
 cancel.onclick=()=>{reset();draw()};
 function draw(){
   list.empty();
   const q=search.value.trim().toLowerCase();
   const rows=base.filter(x=>(x.name+' '+x.url).toLowerCase().includes(q));
   list.createEl('small',{text:rows.length+(rows.length===1?' library':' libraries')});
   for(const row of rows.slice(0,limit)){
     const {id}=row,i=base.indexOf(row),preferred=id===plugin.config.preferredLibrary;
     const box=list.createDiv({cls:'os-library-row'});
     box.createEl('strong',{text:row.name+(preferred?'  ★ Preferred':'')});
     box.createEl('small',{text:new URL(row.url).hostname+(lciHost(row.url)?' · Availability checks supported':' · Manual catalog')});
     const actions=box.createDiv();
     const button=(label,fn,disabled=false)=>{
       const b=actions.createEl('button',{text:label,attr:{'aria-label':label+' '+row.name}});
       b.disabled=disabled;b.onclick=fn;
     };
     if(removing===id){
       box.createEl('small',{text:'Removing this catalog keeps existing loans and holds.'});
       button('Confirm removal',()=>change('remove',id));button('Cancel',()=>{removing='';draw()});continue;
     }
     if(!preferred)button('Prefer',()=>change('prefer',id),!!edit);
     button('Edit',()=>{edit=id;name.value=row.name;url.value=row.url;submit.textContent='Save library';cancel.hidden=false;draw();name.focus()},!!edit);
     button('Move up',()=>change('up',id),!!edit||i===0||!!q);
     button('Move down',()=>change('down',id),!!edit||i===base.length-1||!!q);
     button('Remove',()=>{removing=id;draw()},!!edit);
   }
   if(rows.length>limit)list.createEl('button',{text:'Show more libraries'}).onclick=()=>{limit+=15;draw()};
 }
 search.oninput=()=>{limit=15;removing='';draw()};reset();draw();
}
class LibrariesModal extends Modal{
 constructor(plugin){super(plugin.app);this.plugin=plugin}
 onOpen(){this.setTitle('My libraries');libraryManager(this.plugin,this.contentEl)}
}
function borrowSection(modal,b){
 const box=modal.contentEl.createEl('details',{cls:'os-watch'});
 box.open=true;
 box.createEl('summary',{text:'Borrow from a library'});
 box.createEl('p',{text:'Check availability or place a hold on the library website.'});
 availabilityControls(modal,b,box);
 const mode=box.createEl('select',{attr:{'aria-label':'Search catalogs by'}});
 if(b.isbn)mode.createEl('option',{text:'ISBN · '+b.isbn,attr:{value:'isbn'}});
 mode.createEl('option',{text:'Title · '+b.title,attr:{value:'title'}});
 const search=box.createEl('input',{cls:'os-bulk',attr:{type:'search',placeholder:'Find a catalog','aria-label':'Find a catalog'}});
 const list=box.createDiv();
 let limit=6;
 function draw(){
   list.empty();
   const q=search.value.trim().toLowerCase();
   const links=catalogLinks(b,modal.plugin.config,mode.value).filter(x=>x.name.toLowerCase().includes(q));
   for(const x of links.slice(0,limit)){
     list.createEl('a',{text:x.name+(x.preferred?' ★ Preferred':'')+(x.search?'':' · Homepage'),cls:'external-link os-catalog',attr:{href:x.url,title:x.url,target:'_blank',rel:'noopener noreferrer'}});
   }
   if(!links.length)list.createEl('small',{text:'No matching libraries.'});
   if(links.length>limit)list.createEl('button',{text:'Show more catalogs'}).onclick=()=>{limit+=20;draw()};
 }
 search.oninput=mode.onchange=()=>{limit=6;draw()};draw();
}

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

// EAN-13: 95 modules. Require both a book prefix and a valid ISBN checksum.
const leftDigits=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
const rightDigits=leftDigits.map(x=>x.replace(/[01]/g,c=>c==='1'?'0':'1'));
const evenDigits=rightDigits.map(x=>[...x].reverse().join(''));
function decodeBookBits(bits){
 if(bits.length!==95||!bits.startsWith('101')||bits.slice(45,50)!=='01010'||!bits.endsWith('101'))return '';
 let value='9';
 for(let i=0;i<6;i++){
   const digit=('LGGLGL'[i]==='L'?leftDigits:evenDigits).indexOf(bits.slice(3+7*i,10+7*i));
   if(digit<0)return '';
   value+=digit;
 }
 for(let i=0;i<6;i++){
   const digit=rightDigits.indexOf(bits.slice(50+7*i,57+7*i));
   if(digit<0)return '';
   value+=digit;
 }
 try{return isbn13(value)}catch{return ''}
}
function scanBars(values){
 let min=255,max=0;
 for(const v of values){min=Math.min(min,v);max=Math.max(max,v)}
 if(max-min<48)return '';
 for(const factor of [.5,.35,.65]){
   const threshold=min+factor*(max-min),edges=[];
   let black=false;
   for(let i=0;i<values.length;i++){
     if((values[i]<threshold)!==black){edges.push(i);black=!black}
   }
   for(let i=0;i+59<edges.length;i+=2){
     const x=edges[i],step=(edges[i+59]-x)/95;
     if(step<1.3||Math.abs(edges[i+1]-x-step)>step*.8)continue;
     let bits='';
     for(let j=0;j<95;j++)bits+=values[Math.floor(x+(j+.5)*step)]<threshold?'1':'0';
     const code=decodeBookBits(bits)||decodeBookBits([...bits].reverse().join(''));
     if(code)return code;
   }
 }
 return '';
}
async function readBarcode(file,doc){
 if(!file||file.size>12000000||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Choose a JPEG, PNG or WebP under 12 MB.');
 const img=await createImageBitmap(file);
 try{
   if(img.width*img.height>24000000)throw Error('Crop the barcode and try again.');
   const canvas=doc.createElement('canvas'),scale=Math.min(1,2200/Math.max(img.width,img.height));
   canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);
   const ctx=canvas.getContext('2d',{willReadFrequently:true});
   ctx.drawImage(img,0,0,canvas.width,canvas.height);
   const {width,height}=canvas,px=ctx.getImageData(0,0,width,height).data;
   for(let j=0;j<49;j++){
     const t=.5+(j%2?1:-1)*Math.ceil(j/2)/50;
     for(const vertical of [false,true]){
       const row=new Uint8Array(vertical?height:width);
       for(let i=0;i<row.length;i++){
         const k=4*(vertical?i*width+Math.floor(width*t):Math.floor(height*t)*width+i);
         row[i]=(px[k]+2*px[k+1]+px[k+2])/4;
       }
       const code=scanBars(row);
       if(code)return code;
     }
   }
   throw Error('No book barcode found. Try a straight, tightly cropped photo or enter the ISBN.');
 }finally{img.close()}
}
function scanInput(el,field,data){
 const label=el.createEl('label',{text:'Scan a barcode photo locally',cls:'os-scan'});
 const input=label.createEl('input',{attr:{type:'file',accept:'image/png,image/jpeg,image/webp'}});
 input.onchange=async()=>{
   input.disabled=true;
   try{
     const code=await readBarcode(input.files[0],el.ownerDocument);
     data.isbn=code;field.setValue(code);new Notice('ISBN '+code+' · Check the edition and enter the title.');
   }catch(e){new Notice(e.message)}
   finally{input.value='';input.disabled=false}
 };
}

function readingStats(books,year){
  const target=year===undefined?String(new Date().getFullYear()):/^\d{4}$/.test(String(year??'').trim())?String(year).trim():'';
  const valid=n=>Number.isInteger(n)&&n>=0&&n<=100000?n:0;
  function finishedYear(raw){
    const s=raw instanceof Date&&!Number.isNaN(raw.getTime())?raw.toISOString().slice(0,10):typeof raw==='string'?raw.trim():'';
    const m=/^(\d{4})-(\d{2})-(\d{2})(?:$|T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?$)/.exec(s);
    if(!m)return '';
    const y=Number(m[1]),mo=Number(m[2]),d=Number(m[3]);
    const dt=new Date(Date.UTC(y,mo-1,d));
    if(dt.getUTCFullYear()!==y||dt.getUTCMonth()!==mo-1||dt.getUTCDate()!==d)return '';
    if(s.length>10&&Number.isNaN(Date.parse(s)))return '';
    return m[1];
  }
  let finished=0,reading=0,yearCount=0,pages=0;
  if(!Array.isArray(books))return {finished,reading,yearCount,pages};
  for(const b of books){
    if(!b||typeof b!=='object')continue;
    const p=valid(b.page),t=valid(b.total),pct=b.percent===true;
    if(b.status==='finished'){
      finished++;
      if(target&&finishedYear(b.finishedDate)===target)yearCount++;
      if(!pct)pages+=t>0?t:p;
    }else if(b.status==='reading'){
      reading++;
      if(!pct)pages+=t>0?Math.min(p,t):p;
    }
  }
  return {finished,reading,yearCount,pages};
}

function appendHighlight(markdown,text,location){
  const strip=s=>String(s??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200e\u200f\u2028-\u202e\u2066-\u2069]/g,'');
  const escapePlain=s=>s
    .replace(/[\\!#*_[\]<>~`|$=]/g,'\\$&')
    .replace(/^([-+])(?=\s|$)/,'\\$1')
    .replace(/^(-{2,})$/,'\\$1')
    .replace(/^(\d+)\.(?=\s)/,'$1\\.');
  if(typeof text!=='string')throw Error('Enter a highlight.');
  const rawLines=strip(text).replace(/\r\n?/g,'\n').slice(0,4000).split('\n').map(l=>l.replace(/[ \t]+/g,' ').trim());
  while(rawLines.length&&!rawLines[0])rawLines.shift();
  while(rawLines.length&&!rawLines[rawLines.length-1])rawLines.pop();
  const quoteLines=[];
  for(const line of rawLines){
    if(!line){
      if(quoteLines[quoteLines.length-1]!=='>')quoteLines.push('>');
    }else quoteLines.push('> '+escapePlain(line));
  }
  if(!quoteLines.length)throw Error('Enter a highlight.');

  let cite='';
  if(typeof location==='number'){
    if(Number.isFinite(location)&&location>0&&location<=100000)cite='Page '+location;
  }else if(typeof location==='string'){
    const loc=strip(location).replace(/\s+/g,' ').trim().slice(0,120);
    if(loc)cite=/^[1-9]\d*(?:\s*[-–]\s*[1-9]\d*)?$/.test(loc)?'Page '+loc:escapePlain(loc);
  }
  if(cite)quoteLines.push('> · '+cite);

  const raw=typeof markdown==='string'?markdown:String(markdown??'');
  const nl=raw.includes('\r\n')&&!raw.replace(/\r\n/g,'').includes('\n')?'\r\n':'\n';
  const fmMatch=raw.match(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/);
  let fm=fmMatch?fmMatch[0]:'';
  const body=raw.slice(fm.length).replace(/\r\n/g,'\n');
  if(fm&&!fm.endsWith('\n'))fm+=nl;

  const lines=body?body.split('\n'):[];
  let fence='',hiIdx=-1,endIdx=lines.length;
  for(let i=0;i<lines.length;i++){
    const m=lines[i].match(/^\s*(`{3,}|~{3,})/);
    if(m){
      const t=lines[i].trim();
      if(!fence)fence=m[1][0].repeat(m[1].length);
      else if(m[1].startsWith(fence)&&t===m[1])fence='';
      continue;
    }
    if(fence)continue;
    if(hiIdx<0){
      if(/^##\s+Highlights\s*$/i.test(lines[i]))hiIdx=i;
    }else if(/^#{1,2}\s+\S/.test(lines[i])){
      endIdx=i;
      break;
    }
  }

  let next;
  if(hiIdx>=0){
    const before=lines.slice(0,endIdx),after=lines.slice(endIdx);
    while(before.length>hiIdx+1&&!before[before.length-1].trim())before.pop();
    next=[...before,'',...quoteLines,...(after.length?['',...after]:[''])];
  }else{
    while(lines.length&&!lines[lines.length-1].trim())lines.pop();
    if(lines.length)next=[...lines,'','## Highlights','', ...quoteLines,''];
    else next=[...(fm?['']:[]),'## Highlights','', ...quoteLines,''];
  }
  return fm+next.join(nl);
}
