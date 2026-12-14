/* Разбор игры на маленькой выдуманной игре: трое, один раунд.
   Каждая смерть игрока A подобрана под своё правило. */
const test=require('node:test'),assert=require('assert/strict'),path=require('path');
require(path.join(__dirname,'..','analysis.js'));
const A=globalThis.GKAnalysis;

const hit=(t,by,to,eff)=>({t,round:1,type:'hit',by,to,damage:eff,eff});
const kill=(t,by,to)=>({t,round:1,type:'kill',by,to,reason:'hit'});
const game={
  start:1000000,players:['kA','kB','kC'],teams:[{id:0,color:'red'},{id:1,color:'green'}],
  rounds:[{number:1,start:1000000,end:1060000,fightFrom:1000,fightTo:50000,
    players:[{key:'kA',team:0,startHp:100},{key:'kB',team:1,startHp:100},{key:'kC',team:1,startHp:100}]}],
  events:[
    /* 1. снесли с одной очереди, A не стрелял — «без ответного огня, не стрелял» */
    hit(2000,1,0,40),hit(2300,1,0,40),hit(2600,1,0,20),kill(2600,1,0),
    {t:12600,round:1,type:'respawn',to:0},
    /* 2. A попал по B, потом B снёс его очередью, а A трижды промахнулся — «перестреляли, промахи» */
    hit(20000,0,1,30),hit(21000,1,0,60),hit(21500,1,0,40),kill(21500,1,0),
    /* вернулся без записи о возрождении — его выдал выстрел в 30 с */
    /* 3. A убил C, C в ответ убил A — «размен»; это последняя смерть, её ожидание не считается */
    hit(39950,0,2,100),kill(40000,0,2),hit(40400,2,0,100),kill(40500,2,0)
  ],
  shots:[{p:0,t:[19900,20000,21100,21200,21300,30000,39900],ammoLeft:[100,100,100,100,100,100,100]}]
};

test('упаковка и распаковка не теряют событий',async()=>{
  const pk=A.pack(game),back=await A.unzip(await A.zip(pk));
  assert.deepEqual(back,JSON.parse(JSON.stringify(pk)));
});

test('время, ожидание и смерти игрока',()=>{
  const an=A.analyze(A.pack(game),[{nums:[1]}],{kA:'A',kB:'B',kC:'C'},['A','B','C']);
  const r=an.rounds[0],a=r.p.A;
  assert.equal(r.min,0.8);                     // окно боя 1…50 с
  assert.deepEqual(a.d.map(d=>d.c),['nn','om','tr']);
  assert.deepEqual([a.al,a.dd],[21,28]);       // выбит 10 + 8,5 + 9,5 с до конца окна
  assert.deepEqual([a.wn,a.ws],[2,19]);        // 10 и 8,5 с; последняя смерть не в счёт
  assert.equal(a.d[0].k,'B');
  assert.equal(r.resp.type,'single');          // у красных один человек — волн не бывает
});

/* На сервер разбор уходит одной строкой JSON (analysisJson): Firestore не
   принимает массив внутри массива, а жизни хранятся именно так. */
test('разбор целиком переживает JSON — так он уходит на сервер',()=>{
  const an=A.analyze(A.pack(game),[{nums:[1]}],{kA:'A',kB:'B',kC:'C'},['A','B','C']);
  assert.deepEqual(JSON.parse(JSON.stringify(an)),an);
});

test('соперники и переименование через карту комплектов',()=>{
  const an=A.analyze(A.pack(game),[{nums:[1]}],{kA:'Михста',kB:'B',kC:'C'},['Михста','B','C']);
  const x=an.rounds[0].x;
  assert.deepEqual(x['B\tМихста'],[5,200,2]);
  assert.deepEqual(x['Михста\tC'],[1,100,1]);
  assert.ok(an.rounds[0].p['Михста']);
});

test('два слитых раунда считаются вместе, игра без событий — без разбора',()=>{
  const two={...game,rounds:[...game.rounds,{...game.rounds[0],number:2,players:game.rounds[0].players}],
    events:[...game.events,...game.events.map(e=>({...e,round:2}))]};
  const an=A.analyze(A.pack(two),[{nums:[1,2]}],{kA:'A',kB:'B',kC:'C'},['A','B','C']);
  assert.equal(an.rounds[0].p.A.d.length,6);
  assert.equal(A.pack({...game,events:[]}),null);
});

test('жизни, стрелки за 5 с и смерть после своего убийства',()=>{
  const an=A.analyze(A.pack(game),[{nums:[1]}],{kA:'A',kB:'B',kC:'C'},['A','B','C']);
  const a=an.rounds[0].p.A;
  /* три жизни внутри окна боя (1…50 с), все кончились смертью: 1,6 с, 8,9 с и 10,5 с */
  assert.deepEqual(a.l.map(l=>[l[1],l[2],l[5]]),[[16,0,1],[89,0,1],[105,1,1]]);
  assert.deepEqual(a.d.map(d=>d.m),[1,1,1]);
  assert.equal(a.d[2].ak,5);                    // убил C за 0,5 с до своей смерти
  const s=A.summary(an,{roundStats:[{}]},[0],'A'),L=A.lifeStats(s);
  assert.equal(L.n,3);assert.equal(L.median,8.9);assert.equal(s.ak5,1);
});

/* Точки и флаги: перехваты и флаги упаковываются и дают интересные факты.
   A (красные) дважды за одну жизнь перехватывает точку, во втором окне получает
   40 урона, и B убивает его сразу после перехвата. C (зелёные) берёт флаг,
   получает с ним 30 урона от A и доносит; второй флаг C теряет вместе с жизнью. */
test('point and flag facts',()=>{
 /* названия команд и подписи раундов — из GKCore */
 if(!globalThis.GKCore){globalThis.GKCore=require(path.join(__dirname,'..','core.js'));require('vm').runInThisContext(require('fs').readFileSync(path.join(__dirname,'..','assets.js'),'utf8'));}
 const T=(t,type,x)=>({t,round:1,type,...x});
 const g2={start:1000000,players:['kA','kB','kC'],teams:[{id:0,color:'red'},{id:1,color:'green'}],
  rounds:[{number:1,start:1000000,end:1120000,fightFrom:1000,fightTo:100000,
   players:[{key:'kA',team:0,color:'red'},{key:'kB',team:1,color:'green'},{key:'kC',team:1,color:'green'}]}],
  events:[hit(1000,0,1,10),
   T(10000,'pointCapture',{capturedBy:[0],near:[1]}),
   T(20000,'pointCapture',{capturedBy:[0],near:[]}),
   hit(19500,1,0,20),hit(20500,1,0,20),kill(22000,1,0),T(23000,'respawn',{to:0}),
   T(30000,'pointCapture',{capturedBy:[],near:[1]}),T(40000,'pointCapture',{capturedBy:[1],near:[]}),
   T(50000,'flagCapture',{to:2}),hit(51000,0,2,15),hit(52000,0,2,15),T(55000,'flagDeliver',{to:2}),
   T(60000,'flagCapture',{to:2}),kill(61000,0,2),T(70000,'flagCapture',{to:0}),kill(71000,2,0),hit(99000,0,1,10)].sort((a,b)=>a.t-b.t),
  shots:[]};
 const pk=A.pack(g2);
 assert.equal(pk.e.pc.length,4);
 const an=A.analyze(pk,[{nums:[1]}],{kA:'A',kB:'B',kC:'C'},['A','B','C']);
 const f=A.facts(an,{roundStats:[{title:'Раунд 1'}]}).join('\n');
 assert.match(f,/Самая жаркая минута у точек — 4 перехвата/);
 assert.match(f,/Перехват под огнём — A: взял точку, получив 40 урона/);
 assert.match(f,/Больше всех перехватов за одну жизнь — A: 2/);
 assert.match(f,/Флаги: Зелёные донесли 1 из 2 взятых, красные — 0 из 1./);
 assert.match(f,/Донёс флаг под огнём — C: 30 урона/);
 /* игрокам — четыре факта; у одной игры всегда одни и те же, порядок прежний,
    и в документ игры они идут обычным текстом */
 const all=A.facts(an,{uid:'g1',roundStats:[{title:'Раунд 1'}]});
 assert.ok(all.length>4);
 const s1=A.shownFacts(an,{uid:'g1',roundStats:[{title:'Раунд 1'}]}),s2=A.shownFacts(an,{uid:'g1',roundStats:[{title:'Раунд 1'}]});
 assert.equal(s1.length,4);assert.deepEqual(s1,s2);
 assert.deepEqual(s1,all.filter(x=>s1.includes(x)));
 const other=['g2','g3','g4','g5'].map(u=>A.shownFacts(an,{uid:u,roundStats:[{title:'Раунд 1'}]}).join('|'));
 assert.ok(other.some(x=>x!==s1.join('|')));
 assert.equal(A.plain('A &amp; B &lt;C&gt; &quot;D&quot; &#39;E&#39;'),`A & B <C> "D" 'E'`);
 /* отбил точку один раз — меньше порога, факта нет */
 assert.doesNotMatch(f,/отбивал/);
 /* разборы, упакованные до 1.15.4, без перехватов — фактов о точках нет, ничего не падает */
 delete pk.e.pc;pk.e.k=pk.e.k.map(k=>k>5?5:k);
 assert.doesNotMatch(A.facts(A.analyze(pk,[{nums:[1]}],{kA:'A',kB:'B',kC:'C'},['A','B','C']),{roundStats:[{}]}).join('\n'),/точк|Флаги/);
});
test('пульт или граната в бою (читалка 0.16): жизнь закончилась смертью, остаток здоровья — полученный урон',()=>{
  const g={...game,events:[hit(2000,1,0,30),{t:5000,round:1,type:'kill',to:0,reason:'admin',damage:70},
    {t:9000,round:1,type:'respawn',to:0},hit(20000,0,1,30)]};
  const a=A.analyze(A.pack(g),[{nums:[1]}],{kA:'A',kB:'B',kC:'C'},['A','B','C']).rounds[0].p.A;
  assert.equal(a.d.length,0);                  // без убийцы — в разборе причин смерти её нет
  assert.deepEqual([a.l[0][4],a.l[0][5]],[100,1]);   // 30 от B + 70 остатка; жизнь закончилась смертью
});
