// EAN-13: 95 modules. Require both a book prefix and a valid ISBN checksum.
const leftDigits=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
const rightDigits=leftDigits.map(x=>x.replace(/[01]/g,c=>c==='1'?'0':'1'));
const evenDigits=rightDigits.map(x=>[...x].reverse().join(''));
function decodeBookBits(bits){
 if(bits.length!==95||!bits.startsWith('101')||bits.slice(45,50)!=='01010'||!bits.endsWith('101'))return '';
 let value='9';
 for(let i=0;i<6;i++){
   const digit=('LGGLGL'[i]==='L'?leftDigits:evenDigits).indexOf(bits.slice(3+7*i,10+7*i));
   if(digit<0)return '';
   value+=digit;
 }
 for(let i=0;i<6;i++){
   const digit=rightDigits.indexOf(bits.slice(50+7*i,57+7*i));
   if(digit<0)return '';
   value+=digit;
 }
 try{return isbn13(value)}catch{return ''}
}
function scanBars(values){
 let min=255,max=0;
 for(const v of values){min=Math.min(min,v);max=Math.max(max,v)}
 if(max-min<48)return '';
 for(const factor of [.5,.35,.65]){
   const threshold=min+factor*(max-min),edges=[];
   let black=false;
   for(let i=0;i<values.length;i++){
     if((values[i]<threshold)!==black){edges.push(i);black=!black}
   }
   for(let i=0;i+59<edges.length;i+=2){
     const x=edges[i],step=(edges[i+59]-x)/95;
     if(step<1.3||Math.abs(edges[i+1]-x-step)>step*.8)continue;
     let bits='';
     for(let j=0;j<95;j++)bits+=values[Math.floor(x+(j+.5)*step)]<threshold?'1':'0';
     const code=decodeBookBits(bits)||decodeBookBits([...bits].reverse().join(''));
     if(code)return code;
   }
 }
 return '';
}
async function readBarcode(file,doc){
 if(!file||file.size>12000000||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Choose a JPEG, PNG or WebP under 12 MB.');
 const img=await createImageBitmap(file);
 try{
   if(img.width*img.height>24000000)throw Error('Crop the barcode and try again.');
   const canvas=doc.createElement('canvas'),scale=Math.min(1,2200/Math.max(img.width,img.height));
   canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);
   const ctx=canvas.getContext('2d',{willReadFrequently:true});
   ctx.drawImage(img,0,0,canvas.width,canvas.height);
   const {width,height}=canvas,px=ctx.getImageData(0,0,width,height).data;
   for(let j=0;j<49;j++){
     const t=.5+(j%2?1:-1)*Math.ceil(j/2)/50;
     for(const vertical of [false,true]){
       const row=new Uint8Array(vertical?height:width);
       for(let i=0;i<row.length;i++){
         const k=4*(vertical?i*width+Math.floor(width*t):Math.floor(height*t)*width+i);
         row[i]=(px[k]+2*px[k+1]+px[k+2])/4;
       }
       const code=scanBars(row);
       if(code)return code;
     }
   }
   throw Error('No book barcode found. Try a straight, tightly cropped photo or enter the ISBN.');
 }finally{img.close()}
}
function scanInput(el,field,data){
 const label=el.createEl('label',{text:'Scan a barcode photo locally',cls:'os-scan'});
 const input=label.createEl('input',{attr:{type:'file',accept:'image/png,image/jpeg,image/webp'}});
 input.onchange=async()=>{
   input.disabled=true;
   try{
     const code=await readBarcode(input.files[0],el.ownerDocument);
     data.isbn=code;field.setValue(code);new Notice('ISBN '+code+' · Check the edition and enter the title.');
   }catch(e){new Notice(e.message)}
   finally{input.value='';input.disabled=false}
 };
}
