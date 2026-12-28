const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const mainPath=path.join(__dirname,'..','openshelf','main.js');
const {changePrice,priceLine,readPrice}=new Function(
  'module',
  'require',
  fs.readFileSync(mainPath,'utf8')+'\nreturn {changePrice,priceLine,readPrice}'
)({},()=>({Plugin:class{},PluginSettingTab:class{},Modal:class{},Notice:class{},Setting:class{}}));

const isbn='9780000000019';
const book={title:'Test Edition',isbn};
const river='River Bend Bookshop (riverbendbookshop.com)';
const julia='RJ Julia Booksellers (rjjulia.com)';

test('replacing a price archives prior priceLine strings in insertion order',()=>{
  const f={openshelf:true,title:'Test Edition',isbn,status:'wishlist'};
  const p1=priceLine('24.00','New','Check stock','2026-12-01',river);
  changePrice(f,book,river,undefined,p1);
  assert.deepEqual(f.openshelf_prices,[p1]);
  assert.equal('openshelf_price_history' in f,false);

  const p2=priceLine('19.95','New','Check stock','2026-12-05',river);
  changePrice(f,book,river,p1,p2);
  assert.deepEqual(f.openshelf_prices,[p2]);
  assert.deepEqual(f.openshelf_price_history,[p1]);

  const p3=priceLine('19.95','New','In stock','2026-12-05',river);
  changePrice(f,book,river,p2,p3);
  assert.deepEqual(f.openshelf_prices,[p3]);
  assert.deepEqual(f.openshelf_price_history,[p1,p2]);
  assert.equal(readPrice(f.openshelf_price_history[0]).amount,'24.00');
  assert.equal(readPrice(f.openshelf_price_history[1]).stock,'Check stock');
  assert.equal(f.status,'wishlist');
});

test('retains at most 100 newest archived entries in insertion order',()=>{
  const f={openshelf:true,isbn};
  let current=priceLine('10.00','New','In stock','2026-01-01',river);
  changePrice(f,book,river,undefined,current);
  const archived=[];
  for(let i=1;i<=105;i++){
    const day=String((i%28)+1).padStart(2,'0');
    const next=priceLine((10+i*0.25).toFixed(2),'New','In stock','2026-03-'+day,river);
    archived.push(current);
    changePrice(f,book,river,current,next);
    current=next;
    if(i===100){
      assert.equal(f.openshelf_price_history.length,100);
      assert.deepEqual(f.openshelf_price_history,archived);
    }
  }
  assert.equal(f.openshelf_price_history.length,100);
  assert.deepEqual(f.openshelf_price_history,archived.slice(-100));
  assert.equal(f.openshelf_price_history[0],archived[5]);
  assert.equal(f.openshelf_price_history[99],archived[104]);
  assert.deepEqual(f.openshelf_prices,[current]);
});

test('unchanged amount and stock on a different date updates date without archiving',()=>{
  const p1=priceLine('17.75','Unspecified','Available to order','2026-12-01',julia);
  const p2=priceLine('17.75','Unspecified','Available to order','2026-12-26',julia);
  const f={openshelf:true,isbn,openshelf_prices:[p1]};
  changePrice(f,book,julia,p1,p2);
  assert.deepEqual(f.openshelf_prices,[p2]);
  assert.equal('openshelf_price_history' in f,false);

  const older=priceLine('22.00','Unspecified','In stock','2026-11-15',julia);
  f.openshelf_price_history=[older];
  const p3=priceLine('17.75','Unspecified','Available to order','2026-12-27',julia);
  changePrice(f,book,julia,p2,p3);
  assert.deepEqual(f.openshelf_prices,[p3]);
  assert.deepEqual(f.openshelf_price_history,[older]);
});

test('clearing a price removes the quote without archiving',()=>{
  const p1=priceLine('17.75','New','In stock','2026-12-20',river);
  const solo={openshelf:true,isbn,openshelf_prices:[p1]};
  changePrice(solo,book,river,p1,undefined);
  assert.equal('openshelf_prices' in solo,false);
  assert.equal('openshelf_price_history' in solo,false);

  const older=priceLine('25.00','New','In stock','2026-11-01',river);
  const other=priceLine('18.50','New','In stock','2026-12-20',julia);
  const shared={openshelf:true,isbn,openshelf_prices:[p1,other],openshelf_price_history:[older]};
  changePrice(shared,book,river,p1,undefined);
  assert.deepEqual(shared.openshelf_prices,[other]);
  assert.deepEqual(shared.openshelf_price_history,[older]);
});

test('bad openshelf_price_history type on change throws without mutating frontmatter',()=>{
  const prior=priceLine('21.00','New','In stock','2026-12-01',river);
  const changedAmount=priceLine('18.00','New','In stock','2026-12-10',river);
  const changedStock=priceLine('21.00','New','Out of stock','2026-12-10',river);
  for(const bad of ['corrupt',123,{0:prior},true]){
    for(const next of [changedAmount,changedStock]){
      const f={openshelf:true,isbn,title:'Immutable',openshelf_prices:[prior],openshelf_price_history:bad};
      const before=structuredClone(f);
      assert.throws(()=>changePrice(f,book,river,prior,next));
      assert.deepEqual(f,before);
    }
  }
});

test('separate conditions and stores track and archive independently',()=>{
  const f={openshelf:true,isbn};
  const newRiver1=priceLine('26.00','New','In stock','2026-12-01',river);
  const usedRiver1=priceLine('14.00','Used','In stock','2026-12-01',river);
  const newJulia1=priceLine('25.00','New','Check stock','2026-12-01',julia);

  changePrice(f,book,river,undefined,newRiver1);
  changePrice(f,book,river,undefined,usedRiver1);
  changePrice(f,book,julia,undefined,newJulia1);
  assert.equal(f.openshelf_prices.length,3);
  assert.deepEqual(new Set(f.openshelf_prices),new Set([newRiver1,usedRiver1,newJulia1]));
  assert.equal('openshelf_price_history' in f,false);

  const usedRiver2=priceLine('11.50','Used','In stock','2026-12-08',river);
  changePrice(f,book,river,usedRiver1,usedRiver2);
  assert.equal(f.openshelf_prices.length,3);
  assert.deepEqual(new Set(f.openshelf_prices),new Set([newRiver1,usedRiver2,newJulia1]));
  assert.deepEqual(f.openshelf_price_history,[usedRiver1]);

  const newRiverSame=priceLine('26.00','New','In stock','2026-12-12',river);
  changePrice(f,book,river,newRiver1,newRiverSame);
  assert.deepEqual(f.openshelf_price_history,[usedRiver1]);

  const newRiver2=priceLine('22.00','New','In stock','2026-12-15',river);
  changePrice(f,book,river,newRiverSame,newRiver2);
  assert.equal(f.openshelf_prices.length,3);
  assert.deepEqual(new Set(f.openshelf_prices),new Set([newRiver2,usedRiver2,newJulia1]));
  assert.deepEqual(f.openshelf_price_history,[usedRiver1,newRiverSame]);

  changePrice(f,book,river,usedRiver2,undefined);
  assert.equal(f.openshelf_prices.length,2);
  assert.deepEqual(new Set(f.openshelf_prices),new Set([newRiver2,newJulia1]));
  assert.deepEqual(f.openshelf_price_history,[usedRiver1,newRiverSame]);
});

test('stale writes and invalid edition or store inputs throw without mutating frontmatter',()=>{
  const activeNew=priceLine('20.00','New','In stock','2026-12-10',river);
  const staleNew=priceLine('24.00','New','In stock','2026-12-01',river);
  const nextNew=priceLine('18.00','New','In stock','2026-12-20',river);
  const nextUsed=priceLine('12.00','Used','In stock','2026-12-20',river);
  const priorHistory=[staleNew];

  const cases=[
    [{openshelf:true,isbn,openshelf_prices:[activeNew],openshelf_price_history:[...priorHistory]},book,river,undefined,nextNew],
    [{openshelf:true,isbn,openshelf_prices:[activeNew],openshelf_price_history:[...priorHistory]},book,river,staleNew,nextNew],
    [{openshelf:true,isbn,openshelf_prices:[activeNew],openshelf_price_history:[...priorHistory]},book,river,staleNew,undefined],
    [{openshelf:true,isbn,openshelf_prices:[activeNew],openshelf_price_history:[...priorHistory]},book,river,nextUsed,undefined],
    [{openshelf:true,isbn,openshelf_prices:[activeNew],openshelf_price_history:[...priorHistory]},book,river,activeNew,nextUsed],
    [{openshelf:true,isbn,openshelf_prices:[activeNew,staleNew],openshelf_price_history:[...priorHistory]},book,river,activeNew,nextNew],
    [{openshelf:false,isbn,openshelf_prices:[activeNew],openshelf_price_history:[...priorHistory]},book,river,activeNew,nextNew],
    [{openshelf:true,isbn:'9780000000026',openshelf_prices:[activeNew],openshelf_price_history:[...priorHistory]},book,river,activeNew,nextNew],
    [{openshelf:true,isbn,openshelf_prices:'invalid',openshelf_price_history:[...priorHistory]},book,river,undefined,nextNew],
    [{openshelf:true,isbn,openshelf_prices:[activeNew],openshelf_price_history:[...priorHistory]},book,julia,activeNew,nextNew],
    [{openshelf:true,isbn,openshelf_prices:[activeNew],openshelf_price_history:[...priorHistory]},book,river,activeNew,'not a price line']
  ];

  for(const [f,b,store,prior,next] of cases){
    const before=structuredClone(f);
    assert.throws(()=>changePrice(f,b,store,prior,next));
    assert.deepEqual(f,before);
  }
});
