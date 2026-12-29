import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
const {parseHTML}=await import(process.env.SHELF_DOM || 'linkedom/worker');
for(const target of ['Firefox','Safari']){
 const archive='dist/OpenShelf-'+target+'-0.2.1.zip';
 const read=name=>execFileSync('unzip',['-p',archive,name],{encoding:'utf8'});
 const manifest=JSON.parse(read('manifest.json'));
 const html=read(manifest.action.default_popup);
 const code=Array.from(html.matchAll(/<script src="([^"]+)"/g),m=>read(m[1])).join('\n');
 test(target+' permissions and packaged resources',()=>{
   assert.deepEqual(manifest.permissions,['activeTab','scripting','storage']);
   assert(!manifest.host_permissions && !manifest.background);
   assert.equal(!!manifest.browser_specific_settings?.gecko,target==='Firefox');
   assert(!code.includes('preview.src='));
   assert(html.includes(target));
 });
 for(const host of ['www.amazon.com','riverbendbookshop.com','rjjulia.com']){
  test(target+' simulated capture and vault handoff for '+host,async()=>{
   const amazon=host==='www.amazon.com';
   const isbn='9780000000019';
   const url='https://'+host+(amazon?'/dp/B0000LAB01':'/book/'+isbn);
   const {document}=parseHTML(html);
   const form=document.querySelector('form');
   form.elements=Object.fromEntries([...form.querySelectorAll('input')].map(e=>[e.name,e]));
   const source=parseHTML(fs.readFileSync('tests/amazon.html','utf8')).document;
   source.querySelector('#leftCol').innerHTML='<img id="landingImage" src="https://m.media-amazon.com/images/I/Synthetic01.jpg">';
   const vault='Reading & Books', saved={};
   let link,copy;
   const browser={tabs:{query:async()=>[{url,id:1}]},storage:{local:{get:async()=>({vault}),set:o=>Object.assign(saved,o)}},
    scripting:{executeScript:async({func,args})=>[{result:amazon?
      new Function('document','return ('+func.toString()+')()')(source):
      func(args[0],'$17.75\nFormat: Hardcover\nISBN: '+isbn+' Available to order')}]}
   };
   class Fields{constructor(){return Object.entries(form.elements).map(([k,v])=>[k,v.value])}}
   const window={location:{assign:v=>{link=v}}};
   const navigator={clipboard:{writeText:async v=>{copy=v}}};
   await new Function('browser','document','window','navigator','FormData',code.replace('start().catch','return start().catch'))(browser,document,window,navigator,Fields);
   assert.equal(form.hidden,false);
   await document.querySelector('#copy').onclick();
   form.onsubmit({preventDefault(){}});
   assert.equal(link,copy);
   assert.equal(saved.vault,vault);
   const u=new URL(link), q=u.searchParams;
   assert.equal(u.protocol,'obsidian:');
   assert.equal(q.get('vault'),vault);
   if(amazon){
     assert.equal(u.host,'openshelf');
     assert.equal(q.get('cover'),'Synthetic01');
     assert.equal(q.get('author'),'Clara Vance');
     form.elements.isbn.value=isbn;
     form.onsubmit({preventDefault(){}});
     assert(!new URL(link).searchParams.has('cover'));
   }else{
     assert.equal(u.host,'openshelf-price');
     assert.equal(q.get('amount'),'17.75');
     assert.equal(q.get('isbn'),isbn);
     assert.equal(q.get('source'),host.startsWith('river')?'river':'julia');
   }
  });
 }
}
