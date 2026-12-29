import fs from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const {parseHTML}=await import(process.env.SHELF_DOM||'linkedom/worker');
const {libraryBooks,saveReading,mountLibrary}=new Function('module','require',fs.readFileSync('openshelf/main.js','utf8')+'\nreturn {libraryBooks,saveReading,mountLibrary}')({},()=>({Plugin:class{},Modal:class{},PluginSettingTab:class{}}));
const file={extension:'md',stat:{ctime:64}},cover='OpenShelf/Covers/ABC123.jpg';
function setup(){
 const f={openshelf:true,title:'Atlas',cover,tags:['keep'],status:'wishlist'};
 const app={metadataCache:{getFileCache:x=>x===file?{frontmatter:f}:{}},vault:{getAbstractFileByPath:p=>p==='OpenShelf'?{children:[file,{}]}:p===cover?file:null,getResourcePath:()=> 'local.jpg'},fileManager:{processFrontMatter:(target,cb)=>{assert.equal(target,file);cb(f)}}};
 return {app,f,b:libraryBooks(app)[0]};
}
test('Existing wishlist and local cover',()=>{
 const {app,b}=setup();assert.equal(libraryBooks(app).length,1);assert.equal(b.status,'wishlist');assert.equal(b.image,'local.jpg');
});
test('Progress and purchase preserve unrelated fields and cover',async()=>{
 const {app,f,b}=setup();await saveReading(app,b,{...b,status:'queued',purchased:true,course:'Art',page:21,total:45});
 assert.deepEqual(f,{openshelf:true,title:'Atlas',cover,tags:['keep'],status:'queued',course:'Art',purchased:true,page:21,total:45});
});
test('Reject changed book',async()=>{const {app,f,b}=setup();f.title='Different';await assert.rejects(saveReading(app,b,{...b,page:20}));assert.equal(f.page,undefined)});
test('External cover never becomes a library image',()=>{const {app,f}=setup();f.cover='https://example.org/img.jpg';assert.equal(libraryBooks(app)[0].image,null)});
test('Combine course, purchase, and shelf, then clear',()=>{
 const {document}=parseHTML('<html><body><main></main></body></html>');
 const root=document.querySelector('main');
 const books=[{title:'A',status:'queued',course:'History',purchased:true},{title:'B',status:'queued',course:'History'},{title:'C',status:'reading',purchased:true},{title:'D',status:'queued',purchased:true}];
 mountLibrary(root,{books:()=>books.slice()});
 const size=()=>root.querySelectorAll('.os-book').length;
 const pick=k=>root.querySelector('[data-key="'+k+'"]').click();
 assert.equal(size(),4);pick('queued');assert.equal(size(),3);pick('purchased');assert.equal(size(),2);pick('course');assert.equal(size(),1);pick('');assert.equal(size(),4);
});

test('Malformed ISBN still allows browsing by title',()=>{
 const {app,f}=setup();f.isbn='invalid';
 const [b]=libraryBooks(app);assert.equal(b.title,'Atlas');assert.equal(b.isbn,'');
});
const {deadlines,readingPlan,calendarDay}=new Function(fs.readFileSync('src/library.js','utf8')+'\nreturn {deadlines,readingPlan,calendarDay}')();
test('Reading plans count today, leap days and percentage points',()=>{
 const b={assignment:'2028-03-01',page:11,total:100};
 assert.equal(readingPlan(b,'2028-02-28'),'30 pages a day');
 assert.equal(readingPlan({...b,percent:true},'2028-03-01'),'89% a day');
 assert.equal(readingPlan(b,'2028-03-02'),'Reading overdue');
 assert.equal(calendarDay('2026-02-29'),'');
 assert.equal(readingPlan({...b,status:'finished'},'2028-03-02'),'');
});
test('Finishing a borrowed book leaves its return deadline until returned',async()=>{
 const {app,f,b}=setup();
 await saveReading(app,b,{...b,assignment:'2027-01-07',loan:'borrowed',due:'2027-01-10',branch:'Central'});
 const [saved]=libraryBooks(app);
 assert.deepEqual(deadlines(saved).map(x=>x.date),['2027-01-07','2027-01-10']);
 await saveReading(app,saved,{...saved,status:'finished'});
 const [done]=libraryBooks(app);
 assert.deepEqual(deadlines(done),[{date:'2027-01-10',label:'Return by'}]);
 await saveReading(app,done,{...done,loan:'returned',due:''});
 assert.equal(f.openshelf_due,undefined);assert.equal(f.cover,cover);assert.equal(f.openshelf_branch,'Central');
});
test('Conflicting library edits leave original note intact',async()=>{
 const {app,b,f}=setup();f.openshelf_loan='borrowed';
 const original=structuredClone(f);
 await assert.rejects(saveReading(app,b,{...b,loan:'hold'}));assert.deepEqual(f,original);
});
test('Large shelf limits rendering and preserves keyboard access to loan filters',()=>{
 const {document}=parseHTML('<main></main>'),root=document.querySelector('main');
 const rows=Array.from({length:10000},(_,i)=>({title:'Edition '+i,author:'QA',course:'Test',loan:i===22?'hold':'',status:'queued'}));
 mountLibrary(root,{books:()=>rows.slice(),save:()=>{}});
 assert.equal(root.querySelectorAll('.os-book').length,48);
 root.querySelector('[data-key="loans"]').click();
 assert.equal(root.querySelectorAll('.os-book').length,1);
 assert.match(root.querySelector('.os-book').textContent,/Edition 22/);
});

test('Conflicting edits never partially update the reading plan',async()=>{
 for(const [field,value,edit] of [
   ['page',20,{page:12}],['percent',true,{page:8}],['total',310,{page:17}],
   ['isbn','9780525559474',{course:'Math'}],['asin','1234567890',{page:2}],
   ['course','Science',{course:'Art'}],['bookstore','Local',{purchased:true}],
   ['openshelf_due','2027-03-20',{loan:'hold'}],['openshelf_finished','2026-12-18',{status:'finished'}]
 ]){
   const {app,b,f}=setup();f[field]=value;
   const before=structuredClone(f);
   await assert.rejects(saveReading(app,b,{...b,...edit,assignment:'2027-05-09'}),/changed/);
   assert.deepEqual(f,before);assert.equal(b.page,0);
 }
});
test('Unrelated changes survive saves and refresh the editor snapshot',async()=>{
 const {app,b,f}=setup();f.course='Art';f.openshelf_prices=['keep'];
 const updated=await saveReading(app,b,{...b,page:7});
 assert.equal(updated.course,'Art');assert.equal(updated.page,7);
 await saveReading(app,updated,{...updated,page:8});
 assert.equal(f.page,8);assert.equal(f.course,'Art');assert.deepEqual(f.openshelf_prices,['keep']);
});
test('Control-only title cannot prevent other books from loading',()=>{
 const {app}=setup();const original=app.metadataCache.getFileCache;
 app.metadataCache.getFileCache=x=>x===file?original(x):{frontmatter:{openshelf:true,title:'\u0007'}};
 assert.equal(libraryBooks(app).length,1);
});
test('Invalid progress cannot modify any fields',async()=>{
 for(const page of [-1,0.1,100001,NaN,Infinity]){
   const {app,b,f}=setup();
   await assert.rejects(saveReading(app,b,{...b,page,course:'Math'}),/page/);
   assert.equal(f.course,undefined);
 }
});
test('YAML dates remain visible and editable, with stable order for equal timestamps',async()=>{
 const {app,f}=setup();f.openshelf_read_by=new Date('2027-02-01T00:00:00Z');
 const b=libraryBooks(app)[0];assert.equal(b.assignment,'2027-02-01');
 await saveReading(app,b,{...b,assignment:'2027-03-02'});assert.equal(f.openshelf_read_by,'2027-03-02');
 app.vault.getAbstractFileByPath=()=>({children:['Z','A'].map(path=>({extension:'md',path,stat:{ctime:1}}))});
 app.metadataCache.getFileCache=()=>({frontmatter:f});
 assert.deepEqual(libraryBooks(app).map(b=>b.file.path),['A','Z']);
});
