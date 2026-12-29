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
// A note outside OpenShelf must have been explicitly linked or moved from the shelf.
const linkedBooks=new WeakMap();
function validBookPath(path){
 return typeof path==='string'&&/\.md$/i.test(path)&&!path.startsWith('OpenShelf/')&&
   !path.includes('\\')&&path.split('/').every(part=>part&&!part.startsWith('.'));
}
function registerBookPaths(plugin){
 const {app,config}=plugin;
 const paths=new Set(config.bookPaths);
 linkedBooks.set(app,paths);
 plugin.register(()=>linkedBooks.delete(app));
 function update(){
   config.bookPaths=[...paths];
   app.workspace.trigger('openshelf:libraries');
   persist(plugin).catch(()=>new Notice('Could not save moved book paths. Link the note again after restarting.'));
 }
 function isBook(file){
   return file?.extension==='md'&&app.metadataCache.getFileCache(file)?.frontmatter?.openshelf===true;
 }
 plugin.addCommand({id:'link-book',name:'Link or unlink this book outside OpenShelf',checkCallback:checking=>{
   const file=app.workspace.getActiveFile();
   if(!validBookPath(file?.path)||(!paths.has(file.path)&&!isBook(file)))return false;
   if(!checking){
     const removed=paths.delete(file.path);
     if(!removed)paths.add(file.path);
     update();
     new Notice(removed?'Book unlinked. Your note is unchanged.':'Book linked to OpenShelf.');
   }
   return true;
 }});
 plugin.registerEvent(app.vault.on('rename',(file,oldPath)=>{
   let changed=false;
   for(const path of [...paths]){
     if(path!==oldPath&&!path.startsWith(oldPath+'/'))continue;
     paths.delete(path);
     const next=file.path+path.slice(oldPath.length);
     if(validBookPath(next))paths.add(next);
     changed=true;
   }
   if((oldPath==='OpenShelf'||oldPath.startsWith('OpenShelf/'))&&!file.path.startsWith('OpenShelf/')){
     for(const item of shelfFiles(file)){
       if(validBookPath(item.path)&&isBook(item)){paths.add(item.path);changed=true}
     }
   }
   if(changed)update();
 }));
 plugin.registerEvent(app.vault.on('delete',file=>{
   let changed=false;
   for(const path of [...paths]){
     if(path===file.path||path.startsWith(file.path+'/')){paths.delete(path);changed=true}
   }
   if(changed)update();
 }));
}
function* shelfFiles(root){
 const stack=root?[root]:[];
 while(stack.length){
   const item=stack.pop();
   if(item.children){for(const child of item.children)stack.push(child)}
   else if(item.extension==='md')yield item;
 }
}
function libraryBooks(app){
 const {vault,metadataCache}=app;
 const result=[];
 const files=new Set(shelfFiles(vault.getAbstractFileByPath('OpenShelf')));
 for(const path of linkedBooks.get(app)||[]){
   const file=vault.getAbstractFileByPath(path);
   if(file?.extension==='md')files.add(file);
 }
 for(const file of files){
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
       if(cache?.frontmatter?.openshelf===true||this.known?.has(file))schedule();
     }));
     const changed=file=>{
       if(this.known?.has(file)||file.children||file.path?.startsWith('OpenShelf/Covers/'))schedule();
     };
     this.registerEvent(app.vault.on('delete',changed));
     this.registerEvent(app.vault.on('rename',(file,oldPath)=>{
       if(file.path?.startsWith('OpenShelf/')||oldPath?.startsWith('OpenShelf/'))schedule();else changed(file);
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
