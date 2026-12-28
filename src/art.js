// Local illustrations. No book metadata is interpolated into SVG.
function illustration(content,box='0 0 200 300'){
  return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+box+'">'+content+'</svg>');
}
const repeatArt=(n,draw)=>Array.from({length:n},(_,i)=>draw(i)).join('');
const landscape=illustration(`
<defs><linearGradient id="sky" x2="0%" y2="100%"><stop stop-color="#295854"/><stop offset=".63" stop-color="#e9b978"/><stop offset="1" stop-color="#42706b"/></linearGradient>
<linearGradient id="veil"><stop stop-color="#153e39"/><stop offset=".58" stop-color="#153e39" stop-opacity="0"/></linearGradient>
<path id="fir" d="M0 0L-6 19 -3 18 -10 31 -5 30 -14 45 -2 44 -2 50 2 50 2 44 14 45 6 30 10 31 4 18 6 19Z"/></defs>
<path fill="url(#sky)" d="M0 0H700V300H0Z"/>
${repeatArt(52,i=>'<circle fill="#fff4cc" opacity=".7" cx="'+(i*137%700)+'" cy="'+(i*i*7%101)+'" r="'+(i%3*.4+.45)+'"/>')}
<circle cx="456" cy="111" r="53" fill="#ffe2a1"/>
<path fill="#789080" d="M0 90L290 89 365 134 420 118 482 147 579 78 700 128V205H0Z"/>
<path fill="#476f68" d="M0 110L200 77 325 135 454 168 540 135 586 140 700 83V199H0Z"/>
<path fill="#285551" d="M0 97L280 132 434 180 557 166 700 115V196H0Z"/>
<path fill="#6d9585" d="M0 194H700V300H0Z"/>
${repeatArt(66,i=>'<path stroke="#f7d799" opacity=".68" d="M'+(455+Math.sin(i*23)*i*1.6)+' '+(196+1.6*i)+'h'+(5+i%21)+'"/>')}
<g fill="#183f39"><path d="M700 150L470 213 700 232Z M0 130L402 224 0 262Z"/>
${repeatArt(95,i=>{let x=i*29%700,d=Math.max(0,Math.abs(x-442)-60);return '<use href="#fir" transform="translate('+x+' '+(222-d*.52-i%12)+') scale('+(.12+d*.007)+')"/>'})}</g>
<g fill="#0e302e"><path d="M700 191L445 300H700Z"/>
${repeatArt(31,i=>'<use href="#fir" transform="translate('+(490+i*7)+' '+(284-i*7-i%5*12)+') scale('+(.35+i*.08)+')"/>')}</g>
<path stroke="#193835" stroke-width="2" fill="none" d="M370 78q7 -1 11 5q4 -8 12 -9M395 59q6 0 9 4q4 -6 10 -7M407 93q4 -1 7 3q2 -5 8 -5"/>
<path fill="url(#veil)" d="M0 0H700V300H0Z"/>`,'0 0 700 300');
const jackets=[
 ['#193749','#ffe1a3','<circle cx="100" cy="169" r="49"/><path fill="#507d83" d="M0 210L66 145 99 185 161 128 200 174V300H0Z"/><path fill="#102c39" d="M0 181L56 215 136 167 200 193V300H0Z"/>'],
 ['#b44226','#fff0c9',repeatArt(23,i=>'<ellipse cx="100" cy="177" rx="34" ry="83" fill="none" stroke="currentColor" transform="rotate('+i*8+' 100 177)"/>')],
 ['#eed8a9','#203c35','<circle fill="#df743d" cx="135" cy="148" r="44"/>'+repeatArt(10,i=>'<path transform="translate(96 '+(250-i*13)+') scale('+(i%2?1:-1)+' 1)" d="M0 0Q-55 -8 -66 -60Q-9 -52 0 0"/>')+'<path stroke="currentColor" d="M96 250V108"/>'],
 ['#203579','#fff6df','<circle cx="100" cy="159" r="46" fill="#ffa76d"/>'+repeatArt(18,i=>'<path fill="none" stroke="currentColor" stroke-width="2" d="M-3 '+(162+i*5)+' q50 -36 98 0t112 -3"/>')],
 ['#603345','#f6cb85',repeatArt(12,i=>'<rect x="38" y="116" width="124" height="124" transform="rotate('+i*7.5+' 100 178)" stroke="currentColor" fill="none"/>')+'<circle cx="100" cy="178" r="25"/>'],
 ['#114c43','#e5ca87',repeatArt(18,i=>'<path stroke="currentColor" fill="none" transform="rotate('+i*20+' 100 177)" d="M100 177Q57 93 100 94Q142 94 100 177"/>')]
].map(([bg,fg,art])=>[fg,illustration('<rect width="200" height="300" fill="'+bg+'"/><g color="'+fg+'" fill="'+fg+'">'+art+'</g><rect x="12" y="9" width="179" height="282" stroke="'+fg+'" opacity=".6" fill="none"/>')]);
