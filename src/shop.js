function priceReviewData(p,vault,books){
 if(!['1','2'].includes(p.v)||!matchesShelf(p,vault)||!Object.hasOwn(priceSources,p.source)||
    !/^(?:0|[1-9]\d{0,5})\.\d{2}$/.test(p.amount)||Number(p.amount)<=0||
    !['Check stock','Out of stock','Available to order'].includes(p.stock)||!p.isbn||isbn13(p.isbn)!==p.isbn)
   throw Error('Check the vault name, ISBN and price. No price was saved.');
 const matches=books.filter(b=>b.isbn===p.isbn);
 if(matches.length!==1)throw Error(matches.length?'More than one note has this ISBN. Open the intended note and record the price there.':'Save this edition in OpenShelf before importing a price.');
 const canonical=f=>String(f||'').trim().toLowerCase().replace(/^hardback$/,'hardcover').replace(/^trade paperback$/,'paperback');
 if(p.v==='2'&&!/^(hardcover|paperback|mass market paperback|board book)$/.test(canonical(p.format)))throw Error('Check the print format before importing.');
 if(p.format&&matches[0].format&&canonical(matches[0].format)!==canonical(p.format))throw Error('The format differs from the saved edition. Check the book before saving.');
 const [name,base]=priceSources[p.source];
 const store=name+' ('+new URL(base).hostname+')';
 return {book:matches[0],format:p.format,store,url:base+p.isbn,amount:p.amount,stock:p.stock};
}
function readImportLink(text){
 const u=new URL(text.trim());
 if(u.protocol!=='obsidian:'||!['openshelf','openshelf-price'].includes(u.host)||u.username||u.password||u.hash||u.pathname)throw Error('Invalid OpenShelf link.');
 if(u.host==="openshelf-price"&&!u.searchParams.get("vault"))throw Error("Missing vault in price link.");
 if(new Set(u.searchParams.keys()).size!==u.searchParams.size)throw Error('Duplicate field.');
 return {price:u.host==='openshelf-price',fields:Object.fromEntries(u.searchParams)};
}
function reviewShop(p,params){
 try{
   const info=priceReviewData(params,p.app.vault.getName(),libraryBooks(p.app));
   new PriceReview(p,info).open();
 }catch(e){new Notice(e.message)}
}
class PriceReview extends Modal{
 constructor(p,info){super(p.app);this.p=p;this.info=info}
 onOpen(){
   const {book,store,url,amount,stock}=this.info;
   const el=this.contentEl,p=this.p;
   this.setTitle('Review bookstore price');
   el.createEl('h2',{text:book.title});
   el.createEl('p',{text:[book.author,book.format,'ISBN '+book.isbn].filter(Boolean).join(' · ')});
   el.createEl('small',{text:this.info.format?'Listing format · '+this.info.format:'Older link. Verify the format with the seller.'});
   el.createEl('a',{text:store,cls:'external-link',attr:{href:url,target:'_blank',rel:'noopener noreferrer'}});
   el.createEl('h2',{text:'$'+amount+' USD'});
   el.createEl('small',{text:'Confirm the listing and current availability before saving. This link is a suggested price.'});
   const raw=p.app.metadataCache.getFileCache(book.file)?.frontmatter?.openshelf_prices;
   const quotes=Array.isArray(raw)?raw.filter(line=>readPrice(line)?.store===store):[];
   let condition=quotes.some(line=>readPrice(line).condition==='New')&&!quotes.some(line=>readPrice(line).condition==='Unspecified')?'New':'Unspecified',availabilityValue=stock,prior;
   const preview=el.createEl('p');
   const render=()=>{
     prior=quotes.find(line=>readPrice(line).condition===condition);
     const old=readPrice(prior);
     preview.textContent=old?'Saved $'+old.amount+' on '+old.date+' → $'+amount:'New price for this condition';
   };
   new Setting(el).setName('Condition').addDropdown(d=>{
     for(const c of conditions.filter(x=>x!=='Rental'))d.addOption(c,c);
     d.setValue(condition).onChange(v=>{condition=v;render()});
   });
   new Setting(el).setName('Availability').addDropdown(d=>{
     for(const a of availability)d.addOption(a,a);
     d.setValue(stock).onChange(v=>availabilityValue=v);
   });
   render();
   new Setting(el).addButton(btn=>btn.setButtonText('Cancel').onClick(()=>this.close()))
   .addButton(btn=>btn.setButtonText('Save price').setCta().onClick(async()=>{
     btn.setDisabled(true);
     try{
       const matches=libraryBooks(p.app).filter(b=>b.isbn===book.isbn);
       if(matches.length!==1||matches[0].file!==book.file)throw Error('The edition changed. Reopen the listing.');
       const line=priceLine(amount,condition,availabilityValue,localDate(),store);
       const expected=prior;
       await p.app.fileManager.processFrontMatter(book.file,f=>changePrice(f,book,store,expected,line));
       this.close();
       try{await manualOffer(p,book,line);new Notice('Saved $'+amount+' for '+book.title)}
       catch{new Notice('Price saved. Could not update the alert history.')}
     }catch(e){new Notice(e.message);btn.setDisabled(false)}
   }));
 }
}
