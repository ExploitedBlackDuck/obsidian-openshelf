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
      let address;
      row.addButton(btn=>btn.setButtonText('Select link').onClick(()=>{
        if(!address){
          address=el.createEl('input',{cls:'os-bulk',attr:{readonly:'','aria-label':'Address for '+name}});
          address.value=url;
          row.settingEl.after(address);
        }
        address.focus();
        address.select();
        new Notice('Press Command+C or Ctrl+C to copy the selected address.');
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
    registerBookPaths(this);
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
