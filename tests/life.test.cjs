/* Награды за всё время: выдаются один раз, в той игре, где условие выполнено впервые. */
const test=require('node:test'),assert=require('assert/strict'),path=require('path');
require(path.join(__dirname,'..','core.js'));
const L=globalThis.GKCore.life;

const day=n=>{const d=new Date(2026,0,1+n*7);return [String(d.getDate()).padStart(2,'0'),String(d.getMonth()+1).padStart(2,'0'),d.getFullYear()].join('.');};
const pl=(name,id,team,extra={})=>({pid:'p-'+name,name,id:String(id),team,weapon:'Штурмовая винтовка',stats:{rating:'100'},awards:[],...extra});
const game=(n,players,extra={})=>({uid:'g'+n,date:day(n),place:'Legendary',teams:['red','green'],players,...extra});
const given=(tl,lid)=>{const out=[];tl.events.forEach((l,gid)=>l.forEach(e=>{if(e.award.lid===lid)out.push(gid+':'+e.key);}));return out;};

test('арсенал, ковбой и хозяин пушки',()=>{
  const games=[
    game(0,[pl('A',34,'red'),pl('B',12,'green')]),
    game(1,[pl('A',31,'red'),pl('B',34,'green')]),
    game(2,[pl('A',33,'red'),pl('B',101,'green')]),
    game(3,[pl('A',34,'red'),pl('B',34,'green')]),
    game(4,[pl('A',12,'red'),pl('B',34,'green')]),
    game(5,[pl('A',12,'red'),pl('B',34,'green')])];
  const tl=L.timeline(games);
  assert.deepEqual(given(tl,'ars3'),['g2:p-A']);
  assert.deepEqual(given(tl,'cowboy'),['g2:p-B']);
  assert.deepEqual(given(tl,'own_P90'),['g4:p-B']);   // третья игра B с P90
});

test('титул хозяина переходит, при равенстве остаётся',()=>{
  const games=[0,1,2,3,4,5,6].map(n=>game(n,[pl('A',n<3?34:12,'red'),pl('B',n>=3?34:13,'green')]));
  /* у A три игры с P90 к g2; B догоняет до трёх в g5 — ничья, титул у A; обгоняет в g6 */
  assert.deepEqual(given(L.timeline(games),'own_P90'),['g2:p-A','g6:p-B']);
});

test('винрейт по счёту раундов: команда игрока в каждом раунде своя',()=>{
  const round=(a,b)=>({warmup:false,players:[{name:'A',team:a},{name:'B',team:b}]});
  const games=[0,1,2,3,4].map(n=>game(n,[pl('A',12,'red'),pl('B',13,'green')],{
    roundStats:[round('red','green'),round('green','red')],
    /* первый раунд выиграли красные, второй — зелёные: A оба раза в победившей */
    rounds:[{s:{red:'1',green:'0'}},{s:{red:'0',green:'1'}}],scores:{red:'1',green:'1'}}));
  const tl=L.timeline(games),s=tl.state.get('p-A');
  assert.deepEqual([s.rw,s.rl,s.rGames],[10,0,5]);
  assert.deepEqual(given(tl,'luck'),['g4:p-A']);
  assert.deepEqual(given(tl,'cat'),['g4:p-B']);
  assert.deepEqual(given(tl,'turn'),['g2:p-A','g2:p-B']);   // в 3 играх переходили между командами
});

test('напарники и соперники — пять общих игр подряд, серия рвётся',()=>{
  const games=[0,1,2,3,4].map(n=>game(n,[pl('A',12,'red'),pl('B',13,'red'),pl('C',14,n<4?'green':'red')]));
  const tl=L.timeline(games);
  assert.deepEqual(given(tl,'pal').sort(),['g4:p-A','g4:p-B']);
  /* против C было четыре игры подряд, в пятой он перешёл к ним — серии нет */
  assert.deepEqual(given(tl,'rival'),[]);
});

test('напарников может быть несколько — награда приходит с каждым',()=>{
  const games=[0,1,2,3,4,5,6,7,8,9].map(n=>game(n,[pl('A',12,'red'),pl('B',13,n<5?'red':'green'),pl('C',14,n<5?'green':'red')]));
  const tl=L.timeline(games),mine=[];
  tl.events.forEach((l,gid)=>l.forEach(e=>{if(e.key==='p-A'&&e.award.lid==='pal')mine.push(gid+':'+e.award.val);}));
  assert.deepEqual(mine,['g4:B','g9:C']);
  const rows=games.map(g=>({g,p:g.players[0]}));
  assert.equal(L.profile(rows,'p-A').list.find(a=>a.id==='pal').got.val,'B, C');
});

test('возвращение — после перерыва больше четырёх месяцев',()=>{
  const at=(uid,date)=>({uid,date,place:'Legendary',teams:['red','green'],players:[pl('A',12,'red')]});
  const tl=L.timeline([at('a','01.01.2026'),at('b','15.04.2026'),at('c','20.09.2026')]);
  assert.deepEqual(given(tl,'back'),['c:p-A']);    // три с половиной месяца — ещё нет, пять — да
});

test('профиль: прогресс и секретная награда скрыта',()=>{
  const rows=[0,1,2].map(n=>({g:game(n,[pl('A',24,'red')]),p:null}));rows.forEach(r=>r.p=r.g.players[0]);
  const pr=L.profile(rows,'p-A'),get=id=>pr.list.find(a=>a.id===id);
  assert.ok(get('mg3').got);
  assert.equal(get('mg10').cur,3);
  assert.equal(get('katana'),undefined);
  assert.equal(pr.secret,1);
});

test('талисман — по пяти играм подряд: одна игра с кучей коротких раундов его не даёт',()=>{
  const round=t=>({warmup:false,players:[{name:'A',team:t},{name:'B',team:t==='red'?'green':'red'}]});
  /* g0: 20 коротких раундов, все выиграли красные (A); g1–g4: по 2 раунда, A выигрывает 1 из 2 */
  const g0=game(0,[pl('A',12,'red'),pl('B',13,'green')],{roundStats:Array.from({length:20},()=>round('red')),rounds:Array.from({length:20},()=>({s:{red:'1',green:'0'}})),scores:{red:'20',green:'0'}});
  const rest=[1,2,3,4].map(n=>game(n,[pl('A',12,'red'),pl('B',13,'green')],{roundStats:[round('red'),round('red')],rounds:[{s:{red:'1',green:'0'}},{s:{red:'0',green:'1'}}],scores:{red:'1',green:'1'}}));
  const tl=L.timeline([g0,...rest]),s=tl.state.get('p-A');
  /* по сумме раундов было бы 24 из 28 = 86% — раньше это давало талисман */
  assert.deepEqual([s.rw,s.rl],[24,4]);
  assert.deepEqual(given(tl,'luck'),[]);
  /* ещё пять игр подряд, где A выигрывает все раунды, — талисман за серию */
  const more=[5,6,7,8,9].map(n=>game(n,[pl('A',12,'red'),pl('B',13,'green')],{roundStats:[round('red')],rounds:[{s:{red:'1',green:'0'}}],scores:{red:'1',green:'0'}}));
  /* окно g2–g6: 50%, 50%, 50%, 100%, 100% — в среднем 70% */
  assert.deepEqual(given(L.timeline([g0,...rest,...more]),'luck'),['g6:p-A']);
});

test('однолюб — пять игр подряд с одним и тем же автоматом по ID, а не по виду оружия',()=>{
  /* все игры со штурмовой винтовкой, но на 4-й игре A взял другой автомат (ID 23 вместо 22) */
  const games=Array.from({length:7},(_,n)=>game(n,[pl('A',n===3?23:22,'red'),pl('B',13,'green')]));
  const tl=L.timeline(games);
  /* у A после смены — g4–g6, три игры с ID 22: награды нет; у B пять игр с ID 13 к g4 */
  assert.deepEqual(given(tl,'mono'),['g4:p-B']);
  assert.equal(tl.state.get('p-A').bestRun,3);
  const more=[7,8].map(n=>game(n,[pl('A',22,'red'),pl('B',13,'green')]));
  assert.deepEqual(given(L.timeline([...games,...more]),'mono'),['g4:p-B','g8:p-A']);
});
