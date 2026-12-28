const test=require('node:test'), assert=require('node:assert/strict'),fs=require('node:fs');
const controls=new Function('module','require',fs.readFileSync('openshelf/main.js','utf8')+'\nreturn quoteControls')({},()=>({Plugin:class{},Modal:class{},PluginSettingTab:class{}}));
function element(tag,params={}){
 const children=[];
 return {tag,children,...params,createEl(t,p){const e=element(t,p);children.push(e);return e},createSpan(p){return this.createEl('span',p)},focus(){},setAttribute(k,v){this[k]=v}};
}
test('Seller form saves local price and reopens with the saved value',async()=>{
 const file={},f={openshelf:true,isbn:'9780525559474'};
 const modal={file,app:{metadataCache:{getFileCache:()=>({frontmatter:f})},fileManager:{processFrontMatter:(target,edit)=>{assert.equal(target,file);edit(f)}}}};
 function mount(name,url){
   const row={nameEl:element('div'),descEl:element('div'),settingEl:element('div'),controlEl:element('div')};
   controls(modal,f,row,name,url);return row;
 }
 for(const [name,url] of [['RJ Julia Booksellers','https://rjjulia.com/book/9780525559474'],['River Bend Bookshop','https://riverbendbookshop.com/book/9780525559474']]){
   const row=mount(name,url);
   row.controlEl.children[0].onclick();
   const form=row.settingEl.children[0];
   assert.equal(form.hidden,false);
   form.children[0].children[0].value='28';
   form.children[2].children[0].value='Available to order';
   form.onsubmit({preventDefault(){}});
   await new Promise(done=>setImmediate(done));
   assert.equal(form.hidden,true);
   const reopened=mount(name,url);
   assert.equal(reopened.nameEl.children[0].textContent,'$28.00');
   assert.match(reopened.descEl.textContent,/Available to order/);
 }
 assert.equal(f.openshelf_prices.length,2);
});
test('paste preview, validation and explicit confirmation preserve other quotes',async()=>{
 const f={openshelf:true,isbn:'9780525559474',openshelf_prices:['2026-12-25 | USD 28.00 | New | In stock | Test (book.example)']};
 const modal={file:{},app:{metadataCache:{getFileCache:()=>({frontmatter:f})},fileManager:{processFrontMatter:(target,edit)=>edit(f)}}};
 const row={nameEl:element('div'),descEl:element('div'),settingEl:element('div'),controlEl:element('div')};
 controls(modal,f,row,'Test','https://book.example/');
 row.controlEl.children[0].onclick();
 const form=row.settingEl.children[0],paste=form.children.find(x=>x.tag==='details');
 const [, ,field,review,feedback]=paste.children;
 field.value='$10.00 Format: Hardcover ISBN: 9780143127741';field.oninput();review.onclick();
 assert.match(feedback.textContent,/matching ISBN/);assert.equal(form.children[3].disabled,true);
 field.value='$18.00 Format: Hardcover ISBN: 9780525559474 In stock';field.oninput();review.onclick();
 assert.match(feedback.textContent,/Confirm \$18.00/);
 assert.match(f.openshelf_prices[0],/28\.00/);
 form.onsubmit({preventDefault(){}});
 await new Promise(done=>setImmediate(done));
 assert.equal(f.openshelf_prices.length,1);
 assert.match(f.openshelf_prices[0],/18\.00 \| New/);
});
