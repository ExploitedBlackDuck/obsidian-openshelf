const fs=require('node:fs');
fs.mkdirSync('openshelf',{recursive:true});
fs.copyFileSync('manifest.json','openshelf/manifest.json');
const read=name=>fs.readFileSync('src/'+name,'utf8');
const core=read('art.js')+'\n'+read('library.js')+'\n'+read('sample.js');
fs.writeFileSync('openshelf/main.js',[read('plugin.js'),core,read('view.js'),read('watch.js'),read('shop.js'),read('availability.js'),read('catalogs.js'),read('extras.js'),read('barcode.js'),read('reading.js')].join('\n'));
fs.writeFileSync('openshelf/styles.css',read('base.css')+'\n'+read('library.css'));
for(const file of ['main.js','styles.css'])fs.copyFileSync('openshelf/'+file,file);
fs.writeFileSync('OpenShelf-Preview.html',`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>OpenShelf | My library</title>
<style>body{margin:0;background:#fbf9f3}footer{font:12px system-ui;text-align:center;padding:14px;color:#53655a}main.os-library{height:auto;min-height:95vh}${read('library.css')}</style>
<main></main><footer>OpenShelf preview · Fictional books · Changes reset on reload</footer>
<script>${core}\nconst sample=starterBooks();mountLibrary(document.querySelector('main'),{demo:true,books:()=>sample.slice(),save:(b,v)=>{if(b)Object.assign(b,v);else sample.unshift(v)}});</script></html>`);
