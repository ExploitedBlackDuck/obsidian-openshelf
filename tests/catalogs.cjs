const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const mainPath=path.join(__dirname,'..','openshelf','main.js');
const {preferences,catalogLinks}=new Function(
  'module',
  'require',
  fs.readFileSync(mainPath,'utf8')+'\nreturn {preferences,catalogLinks}'
)({},()=>({Plugin:class{},PluginSettingTab:class{},Modal:class{},Notice:class{},Setting:class{}}));

const isbn='9780525559474';

test('migrates legacy catalog setting and roundtrips multi-library preferences',()=>{
  const empty=preferences({});
  assert.deepEqual(empty.libraries,[]);
  assert.equal(empty.preferredLibrary,'');

  const blankLegacy=preferences({catalog:''});
  assert.deepEqual(blankLegacy.libraries,[]);
  assert.equal(blankLegacy.preferredLibrary,'');

  const legacyUrl='https://catalog.example.org/search?q={query}';
  const migrated=preferences({
    catalog:legacyUrl,
    goal:24,
    custom:[['Local Books','https://books.example.org/']]
  });
  assert.equal(migrated.libraries.length,1);
  const [entry]=migrated.libraries;
  assert.equal(typeof entry.id,'string');
  assert.ok(entry.id.length>0);
  assert.equal(typeof entry.name,'string');
  assert.ok(entry.name.length>0);
  assert.equal(entry.url,legacyUrl);
  assert.equal(migrated.preferredLibrary,entry.id);
  assert.equal(Object.hasOwn(migrated,'catalog'),false);
  assert.equal(migrated.goal,24);
  assert.deepEqual(preferences(JSON.parse(JSON.stringify(migrated))),migrated);

  const multi=preferences({
    libraries:[
      {id:'north',name:'North Branch',url:'https://north.example.org/search?q={query}'},
      {id:'south',name:'South Branch',url:'https://south.example.org/find/{query}'}
    ],
    preferredLibrary:'south',
    goal:10
  });
  assert.equal(multi.preferredLibrary,'south');
  assert.deepEqual(preferences(JSON.parse(JSON.stringify(multi))),multi);

  const fallbackPreferred=preferences({
    libraries:multi.libraries,
    preferredLibrary:'nonexistent-id'
  });
  assert.equal(fallbackPreferred.preferredLibrary,'north');
});

test('supports 1000 configured libraries with preferred library placed first',()=>{
  const libraries=Array.from({length:1000},(_,i)=>({
    id:'lib-'+i,
    name:'Library '+i,
    url:'https://lib'+i+'.example.org/search?q={query}'
  }));
  const cfg=preferences({libraries,preferredLibrary:'lib-742'});
  const reloaded=preferences(JSON.parse(JSON.stringify(cfg)));
  assert.equal(reloaded.libraries.length,1000);
  assert.equal(reloaded.preferredLibrary,'lib-742');

  const links=catalogLinks({title:'The Odyssey',author:'Homer',isbn},reloaded);
  assert.ok(links.length>=1001);
  assert.equal(links[0].name,'Library 742');
  assert.equal(links[0].url,'https://lib742.example.org/search?q='+isbn);
  assert.equal(links[1].name,'Library 0');
  assert.equal(links[742].name,'Library 741');
  assert.equal(links[743].name,'Library 743');
  assert.equal(links[999].name,'Library 999');
});

test('orders preferred library first, preserves homepage links, and includes fallback catalogs',()=>{
  const cfg=preferences({
    libraries:[
      {id:'alpha',name:'Alpha Public',url:'https://alpha.example.org/search?q={query}'},
      {id:'beta',name:'Beta Public',url:'https://beta.example.org/catalog?term={query}'},
      {id:'gamma',name:'Gamma Homepage',url:'https://gamma.example.org/catalog'}
    ],
    preferredLibrary:'beta'
  });
  const book={title:'Silent Spring',author:'Rachel Carson',isbn};
  const links=catalogLinks(book,cfg);
  assert.deepEqual(links.slice(0,3).map(x=>x.name),['Beta Public','Alpha Public','Gamma Homepage']);
  assert.equal(links[0].url,'https://beta.example.org/catalog?term='+isbn);
  assert.equal(links[1].url,'https://alpha.example.org/search?q='+isbn);
  assert.equal(links[2].url,'https://gamma.example.org/catalog');
  assert.ok(links.length>3);
  assert.ok(links.slice(3).every(x=>x.url.startsWith('https://')));

  const reordered=preferences({...cfg,preferredLibrary:'gamma'});
  assert.deepEqual(catalogLinks(book,reordered).slice(0,3).map(x=>x.name),['Gamma Homepage','Alpha Public','Beta Public']);

  const fallbackOnly=catalogLinks(book,preferences({}));
  assert.ok(fallbackOnly.length>=1);
  assert.ok(fallbackOnly.every(x=>x.url.startsWith('https://')));
});

test('handles auto, title, and isbn modes, encodes special title characters, and keeps legacy catalogLinks(book, url)',()=>{
  const title='Café & C++: A/B? #1 = 100%';
  const encodedTitle=encodeURIComponent(title);
  const withIsbn={title,author:'Ada Lovelace',isbn};
  const withoutIsbn={title,author:'Ada Lovelace',isbn:''};
  const cfg=preferences({
    libraries:[{id:'city',name:'City Library',url:'https://city.example.org/search?q={query}&ref={query}'}],
    preferredLibrary:'city'
  });

  // auto (and default omitted mode) uses ISBN when present, falling back to title when ISBN is absent.
  assert.equal(catalogLinks(withIsbn,cfg)[0].url,'https://city.example.org/search?q='+isbn+'&ref='+isbn);
  assert.equal(catalogLinks(withIsbn,cfg,'auto')[0].url,'https://city.example.org/search?q='+isbn+'&ref='+isbn);
  const autoFallback=catalogLinks(withoutIsbn,cfg,'auto');
  assert.equal(autoFallback[0].url,'https://city.example.org/search?q='+encodedTitle+'&ref='+encodedTitle);
  assert.doesNotMatch(autoFallback[0].url,/Lovelace/);

  // title mode forces title alone even when ISBN and author exist on the book.
  const forcedTitle=catalogLinks(withIsbn,cfg,'title');
  assert.equal(forcedTitle[0].url,'https://city.example.org/search?q='+encodedTitle+'&ref='+encodedTitle);
  for(const link of forcedTitle){
    assert.doesNotMatch(link.url,new RegExp(isbn));
    assert.doesNotMatch(link.url,/Lovelace/);
  }

  // isbn mode uses ISBN.
  assert.equal(catalogLinks(withIsbn,cfg,'isbn')[0].url,'https://city.example.org/search?q='+isbn+'&ref='+isbn);

  // Legacy catalogLinks(book, url) string signature remains supported.
  const legacyTemplate='https://legacy.example.org/find/{query}';
  assert.equal(catalogLinks(withIsbn,legacyTemplate)[0].url,'https://legacy.example.org/find/'+isbn);
  assert.equal(catalogLinks(withoutIsbn,legacyTemplate)[0].url,'https://legacy.example.org/find/'+encodedTitle);
  assert.equal(catalogLinks(withIsbn,legacyTemplate,'title')[0].url,'https://legacy.example.org/find/'+encodedTitle);
  assert.ok(catalogLinks(withIsbn,'').length>=1);
});

test('enforces HTTPS, origin safety, and unique valid library records',()=>{
  const book={title:'Test Book',isbn};
  const badUrls=[
    'http://library.example.org/search?q={query}',
    'javascript:alert(1)',
    'file:///etc/passwd',
    'data:text/html,hello',
    'ftp://library.example.org/{query}',
    'https://user:pass@library.example.org/search?q={query}',
    'https://user@library.example.org/search?q={query}',
    'https://{query}.library.example.org/search',
    'https://library.example.org/search?q={query} with space',
    'not-a-url'
  ];
  for(const url of badUrls){
    assert.throws(()=>preferences({catalog:url}),url);
    assert.throws(()=>preferences({libraries:[{id:'bad',name:'Bad Library',url}]}),url);
    assert.throws(()=>catalogLinks(book,url),url);
  }

  assert.throws(()=>preferences({libraries:'not-an-array'}));
  assert.throws(()=>preferences({libraries:[{id:'',name:'No ID',url:'https://a.example.org/'}]}));
  assert.throws(()=>preferences({libraries:[{id:'a',name:'   ',url:'https://a.example.org/'}]}));
  assert.throws(()=>preferences({
    libraries:[
      {id:'dup',name:'First',url:'https://a.example.org/'},
      {id:'dup',name:'Second',url:'https://b.example.org/'}
    ]
  }));
  assert.throws(()=>preferences({
    libraries:[
      {id:'a',name:'Central Library',url:'https://a.example.org/'},
      {id:'b',name:'central library',url:'https://b.example.org/'}
    ]
  }));
  assert.throws(()=>preferences({
    libraries:[
      {id:'a',name:'Branch A',url:'https://same.example.org/search?q={query}'},
      {id:'b',name:'Branch B',url:'https://same.example.org/search?q={query}'}
    ]
  }));
});
