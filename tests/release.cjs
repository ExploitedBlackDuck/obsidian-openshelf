const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const bundle=fs.readFileSync('openshelf/main.js','utf8');
const metadata=require('../openshelf/manifest.json');
const mod={};
new Function('module','require',bundle)(mod,()=>({Plugin:class{},ItemView:class{},Modal:class{},PluginSettingTab:class{}}));
test('Release build omits lab tracing and contains the extension entrypoints',()=>{
 assert(!bundle.includes('price-qa.json')&&!bundle.includes('traceReview'));
 assert.equal(metadata.isDesktopOnly,true);
 const ext=require('../extension/manifest.json');
 assert.deepEqual(ext.permissions.slice().sort(),['activeTab','scripting','storage']);
 assert(!ext.host_permissions);
 const popup=fs.readFileSync(path.join('extension',ext.action.default_popup),'utf8');
 for(const [,script] of popup.matchAll(/<script src="([^"]+)"/g))new Function(fs.readFileSync(path.join('extension',script),'utf8'));
});
for(const [label,data] of [['fresh',null],['legacy',[['Local','https://shop.example/{query}']]],['upgrade',{goal:24,watches:{},alerts:[],custom:[['Local','https://shop.example/{query}']]}]]){
 test(label+' repeatedly loads without writing preferences or leaving timers',async()=>{
  for(let i=0;i<30;i++){
   const plugin=new mod.exports(),cleanup=[],commands=[],protocols=[];
   Object.assign(plugin,{registerEvent(){},app:{vault:{on(){}},workspace:{onLayoutReady:cb=>cb()}},loadData:async()=>structuredClone(data),saveData:()=>assert.fail('unsolicited write'),
    register:fn=>cleanup.push(fn),registerInterval:id=>cleanup.push(()=>clearInterval(id)),addCommand:c=>commands.push(c.id),
    addRibbonIcon(){},registerView(){},addSettingTab(){},registerObsidianProtocolHandler:name=>protocols.push(name)});
   try{
    await plugin.onload();
    assert.equal(plugin.custom.length,data?1:0);assert.equal(plugin.config.goal,data?.goal||0);
    assert.deepEqual(protocols,['openshelf','openshelf-price']);
    assert.equal(new Set(commands).size,commands.length);
    for(const required of ['library','guide','stats','alerts','add','find','import'])assert(commands.includes(required));
   }finally{cleanup.reverse().forEach(fn=>fn())}
   assert(plugin.controller.signal.aborted&&plugin.stopped);
  }
 });
}
test('Title-derived filenames remain portable after truncation',async()=>{
 const p=new mod.exports();let created;
 p.app={vault:{getAbstractFileByPath:()=>null,createFolder:async()=>{},create:async name=>{created=name;return {path:name}}},workspace:{getLeaf:()=>({openFile(){}})}};
 await p.saveBook({title:'A'.repeat(59)+' / Next?',author:'Test'});
 assert.equal(created,'OpenShelf/Wishlist/Book '+'a'.repeat(59)+'.md');
 for(const platform of [path.posix,path.win32])assert.equal(platform.basename(created),'Book '+'a'.repeat(59)+'.md');
});

test('Invalid settings leave storage untouched and schedule no checks',async()=>{
 const alerts=[],m={};
 new Function('module','require',bundle)(m,()=>({Plugin:class{},Modal:class{},PluginSettingTab:class{},Notice:class{constructor(text){alerts.push(text)}}}));
 for(const raw of [{watches:{bad:null}},{custom:[null]},{alerts:[null]}]){
   const plugin=new m.exports();
   plugin.loadData=async()=>raw;plugin.saveData=()=>assert.fail('write');
   await plugin.onload();assert.equal(plugin.controller,undefined);
 }
 assert.equal(alerts.length,3);
});
test('Concurrent cover requests share work per vault and release pending entries',async()=>{
 let created=0,downloads=0;
 const code=bundle.replace('const bytes=await downloadCover(key);','const bytes=await fakeDownload(key);');
 const save=new Function('module','require','fakeDownload','createImageBitmap',code+'\nreturn saveCover')({},()=>({Plugin:class{},Modal:class{},PluginSettingTab:class{}}),async()=>{downloads++;return Uint8Array.from([255,216,255,192,0,11,8,1,44,0,200,1,1,17,0])},async()=>({width:200,height:300,close(){}}));
 const vault={getAbstractFileByPath:()=>null,createFolder:async()=>{},createBinary:async()=>{created++}};
 await Promise.all([save(vault,'ABC123'),save(vault,'ABC123')]);
 assert.equal(created,1);assert.equal(downloads,1);
 await save(vault,'ABC123');assert.equal(created,2);
});
test('Cover preflight checks baseline and progressive headers before decoding',()=>{
 const check=new Function('module','require',bundle+'\nreturn checkJpegSize')({},()=>({Plugin:class{},Modal:class{},PluginSettingTab:class{}}));
 const header=[255,216,255,224,0,4,1,2,255,194,0,11,8,1,44,0,200,1,1,17,0];
 check(header);
 assert.throws(()=>check(header.slice(0,16)));
 header[13]=255;assert.throws(()=>check(header),/dimensions/);
 header[5]=0;assert.throws(()=>check(header));
});
test('Saving without opting in passes no cover key',async()=>{
 let save,toggle,key;
 class Setting{
   setName(){return this}setDesc(){return this}addText(){return this}
   addToggle(fn){fn({setValue(v){toggle=v;return this},onChange(){}});return this}
   addButton(fn){fn({setButtonText(){return this},setCta(){return this},onClick(cb){save=cb},setDisabled(){}})}
 }
 const Modal=new Function('module','require',bundle+'\nreturn ShelfModal')({},()=>({Plugin:class{},Modal:class{},PluginSettingTab:class{},Setting}));
 const modal=new Modal({app:{},saveBook:async(b,k)=>{key=k}},{title:'Test',asin:'0123456789',cover:'ABC123'});
 Object.assign(modal,{app:{vault:{getName:()=> 'QA'}},contentEl:{createEl(){}},setTitle(){},results(){}});
 modal.onOpen();await save();assert.equal(toggle,false);assert.equal(key,null);
});
test('Root build matches plugin and has no broad file, clipboard or CSS overrides',()=>{
 assert.equal(metadata.version,require('../package.json').version);
 for(const name of ['main.js','manifest.json','styles.css'])assert.deepEqual(fs.readFileSync(name),fs.readFileSync('openshelf/'+name));
 assert.doesNotMatch(bundle,/\b(?:getMarkdownFiles|getFiles|getAllLoadedFiles|clipboard|execCommand)\b/);
 assert.match(bundle,/address\.select\(\)/);
 assert.doesNotMatch(fs.readFileSync('styles.css','utf8'),/!\s*important|clip-path/i);
});
test('Only shelf notes and linked books are indexed across moves, restart, unlink and deletion',async()=>{
 const {registerBookPaths,libraryBooks,preferences}=new Function('module','require',bundle+'\nreturn {registerBookPaths,libraryBooks,preferences}')({},()=>({Plugin:class{},Modal:class{},PluginSettingTab:class{},Notice:class{}}));
 const events={},book={path:'OpenShelf/School/A.md',extension:'md',stat:{ctime:1}};
 const root={children:[{children:[book,{extension:'png'}]}]};
 const app={workspace:{getActiveFile:()=>book,trigger(){}},vault:{on:(k,f)=>events[k]=f,getAbstractFileByPath:path=>{
   if(path==='OpenShelf')return root;
   assert.equal(path,book.path);return book;
 }},metadataCache:{getFileCache:f=>{assert.equal(f,book);return {frontmatter:{openshelf:true,title:'A'}}}}};
 let command,saved;
 const plugin={app,config:preferences({bookPaths:['/','../a.md','.obsidian/x.md','X/../A.md']}),register(){},registerEvent(){},addCommand:c=>command=c,saveData:v=>saved=v};
 registerBookPaths(plugin);
 assert.equal(libraryBooks(app).length,1);
 root.children=[];
 book.path='Other/A.md';
 assert.equal(libraryBooks(app).length,0);
 assert(command.checkCallback(true));command.checkCallback(false);
 assert.equal(libraryBooks(app).length,1);
 command.checkCallback(false);assert.equal(libraryBooks(app).length,0);
 events.rename(book,'OpenShelf/School/A.md');
 book.path='Other/B.md';events.rename(book,'Other/A.md');
 await plugin.pending;
 assert.deepEqual(saved.bookPaths,['Other/B.md']);
 registerBookPaths({...plugin,config:preferences(saved)});
 assert.equal(libraryBooks(app).length,1);
 events.delete(book);assert.equal(libraryBooks(app).length,0);
});
