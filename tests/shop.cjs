const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs');
const {shopCapture,priceLink}=require('../extension/price');
const {priceReviewData,readImportLink}=new Function('module','require',fs.readFileSync('openshelf/main.js','utf8')+'\nreturn {priceReviewData,readImportLink}')({},()=>({Plugin:class{},PluginSettingTab:class{},Modal:class{}}));
const isbn='9780000000019',vault='Lab & Test',url='https://riverbendbookshop.com/book/'+isbn;
const visible='$17.75\nFormat: Hardcover\nISBN: '+isbn;
const fields=readImportLink(priceLink(shopCapture(url,visible),vault)).fields;
test('Two allowed shops, canonical URLs, no page details in link',()=>{
 for(const host of ['riverbendbookshop.com','www.rjjulia.com']){
  const result=shopCapture('https://'+host+'/book/'+isbn+'?tracking=private',visible+' private');
  const uri=priceLink(result,vault);
  assert.doesNotMatch(uri,/private|tracking/);
  const x=priceReviewData(readImportLink(uri).fields,vault,[{isbn}]);
  assert.equal(x.amount,'17.75');assert.equal(x.url,'https://'+host.replace('www.','')+'/book/'+isbn);
 }
});
test('Reject other origins, paths, mixed editions, unsupported prices and non-print formats',()=>{
 for(const bad of [url.replace('https','http'),url.replace('.com','.com.example'),url+'/more',url.replace('book','find'),url.slice(0,-1)+'0'])assert.equal(shopCapture(bad,visible),null);
 for(const bad of [visible+visible,visible.replace(isbn,'9780000000026'),visible.replace('Hardcover','Kindle'),visible.replace('$17.75','$0.00'),'Rental '+visible,'CAD '+visible,'$19.00 '+visible])assert.equal(shopCapture(url,bad),null);
});
test('Do not read an inactive, hidden or crossed-out offer',()=>{
 const area={innerText:visible,getClientRects:()=>[1],querySelectorAll:()=>[]};
 const doc={visibilityState:'hidden',querySelector:()=>area};
 const capture=new Function('location','document','return ('+shopCapture.toString()+')(location.href)');
 assert.equal(capture({href:url},doc),null);doc.visibilityState='visible';
 assert.equal(capture({href:url},doc).amount,'17.75');
 area.querySelectorAll=()=>[area];assert.equal(capture({href:url},doc),null);
});
test('Reject invalid vault, amount, ISBN, shop or multiple notes before confirming',()=>{
 for(const books of [[],[{isbn},{isbn}],[{isbn:'9780000000026'}]])assert.throws(()=>priceReviewData(fields,vault,books));
 for(const bad of [{v:'3'},{source:'constructor'},{amount:'1e3'},{amount:'-1.00'},{stock:'In stock'},{vault:'Other'}])assert.throws(()=>priceReviewData({...fields,...bad},vault,[{isbn}]));
 assert.throws(()=>readImportLink(priceLink(fields,vault)+'&amount=0.01'));
});
test('orderable is distinct from shelf stock in browser and note',()=>{
 const parse=new Function('module','require',fs.readFileSync('openshelf/main.js','utf8')+'\nreturn listingPrice')({},()=>({Plugin:class{},PluginSettingTab:class{},Modal:class{}}));
 for(const [label,want] of [['Not In Stock - Available to Order','Available to order'],['Not On Our Shelves – Available to Order','Available to order'],['Not In Stock','Out of stock'],['Not Available to Order','Out of stock'],['Sold out','Out of stock'],['Available to Order Description sold out','Available to order']]){
   const sample=visible+' '+label;
   const q=shopCapture(url,sample);
   assert.equal(q.stock,want,label);
   assert.equal(parse(sample,isbn).stock,want,label);
   assert.equal(priceReviewData(readImportLink(priceLink(q,vault)).fields,vault,[{isbn}]).stock,want);
 }
});
test('reject ambiguous formats and CSS line-through inherited from price parent',()=>{
 assert.equal(shopCapture(url,visible.replace('ISBN','Format: eBook ISBN')),null);
 const area={innerText:visible,getClientRects:()=>[1],querySelectorAll:()=>[]};
 const doc={visibilityState:'visible',querySelector:()=>area,createTreeWalker:()=>({nextNode:()=>true,currentNode:{data:'17.75',parentElement:{parentElement:area}}})};
 const capture=new Function('location','document','NodeFilter','getComputedStyle','return ('+shopCapture.toString()+')(location.href)');
 assert.equal(capture({href:url},doc,{},el=>({textDecorationLine:el===area?'line-through':'none'})),null);
});
test('match the print format to the saved note and exclude other offers',()=>{
 assert.equal(fields.format,'Hardcover');
 assert.throws(()=>priceReviewData(fields,vault,[{isbn,format:'Paperback'}]));
 assert.throws(()=>priceReviewData({...fields,format:''},vault,[{isbn}]));
 assert.equal(priceReviewData(fields,vault,[{isbn,format:'Hardback'}]).amount,'17.75');
 assert.equal(shopCapture(url,'Ebook '+visible),null);
 assert.equal(shopCapture(url,visible+' Paperback $15.00'),null);
});
test('Native routing can consume vault, but every supplied destination must agree',()=>{
 const {vault:route,...native}=fields;
 assert.equal(native.shelf,vault);
 assert.equal(priceReviewData(native,vault,[{isbn}]).amount,'17.75');
 const {shelf,...legacy}=fields;
 assert.equal(priceReviewData(legacy,vault,[{isbn}]).amount,'17.75');
 for(const input of [{...native,shelf:undefined},{...native,shelf:'Other'},{...fields,shelf:'Other'},{...fields,vault:''},{...fields,vault:null},{...fields,vault:'Other'}])
   assert.throws(()=>priceReviewData(input,vault,[{isbn}]));
 const link=new URL(priceLink(fields,vault));link.searchParams.delete('vault');
 assert.throws(()=>readImportLink(link.href));
});
