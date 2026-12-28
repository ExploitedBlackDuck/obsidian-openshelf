const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {lciHost,availabilityTargets,lciSearch,localStatus,stableReading,lookupVega,unclear,readVega}=new Function('module','require',fs.readFileSync('openshelf/main.js','utf8')+'\nreturn {lciHost,availabilityTargets,lciSearch,localStatus,stableReading,lookupVega,unclear,readVega}')({},()=>({Plugin:class{},Modal:class{},PluginSettingTab:class{}}));
const isbn='9780525559474',host='glastonbury.lcicatalog.org',branch='Glastonbury - Welles-Turner Memorial Library';
const item={url:lciSearch(host,isbn),count:1,book:'Alice in Wonderland'};
const label=(where,status='Available')=>'Find an available copy of '+item.book+' in'+where+', '+status;
const status=(labels,extra={})=>localStatus({...item,labels,...extra},isbn,host);
test('Exact local status takes precedence over consortium stock',()=>{
 assert.equal(status([label('All Locations'),label(branch,'Unavailable')]),'Unavailable');
 assert.equal(status([label(branch)]),'Available');
 for(const labels of [[],[label('All Locations')],[label('Avon Free Public Library')],[label(branch),label(branch,'Unavailable')],['Find an available copy of Alice in Wonderland, Available']])assert.equal(status(labels),unclear);
});
test('Different title, edition search URL, missing or ambiguous results cannot supply local status',()=>{
 for(const extra of [{book:null},{book:'Other'},{url:lciSearch(host,'9780547928227')},{count:null}])assert.equal(status([label(branch)],extra),unclear);
 assert.match(status([],{count:0}),/^No match/);assert.match(status([],{count:2}),/^Multiple/);
});
test('Two successive matching reads are required after catalog hydration',()=>{
 const read=stableReading(isbn,host),s={...item,labels:[label(branch)]};
 assert.equal(read({...s,book:null}),null);assert.equal(read(s),null);
 assert.equal(read({...s,labels:[label(branch,'Unavailable')]}),null);
 assert.equal(read(s),null);assert.equal(read(s),'Available');
});
test('Saved libraries are deduplicated, preferred first and strictly limited to supported hosts',()=>{
 const cfg={libraries:[{id:'a',url:'https://glastonbury-lci.na5.iiivega.com/'},{id:'b',url:'https://avon.lcicatalog.org/'},{id:'c',url:'https://'+host+'/'},{id:'d',url:'https://example.org/'}],preferredLibrary:'b'};
 assert.deepEqual([...availabilityTargets(cfg).keys()],['avon.lcicatalog.org',host]);
 for(const url of ['http://'+host,'https://'+host+'.example.org','https://user@'+host,'https://'+host+':8443'])assert.equal(lciHost(url),'');
 assert.throws(()=>lciSearch('other.example',isbn));assert.throws(()=>lciSearch(host,'1234567890123'));
});
test('Pre-cancelled lookup never creates a catalog view',async()=>{
 const c=new AbortController();c.abort();
 assert.equal(await lookupVega(null,host,isbn,c.signal),'Cancelled');
});
test('Cancellation stops loading and destroys the isolated view',async()=>{
 const c=new AbortController(),attrs={};
 let removed=false,stopped=false;
 const guest={style:{},setAttribute(k,v){attrs[k]=v},addEventListener(){},executeJavaScript(){},stop(){stopped=true},remove(){removed=true}};
 const box={ownerDocument:{createElement:()=>guest},append(){c.abort()}};
 assert.equal(await lookupVega(box,host,isbn,c.signal),'Cancelled');assert(removed&&stopped);
 assert.match(attrs.partition,/^openshelf-/);assert.match(attrs.webpreferences,/nodeIntegration=no/);
});
test('Multiline Vega Book tab and unrelated preferences tab yield one verified branch status',()=>{
 for(const [host,branch] of [['glastonbury.lcicatalog.org','Glastonbury - Welles-Turner Memorial Library'],['avon.lcicatalog.org','Avon Free Public Library']]){
   const location={href:lciSearch(host,isbn)};
   const tabs=['Book\nAvailable\nAlice in Wonderland','Your preferences'].map(innerText=>({innerText,getAttribute:()=>null}));
   const document={body:{innerText:'1 result found for '+isbn},querySelectorAll:q=>q.startsWith('[role')?tabs:[{getAttribute:()=>label(branch)}]};
   const sample=new Function('document','location','return ('+readVega.toString()+')()');
   assert.equal(localStatus(sample(document,location),isbn,host),'Available');
   tabs[0].innerText='Book Club Kit\nAvailable\nAlice in Wonderland';
   assert.equal(localStatus(sample(document,location),isbn,host),unclear);
 }
});
