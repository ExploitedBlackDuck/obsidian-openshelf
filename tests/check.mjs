import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {test} from 'node:test';
const require=createRequire(import.meta.url);
const {parseHTML}=await import(process.env.SHELF_DOM||'linkedom/worker');
const {capture,product,handoff}=require('../extension/capture');
global.document=parseHTML(fs.readFileSync('tests/amazon.html','utf8')).document;
const book=capture();
const Plugin={parseYaml:raw=>Object.fromEntries(raw.split('\n').map(line=>{
 const i=line.indexOf(': '),v=line.slice(i+2);
 try{return [line.slice(0,i),JSON.parse(v)]}catch{return [line.slice(0,i),v]}
})),Plugin:class{},Modal:class{},PluginSettingTab:class{},Notice:class{}};
const mod={};
new Function('module','require',fs.readFileSync('openshelf/main.js','utf8'))(mod,()=>Plugin);
const {isbn13,normalize,stores,storeUrl,note}=mod.exports.core;
const url=handoff({...book,vault:'Shelf Lab'},product('https://www.amazon.com/dp/0306406152/ref=abc?tag=tracker'));
const params=Object.fromEntries(new URL(url).searchParams);
test('Main book only',()=>{
 assert.deepEqual(book,{title:'Durable Knowledge Systems: Field Notes on Local-First Archives',author:'Clara Vance',isbn:'978-0-306-40615-7',format:'Hardcover'});
});
test('No tracking fields and correct vault',()=>{
 assert.equal(params.vault,'Shelf Lab');assert.equal(params.asin,'0306406152');assert(!url.includes('tracker'));
 assert.equal(product('https://notamazon.com/dp/0306406152'),'');
});
test('Unicode, plus and ampersand survive handoff',()=>{
 const title='C++ & Café #2';assert.equal(new URL(handoff({title},'')).searchParams.get('title'),title);
});
test('ISBN conversion and invalid check digits',()=>{
 assert.equal(isbn13('0306406152'),'9780306406157');assert.throws(()=>isbn13('9780306406158'));assert.throws(()=>isbn13('B000000000'));
});
test('No ISBN falls back to title and author',()=>{
 global.document=parseHTML('<h1 id="ebooksProductTitle">A &amp; B</h1>').document;
 const b=normalize({...capture(),author:'Jo'});assert.equal(b.isbn,'');
 assert.equal(new URL(stores(b,[])[1].url).searchParams.get('keywords'),'A & B Jo');
});
test('Local store first and exact River Bend edition',()=>{
 const s=stores(normalize(params),[['Shop','https://example.org/s?q={query}']]);
 assert.equal(s[0].url,'https://example.org/s?q=9780306406157');
 assert.equal(s[1].url,'https://riverbendbookshop.com/book/9780306406157');
});
test('Direct homepage and invalid address',()=>{
 assert.equal(storeUrl('https://example.org',book),'https://example.org/');
 assert.throws(()=>storeUrl('javascript:alert(1)',book));
});
test('Single-line note properties',()=>{
 const md=note(normalize({title:'A\n---\nB',author:'C'}));assert(md.includes('title: "A --- B"'));
});
test('Repeated save preserves existing notes in simulated vault',async()=>{
 const records=new Map(),plugin=new mod.exports();
 plugin.app={vault:{getAbstractFileByPath:p=>records.get(p),createFolder:p=>records.set(p,{}),create:(p,md)=>{const f={path:p,md};records.set(p,f);return f},read:f=>f.md},workspace:{getLeaf:()=>({openFile:()=>{}})}};
 const f=await plugin.saveBook(normalize(params));f.md+='personal note';
 assert.equal(await plugin.saveBook(normalize(params)),f);assert(f.md.endsWith('personal note'));assert.equal(records.size,2);
});
test('Optional RJ Julia lookup opens store directly without ISBN',()=>{
 const custom=[['RJ Julia Booksellers','https://rjjulia.com/book/{query}']];
 assert.equal(stores(normalize({title:'Test',isbn:'9781467171892'}),custom)[0].url,'https://rjjulia.com/book/9781467171892');
 assert.equal(stores({title:'Spring'},custom)[0].url,'https://rjjulia.com/');
});
test('Popup form, storage and URI navigation with simulated Chrome APIs',async()=>{
 const {document}=parseHTML(fs.readFileSync('extension/popup.html','utf8'));
 const form=document.querySelector('form'),location={},saved={};
 form.elements=Object.fromEntries([...form.querySelectorAll('input')].map(e=>[e.name,e]));
 const source=parseHTML(fs.readFileSync('tests/amazon.html','utf8')).document;
 source.querySelector('#leftCol').innerHTML='<img id="landingImage" src="https://m.media-amazon.com/images/I/Synthetic01.jpg">';
 const chrome={tabs:{query:async()=>[{id:1,url:'https://www.amazon.com/dp/B0000LAB01?tag=synthetic'}]},
 scripting:{executeScript:async({func})=>[{result:new Function('document','return ('+func.toString()+')()')(source)}]},
 storage:{local:{get:async()=>({vault:'Reading Lab'}),set:o=>Object.assign(saved,o)}}};
 class Fields{constructor(){return Object.entries(form.elements).map(([k,v])=>[k,v.value]);}}
 await new Function('document','chrome','location','FormData','capture','product','handoff','shopCapture',fs.readFileSync('extension/popup.js','utf8').replace('start().catch','return start().catch'))(document,chrome,location,Fields,capture,product,handoff,require('../extension/price').shopCapture);
 assert.equal(form.elements.author.value,'Clara Vance');
 form.onsubmit({preventDefault(){}});
 assert.equal(location.href,form.querySelector('textarea').value);
 assert.equal(saved.vault,'Reading Lab');
 assert.equal(normalize(Object.fromEntries(new URL(location.href).searchParams)).isbn,'9780306406157');
 assert.equal(new URL(location.href).searchParams.get('cover'),'Synthetic01');
 form.elements.isbn.value='9780000000019';
 form.onsubmit({preventDefault(){}});
 assert(!new URL(location.href).searchParams.has('cover'));
 assert.equal(new URL(location.href).searchParams.get('asin'),'');
});
test('Edited ISBN drops stale cover identity, equivalent ISBN is retained',()=>{
 const {sameEdition}=mod.exports.core;
 assert(sameEdition('0-306-40615-2','9780306406157'));
 assert(!sameEdition('9780306406157','9780000000019'));
 assert(!sameEdition('9780306406157',''));
 assert(!sameEdition('bad',''));
});
test('Every built-in destination goes straight to its store',()=>{
 const b=normalize({title:'The Hobbit',isbn:'978-0-547-92822-7'});
 const s=stores(b,[['RJ Julia','https://rjjulia.com/book/{query}']]);
 assert.deepEqual(s.map(x=>new URL(x.url).hostname),['rjjulia.com','riverbendbookshop.com','bookshop.org','www.powells.com','www.barnesandnoble.com','www.thriftbooks.com','www.betterworldbooks.com','www.hpb.com','www.abebooks.com','www.alibris.com','www.bookfinder.com','bookriot.com','www.newenglandbooks.org']);
 assert(s.filter(x=>x.seller||x.name==="BookFinder").every(x=>x.url.includes(b.isbn)));
 assert.deepEqual(s.filter(x=>!x.online).map(x=>x.name),["RJ Julia","River Bend Bookshop"]);
});
test('Direct templates keep user-entered punctuation inside the query',()=>{
 const b=normalize({title:'C++ & R #1?',author:'T. A.'});
 const u=new URL(storeUrl('https://example.org/find?q={query}',b));
 assert.deepEqual([...u.searchParams],[['q','C++ & R #1? T. A.']]);
 assert.equal(u.hash,'');
});
test('Homepage links omit private book metadata and keep the shop path',()=>{
 const address='https://example.org/my-store/';
 assert.equal(storeUrl(address,book),address);
 assert.equal(stores({title:'Unknown'},[])[0].mode,'Store website');
});
test('Plugin no longer makes listing requests or sends searches to an intermediary',()=>{
 assert.doesNotMatch(fs.readFileSync('openshelf/main.js','utf8'),/requestUrl|fetch\s*\(|XMLHttpRequest|duckduckgo\.com/i);
});
test('Unmodified Chrome manifest stays click-only',()=>{
 const m=require('../extension/manifest.json');
 assert.deepEqual(m.permissions,['activeTab','scripting','storage']);
 assert(!m.background&&!m.host_permissions&&!m.content_scripts);
});
test('Desktop fixture URI reconstructs the edition and the exact River Bend page',()=>{
 const {document}=parseHTML('<html><body>'+fs.readFileSync('tests/Handoff.html','utf8')+'</body></html>');
 new Function('document',document.querySelector('script').textContent)(document);
 const u=new URL(document.querySelector('body > a').href);
 const fields=Object.fromEntries(u.searchParams);
 assert.equal(fields.vault,'Reading Lab');
 assert.equal(fields.title,'The Hobbit');
 assert.equal(stores(normalize(fields),[])[0].url,'https://riverbendbookshop.com/book/9780547928227');
});
test('Live media swatch and primary cover ignore alternate books and tracking',()=>{
 global.document=parseHTML('<img src="https://m.media-amazon.com/images/I/Decoy123.jpg"><img id="landingImage" src="https://m.media-amazon.com/images/I/51-1T3EnODL._SY445_SX342_FMwebp_.jpg?tag=discard"><span id="media_format_1"><span class="swatch-title-text">Kindle</span></span><span id="media_format_2" class="a-button-selected"><span class="swatch-title-text">Hardcover</span></span>').document;
 const r=capture();
 assert.equal(r.cover,'51-1T3EnODL');
 assert.equal(r.format,'Hardcover');
 assert(!handoff(r,'0593135202').includes('discard'));
});
test('Image ID survives URI encoding and invalid IDs are dropped',()=>{
 const {coverKey}=mod.exports.core;
 assert.equal(new URL(handoff({cover:'51+ABCde'},'0593135202')).searchParams.get('cover'),'51+ABCde');
 for(const s of ['../escape','bad.png','https://elsewhere.test/book.jpg','X'.repeat(99)]){
  assert.equal(coverKey(s),'');
  assert(!new URL(handoff({cover:s},'')).searchParams.has('cover'));
 }
});
test('Foreign, inline and vector art never become cover requests',()=>{
 for(const src of ['https://m.media-amazon.com.example.net/images/I/12345678.jpg','data:image/svg+xml,test','https://m.media-amazon.com/images/I/12345678.svg']){
  global.document=parseHTML('<img id="landingImage" src="'+src+'">').document;
  assert(!capture().cover);
 }
});
test('Cached local art renders offline without a second download',async()=>{
 const records=new Map([['OpenShelf/Covers/Abcd0123.jpg',{}]]);
 const plugin=new mod.exports();
 plugin.app={vault:{getAbstractFileByPath:p=>records.get(p),createFolder:p=>records.set(p,{}),create:(p,md)=>{const f={path:p,md};records.set(p,f);return f}},workspace:{getLeaf:()=>({openFile:()=>{}})}};
 const f=await plugin.saveBook(normalize(params),'Abcd0123');
 assert(f.md.includes('![[OpenShelf/Covers/Abcd0123.jpg|200]]'));
 assert(!f.md.includes('m.media-amazon.com'));
});
test('Cover downloader rejects redirects, vectors, oversized files and disguised text',async()=>{
 const {EventEmitter}=await import('node:events');
 for(const [status,mime,length] of [[302,'image/jpeg',1000],[200,'image/svg+xml',1024],[200,'image/jpeg',2000000],[200,'image/jpeg',800]]){
  const fake={get:(url,callback)=>{
   assert.equal(url,'https://m.media-amazon.com/images/I/Abcd0123._SY600_.jpg');
   const req=new EventEmitter();
   queueMicrotask(()=>{
    const res=Object.assign(new EventEmitter(),{statusCode:status,headers:{'content-type':mime,'content-length':length},destroy(){}});
    callback(res);
    res.emit('data',Buffer.alloc(800,65));res.emit('end');req.emit('close');
   });
   return req;
  }};
  const sample={};
  new Function('module','require',fs.readFileSync('openshelf/main.js','utf8'))(sample,name=>name==='obsidian'?Plugin:fake);
  await assert.rejects(sample.exports.core.downloadCover('Abcd0123'),/Unexpected cover response|Invalid JPEG/);
 }
});
test('A failed cover never prevents note creation or rewrites a duplicate',async()=>{
 const records=new Map(),plugin=new mod.exports();
 plugin.app={vault:{getAbstractFileByPath:p=>records.get(p),createFolder:p=>records.set(p,{}),create:(p,md)=>{const f={path:p,md};records.set(p,f);return f},read:f=>f.md},workspace:{getLeaf:()=>({openFile:()=>{}})}};
 const f=await plugin.saveBook(normalize(params),'Abcd0123');
 assert(!f.md.includes('![[OpenShelf/Covers/'));
 assert.equal(await plugin.saveBook(normalize(params),'Abcd0123'),f);
});
test('Selected format beats other labels and image IDs preserve encoded plus signs',()=>{
 global.document=parseHTML('<div id="binding">Paperback</div><div id="media_format_0" class="a-button-selected"><span class="swatch-title-text">Board book</span></div><img id="imgBlkFront" src="https://m.media-amazon.com/images/I/Another1.jpg"><img id="landingImage" src="https://m.media-amazon.com/images/I/51%2Babc123._SY385_.jpg">').document;
 assert.equal(capture().format,'Board book');
 assert.equal(capture().cover,'51+abc123');
});

test('Reformatted title-only duplicate preserves the note and keeps the library tab',async()=>{
 const p=new mod.exports(),f={md:'---\nstatus: reading\nopenshelf: true\ntitle: Atlas\nauthor: River\n---\nNotes'};
 p.app={vault:{getAbstractFileByPath:()=>f,read:file=>file.md},workspace:{activeLeaf:{view:{getViewType:()=>'openshelf-library'}},getLeaf:where=>{assert.equal(where,'tab');return {openFile:()=>{}}}}};
 assert.equal(await p.saveBook(normalize({title:'Atlas',author:'River'})),f);
 await assert.rejects(p.saveBook(normalize({title:'Atlas',author:'Other'})),/different note/);
});
const {priceLine,readPrice,changePrice}=mod.exports.core;
test('Manual quote stays with this edition and preserves other sellers',()=>{
 const b=normalize(params),f={openshelf:true,isbn:b.isbn,course:'Art'};
 const quote=priceLine('28','Unspecified','Available to order','2026-12-26','Indie');
 changePrice(f,b,'Indie',undefined,quote);
 assert.equal(readPrice(f.openshelf_prices[0]).amount,'28.00');
 const used=priceLine('7.95','Used','In stock','2026-12-26','Used shop');
 changePrice(f,b,'Used shop',undefined,used);
 assert.throws(()=>changePrice(f,b,'Indie',undefined,used));
 assert.throws(()=>changePrice(f,{isbn:'9780525559474'},'Indie',quote,undefined));
 changePrice(f,b,'Indie',quote,undefined);
 assert.deepEqual(f.openshelf_prices,[used]);assert.equal(f.course,'Art');
});
test('Reject ambiguous dollar amounts',()=>{
 for(const x of ['','-1','1e5','NaN','5.255','1,20'])assert.throws(()=>priceLine(x,'Used','In stock','2026-12-26','Seller'));
});
test('Book Riot uses title, map is independent, no duplicate URL',()=>{
 const b={title:'The Midnight Library',author:'Matt Haig',isbn:'9780525559474'};
 const list=stores(b,[['My local','https://riverbendbookshop.com/book/{query}']]);
 assert.equal(list.filter(s=>s.url.includes('riverbendbookshop')).length,1);
 assert.equal(new URL(list.find(x=>x.name==='Book Riot').url).searchParams.get('s'),'The Midnight Library Matt Haig');
 assert.equal(list.at(-1).mode,'Open map');
 assert(list.filter(s=>!s.seller).length===3);
});
test('Book handoff keeps the vault when the native router consumes vault',()=>{
 const matches=new Function('module','require',fs.readFileSync('openshelf/main.js','utf8')+'\nreturn matchesShelf')({},()=>Plugin);
 const name='C++ & Books',p=Object.fromEntries(new URL(handoff({title:'Atlas',vault:name},'')).searchParams);
 assert(matches(p,name));delete p.vault;assert(matches(p,name));assert(!matches(p,'Other'));
 assert(!matches({...p,vault:'Other'},name));assert(!matches({},name));
});
