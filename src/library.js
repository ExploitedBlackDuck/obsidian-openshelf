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
   cover.style.setProperty('--os-art','url("'+image+'")');cover.style.color=fg;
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
     hero.style.setProperty('--os-art','url("'+landscape+'")');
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
