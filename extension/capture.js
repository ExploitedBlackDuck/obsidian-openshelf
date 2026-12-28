function capture() {
  const read = s => document.querySelector(s)?.textContent.trim() || '';
  const details = ['#detailBullets_feature_div','#productDetails_detailBullets_sections1','#productDetails_techSpec_section_1','#detailBulletsWrapper_feature_div']
    .map(read).join('\n').replace(/[\u200e\u200f\u202a-\u202e]/g,'');
  const field = (n,count) => details.match(new RegExp('ISBN[- ]?'+n+'[\\s:]*([0-9](?:[ -]*[0-9X]){'+count+'})','i'))?.[1] || '';
  const isbn = field(13,12) || read('#rpi-attribute-book_details-isbn13 .rpi-attribute-value') || field(10,9);
  const authors = [...document.querySelectorAll('#bylineInfo .author')].map(el=>el.querySelector('a')?.textContent.trim()).filter(Boolean);
  const image=['#landingImage','#imgBlkFront','#ebooksImgBlkFront','#main-image'].map(s=>document.querySelector(s)).find(Boolean);
  const cover=[image?.currentSrc,image?.getAttribute('src'),image?.getAttribute('data-old-hires')].map(src=>
    /^https:\/\/(?:m\.media-amazon\.com|images-na\.ssl-images-amazon\.com)\/images\/I\/([A-Za-z0-9+-]{6,48})(?:\._[A-Za-z0-9_,.-]+_)?\.jpg(?:\?.*)?$/i.exec(src?.replace(/%2B/ig,'+'))?.[1]).find(Boolean);
  const selected=['[id^="media_format_"].a-button-selected .swatch-title-text', '#tmmSwatches .a-button-selected .slot-title', '#tmmSwatches [aria-checked=true]', '#tmm-grid-swatch-HARDCOVER.a-button-selected', '#tmm-grid-swatch-PAPERBACK.a-button-selected', '#binding', '#rpi-attribute-book_details-binding .rpi-attribute-value'];
  const format=[...selected,'#tmmSwatches .selected .slot-title','#productSubtitle'].map(read).concat(details)
    .map(label=>label.match(/Mass Market Paperback|Paperback|Hardcover|Board book|Kindle(?: Edition)?|Audiobook/i)?.[0]).find(Boolean)||'';
  return {...(cover?{cover}:{}),title:read('#productTitle') || read('#ebooksProductTitle'),author:[...new Set(authors)].join(', ') || read('#bylineInfo a'),isbn,format};
}
function product(url) {
  const u = new URL(url);
  if(!['www.amazon.com','amazon.com'].includes(u.hostname) || u.protocol!=='https:') return '';
  return u.pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?:\/|$)/i)?.[1].toUpperCase() || '';
}
function handoff(book,asin) {
  const params=new URLSearchParams({v:'1',asin});
  for(const [k,n] of Object.entries({title:200,author:140,format:60,isbn:24,vault:90}))params.set(k,String(book[k]||'').trim().slice(0,n));
  if(/^[A-Za-z0-9+-]{6,48}$/.test(book.cover||''))params.set('cover',book.cover);
  if(!params.get('vault')) params.delete('vault');else params.set('shelf',params.get('vault'));
  return 'obsidian://openshelf?'+params.toString().replaceAll('+','%20');
}
if(typeof module!=='undefined') module.exports={capture,product,handoff};
