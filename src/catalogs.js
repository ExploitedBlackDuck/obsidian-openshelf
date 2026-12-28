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
