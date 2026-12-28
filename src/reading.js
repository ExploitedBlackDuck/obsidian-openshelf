function readingStats(books,year){
  const target=year===undefined?String(new Date().getFullYear()):/^\d{4}$/.test(String(year??'').trim())?String(year).trim():'';
  const valid=n=>Number.isInteger(n)&&n>=0&&n<=100000?n:0;
  function finishedYear(raw){
    const s=raw instanceof Date&&!Number.isNaN(raw.getTime())?raw.toISOString().slice(0,10):typeof raw==='string'?raw.trim():'';
    const m=/^(\d{4})-(\d{2})-(\d{2})(?:$|T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?$)/.exec(s);
    if(!m)return '';
    const y=Number(m[1]),mo=Number(m[2]),d=Number(m[3]);
    const dt=new Date(Date.UTC(y,mo-1,d));
    if(dt.getUTCFullYear()!==y||dt.getUTCMonth()!==mo-1||dt.getUTCDate()!==d)return '';
    if(s.length>10&&Number.isNaN(Date.parse(s)))return '';
    return m[1];
  }
  let finished=0,reading=0,yearCount=0,pages=0;
  if(!Array.isArray(books))return {finished,reading,yearCount,pages};
  for(const b of books){
    if(!b||typeof b!=='object')continue;
    const p=valid(b.page),t=valid(b.total),pct=b.percent===true;
    if(b.status==='finished'){
      finished++;
      if(target&&finishedYear(b.finishedDate)===target)yearCount++;
      if(!pct)pages+=t>0?t:p;
    }else if(b.status==='reading'){
      reading++;
      if(!pct)pages+=t>0?Math.min(p,t):p;
    }
  }
  return {finished,reading,yearCount,pages};
}

function appendHighlight(markdown,text,location){
  const strip=s=>String(s??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200e\u200f\u2028-\u202e\u2066-\u2069]/g,'');
  const escapePlain=s=>s
    .replace(/[\\!#*_[\]<>~`|$=]/g,'\\$&')
    .replace(/^([-+])(?=\s|$)/,'\\$1')
    .replace(/^(-{2,})$/,'\\$1')
    .replace(/^(\d+)\.(?=\s)/,'$1\\.');
  if(typeof text!=='string')throw Error('Enter a highlight.');
  const rawLines=strip(text).replace(/\r\n?/g,'\n').slice(0,4000).split('\n').map(l=>l.replace(/[ \t]+/g,' ').trim());
  while(rawLines.length&&!rawLines[0])rawLines.shift();
  while(rawLines.length&&!rawLines[rawLines.length-1])rawLines.pop();
  const quoteLines=[];
  for(const line of rawLines){
    if(!line){
      if(quoteLines[quoteLines.length-1]!=='>')quoteLines.push('>');
    }else quoteLines.push('> '+escapePlain(line));
  }
  if(!quoteLines.length)throw Error('Enter a highlight.');

  let cite='';
  if(typeof location==='number'){
    if(Number.isFinite(location)&&location>0&&location<=100000)cite='Page '+location;
  }else if(typeof location==='string'){
    const loc=strip(location).replace(/\s+/g,' ').trim().slice(0,120);
    if(loc)cite=/^[1-9]\d*(?:\s*[-–]\s*[1-9]\d*)?$/.test(loc)?'Page '+loc:escapePlain(loc);
  }
  if(cite)quoteLines.push('> · '+cite);

  const raw=typeof markdown==='string'?markdown:String(markdown??'');
  const nl=raw.includes('\r\n')&&!raw.replace(/\r\n/g,'').includes('\n')?'\r\n':'\n';
  const fmMatch=raw.match(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/);
  let fm=fmMatch?fmMatch[0]:'';
  const body=raw.slice(fm.length).replace(/\r\n/g,'\n');
  if(fm&&!fm.endsWith('\n'))fm+=nl;

  const lines=body?body.split('\n'):[];
  let fence='',hiIdx=-1,endIdx=lines.length;
  for(let i=0;i<lines.length;i++){
    const m=lines[i].match(/^\s*(`{3,}|~{3,})/);
    if(m){
      const t=lines[i].trim();
      if(!fence)fence=m[1][0].repeat(m[1].length);
      else if(m[1].startsWith(fence)&&t===m[1])fence='';
      continue;
    }
    if(fence)continue;
    if(hiIdx<0){
      if(/^##\s+Highlights\s*$/i.test(lines[i]))hiIdx=i;
    }else if(/^#{1,2}\s+\S/.test(lines[i])){
      endIdx=i;
      break;
    }
  }

  let next;
  if(hiIdx>=0){
    const before=lines.slice(0,endIdx),after=lines.slice(endIdx);
    while(before.length>hiIdx+1&&!before[before.length-1].trim())before.pop();
    next=[...before,'',...quoteLines,...(after.length?['',...after]:[''])];
  }else{
    while(lines.length&&!lines[lines.length-1].trim())lines.pop();
    if(lines.length)next=[...lines,'','## Highlights','', ...quoteLines,''];
    else next=[...(fm?['']:[]),'## Highlights','', ...quoteLines,''];
  }
  return fm+next.join(nl);
}
