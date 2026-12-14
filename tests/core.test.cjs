const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path');
const core=require('../core.js');vm.runInThisContext(fs.readFileSync(path.join(__dirname,'../assets.js'),'utf8'));
const player=(pid,name,kills)=>({pid,name,team:'red',stats:{rating:String(kills),acc:'30',shots:'100',kills:String(kills),deaths:'0',dmg:'500',taken:'100'},awards:[]});
test('UID identifies a player across different names; same names can have different IDs',()=>{assert.equal(core.key(player('one','Old',5)),core.key(player('one','New',5)));assert.notEqual(core.key(player('one','Same',5)),core.key(player('two','Same',5)));});
test('K/D has one policy for zero deaths and supports decimal commas',()=>{assert.equal(core.kd({kills:'5',deaths:'0'}),5);assert.equal(core.kd({kills:'0',deaths:'0'}),0);assert.equal(core.num('31,69%'),31.69);assert.equal(core.kd({kills:10,deaths:4}),2.5);});
test('score distribution is proportional, including zero and multiple teams',()=>{assert.deepEqual(core.scoreShares(['red','green'],{red:7,green:3}),[.7,.3]);assert.deepEqual(core.scoreShares(['red','green'],{red:0,green:0}),[.5,.5]);assert.deepEqual(core.scoreShares(['red','green'],{red:7,green:0}),[1,0]);const stops=core.scoreStops(['red','green'],{red:7,green:3},core.teams);assert.equal(stops[1][0],.7-.045);assert.equal(stops[2][0],.7+.045);});
test('distributed award sheet excludes deserved copies and recovers legacy duplicates',()=>{const a=player('a','A',10),b=player('b','B',5);a.awards=[{name:'Гробовщик',crit:'Топ-1 по убийствам',deserved:true,earned:true}];b.awards=[{name:'Гробовщик',crit:'2-й по убийствам',earned:false}];assert.equal(core.sheetAwards({players:[a,b]}).length,1);assert.equal(core.sheetAwards({players:[a,b]})[0].player,'B');delete a.awards[0].deserved;assert.equal(core.sheetAwards({players:[a,b]})[0].player,'B');});
test('lifetime counts only received earned awards, once per game, not distributed substitutes',()=>{const a=player('a','A',10),b=player('b','B',5);a.awards=[{name:'Гробовщик',earned:true},{name:'Гробовщик',deserved:true}];b.awards=[{name:'Гробовщик',earned:false}];const g={players:[a,b]};assert.equal(core.earnedFor(g,a).length,1);assert.equal(core.earnedFor(g,b).length,0);a.awards=[];assert.equal(core.earnedFor(g,a).length,0);});
test('backup validation rejects partial corruptions before mutation',()=>{const good={games:[{uid:'x',date:'05.10.2026',players:[player('a','A',5)]}],profiles:{},photos:{}};assert.equal(core.validateBackup(good),good);const bad=structuredClone(good);bad.games.push({date:'05.10.2026',players:[]});assert.throws(()=>core.validateBackup(bad));assert.throws(()=>core.validateBackup(JSON.parse('{"games":[],"profiles":{"__proto__":{}}}')));assert.equal(core.date('31.02.2026'),null);});
test('HTML escaping preserves names as text and cannot create attributes',()=>{assert.equal(core.html('<img onerror="1">'),'&lt;img onerror=&quot;1&quot;&gt;');});
test('every locally precached file exists',()=>{const source=fs.readFileSync(path.join(__dirname,'../sw.js'),'utf8'),local=source.match(/const LOCAL = \[([\s\S]*?)\];/)[1];for(const m of local.matchAll(/['"](\.\/[^'"]*)['"]/g)){if(m[1]==='./')continue;assert.ok(fs.existsSync(path.join(__dirname,'..',m[1])),m[1]);}});
test('manual awards count despite old automatic flags and stay on each recipient in the sheet',()=>{
 const a=player('a','A',10),b=player('b','B',5);
 a.awards=[{name:'Гробовщик',manual:true,earned:false,deserved:true}];
 b.awards=[{name:'Гробовщик',manual:true,earned:false},{name:'Помощник',manual:true}];
 const g={players:[a,b]};assert.equal(core.earnedFor(g,a).length,1);assert.equal(core.earnedFor(g,b).length,2);
 assert.equal(core.sheetAwards(g).filter(x=>x.name==='Гробовщик').length,2);
});
test('own history excludes current, duplicate, deleted, private games and a different player with same name',()=>{
 const p=player('a','Same',10),g={uid:'current',kind:'open',players:[p]},old={uid:'old',players:[{...p,name:'Old name'}]};
 const rows=core.otherGames([g,old,old,{...old,uid:'private',kind:'private'},{...old,uid:'deleted',_deleted:true},{uid:'other',players:[player('b','Same',5)]}],g,p);
 assert.equal(rows.length,1);assert.equal(rows[0].g.uid,'old');
 assert.equal(core.weaponKey('  AK  12 '),'ak 12');
});
test('own comparison uses per-game averages and respects manually corrected K/D',()=>{
 const a=player('a','A',10),b=player('a','A',20);b.manual={kd:true};b.stats.kd='3,5';b.stats.acc='60';
 const avg=core.averageStats([a,b]);assert.equal(avg.rating,15);assert.equal(avg.acc,45);assert.equal(avg.kd,6.75);assert.equal(core.averageStats([]),null);
});
test('optional libraries load only on demand and simultaneous requests share one script',async()=>{
 const scripts=[],sandbox={setTimeout,clearTimeout,Map,Promise,Error,document:{createElement:()=>({remove(){}}),head:{append(s){scripts.push(s);}}}};
 vm.createContext(sandbox);vm.runInContext(fs.readFileSync(path.join(__dirname,'../runtime.js'),'utf8'),sandbox);
 assert.equal(scripts.length,0);const a=sandbox.GKRuntime.library('xlsx'),b=sandbox.GKRuntime.library('xlsx');
 assert.equal(scripts.length,1);assert.match(scripts[0].src,/xlsx/);sandbox.XLSX={};scripts[0].onload();await Promise.all([a,b]);
 await sandbox.GKRuntime.library('xlsx');assert.equal(scripts.length,1);
 const pdf=sandbox.GKRuntime.library('pdf');assert.equal(scripts.length,2);sandbox.pdfjsLib={};scripts[1].onload();await pdf;
});
test('lifetime exchanges sum damage separately for each game and join opponents by stable profile ID',()=>{
 const me=player('me','Me',10),other=player('other','Old name',5);me.dps=100;other.dps=20;me.hitsBy={'Old name':2};me.woundsBy={'Old name':3};
 const g1={uid:'one',players:[me,other]},g2={uid:'two',players:[{...me,dps:50,hitsBy:{'New name':3},woundsBy:{'New name':4}},{...other,name:'New name',dps:200}]};
 const h=core.exchangeHistory([g1,g2,g1],'me',{other:{name:'Current name'}});assert.equal(h.gamesWithData,2);assert.equal(h.incoming.length,1);assert.equal(h.incoming[0].name,'Current name');assert.equal(h.incoming[0].hits,7);assert.equal(h.incoming[0].damage,860);assert.equal(h.outgoing[0].damage,350);
 const leaders=core.exchangeLeaders(h);assert.equal(leaders.same,true);assert.equal(leaders.threat.dmg,860);assert.equal(leaders.target.dmg,350);
});
test('missing opponent weapon damage stays unknown instead of using another game or player',()=>{
 const me=player('me','Me',10);me.hitsBy={'<Other>':5};me.woundsBy={'<Other>':7};
 const h=core.exchangeHistory([{uid:'one',players:[me,player('other','<Other>',5)]}],'me');assert.equal(h.incoming[0].damage,0);assert.equal(h.incoming[0].unknownHits,7);assert.equal(core.exchangeLeaders(h).threat.unit,'hits');assert.equal(core.exchangeLeaders(h).threat.dmg,7);assert.match(core.exchangeHtml(h),/&lt;Other&gt;/);assert.doesNotMatch(core.exchangeHtml(h),/<Other>/);
});
test('exchange history shows only the five top opponents in each direction',()=>{
 const me=player('me','Me',10);me.dps=20;me.hitsBy=Object.fromEntries(Array.from({length:8},(_,i)=>['Opponent '+i,i+1]));me.woundsBy={...me.hitsBy};
 const h=core.exchangeHistory([{uid:'one',players:[me,...Array.from({length:8},(_,i)=>({...player('p'+i,'Opponent '+i,5),dps:30}))]}],'me');assert.equal(h.outgoing.length,8);assert.equal(h.outgoing[0].name,'Opponent 7');assert.equal((core.exchangeHtml(h).match(/class="exchange-row"/g)||[]).length,10);
});
test('calendar month includes its first day and ends at the next month',()=>{
 const [from,to]=core.calendarRange('month',new Date('2026-10-05T12:00:00Z'));
 assert.equal(from.getDate(),1);assert.equal(from.getMonth(),9);assert.equal(to.getMonth(),10);assert.equal(to.getDate(),1);
 assert.ok(core.date('01.10.2026')>=from);assert.ok(core.date('31.10.2026')<to);assert.ok(core.date('30.09.2026')<from);assert.ok(core.date('01.11.2026')>=to);
});
test('seasons follow March, June, September, December, including winter across years',()=>{
 const fmt=d=>[d.getFullYear(),d.getMonth()+1,d.getDate()];
 for(const [day,from,to] of [['2026-06-15',[2026,6,1],[2026,9,1]],['2026-08-31',[2026,6,1],[2026,9,1]],['2026-09-01',[2026,9,1],[2026,12,1]],['2026-12-15',[2026,12,1],[2027,3,1]],['2027-01-15',[2026,12,1],[2027,3,1]],['2027-03-01',[2027,3,1],[2027,6,1]]])assert.deepEqual(core.calendarRange('3m',new Date(day+'T12:00:00Z')).map(fmt),[from,to]);
 assert.deepEqual(core.calendarRange('all'),[null,null]);
 assert.equal(core.calendarRange('month',new Date('2026-09-30T21:00:00Z'))[0].getMonth(),9);
});
test('previous month covers the full calendar month, December rollover and leap February',()=>{
 const fmt=d=>[d.getFullYear(),d.getMonth()+1,d.getDate()];
 for(const [now,from,to] of [['2026-10-06',[2026,9,1],[2026,10,1]],['2027-01-02',[2026,12,1],[2027,1,1]],['2024-03-15',[2024,2,1],[2024,3,1]]])assert.deepEqual(core.calendarRange('previous-month',new Date(now+'T12:00:00Z')).map(fmt),[from,to]);
 const [from,to]=core.calendarRange('previous-month',new Date('2024-03-15T12:00:00Z'));assert.ok(core.date('29.02.2024')>=from&&core.date('29.02.2024')<to);assert.ok(core.date('01.03.2024')>=to);
});

test('rating gradient uses points rather than rank and names months with full dates',()=>{assert.equal(core.ratingColor(100,0,100),'rgb(255, 90, 90)');assert.equal(core.ratingColor(0,0,100),'rgb(61, 255, 87)');assert.equal(core.ratingColor(50,0,100),'rgb(158, 173, 89)');assert.equal(core.ratingColor(100,100,100),'rgb(255, 90, 90)');const now=new Date('2026-10-08T12:00:00Z');assert.equal(core.periodName('previous-month',now),'Сентябрь 2026');assert.equal(core.periodDates('previous-month',now),'01.09.2026 — 30.09.2026');});
test('period medal tally keeps the best multikill instead of how many times it was received',()=>{
 const t={};[{name:'Мультикилл',count:4},{name:'Мультикилл',val:'6'},{name:'Мультикилл',count:3},{name:'Гробовщик'},{name:'Гробовщик'}].forEach(w=>core.tallyMedal(t,w));
 assert.deepEqual(t,{'Мультикилл':6,'Гробовщик':2});
});
test('flags add 0.2 per capture and 0.8 per delivery to the rating',()=>{
 const s={dmg:'1000',taken:'1000',acc:'25',kills:'10'},base=core.rating(s);
 assert.ok(Math.abs(core.rating({...s,flags:'1',flagsIn:'1'})-base-1)<1e-9);
 assert.ok(Math.abs(core.rating({...s,flags:'2'},2)-base*2-0.8)<1e-9);
});
test('friendly-fire settings remove own deaths/damage and subtract own kills in the rating',()=>{
 const raw={kills:'141',deaths:'51',dmg:'14470',taken:'7736',fKills:'26',fDeaths:'15',fDmg:'2565',fTaken:'2555'};
 assert.deepEqual(core.friendly(raw,{}),{kills:'141',dmg:'14470',deaths:'51',taken:'7736'});
 assert.deepEqual(core.friendly(raw,{noTaken:true}),{kills:'141',dmg:'14470',deaths:'36',taken:'5181'});
 assert.deepEqual(core.friendly(raw,{noDealt:true}),{kills:'115',dmg:'11905',deaths:'51',taken:'7736'});
 /* «вычитать»: в рейтинг идёт соперники минус свои, как бы ни были показаны цифры */
 const shown={...raw,...core.friendly(raw,{noDealt:true})};
 assert.equal(core.ratingStats(raw,{minus:true}).kills,89);
 assert.equal(core.ratingStats(shown,{noDealt:true,minus:true}).kills,89);
 assert.equal(core.ratingStats(raw,{minus:true}).dmg,14470-2*2565);
 assert.equal(core.ratingStats(raw,{}),raw);
});
test('personal scores use exact damage from events when the game has it',()=>{
 const me={pid:'o',name:'Оля',hitsBy:{'Мирон':10},woundsBy:{'Мирон':49},dps:10,dmgTo:{'Мирон':120},dmgFrom:{'Мирон':580}},foe={pid:'m',name:'Мирон',dps:20};
 const h=core.exchangeHistory([{players:[me,foe]}],'o');
 assert.equal(h.incoming[0].damage,580);assert.equal(h.outgoing[0].damage,120);
 delete me.dmgFrom;assert.equal(core.exchangeHistory([{players:[me,foe]}],'o').incoming[0].damage,49*20);
});
test('flag carrier rules: incoming damage counts half, damage and kills on a carrier count double',()=>{
 const s={dmg:'1000',taken:'1000',acc:'25',kills:'10',fgTaken:'200',fgTakenFr:'50',fgDealt:'300',fgKills:'3'};
 const r=core.ratingStats(s,{flagFree:true});
 assert.equal(r.taken,900);assert.equal(r.dmg,1300);assert.equal(r.kills,13);
 /* урон от своих уже убран из полученного — вдвое слабее считаем только урон от врагов */
 assert.equal(core.ratingStats(s,{flagFree:true,noTaken:true}).taken,925);
 assert.equal(core.ratingStats(s,{}),s);
 assert.ok(core.rating(r)>core.rating(s));
 /* цифры карточки не трогаются */
 assert.equal(s.taken,'1000');assert.equal(s.dmg,'1000');
});
test('a player marked noFoes stays out of other players personal scores but keeps his own',()=>{
 const host={pid:'host',name:'Михста',hitsBy:{'Оля':30},woundsBy:{'Оля':40},dps:15},olya={pid:'o',name:'Оля',hitsBy:{'Михста':50,'Мирон':5},woundsBy:{'Михста':60,'Мирон':4},dps:10},miron={pid:'m',name:'Мирон',dps:20};
 const g=[{players:[host,olya,miron]}],C=globalThis.GKCore;
 C.isNoFoes=pid=>pid==='host';
 try{
  const h=core.exchangeHistory(g,'o');
  assert.deepEqual(h.incoming.map(r=>r.name),['Мирон']);assert.deepEqual(h.outgoing.map(r=>r.name),['Мирон']);
  assert.equal(core.exchangeHistory(g,'host').incoming[0].name,'Оля');
 }finally{delete C.isNoFoes;}
});
test('control points: capture +0.6, being near without capturing +0.2',()=>{
 const base={dmg:'1000',taken:'1000',acc:'25',kills:'10'};
 const r0=core.rating(base);
 /* 2 перехвата и 5 смен владельца рядом: 2×0,6 + (5−2)×0,2 */
 assert.ok(Math.abs(core.rating({...base,pts:'2',ptsNear:'5'})-r0-1.8)<1e-9);
 assert.ok(Math.abs(core.rating({...base,ptsNear:'3'})-r0-0.6)<1e-9);
 assert.equal(globalThis.GKCore.derived.ptsHelp({pts:'2',ptsNear:'5'}),3);
});
test('point capture rules: damage around the capture does not count, damage on the capturer counts double',()=>{
 const s={dmg:'1000',taken:'1000',acc:'25',kills:'10',ptTaken:'200',ptTakenFr:'50',ptDealt:'120'};
 const r=core.ratingStats(s,{pointFree:true});
 assert.equal(r.taken,800);assert.equal(r.dmg,1120);
 /* урон от своих уже убран из полученного (noTaken) — прощаем только урон от врагов */
 assert.equal(core.ratingStats(s,{pointFree:true,noTaken:true}).taken,850);
 assert.equal(core.ratingStats(s,{}),s);
 /* весь полученный урон — у точки: деление на ноль недопустимо, полученный остаётся */
 assert.equal(core.ratingStats({...s,ptTaken:'1000'},{pointFree:true}).taken,'1000');
 /* попадание и с флагом, и у точки прощается целиком один раз, урон по такому — вдвойне один раз */
 const both={dmg:'1000',taken:'1000',fgTaken:'300',ptTaken:'100',ptFgTaken:'100',fgDealt:'200',ptDealt:'50',ptFgDealt:'50'};
 const rb=core.ratingStats(both,{flagFree:true,pointFree:true});
 assert.equal(rb.taken,1000-100-(300-100)/2);assert.equal(rb.dmg,1000+200-50+50);
 assert.equal(core.ratingStats(both,{flagFree:true}).taken,850);
 assert.equal(s.taken,'1000');
});
test('point awards: capturer, supporter and failed defender',()=>{
 const R=globalThis.GKCore.rules,by=n=>R.find(r=>r.name===n);
 const rows=[{pts:'3',ptsNear:'4',ptDealt:'0'},{pts:'1',ptsNear:'6',ptDealt:'40'},{pts:'0',ptsNear:'2',ptDealt:'90'}];
 const order=n=>core.ruleOrder(by(n),i=>rows[i],[0,1,2]);
 assert.equal(order('Захватчик')[0],0);assert.equal(order('Рашер')[0],1);assert.equal(order('Почти защитник')[0],2);
 /* новые правила — в конце: старые награды архива помнят номер правила */
 assert.equal(R.findIndex(r=>r.name==='Захватчик'),R.length-3);
});
test('same awards make one tile on a card: impostor once, partners in a column',()=>{
 const tiles=core.awardTiles([
  {name:'Импостер',crit:'Больше всех урона по своим',val:'120',note:'Больше всех урона по своим — 120'},
  {name:'Импостер',crit:'Больше всех убийств своих',val:'3',note:'Больше всех убийств своих — 3'},
  {name:'Не разлей вода',life:true,lid:'pal',val:'Оля'},{name:'Не разлей вода',life:true,lid:'pal',val:'Мирон'},
  {name:'Не разлей вода',life:true,lid:'pal',val:'Кот'},{name:'Гробовщик',crit:'Топ-1 по убийствам'}]);
 assert.deepEqual(tiles.map(t=>t.name),['Импостер','Не разлей вода','Гробовщик']);
 assert.equal(tiles[0].crit,'Урон и убийства по своим');
 assert.equal(tiles[0].note,'Больше всех урона по своим — 120; Больше всех убийств своих — 3');
 assert.deepEqual(tiles[1].partners,['Оля','Мирон','Кот']);
 assert.deepEqual(tiles[2].partners,[]);
});
test('a pair award counts once per game in medal totals',()=>{
 const p=player('a','A',5);
 p.awards=[{name:'Импостер',crit:'Больше всех урона по своим',earned:true},{name:'Импостер',crit:'Больше всех убийств своих',earned:true}];
 const t={};core.earnedFor({players:[p]},p).forEach(w=>core.tallyMedal(t,w));
 assert.equal(t['Импостер'],1);
});
test('open games schedule: future only, no cancelled, by date and time, at most 4',()=>{
 const list=[{id:'past',date:'2026-12-10',time:'19:00'},{id:'late',date:'2026-12-20',time:'19:30'},{id:'early',date:'2026-12-20',time:'13:00'},
  {id:'cancel',date:'2026-12-12',time:'19:00',status:'cancelled'},{id:'today',date:'2026-12-11',time:'21:00',status:'open'},{id:'a',date:'2026-12-27'},{id:'b',date:'2027-01-03',time:'12:00'},null];
 assert.deepEqual(core.upcomingEvents(list,'2026-12-11').map(e=>e.id),['today','early','late','a']);
 assert.deepEqual(core.upcomingEvents(list,'2026-12-11',10).map(e=>e.id),['today','early','late','a','b']);
 assert.deepEqual(core.upcomingEvents([],'2026-12-11'),[]);
 assert.equal(core.eventToday(new Date('2026-12-10T21:30:00Z')),'2026-12-11'); // в Батуми уже 01:30 следующего дня
 assert.equal(core.eventPlace('legendary'),'Арена Legendary');assert.equal(core.eventPlace('Пляж, Батуми'),'Пляж, Батуми');
 assert.deepEqual(core.eventFill({capacity:24,going:18,maybe:10}),{cap:24,going:18,maybe:10,left:6,pct:75,pctMaybe:25});
 assert.equal(core.eventFill({going:'8'}).left,null);assert.equal(core.eventFill({capacity:10,going:12}).left,0);
 assert.equal(core.eventShift('2026-12-28',7),'2027-01-04');assert.equal(core.eventEnd('19:30'),'21:30');assert.equal(core.eventEnd('23:00'),'01:00');
});
test('remote and grenade deaths and damage can be switched off separately',()=>{
 const raw={kills:'5',dmg:'400',deaths:'6',taken:'500',fDeaths:'1',fTaken:'40',bDeaths:'2',bTaken:'150'};
 assert.deepEqual(core.friendly(raw,{}),{kills:'5',dmg:'400',deaths:'6',taken:'500'});
 assert.deepEqual(core.friendly(raw,{noAdmDeaths:true}),{kills:'5',dmg:'400',deaths:'4',taken:'500'});
 assert.deepEqual(core.friendly(raw,{noAdmTaken:true}),{kills:'5',dmg:'400',deaths:'6',taken:'350'});
 assert.deepEqual(core.friendly(raw,{noAdmDeaths:true,noAdmTaken:true,noTaken:true}),{kills:'5',dmg:'400',deaths:'3',taken:'310'});
});
test('team balance: equal sizes, close averages, wishes kept',()=>{
 const items=[90,140,60,110,45,100,80,120,70,95].map((p,i)=>({id:'p'+i,power:p}));
 const r=core.balanceTeams(items,{teams:2});
 assert.deepEqual(r.teams.map(t=>t.length).sort(),[5,5]);
 assert.ok(r.diff<=2,'разница средних '+r.diff);
 const odd=core.balanceTeams(items.slice(0,9),{teams:2});
 assert.deepEqual(odd.teams.map(t=>t.length).sort(),[4,5]);
 const w=core.balanceTeams(items,{teams:2,together:[['p1','p7']],apart:[['p0','p3']]});
 const team=id=>w.teams.findIndex(t=>t.includes(id));
 assert.equal(team('p1'),team('p7'));assert.notEqual(team('p0'),team('p3'));assert.deepEqual(w.broken,[]);
 const three=core.balanceTeams(items,{teams:3});assert.deepEqual(three.teams.map(t=>t.length).sort(),[3,3,4]);
 /* шестеро «вместе» не влезают в команду из пяти — пожелание нарушено, но деление есть */
 const big=core.balanceTeams(items,{teams:2,together:[['p0','p1'],['p1','p2'],['p2','p3'],['p3','p4'],['p4','p5']]});
 assert.ok(big.broken.some(b=>b.type==='together'));assert.deepEqual(big.teams.map(t=>t.length).sort(),[5,5]);
 const v1=core.balanceTeams(items,{teams:2,variant:1});assert.ok(v1.variants>1);assert.notDeepEqual(v1.teams,r.teams);
});
test('newbie rating and player power',()=>{
 const pl=(pid,r)=>({pid,name:pid,stats:{rating:String(r)}});
 const games=[{date:'01.09.2026',players:[pl('old',100)]},
  ...[...Array(6).keys()].map(i=>({date:String(10+i).padStart(2,'0')+'.10.2026',players:[pl('old',100),pl('n'+i,40+i*2)]}))];
 assert.equal(core.newbieRating(games),45);
 const pw=core.playerPowers(games,45);
 assert.equal(pw.get('old').games,7);assert.equal(pw.get('old').rating,100);
 assert.equal(pw.get('n0').power,42.5);   // одна игра 40, подтянута к новичку 45
});
test('balance: smaller team for a chosen player',()=>{
 const items=[...Array(13).keys()].map(i=>({id:'p'+i,power:50+i*7}));
 for(const who of ['p0','p6','p12']) for(let v=0;v<4;v++){
   const r=core.balanceTeams(items,{teams:2,smallFor:who,variant:v});
   assert.equal(r.teams.find(t=>t.includes(who)).length,6);}
 const three=core.balanceTeams(items.slice(0,14).concat([{id:'p13',power:60}]).slice(0,14),{teams:3,smallFor:'p3'});
 assert.equal(three.teams.find(t=>t.includes('p3')).length,4);   // 14 на троих: 5, 5, 4
 /* поровну — правило ни на что не влияет */
 const even=core.balanceTeams(items.slice(0,12),{teams:2,smallFor:'p0'});assert.deepEqual(even.teams.map(t=>t.length),[6,6]);
});
test('balance: full search finds group swaps, own sizes, sum-aware strength',()=>{
 /* состав с телефона 13.12.2026: пара Михста+Оля должна уйти к слабым, Близ и Джамбо — к сильным */
 const P={'Михста':181.2,'Сержант Макс':118.8,'Ксаркин':94.2,'Оля':78,'Петя':43.5,'Леша':43.5,'Виталий':43.5,'Игорь':43.5,'Близ':192.9,'Джамбо':166.7,'Мирон':142,'Максим':107.2,'Линда':70.4,'Равиль':57.6,'Минотавр':47.4,'Диана':30.8};
 const items=Object.entries(P).map(([id,power])=>({id,power}));
 const together=[['Ксаркин','Сержант Макс'],['Минотавр','Мирон'],['Оля','Михста'],['Диана','Максим'],['Виталий','Петя'],['Виталий','Леша'],['Виталий','Игорь']];
 const r=core.balanceTeams(items,{teams:2,together});
 assert.equal(r.diff,4);assert.ok(r.teams.some(t=>t.includes('Михста')&&t.includes('Оля')&&!t.includes('Близ')));
 /* свои размеры — ровно они, в заданном порядке */
 const own=core.balanceTeams(items,{teams:2,sizes:[7,9]});assert.deepEqual(own.teams.map(t=>t.length),[7,9]);
 /* неверные размеры (сумма не та) — как поровну */
 assert.deepEqual(core.balanceTeams(items,{teams:2,sizes:[7,8]}).teams.map(t=>t.length),[8,8]);
 /* 7 против 6: у меньшей средняя выше */
 const odd=core.balanceTeams(items.slice(0,13),{teams:2});const sm=odd.teams.findIndex(t=>t.length===6);
 assert.ok(odd.avg[sm]>odd.avg[1-sm]);
});
test('player power: five games or more is never below a newbie',()=>{
 const mk=(d,players)=>({date:d,players});
 const games=[];
 for(let i=0;i<6;i++)games.push(mk(String(10+i)+'.10.2026',[{name:'Слабый',team:'red',stats:{rating:20}},{name:'Ровный',team:'blue',stats:{rating:60}},{name:'Гость'+i,team:'blue',stats:{rating:50}}]));
 const nb=core.newbieRating(games),pw=core.playerPowers(games,nb);
 const weak=pw.get(core.key({name:'Слабый'}));
 assert.equal(weak.games,6);assert.equal(weak.power,nb);assert.equal(weak.floor,true);
 assert.ok(weak.base<nb);
 /* у кого игр меньше пяти — без правила */
 const few=core.playerPowers(games.slice(0,4),nb).get(core.key({name:'Слабый'}));
 assert.ok(few.power<nb);assert.equal(few.floor,false);
});
test('strong foes: weight by recent rating, factors even out per game',()=>{
 const pl=(name,r,team='red')=>({name,team,stats:{rating:String(r)}});
 const games=[];
 for(let i=0;i<4;i++)games.push({date:String(10+i)+'.11.2026',players:[pl('Ас',160),pl('Средний',80,'green'),pl('Слабый',20,'green'),pl('Ещё',80)]});
 const w=core.foeWeights(games,'20.11.2026');
 assert.equal(Math.round(w.mean),85);
 assert.ok(Math.abs(w.of({name:'Ас'})-Math.sqrt(160/85))<1e-9);
 assert.equal(w.of({name:'Слабый'}),.5);                      // √(20/85)=0,49 → не меньше 0,5
 assert.ok(Math.abs(w.of({name:'Новенький'})-Math.sqrt(w.newbie/85))<1e-9);   // без игр — рейтинг новичка
 /* игры той же даты и позже не считаются */
 assert.equal(core.foeWeights(games,'10.11.2026'),null);
 /* А бил только сильного, Б — только слабого: А получает, Б теряет, в среднем ровно */
 const rows=[{name:'А',team:'red',dmgTo:{'Ас':1000}},{name:'Б',team:'red',dmgTo:{'Слабый':1000}},
   {name:'Ас',team:'green',dmgTo:{'А':500,'Б':500}},{name:'Слабый',team:'green',dmgTo:{'А':500,'Б':500}}];
 const f=core.foeFactors(rows,{of:p=>({'Ас':1.4,'Слабый':.5}[p.name]||1)});
 assert.ok(f.get('А')>1&&f.get('Б')<1);
 assert.ok(Math.abs(f.get('А')/f.get('Б')-1.4/.5)<1e-9);
 /* урон по своим не взвешивается */
 const g=core.foeFactors([{name:'А',team:'red',dmgTo:{'Б':300}},{name:'Б',team:'red',dmgTo:{}}],{of:()=>1});
 assert.equal(g.has('А'),false);
});
test('keep teams: latecomers placed, old players stay',()=>{
 const P=[192.9,181.2,166.7,142,118.8,107.2,94.2,78,70.4,57.6,43.5,43.5];
 const items=P.map((power,i)=>({id:'p'+i,power}));
 const base=core.balanceTeams(items.slice(0,10),{teams:2});
 const cur={};base.teams.forEach((l,t)=>l.forEach(id=>cur[id]=t));
 const r=core.keepTeams(items,cur,{teams:2});
 const o=r.options[0];
 assert.equal(o.moves,0);
 assert.deepEqual(o.changes.map(c=>c.from),[-1,-1]);
 assert.deepEqual(o.teams.map(l=>l.length),[6,6]);
 for(const [id,t] of Object.entries(cur))assert.equal(o.teams[t].includes(id),true);
 /* больше перемещений — только если заметно ровнее */
 for(let i=1;i<r.options.length;i++)assert.ok(r.options[i].moves>r.options[i-1].moves);
});
test('keep teams: someone left, one move evens sizes',()=>{
 const items=[100,90,80,70,60,50,40,30].map((power,i)=>({id:'p'+i,power}));
 const cur={p0:0,p3:0,p4:0,p7:0,p1:1,p2:1,p5:1,p6:1};
 delete cur.p1;delete cur.p2;
 const r=core.keepTeams(items.filter(x=>x.id!=='p1'&&x.id!=='p2'),cur,{teams:2});
 assert.equal(r.options[0].moves,1);
 assert.deepEqual(r.options[0].teams.map(l=>l.length),[3,3]);
});
test('strengthen team: options make it stronger, mild first',()=>{
 const P=[192.9,181.2,166.7,142,118.8,107.2,94.2,78,70.4,57.6,43.5,43.5];
 const items=P.map((power,i)=>({id:'p'+i,power}));
 const base=core.balanceTeams(items,{teams:2});
 const cur={};base.teams.forEach((l,t)=>l.forEach(id=>cur[id]=t));
 const list=core.strengthenTeam(items,cur,0,{teams:2});
 assert.ok(list.length>=2);
 for(const o of list){assert.ok(o.gain>0);assert.ok(o.changes.length>=1&&o.changes.length<=4);
   assert.deepEqual(o.teams.map(l=>l.length).sort(),[6,6]);}
 for(let i=1;i<list.length;i++)assert.ok(list[i].gain>list[i-1].gain);
 /* «вместе» не разрывается */
 const pair=[base.teams[0][0],base.teams[0][1]];
 const l2=core.strengthenTeam(items,cur,1,{teams:2,together:[pair]});
 for(const o of l2)assert.equal(o.teams.some(l=>l.includes(pair[0])&&l.includes(pair[1])),true);
});
test('balance: strong and weak spread across teams',()=>{
 /* 13 человек: без пожелания уровней 2-2-3 против 3-2-1, с ним — ровнее при той же силе */
 const P=[192.9,181.2,166.7,142,118.8,107.2,94.2,78,70.4,69.7,66.2,57.6,54.4];
 const items=P.map((power,i)=>({id:'p'+i,power}));
 const pen=r=>[0,1,2].reduce((s,l)=>{const c=r.tiers.map((t,i)=>t[l]*6.5/r.teams[i].length);return s+Math.max(...c)-Math.min(...c);},0);
 const off=core.balanceTeams(items,{teams:2,smallFor:'p1',tierWeight:0}),on=core.balanceTeams(items,{teams:2,smallFor:'p1'});
 assert.ok(pen(on)<pen(off));assert.ok(Math.abs(on.diff-off.diff)<1);
 assert.deepEqual(on.tiers.map(t=>t.reduce((a,v)=>a+v,0)).sort(),[6,7]);
});
test('player power: round win adjustment',()=>{
 const pl=(pid,team)=>({pid,name:pid,team,stats:{rating:'100'}});
 /* 10 игр по 10 раундов: «w» выигрывает 7 из 10, «l» — 3 из 10 */
 const games=[...Array(10).keys()].map(i=>({date:String(i+1).padStart(2,'0')+'.11.2026',players:[pl('w','red'),pl('l','green')],
   rounds:[{s:{red:'4',green:'2'}},{s:{red:'3',green:'1'}}]}));
 const pw=core.playerPowers(games,100);
 const w=pw.get('w'),l=pw.get('l');
 assert.equal(w.rounds,100);assert.equal(w.wins,70);assert.equal(w.winRate,.7);
 assert.equal(w.winMult,1.2);              // (70+10)/(50+10)=1,33 → предел 1,2
 assert.equal(w.power,120);assert.equal(l.winMult,.8);
 /* по цифрам 80, но у него десять игр — не слабее новичка (100) */
 assert.equal(Math.round(l.base*l.winMult),80);assert.equal(l.power,100);assert.equal(l.floor,true);
 /* одна игра 7:3 — мало раундов, поправка мягкая: (7+10)/(5+10)=1,133 */
 const one=core.playerPowers(games.slice(0,1).map(g=>({...g,rounds:[{s:{red:'7',green:'3'}}]})),100);
 assert.equal(one.get('w').winMult,1.133);
 /* без раундов — общий счёт игры; нет ни того ни другого — множитель 1 */
 const sc=core.playerPowers([{date:'01.11.2026',players:[pl('w','red'),pl('l','green')],scores:{red:'6',green:'4'}}],100);
 assert.equal(sc.get('w').rounds,10);
 const none=core.playerPowers([{date:'01.11.2026',players:[pl('w','red'),pl('l','green')]}],100);
 assert.equal(none.get('w').winMult,1);
});
