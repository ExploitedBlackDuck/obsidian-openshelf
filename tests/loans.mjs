import fs from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
const {preferences,libraryRow,saveReading,changeLibrary,saveLibraries,deadlines,catalogLinks}=new Function('module','require',fs.readFileSync('openshelf/main.js','utf8')+'\nreturn {preferences,libraryRow,saveReading,changeLibrary,saveLibraries,deadlines,catalogLinks}')({},()=>({Plugin:class{},Modal:class{},PluginSettingTab:class{}}));
const north={name:'North',url:'https://north.example/search?q={query}'};
const south={name:'South',url:'https://south.example/find/{query}'};
const a={id:'a',name:'North',loan:'hold',branch:'Central',due:''};
const b={id:'b',name:'South',loan:'borrowed',branch:'East',due:'2027-03-01'};
function fixture(){
 const f={openshelf:true,title:'Test',status:'reading',openshelf_loan:'hold',openshelf_branch:'Former',tags:['study']};
 const app={vault:{},fileManager:{processFrontMatter:async(_,fn)=>fn(f)}};
 const read=()=>libraryRow(app.vault,{},f);
 return {app,read,f};
}
test('Legacy borrowing and two named library records coexist and reload independently',async()=>{
 const {app,f,read}=fixture();
 await saveReading(app,read(),{records:[a,b]});
 const saved=read();
 assert.equal(saved.records.length,2);assert.equal(saved.branch,'Former');
 assert.deepEqual(deadlines(saved),[{date:b.due,label:'South · Return by'}]);
 await saveReading(app,saved,{records:[saved.records[0],{...b,loan:'returned',due:''}]});
 assert.deepEqual(deadlines(read()),[]);assert.equal(read().records[0].loan,'hold');
 assert.equal(f.openshelf_loan,'hold');assert.deepEqual(f.tags,['study']);
 await saveReading(app,read(),{records:[]});assert(!('openshelf_libraries' in f));
});
test('External record change blocks stale writes while unrelated edits survive',async()=>{
 const {app,f,read}=fixture(),old=read();
 f.openshelf_libraries=[JSON.stringify(b)];
 const before=structuredClone(f);
 await assert.rejects(saveReading(app,old,{records:[a],page:19}),/changed/);
 assert.deepEqual(f,before);
 await saveReading(app,old,{course:'Art'});assert.deepEqual(f.openshelf_libraries,before.openshelf_libraries);
});
test('Malformed records are preserved and invalid due dates cannot be saved',async()=>{
 const {app,f,read}=fixture();
 await assert.rejects(saveReading(app,read(),{records:[{...a,due:b.due}]}));
 await assert.rejects(saveReading(app,read(),{records:[a,a]}));
 f.openshelf_libraries=['unknown'];await assert.rejects(saveReading(app,read(),{records:[a]}));
 assert.deepEqual(f.openshelf_libraries,['unknown']);
});
test('Preferred library is independent of manual order and follows renames',()=>{
 let cfg=changeLibrary(preferences(null),'add','a',north);
 cfg=changeLibrary(cfg,'add','b',south);
 cfg=changeLibrary(cfg,'up','b');
 assert.deepEqual(cfg.libraries.map(x=>x.id),['b','a']);
 assert.equal(catalogLinks({title:'Book'},cfg)[0].name,'North');
 cfg=changeLibrary(cfg,'prefer','b');
 cfg=changeLibrary(cfg,'edit','b',{...south,name:'Campus'});
 cfg=changeLibrary(cfg,'down','b');
 assert.equal(catalogLinks({title:'Book'},cfg)[0].name,'Campus');
 assert.throws(()=>changeLibrary(cfg,'add','c',north));
 assert.throws(()=>changeLibrary(cfg,'add','c',{name:'Duplicate',url:north.url}));
 cfg=changeLibrary(cfg,'remove','b');assert.equal(cfg.preferredLibrary,'a');
 cfg=changeLibrary(cfg,'remove','a');assert.equal(cfg.preferredLibrary,'');
 assert.deepEqual(preferences(cfg).libraries,[]);
});
test('Failed library saves roll back and simultaneous editors cannot overwrite one another',async()=>{
 const config=preferences({catalog:north.url,goal:5}),base=config.libraries;
 const next=changeLibrary(config,'add','b',south);
 const plugin={config,saveData:async()=>{throw Error('disk full')},app:{workspace:{trigger(){}}}};
 await assert.rejects(saveLibraries(plugin,base,next),/disk full/);assert.equal(config.libraries,base);
 let snapshot;plugin.saveData=async v=>{snapshot=v};
 await saveLibraries(plugin,base,next);assert.equal(snapshot.goal,5);assert.equal(snapshot.libraries.length,2);
 await assert.rejects(saveLibraries(plugin,base,next),/changed/);
});
