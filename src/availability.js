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
