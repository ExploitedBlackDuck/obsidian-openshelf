function starterBooks(){return [
 ['The Quiet Atlas','Nora Vale','reading',true,'Geography',0,137,328],
 ['Forms of Light','Eli Mercer','queued',true,'Art History',1],
 ['Field Notes','Alma Torres','reading',true,'Ecology',2,36,100,true],
 ['A Sea of Hours','June Ellis','wishlist',false,'',3],
 ['The Glass Archive','Theo Bell','finished',true,'',4],
 ['Forest Lore','Iris Wells','queued',false,'Ecology',5],
 ['The Garden Path','Kit Linden','queued',true,'',3],
 ['Orbits','Ada Bloom','finished',false,'Physics',1],
 ['The Amber Trail','Anita Ross','wishlist',false,'Ecology',2],
 ['A Map of Winter','Robin Hill','queued',true,'',0],

].map(([title,author,status,purchased,course,art,page=0,total=0,percent=false])=>({title,author,status,purchased,course,art,page,total,percent}))}

// Keep practice data and all callbacks separate from real notes.
function mountShelf(root,api){
 let refresh,practice=false,startedEmpty=false;
 function show(demo){
   practice=demo;
   if(demo){
     const sample=starterBooks();
     refresh=mountLibrary(root,{
       demo:true,exit:()=>show(false),books:()=>sample.slice(),
       save:(book,values)=>{if(sample.includes(book))Object.assign(book,values)}
     });
   }else refresh=mountLibrary(root,{...api,samples:()=>show(true)});
 }
 startedEmpty=api.books().length===0;
 show(startedEmpty&&!api.skipSamples?.());
 return ()=>{
   if(!practice)return refresh();
   if(startedEmpty&&api.books().length&&!root.querySelector('dialog[open]')){
     startedEmpty=false;
     show(false);
   }
 };
}
