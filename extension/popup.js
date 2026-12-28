async function priceMode(tab,expected){
 const [{result:offer}]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:shopCapture,args:[tab.url]});
 if(!offer||offer.source!==expected.source||offer.isbn!==expected.isbn){
   statusLine.textContent='Couldn’t match one USD print price to this ISBN. Use Stores & prices in Obsidian.';
   return;
 }
 const shop=offer.source==='river'?'River Bend Bookshop':'RJ Julia Booksellers';
 document.querySelector('#mode').textContent=shop+' · Book price';
 statusLine.textContent='Check the listing. Obsidian will match this ISBN to one saved book.';
 const box=document.querySelector('#offer');
 box.hidden=false;
 box.querySelector('strong').textContent='$'+offer.amount+' USD';
 box.querySelector('small').textContent=offer.format+' · '+offer.stock;
 box.querySelector('span').textContent='ISBN '+offer.isbn;
 for(const key of ['title','author','isbn','format']){const field=form.elements[key];field.disabled=true;field.parentElement.hidden=true}
 form.hidden=false;
 const vault=form.elements.vault,link=form.querySelector('textarea'),copy=document.querySelector('#copy'),send=form.querySelector('button');
 vault.value=(await chrome.storage.local.get('vault')).vault||'';
 const refresh=()=>{
   send.disabled=copy.disabled=!vault.value.trim();
   link.value=send.disabled?'':priceLink(offer,vault.value);
 };
 refresh();vault.oninput=refresh;
 send.textContent='Review price in Obsidian';
 copy.onclick=async()=>{
   try{await navigator.clipboard.writeText(link.value);statusLine.textContent='Copied. Run OpenShelf: Import copied book in the selected vault.'}
   catch{statusLine.textContent='Select the import link and copy it manually.'}
 };
 form.onsubmit=e=>{
   e.preventDefault();refresh();if(send.disabled)return;
   chrome.storage.local.set({vault:vault.value.trim()});location.href=link.value;
 };
}
const form=document.querySelector('form'), statusLine=document.querySelector('#status');
async function start(){
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  const shop=shopCapture(tab.url,null,true);
  if(shop)return priceMode(tab,shop);
  const asin=product(tab.url);
  if(!asin) throw Error();
  const [{result}]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:capture});
  form.hidden=false; const {cover}=result;
  delete result.cover;
  if(cover){
    const preview=document.querySelector('#cover');
    preview.onload=()=>refresh();
    preview.src='https://m.media-amazon.com/images/I/'+cover+'._SY200_.jpg';
  }
  result.vault=(await chrome.storage.local.get('vault')).vault || '';
  for(const [k,v] of Object.entries(result)) form.elements[k].value=v.slice(0,form.elements[k].maxLength);
  statusLine.textContent=result.isbn?'Check the title and edition before continuing.':'No ISBN found. You can search by title and author.';
  const copy=document.querySelector('#copy');
  const link=form.querySelector('textarea');
  const refresh=()=>{
    const current=Object.fromEntries(new FormData(form));
    const same=String(current.isbn||'').replace(/[ -]/g,'')===String(result.isbn||'').replace(/[ -]/g,'');
    if(cover)document.querySelector('#cover').hidden=!same||!document.querySelector('#cover').naturalWidth;
    return link.value=handoff({...current,cover:same?cover:null},same?asin:'');
  };
  form.addEventListener('input',refresh);
  refresh();
  copy.disabled=false;
  copy.onclick=async()=>{
    try{
      if(!form.elements.vault.value.trim()){statusLine.textContent='Enter a vault name.';return;}
      await navigator.clipboard.writeText(refresh());
      statusLine.textContent='Copied. Run OpenShelf: Import copied book in your intended vault and paste.';
    }catch{statusLine.textContent='Copy failed. Try Review in Obsidian.'}
  };
  form.onsubmit=e=>{
    e.preventDefault();
    const book=Object.fromEntries(new FormData(form));
    if(!book.vault.trim()){statusLine.textContent='Enter a vault name.';return;}
    chrome.storage.local.set({vault:book.vault});
    location.href=refresh();
  };
  form.querySelector('button').disabled=false;
}
start().catch(()=>statusLine.textContent='Open an Amazon.com book or a River Bend or RJ Julia book page.');
