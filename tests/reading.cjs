const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'src','reading.js'),'utf8');
const {readingStats,appendHighlight}=new Function(source+'\nreturn {readingStats,appendHighlight};')();

test('reading.js is plain concatenable JS without module syntax or collisions',()=>{
  assert(!/\b(?:import|export|require)\b|module\.exports/.test(source));
  const combined=['plugin.js','art.js','library.js','reading.js','view.js']
    .map(name=>fs.readFileSync(path.join(root,'src',name),'utf8')).join('\n');
  const loaded=new Function('module','require',combined+'\nreturn {readingStats,appendHighlight};')(
    {},()=>({Plugin:class{},Modal:class{},PluginSettingTab:class{},ItemView:class{}})
  );
  assert.equal(typeof loaded.readingStats,'function');
  assert.equal(typeof loaded.appendHighlight,'function');
});

test('readingStats computes finished, reading, yearCount, and physical pages',()=>{
  const books=Object.freeze([
    Object.freeze({status:'finished',finishedDate:'2026-03-14',page:0,total:304,percent:false}),
    Object.freeze({status:'finished',finishedDate:'2026-11-02T19:45:00Z',page:100,total:100,percent:true}),
    Object.freeze({status:'finished',finishedDate:'2025-12-31',page:220,total:0,percent:false}),
    Object.freeze({status:'finished',finishedDate:'2026-02-29',page:0,total:180,percent:false}),
    Object.freeze({status:'reading',finishedDate:'2026-01-10',page:137,total:328,percent:false}),
    Object.freeze({status:'reading',page:450,total:300}),
    Object.freeze({status:'reading',page:64,total:100,percent:true}),
    Object.freeze({status:'queued',page:50,total:400,percent:false}),
    Object.freeze({status:'wishlist',page:20,total:250,percent:false}),
    null
  ]);
  assert.deepEqual(readingStats(books,2026),{
    finished:4,
    reading:3,
    yearCount:2,
    pages:304+220+180+137+300
  });
  assert.deepEqual(readingStats(books,'2025'),{
    finished:4,
    reading:3,
    yearCount:1,
    pages:1141
  });
  assert.deepEqual(readingStats([{status:'finished',finishedDate:'2024-02-29',total:200}],2024),{
    finished:1,
    reading:0,
    yearCount:1,
    pages:200
  });
  assert.deepEqual(readingStats(null,2026),{finished:0,reading:0,yearCount:0,pages:0});
});

test('appendHighlight preserves frontmatter and notes across multiple highlights',()=>{
  const initial=[
    '---',
    'openshelf: true',
    'status: "reading"',
    'title: "The Midnight Library"',
    '---',
    '',
    '# The Midnight Library',
    '',
    '## Notes',
    'seminar theme: regret vs agency.',
    '- compare chapter 3 and chapter 9',
    ''
  ].join('\n');

  const first=appendHighlight(initial,'Between life and death there is a library.',28);
  assert(first.startsWith('---\nopenshelf: true\nstatus: "reading"\ntitle: "The Midnight Library"\n---\n'));
  assert(first.includes('## Notes\nseminar theme: regret vs agency.\n- compare chapter 3 and chapter 9\n\n## Highlights\n\n> Between life and death there is a library.\n> · Page 28\n'));

  const second=appendHighlight(first,'Never underestimate the big importance of small things.','Ch. 7, p. 112');
  assert.equal((second.match(/^## Highlights$/gm)||[]).length,1);
  assert(second.includes('> Between life and death there is a library.\n> · Page 28\n\n> Never underestimate the big importance of small things.\n> · Ch. 7, p. 112\n'));
  assert(second.includes('## Notes\nseminar theme: regret vs agency.\n- compare chapter 3 and chapter 9'));
});

test('appendHighlight inserts before trailing sections and ignores fenced code headings',()=>{
  const doc=[
    '# Study Note',
    '',
    '## Notes',
    '```markdown',
    '## Highlights',
    '```',
    '',
    '## Highlights',
    '',
    '> Earlier quote',
    '',
    '## Questions',
    'Why did Nora choose this life?'
  ].join('\n');
  const updated=appendHighlight(doc,'A second passage.');
  assert(updated.includes('## Highlights\n\n> Earlier quote\n\n> A second passage.\n\n## Questions\nWhy did Nora choose this life?'));
});

test('appendHighlight escapes active Markdown, HTML, embeds, callouts, and bidi controls',()=>{
  const unsafe='[!WARNING] <script>alert(1)</script> ![[Secret]] [x](https://example.test) #tag $5 `=dv`\n\n---\n- bullet\n1. numbered\u202e';
  const out=appendHighlight('## Notes\nKeep me.',unsafe,'p. 9\n![[ leak ]] <img src=x>');
  assert(!out.includes('\u202e'));
  assert(out.includes('## Notes\nKeep me.'));
  for(const line of out.split('## Highlights\n\n')[1].trimEnd().split('\n')){
    assert(line==='>'||line.startsWith('> '),'Expected every highlight line inside blockquote: '+line);
  }
  assert(out.includes('\\[\\!WARNING\\]'));
  assert(out.includes('\\<script\\>'));
  assert(out.includes('\\!\\[\\[Secret\\]\\]'));
  assert(out.includes('\\#tag'));
  assert(out.includes('\\$5'));
  assert(out.includes('\\`\\=dv\\`'));
  assert(out.includes('> \\---'));
  assert(out.includes('> \\- bullet'));
  assert(out.includes('> 1\\. numbered'));
  assert(out.includes('> · p. 9 \\!\\[\\[ leak \\]\\] \\<img src\\=x\\>'));
  assert.throws(()=>appendHighlight('## Notes','   \n\t  '));
});
test('Longer matching closing fence preserves the real Highlights section',()=>{
 for(const mark of ['~',String.fromCharCode(96)]){
   const input=[mark.repeat(3),'## Highlights',mark.repeat(4),'## Highlights','> Old','## Questions','Keep'].join('\n');
   const out=appendHighlight(input,'New');
   assert.match(out,/> Old\n\n> New\n\n## Questions/);
   assert.equal(out.split('## Highlights').length,3);
 }
});
