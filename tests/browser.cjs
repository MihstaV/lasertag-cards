const fs=require('fs'),path=require('path'),http=require('http'),assert=require('assert/strict');
const root=path.resolve(__dirname,'..'),tmp=path.join(root,'.test-tmp');fs.mkdirSync(tmp,{recursive:true});process.env.TEMP=tmp;process.env.TMP=tmp;
const {playwright,launchOptions}=require('./launch.cjs');
const pic='data:image/png;base64,'+fs.readFileSync(path.join(root,'icon-192.png')).toString('base64');
const gamePic='data:image/png;base64,'+fs.readFileSync(path.join(root,'icon-512.png')).toString('base64');
const stats=(rating,kills,deaths)=>({rating:String(rating),acc:'30',shots:'100',kills:String(kills),deaths:String(deaths),dmg:String(kills*100),taken:String(deaths*100),kd:String(deaths?kills/deaths:kills)});
const fixture={uid:'game-one',gid:'game-one',date:'05.10.2026',dateKey:'2026-10-05',docId:'game-one',kind:'open',place:'Legendary',hours:'2',teams:['red','green'],scores:{red:'7',green:'3'},rounds:[{mode:'Командный бой',s:{red:'7',green:'3'}}],players:[{pid:'p1',name:'Близ',id:'1',team:'red',place:1,stats:stats(140,90,20),awards:[{name:'Гробовщик',crit:'Топ-1 по убийствам',val:'90',deserved:true,earned:true},{name:'Воин',crit:'Топ-1 по рейтингу',val:'140',earned:true}]},{pid:'p2',name:'Михста',id:'2',team:'green',place:2,stats:stats(100,50,40),awards:[{name:'Гробовщик',crit:'2-й по убийствам',val:'50',earned:false}]}],updatedAt:1,_deleted:false,playerIds:['p1','p2']};
fixture.players[0].dps=100;fixture.players[0].hitsBy={'Михста':3};fixture.players[0].woundsBy={'Михста':4};fixture.players[1].dps=70;fixture.players[0].photoKey='photo-fixture';fixture.players[0].weapon='AK 12';fixture.players[0].awards.push({name:'Помощник',manual:true,earned:false});
fixture.roundStats=[{title:'Командный бой',minutes:30,ffa:false,
  players:[{name:'Близ',team:'red',stats:{rating:'70',kills:'45',deaths:'10',dmg:'4500',taken:'1000',acc:'30',shots:'300',streak:'3'}},
    {name:'Михста',team:'green',stats:{rating:'50',kills:'25',deaths:'20',dmg:'2500',taken:'2000',acc:'20',shots:'250'}}],
  feats:[{label:'Первая кровь',who:'Близ',val:'→ Михста · 95 сек'}]}];
const history=[{...fixture,uid:'game-old',docId:'game-old',date:'01.10.2026',dateKey:'2026-10-01',players:[{...fixture.players[0],stats:stats(100,40,20)}]},{...fixture,uid:'game-older',docId:'game-older',date:'28.09.2026',dateKey:'2026-09-28',players:[{...fixture.players[0],weapon:'MP5',stats:stats(80,20,20),awards:[]}]}];
const fake=`globalThis.FB_CONFIG={projectId:'test'};globalThis.fixture=${JSON.stringify(fixture)};globalThis.historyFixture=${JSON.stringify(history)};globalThis.cloudPhotos={"photo-fixture":{src:${JSON.stringify(gamePic)},zoom:1,ox:0,oy:0},p1:{src:${JSON.stringify(pic)},zoom:1,ox:0,oy:0},p2:{src:${JSON.stringify(pic)},zoom:1,ox:0,oy:0}};
const docs=(rows)=>({docs:rows.map(([id,data])=>({id,exists:true,data:()=>data})),size:rows.length,empty:!rows.length,forEach(fn){this.docs.forEach(fn)}});
const database={collection(name){let own=false;const q={where(field,op,value){(globalThis.queryFilters??=[]).push([field,op,value]);own=field==='playerIds'&&op==='array-contains';return q},orderBy(){return q},limit(){return q},startAfter(){return {...q,get:async()=>docs([])}},async get(){return docs(name==='games'?(own?[fixture,...historyFixture].map(g=>[g.uid,g]):[[fixture.uid,fixture]]):name==='players'?[['p1',{pid:'p1',name:'Близ',aliases:[]}],['p2',{pid:'p2',name:'Михста',aliases:[]}]]:[])},doc(id){return {async get(){const data=name==='games'?fixture:name==='photos'?cloudPhotos[id]:name==='players'?{pid:id,name:id==='p1'?'Близ':'Михста',aliases:[]}:name==='rounds'?{uid:'game-one',rounds:[{'Близ':{hitsBy:{'Михста':12},woundsBy:{'Михста':7}}}]}:null;return {exists:!!data,id,data:()=>data}},async set(){},async delete(){}}}};return q},batch(){return {set(){},async commit(){}}}};
globalThis.firebase={initializeApp(){},firestore(){return database},auth(){return {onAuthStateChanged(fn){fn(null)},async signInWithEmailAndPassword(){},async signOut(){}}}};`;
let redirectHtml=false,newBuild=false;
const server=http.createServer((req,res)=>{const parsed=new URL(req.url,'http://localhost');if(redirectHtml&&parsed.pathname==='/stats.html'){res.writeHead(302,{Location:'/stats'+parsed.search});return res.end();}if(parsed.pathname==='/stats')req.url='/stats.html'+parsed.search;const file=path.join(root,decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\//,'')||'index.html');if(!file.startsWith(root+path.sep)&&file!==path.join(root,'index.html')){res.writeHead(403);return res.end();}try{res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css','.png':'image/png'})[path.extname(file)]||'application/octet-stream');const body=fs.readFileSync(file);
  /* «Новая сборка» для проверки обновлений: запросы самого воркера Playwright
     не перехватывает, поэтому подменяем файл на стороне сервера. */
  res.end(newBuild&&file.endsWith('editor.css')?Buffer.concat([body,Buffer.from('\n/* новая сборка */')]):body);}catch(e){res.writeHead(404);res.end();}});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/';const browser=await playwright.chromium.launch(launchOptions);const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});const errors=[],imports=[];
await context.route('**/*',route=>{const u=route.request().url();if(u.includes('cdnjs.cloudflare.com'))imports.push(u);if(u.startsWith(url))return route.continue();if(u.includes('firebasejs'))return route.fulfill({contentType:'text/javascript',body:'(function(){if(globalThis.firebase)return;'+fake+'})();'});if(u.includes('fonts.googleapis.com'))return route.fulfill({contentType:'text/css',body:''});return route.fulfill({contentType:'text/javascript',body:''});});
try{
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());await page.goto(url);await page.waitForFunction(()=>document.querySelector('#verHome')?.textContent.includes(APP_VERSION));assert.deepEqual(errors,[],'editor startup');assert.equal(imports.length,0);console.log('PASS editor startup without PDF, Excel or ZIP downloads');

 const profileSync=await page.evaluate(async()=>{
   fbUser=null;players={p1:{pid:'p1',name:'Алекс',aliases:[],updatedAt:9999999999999},p2:{pid:'p2',name:'Другой',aliases:[],updatedAt:50}};await plSave(false);
   plRename('p2','Другой новый');const untouched=players.p1.updatedAt;const pending=players.p2._syncPending;
   archive.games=[JSON.parse(JSON.stringify(fixture))];archive.games[0].sync='synced';archive.games[0].baseUpdatedAt=1;
   const original=firebase.firestore(),originalCollection=original.collection.bind(original);
   fbDb={...original,collection(name){if(name==='players')return {get:async()=>({forEach(fn){[{pid:'p1',name:'Алекс Самокат',aliases:['Алекс'],updatedAt:100},{pid:'p2',name:'Старое серверное имя',updatedAt:100}].forEach(p=>fn({data:()=>p}));}})};return originalCollection(name);}};
   await fbPull(false);const result={untouched,pending,name:players.p1.name,kept:players.p2.name,message:$('toast').textContent};
   document.documentElement.style.setProperty('--accent','#ff3333');renderArcPlayers();result.dot=$('apList').querySelector('.dot').style.background;
   let sent=[];fbDb={collection:name=>name==='players'?{get:async()=>({forEach(fn){fn({data:()=>({pid:'p1',name:'Алекс Самокат',updatedAt:100})});fn({data:()=>({pid:'p2',name:'Старое серверное имя',updatedAt:100})});}}),doc:id=>({id})}:originalCollection(name),batch:()=>({set(ref,p){sent.push(p);},commit:async()=>{}})};fbUser={uid:'test'};await fbPushProfiles();result.sent=sent.map(p=>p.pid);result.cleared=players.p2._syncPending;
   fbUser=null;fbDb=firebase.firestore();return result;
 });assert.equal(profileSync.untouched,9999999999999);assert.equal(profileSync.pending,true);assert.equal(profileSync.name,'Алекс Самокат');assert.equal(profileSync.kept,'Другой новый');assert.match(profileSync.message,/профилей обновлено 1/);assert.equal(profileSync.dot,'rgb(61, 255, 87)');assert.deepEqual(profileSync.sent,['p2']);assert.equal(profileSync.cleared,false);console.log('PASS profile pull repairs legacy timestamps, preserves local edits, uploads only changes and uses green photo dots');
 const syncAudit=await page.evaluate(async()=>{
   const originalPush=fbPush;let manual;fbPush=async quiet=>{manual=quiet;};$('btnFbPush').click();fbPush=originalPush;
   fbUser={uid:'test'};players={};archive.games=[];archive.deleted=[];
   const old={src:'old',zoom:1,updatedAt:1};photos={p1:old};let writes=0;
   fbDb={collection:()=>({doc:()=>({get:async()=>({exists:true,data:()=>({src:'new',zoom:1,updatedAt:2})}),set:async()=>writes++})})};await fbPushPhotos([{pid:'p1',name:'Player'}]);
   let rejected=false;fbDb={collection:()=>({doc:()=>({get:async()=>({exists:false}),set:async()=>{throw Error('permission-denied');}})})};try{await fbPushPhotos([{pid:'p1',name:'Player'}]);}catch(e){rejected=true;}
   players={p1:{pid:'p1',name:'Player',_syncPending:false}};const empty={forEach(){}};fbDb={collection:name=>name==='players'?{get:async()=>empty,doc:id=>({id})}:({doc:()=>({get:async()=>({exists:false}),set:async()=>{throw Error('permission-denied');}})}),batch:()=>({set(){},commit:async()=>{}})};await fbPush(false);const status=$('fbInfo').textContent,message=$('toast').textContent;
   fbUser=null;fbDb=firebase.firestore();return {manual,writes,rejected,status,message};
 });assert.equal(syncAudit.manual,false);assert.equal(syncAudit.writes,0);assert.equal(syncAudit.rejected,true);assert.match(syncAudit.status,/Синхронизация не завершена/);assert.doesNotMatch(syncAudit.message,/завершена/);const tint=await page.evaluate(()=>{cards=[blankCard({...fixture.players[0],team:'red'})];cur=0;view='card';render();goSec('game');
   const inGame=getComputedStyle(document.querySelector('.sec[data-s="game"]')).getPropertyValue('--accent').trim();goSec('home');const home=getComputedStyle($('btnNewGame')).backgroundColor;
   return {inGame,home};});assert.equal(tint.inGame,'#ff2f2f');assert.equal(tint.home,'rgb(61, 255, 87)');console.log('PASS team colour stays inside the card screen and the home button keeps the club green');
 const warn=await page.evaluate(()=>{const base=JSON.parse(JSON.stringify(fixture));
   archive.games=[{...base,sync:'error',syncError:'conflict',conflictRemote:{...base,updatedAt:99}}];renderHome();goSec('home');
   const shown=$('homeSync')?.textContent||'';$('homeSync').querySelector('button').click();
   const dialog=document.querySelector('dialog[open]')?.textContent||'';document.querySelector('dialog[open]')?.close();
   archive.games[0].sync='synced';delete archive.games[0].syncError;renderHome();
   return {shown,dialog,gone:!$('homeSync')};});
 assert.match(warn.shown,/изменена на другом устройстве/);assert.match(warn.shown,/05\.10\.2026/);assert.match(warn.dialog,/версию/);assert.equal(warn.gone,true);console.log('PASS the home screen warns about a version conflict and opens the choice');
 console.log('PASS manual upload is explicit, stale photos are protected and photo failures cannot report success');

 await page.evaluate(()=>{archive.games=[JSON.parse(JSON.stringify(fixture))];players={p1:{pid:'p1',name:'Близ',aliases:[]},p2:{pid:'p2',name:'Михста',aliases:[]}};photos={...cloudPhotos};arcSave();arcOpen('game-one');});
 await page.waitForTimeout(100);await page.evaluate(()=>{cards[0].stats.kills='91';save();});assert.match(await page.locator('#saveText').textContent(),/Есть изменения/);console.log('PASS dirty archive state');
 const loadedClean=await page.evaluate(async()=>{fbUser=null;cards=[];currentUid=null;period='live';const g=JSON.parse(JSON.stringify(fixture));g.players[0].photoKey='p1';archive.games=[g];photos={...cloudPhotos,p1:{...cloudPhotos.p1,zoom:1.7,ox:30,oy:20}};arcOpen(g.uid);await new Promise(r=>setTimeout(r,100));return {dirty:draftDirty(),ref:cards[0].photoKey};});assert.equal(loadedClean.dirty,false);assert.equal(loadedClean.ref,'p1');console.log('PASS opening archived game and loading legacy profile photo does not create unsaved changes');
 const editedDuringPhoto=await page.evaluate(async()=>{cards=[];currentUid=null;arcOpen(archive.games[0].uid);cards[0].stats.kills='999';save();await new Promise(r=>setTimeout(r,100));return draftDirty();});assert.equal(editedDuringPhoto,true);console.log('PASS real edits made while archived photo loads still require saving');
 const privatePhoto=await page.evaluate(async()=>{fbUser=null;period='live';game.kind='open';cards=[blankCard({...fixture.players[0],photoKey:null,imgSrc:null})];cur=0;currentUid=null;photos={...cloudPhotos};await new Promise(r=>photoApply(r));const inherited=!!cards[0].img&&cards[0].photoSource==='profile-auto';$('gKind').value='private';$('gKind').onchange();await new Promise(r=>photoApply(r));const cleared=!cards[0].img&&!cards[0].imgSrc&&!cards[0].pid;await new Promise(r=>loadImageTo(cards[0],cloudPhotos.p1.src,r));const manualRef=cards[0].photoKey;detachPrivateProfiles();await new Promise(r=>photoApply(r));const kept=!!cards[0].img&&cards[0].photoKey===manualRef;photos={...cloudPhotos};cards=[blankCard({...fixture.players[0],photoKey:null,imgSrc:null})];bindProfiles();await new Promise(r=>photoApply(r));const privateFirst=!cards[0].img&&!cards[0].pid;game.kind='open';return {inherited,cleared,kept,privateFirst};});assert.deepEqual(privatePhoto,{inherited:true,cleared:true,kept:true,privateFirst:true});console.log('PASS private type before/after import blocks inherited profiles/photos and preserves manual game photo');



 await page.evaluate(()=>{games=[{date:'05.10.2026',players:[{name:'Новый',rating:10,acc:20,kills:5,deaths:0,shots:100,dmg:500,taken:100,color:'красный'}],places:{},medals:{},coef:{},score:'3-1'}];loadGame(0);});await page.locator('dialog').waitFor();await page.getByRole('button',{name:'Загрузить игру',exact:true}).click();await page.waitForTimeout(100);assert.equal(await page.evaluate(()=>currentUid),null);assert.equal(await page.evaluate(()=>cards[0].name),'Новый');console.log('PASS XLSX replacement has independent UID');
 const failed=await page.evaluate(async()=>{fbUser={uid:'test'};fbDb={collection:()=>({doc:()=>({set:async()=>{throw Error('offline')}})})};const g={...fixture,uid:'new-fail',docId:'',sync:'pending'};const ok=await fbPushOne(g,true);return {ok,id:g.docId,state:g.sync};});assert.equal(failed.ok,false);assert.equal(failed.id,'');assert.equal(failed.state,'error');console.log('PASS failed publication cannot become synced');
 await page.evaluate(()=>{fbUser=null;archive.games=[JSON.parse(JSON.stringify(fixture))];players={p1:{pid:'p1',name:'Близ',aliases:[]},p2:{pid:'p2',name:'Михста',aliases:[]}};plMerge('p2','p1');});assert.equal(await page.evaluate(()=>archive.games[0].players[1].pid),'p1');assert.equal(await page.evaluate(()=>archive.games[0].sync),'pending');await page.evaluate(()=>plSplit('p1','game-one',newProfile('Другой')));assert.equal(await page.evaluate(()=>archive.games[0].players.filter(p=>p.pid==='p1').length),0);console.log('PASS merge and split mark games for sync');
 await page.evaluate(async()=>{players={a:{pid:'a',name:'Тёзка',aliases:[]},b:{pid:'b',name:'Тёзка',aliases:[]}};
   archive.games=[{...JSON.parse(JSON.stringify(fixture)),uid:'twin-old',date:'01.10.2026',players:[{...fixture.players[0],pid:'a'}]},
     {...JSON.parse(JSON.stringify(fixture)),uid:'twin-new',date:'03.10.2026',players:[{...fixture.players[0],pid:'b'}]},
     {...JSON.parse(JSON.stringify(fixture)),uid:'twin-private',kind:'private',date:'08.10.2026',players:[{...fixture.players[0],pid:'a'}]}];
   game.kind='open';await applyPdf({date:'05.10.2026',players:[{name:'Тёзка',id:'3',weapon:'AK 12',team:'red',rating:10,acc:30,shots:100,kills:5,deaths:1,dmg:500,taken:100}]});});
 assert.equal(await page.evaluate(()=>cards[0].pid),'b');assert.equal(await page.evaluate(()=>cards[0].bindingGuess),true);
 assert.match(await page.locator('#playerBinding').textContent(),/Взят последний игравший/);assert.match(await page.locator('#bindWarn').textContent(),/ID 3/);
 assert.equal(await page.evaluate(()=>{$('btnArcAdd').click();const g=archive.games.find(g=>g.uid===currentUid);return g?.players[0].pid;}),'b');
 await page.evaluate(()=>{archive.games=[];players={};});
 /* два комплекта одного игрока под одним именем и ID — в PDF и в таблице тот же диалог */
 const pdfTwins=page.evaluate(async()=>{await applyPdf({date:'05.10.2026',players:[
   {name:'Близ',id:'25',team:'red',rating:10,acc:30,shots:100,kills:5,deaths:2,dmg:500,taken:100},
   {name:'Близ',id:'25',team:'red',rating:5,acc:10,shots:40,kills:1,deaths:1,dmg:60,taken:30},
   {name:'Другой',id:'7',team:'green',rating:5,acc:20,shots:50,kills:2,deaths:3,dmg:200,taken:400}]});
   return cards.map(c=>[c.name,c.id,c.stats.kills,c.stats.deaths,c.stats.shots]);});
 await page.locator('dialog select').waitFor();await page.getByRole('button',{name:'Готово'}).click();
 assert.deepEqual((await pdfTwins).map(r=>r[0]).sort(),['Близ','Другой']);
 assert.deepEqual((await pdfTwins).find(r=>r[0]==='Близ'),['Близ','25','6','2','140']);   // смерти по большему
 await page.evaluate(()=>{games=[{date:'05.10.2026',players:[
   {name:'Андрей',id:3,rating:10,acc:20,kills:5,deaths:1,shots:100,dmg:500,taken:100,color:'красный'},
   {name:'Андрей',id:4,rating:8,acc:20,kills:3,deaths:2,shots:80,dmg:300,taken:200,color:'зелёный'}],places:{},medals:{},coef:{},score:''}];loadGame(0);});
 await page.getByRole('button',{name:'Загрузить игру',exact:true}).click();
 await page.locator('dialog select').waitFor();await page.locator('dialog select').selectOption('apart');
 await page.getByRole('button',{name:'Готово'}).click();await page.waitForTimeout(100);
 assert.deepEqual(await page.evaluate(()=>cards.map(c=>c.name).sort()),['Андрей','Андрей (ID 4)']);
 console.log('PASS PDF and table imports ask about rows sharing a name or an id');
 await page.evaluate(()=>{archive.games=[];players={};});
 const twins=await page.evaluate(async()=>{
   players={a:{pid:'a',name:'Близ',aliases:[],updatedAt:1},b:{pid:'b',name:'близ',aliases:[],updatedAt:2},c:{pid:'c',name:'Другой',aliases:[],updatedAt:1}};
   const mk=(uid,date,pid)=>({...JSON.parse(JSON.stringify(fixture)),uid,date,dateKey:date.split('.').reverse().join('-'),kind:'open',players:[{...fixture.players[0],pid,photoKey:pid}]});
   archive.games=[mk('t1','01.10.2026','a'),mk('t2','03.10.2026','b')];
   const groups=twinGroups();
   $('btnPlTwins').click();
   const text=document.querySelector('dialog[open]').textContent;
   [...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent==='Объединить выбранные').click();
   return {groups:groups.map(g=>g.keep.pid+'<-'+g.rest.map(p=>p.pid).join(',')),text,label:groups[0]&&groups[0].last,
     kept:Object.values(players).filter(p=>!p._deleted).map(p=>p.pid).sort(),
     pids:archive.games.map(g=>g.players[0].pid),aliases:players.b.aliases,photo:archive.games[0].players[0].photoKey};
 });
 assert.deepEqual(twins.groups,['b<-a']);assert.equal(twins.label,'03.10.2026');assert.match(twins.text,/играл последним/);
 assert.deepEqual(twins.kept,['b','c']);assert.deepEqual(twins.pids,['b','b']);assert.equal(twins.photo,'b');assert.deepEqual(twins.aliases,[]);
 console.log('PASS duplicate names in the directory merge into the profile that played last');
 await page.evaluate(()=>{archive.games=[];players={};});assert.equal(await page.evaluate(()=>cards[0].weapon),'AK 12');await page.evaluate(()=>syncUI());assert.equal(await page.locator('#fWeapon').inputValue(),'AK 12');await page.evaluate(()=>{const input=$('fWeapon');input.value='MP5';input.dispatchEvent(new Event('input',{bubbles:true}));});assert.equal(await page.evaluate(()=>cards[0].weapon),'MP5');console.log('PASS editable weapon persists on player card');console.log('PASS a shared name binds to the profile that played last, is flagged, and no longer blocks saving');
 await page.evaluate(()=>{archive.games=[];players={};cards=[];cur=-1;currentUid=null;game.noAwards=[];});
 await page.locator('#inJson').setInputFiles(path.join(root,'tests','ltclub-game.json'));
 await page.getByRole('button',{name:'Загрузить игру'}).click();
 await page.getByRole('button',{name:'Убрать эти строки'}).click();
 await page.getByRole('button',{name:'Убрать из игры'}).click();
 await page.waitForFunction(()=>cards.length===2);
 const lt=await page.evaluate(()=>({date:game.date,hours:game.hours,uid:currentUid,teams:game.teams,
   rounds:game.rounds.map(r=>r.mode),names:cards.map(c=>c.name),
   leader:{name:cards[0].name,weapon:cards[0].weapon,dps:cards[0].dps,dmg:cards[0].stats.dmg,taken:cards[0].stats.taken,foes:cards[0].hitsBy,from:cards[0].woundsBy},
   second:cards[1].woundsBy}));
 assert.equal(lt.date,'11.10.2026');assert.equal(lt.hours,'2');assert.equal(lt.uid,'11111111-2222-3333-4444-555555555555');
 assert.deepEqual(lt.teams,['red','green']);assert.deepEqual(lt.rounds,['Командный бой','Каждый сам за себя','Раунд 3']);
 assert.deepEqual(lt.names.slice().sort(),['Близ','Михста']);
 assert.equal(lt.leader.name,'Близ');assert.equal(lt.leader.weapon,'Штурмовая винтовка');assert.equal(lt.leader.dps,15);
 assert.equal(lt.leader.dmg,'2700');assert.equal(lt.leader.taken,'1250');
 assert.deepEqual(lt.leader.foes,{'Михста':118,'ID 44':50});assert.deepEqual(lt.leader.from,{'Михста':73});
 assert.deepEqual(lt.second,{'Близ':118});
 const extra=await page.evaluate(()=>({
   flags:game.hasFlags,
   stats:cards.map(c=>[c.name,c.stats.flags||'0',c.stats.flagsIn||'0',c.stats.streak||'0',c.stats.fDmg||'0',c.stats.fKills||'0']),
   awards:cards.map(c=>[c.name,c.awards.map(a=>a.name+(a.count?'×'+a.count:'')).sort()]),
   sheet:GKCore.sheetAwards({players:cards}).map(a=>a.name+' → '+a.player),
   tiles:GKRenderer.sheetTiles(GKCore.sheetAwards({players:cards})).filter(t=>t.name==='Импостер').map(t=>t.player+' | '+t.crit+' | '+t.val),
   rounds:(game.roundStats||[]).map(r=>({title:r.title,ffa:!!r.ffa,off:!!r.off,warmup:!!r.warmup,players:r.players.map(p=>p.name),feats:r.feats.map(f=>f.label+': '+f.who)})),
   foes:roundFoes.map(r=>Object.keys(r).sort()),
   fieldsShown:['grpFlags','grpFriendly','grpStreak'].filter(id=>!$(id).classList.contains('hidden'))
 }));
 assert.equal(extra.flags,true);
 assert.deepEqual(extra.stats.find(r=>r[0]==='Близ'),['Близ','8','3','4','165','0']);
 /* в раунде «каждый сам за себя» своих нет: 200 − 150 = 50 */
 assert.deepEqual(extra.stats.find(r=>r[0]==='Михста'),['Михста','3','3','3','50','2']);
 const award=name=>extra.awards.find(r=>r[0]===name)[1];
 assert.ok(award('Михста').includes('Знаменосец'));   // равные доставки — у кого меньше захватов
 assert.ok(!award('Близ').includes('Знаменосец'));
 assert.ok(award('Близ').includes('Почти курьер'));   // 8 взял, 3 донёс — пять потерянных
 assert.ok(award('Близ').includes('Мультикилл×4'));
 assert.ok(award('Михста').includes('Мультикилл×3'));
 assert.ok(award('Близ').includes('Импостер'));assert.ok(award('Михста').includes('Импостер'));
 assert.deepEqual(extra.sheet.filter(x=>x.startsWith('Мультикилл')),['Мультикилл → Близ']);
 assert.deepEqual(extra.tiles,['Близ · Михста | Урон и убийства по своим | ']);
 assert.deepEqual(extra.rounds.map(r=>r.title),['Пристрелка','Командный бой','Каждый сам за себя','Раунд 3']);
 assert.deepEqual(extra.rounds.map(r=>r.off),[true,false,false,false]);   // пристрелка мимо итогов
 assert.deepEqual(extra.rounds.map(r=>r.warmup),[true,false,false,false]);
 /* в раунде вдвоём последнего героя не выдаём: это просто победа в дуэли */
 assert.ok(!extra.rounds[3].feats.some(f=>f.startsWith('Последний герой')));
 assert.deepEqual(extra.rounds[2].ffa,true);
 assert.deepEqual(extra.rounds[1].players.slice().sort(),['Близ','Михста']);
 assert.ok(extra.rounds[1].feats.some(f=>f==='Первая кровь: Михста → Близ'));
 assert.ok(extra.rounds[1].feats.some(f=>f.startsWith('Больше всех убийств: Близ')));
 assert.ok(extra.rounds[1].feats.some(f=>f.startsWith('Больше всех урона по своим')));
 assert.ok(!extra.rounds[2].feats.some(f=>f.startsWith('Больше всех урона по своим')));  // в FFA своих нет
 assert.deepEqual(extra.foes,[['Близ'],['Близ','Михста'],['Близ','Михста'],['Близ','Михста']]);
 assert.deepEqual(extra.fieldsShown,['grpFlags','grpFriendly','grpStreak']);
 const hero=await page.evaluate(()=>{
   const rows=d=>d.map((v,i)=>({name:'И'+i,stats:typeof v==='object'?{deaths:String(v.d),aDeaths:String(v.a)}:{deaths:String(v)}}));
   const before=cards.map(c=>c.awards.length);
   cards[0].stats.lastHero='2';recalcAll();
   const got=cards.map(c=>c.awards.filter(a=>a.name==='Последний герой').map(a=>a.count+''));
   const sheet=GKCore.sheetAwards({players:cards}).filter(a=>a.name==='Последний герой').map(a=>a.player);
   delete cards[0].stats.lastHero;recalcAll();
   return {noRespawn:lastHeroOf(rows([0,1,1])),respawns:lastHeroOf(rows([0,2,1])),
     twoAlive:lastHeroOf(rows([0,0,1])),nobodyDied:lastHeroOf(rows([0,0,0])),
     /* инструктор гасит всех пультом между раундами: выжившему это не стоит награды */
     adminWipe:lastHeroOf(rows([{d:0,a:1},{d:1,a:1},{d:1,a:1}])),
     onlyAdmin:lastHeroOf(rows([{d:0,a:1},{d:0,a:1},{d:0,a:1}])),
     duo:lastHeroOf(rows([0,1])),got,sheet,restored:cards.map(c=>c.awards.length).join()===before.join()};
 });
 assert.equal(hero.noRespawn,'И0');assert.equal(hero.respawns,null);
 assert.equal(hero.twoAlive,null);assert.equal(hero.nobodyDied,null);assert.equal(hero.duo,null);
 assert.equal(hero.adminWipe,'И0');assert.equal(hero.onlyAdmin,null);
 assert.deepEqual(hero.got,[['2'],[]]);assert.deepEqual(hero.sheet,['Близ']);assert.equal(hero.restored,true);
 console.log('PASS last hero is found only in rounds without respawns and carries the number of rounds');
 await page.evaluate(()=>setView('rounds'));
 await page.waitForSelector('#roundReport .rr-name');
 const renamed=await page.evaluate(()=>{
   const input=$('rounds').querySelector('input.mode');
   input.value='Захват флага';input.dispatchEvent(new Event('input',{bubbles:true}));
   /* строки счёта идут только по боевым раундам: пристрелки среди них нет */
   const back=$('roundReport').querySelector('.rr-name[data-r="2"]');
   back.value='Штурм';back.dispatchEvent(new Event('input',{bubbles:true}));
   return {round:game.rounds[0].mode,stats:game.roundStats[1].title,
     warmup:game.roundStats[0].title,backStats:game.roundStats[2].title,backRow:game.rounds[1].mode};
 });
 assert.equal(renamed.round,'Захват флага');assert.equal(renamed.stats,'Захват флага');
 assert.equal(renamed.warmup,'Пристрелка');
 assert.equal(renamed.backStats,'Штурм');assert.equal(renamed.backRow,'Штурм');
 console.log('PASS round names typed by hand reach the rounds report and back');
 await page.evaluate(()=>setView('rounds'));
 await page.waitForSelector('#roundReport .rr-table');
 const report=await page.evaluate(()=>({
   rounds:document.querySelectorAll('#roundReport .rr').length,
   heads:[...document.querySelectorAll('#roundReport section.rr')[1].querySelectorAll('th')].map(t=>t.textContent),
   stageHidden:document.querySelector('.stage').classList.contains('hidden'),
   foes:document.querySelectorAll('#roundReport .rr-foes').length
 }));
 assert.equal(report.rounds,4);assert.equal(report.stageHidden,true);assert.equal(report.foes,4);
 assert.ok(report.heads.includes('Взял флагов'));assert.ok(report.heads.includes('Серия'));
 const edit=await page.evaluate(()=>{
   const snap=()=>cards.map(c=>[c.name,c.stats.shots,c.stats.dmg,c.stats.kills,c.stats.fDmg||'0',c.stats.streak||'0']);
   const before=snap();
   toggleRound(0,true);  const withWarmup=snap();          // включили пристрелку
   toggleRound(0,false); const back=snap();
   toggleRound(3,false); const без=snap();                 // выключили последний раунд
   toggleRound(3,true);  const restored=snap();
   mergeRound(2);                                          // слили FFA с командным боем
   return {same:JSON.stringify(before)===JSON.stringify(back),
     warmupCounts:JSON.stringify(withWarmup)!==JSON.stringify(before),
     offCounts:JSON.stringify(без)!==JSON.stringify(before),
     restored:JSON.stringify(restored)===JSON.stringify(before),
     merged:game.roundStats.map(r=>r.title),rows:game.rounds.map(r=>r.mode),
     foes:roundFoes.length,sumKept:JSON.stringify(snap())===JSON.stringify(before),
     ffa:game.roundStats[1].ffa};
 });
 assert.equal(edit.warmupCounts,true);assert.equal(edit.same,true);
 assert.equal(edit.offCounts,true);assert.equal(edit.restored,true);
 assert.deepEqual(edit.merged,['Пристрелка','Захват флага','Раунд 3']);
 assert.deepEqual(edit.rows,['Захват флага','Раунд 3']);
 assert.equal(edit.foes,3);
 assert.equal(edit.sumKept,true);      // слияние не меняет сумму игры
 assert.equal(edit.ffa,false);         // смешанный раунд перестаёт быть «каждый сам за себя»
 console.log('PASS warm-up and any round can be switched off, neighbours merge and totals follow');
 const marks=await page.evaluate(()=>{
   const snap=()=>JSON.stringify(cards.map(c=>[c.name,c.stats.shots,c.stats.dmg,c.stats.fDmg||'0']));
   const rows=()=>game.rounds.map(r=>r.mode),before=snap();
   const first=game.roundStats[1].feats.find(f=>f.icon==='first_blood');
   markWarmup(0,false); const unwarm={rows:rows(),off:game.roundStats[0].off,changed:snap()!==before};
   markWarmup(0,true);  const rewarm={rows:rows(),off:game.roundStats[0].off,same:snap()===before};
   markWarmup(2,true);  const third={rows:rows(),off:game.roundStats[2].off};
   markWarmup(2,false);
   markFfa(1,true);
   const ffa={changed:snap()!==before,impostor:game.roundStats[1].feats.some(f=>f.label==='Больше всех урона по своим')};
   markFfa(1,false);
   return {first:first&&[first.who,first.val,'sec' in game.roundStats[1].first],unwarm,rewarm,third,ffa,
     restored:snap()===before,rowsBack:rows()};
 });
 /* первая кровь — только кто кого убил первым, без времени */
 assert.deepEqual(marks.first,['Михста → Близ','',false]);
 assert.deepEqual(marks.unwarm,{rows:['Пристрелка','Захват флага','Раунд 3'],off:false,changed:true});
 assert.deepEqual(marks.rewarm,{rows:['Захват флага','Раунд 3'],off:true,same:true});
 assert.deepEqual(marks.third,{rows:['Захват флага'],off:true});
 assert.deepEqual(marks.ffa,{changed:true,impostor:false});
 assert.equal(marks.restored,true);assert.deepEqual(marks.rowsBack,['Захват флага','Раунд 3']);
 console.log('PASS warm-up and free-for-all marks can be set and undone by hand, first blood has no timer');
 const renamed2=await page.evaluate(()=>{
   const type=v=>{const f=$('fName');f.dispatchEvent(new Event('focus'));f.value=v;f.dispatchEvent(new Event('input'));f.dispatchEvent(new Event('change'));};
   cur=cards.findIndex(c=>c.name==='Михста');syncUI();
   const before=JSON.stringify(cards[cur].stats);
   type('Миха');
   const out={rows:game.roundStats.map(r=>r.players.some(p=>p.name==='Миха')&&!r.players.some(p=>p.name==='Михста')),
     first:game.roundStats[1].first.by,foes:roundFoes.some(f=>'Миха' in f),
     other:Object.keys(cards.find(c=>c.name==='Близ').hitsBy).includes('Миха')};
   toggleRound(1,false);toggleRound(1,true);
   out.kept=JSON.stringify(cards[cur].stats)===before;     // итог из раундов не теряет переименованного
   type('Близ'); out.clash=cards[cur].name;                 // чужой ник — это объединение, а не переименование
   type('Михста');
   return out;
 });
 assert.deepEqual(renamed2,{rows:[false,true,true],first:'Миха',foes:true,other:true,kept:true,clash:'Миха'});
 console.log('PASS a nickname changed on the card reaches rounds, round foes and first blood');
 const kitGroups=await page.evaluate(()=>{
   const rows=[{key:'a',id:25},{key:'b',id:25},{key:'c',id:7},{key:'d',id:8},{key:'e',id:9}];
   const names={a:'Близ',b:'Близ',c:'Андрей',d:'андрей',e:'Михста'};
   return {groups:kitTwins(rows,names),names};
 });
 /* у каждого автомата своё имя, похожие собраны в группы для ведущего */
 assert.deepEqual(kitGroups.names,{a:'Близ',b:'Близ (2)',c:'Андрей',d:'андрей (ID 8)',e:'Михста'});
 assert.deepEqual(kitGroups.groups,[['Близ','Близ (2)'],['Андрей','андрей (ID 8)']]);
 console.log('PASS kits sharing a name or an id get their own names and are offered to merge');
 await page.evaluate(()=>setView('card'));
 console.log('PASS flags, multikill, impostor pair, FFA friendly fire and the rounds tab');
 const reimport=await page.evaluate(async()=>{$('btnArcAdd').click();await new Promise(r=>setTimeout(r,50));return {games:archive.games.length,uid:archive.games[0].uid};});
 assert.equal(reimport.games,1);assert.equal(reimport.uid,'11111111-2222-3333-4444-555555555555');
 await page.evaluate(()=>{archive.games[0].date='01.01.2026';});
 await page.locator('#inJson').setInputFiles(path.join(root,'tests','ltclub-game.json'));
 await page.getByRole('button',{name:'Загрузить игру'}).click();
 await page.getByRole('button',{name:'Убрать эти строки'}).click();
 await page.getByRole('button',{name:'Оставить вне общих результатов'}).click();
 assert.match(await page.locator('dialog[open]').textContent(),/Такой id игры уже в архиве/);
 await page.getByRole('button',{name:'Сохранить как новую игру'}).click();
 await page.waitForFunction(()=>currentUid&&currentUid!=='11111111-2222-3333-4444-555555555555');
 const boss=await page.evaluate(()=>{const b=cards.find(c=>c.name==='Гость');const summary=GKCore.sheetAwards({players:cards}).map(a=>a.player);
   archive.games=[{uid:'g-boss',date:game.date,kind:'open',teams:game.teams,scores:game.scores,rounds:[],players:JSON.parse(JSON.stringify(cards)).map(c=>({...c,img:null,imgSrc:null})),updatedAt:1,sync:'synced'}];
   period='all';const rows=aggregate().cards||[];period='live';
   return {cards:cards.length,exclude:!!b.exclude,medals:b.awards.length,sheet:summary.includes('Гость'),inPeriod:rows.some(r=>r.name==='Гость'),others:rows.length,
     place:b.place,places:cards.filter(c=>!c.exclude).map(c=>c.place).sort(),teams:game.teams};});
 assert.equal(boss.cards,3);assert.equal(boss.exclude,true);assert.equal(boss.medals,0);assert.equal(boss.sheet,false);
 assert.equal(boss.inPeriod,false);assert.equal(boss.others,2);assert.equal(boss.place,0);assert.deepEqual(boss.places,[1,2]);
 await page.evaluate(()=>{archive.games=[];players={};cards=[];cur=-1;currentUid=null;game.noAwards=[];game.rounds=[];});
 console.log('PASS ltclub JSON import: rounds, duration, teams, exchanges, unread kit dropped by default, boss kept outside results, same id asks before overwriting');
 await page.evaluate(()=>{cards=[blankCard({name:'<img src=x onerror="window.injected=1">',stats:{rating:'1',acc:'1',shots:'1',kills:'1',deaths:'1',kd:'1',dmg:'1',taken:'1'}})];cur=0;renderList();syncUI();});assert.equal(await page.locator('#plist img').count(),0);assert.equal(await page.evaluate(()=>window.injected),undefined);console.log('PASS imported names cannot inject HTML');
 await page.evaluate(()=>{fbDb=firebase.firestore();fbUser=null;archive.games=[JSON.parse(JSON.stringify(fixture))];players={p1:{pid:'p1',name:'Близ',aliases:[]},p2:{pid:'p2',name:'Михста',aliases:[]}};photos={...cloudPhotos};currentUid=null;cards=[];period='live';arcOpen('game-one');goSec('players');openProfile('Близ','p1');});assert.match(await page.locator('#profEarned').textContent(),/Гробовщик/);assert.doesNotMatch(await page.locator('#profEarned').textContent(),/×\s*1/);assert.equal(await page.evaluate(()=>cards[0].pid),'p1');assert.equal(await page.evaluate(()=>GKCore.exchangeLeaders(cards[0].exchanges).threat.dmg),280);assert.match(await page.locator('#profExchanges').textContent(),/Михста/);for(const width of [320,360,390]){await page.setViewportSize({width,height:844});const headings=await page.locator('#profStats .sthead span').evaluateAll(els=>els.map(el=>({text:el.textContent,left:el.getBoundingClientRect().left,right:el.getBoundingClientRect().right})));assert.equal(headings[2].text,'Среднее');for(let i=1;i<headings.length;i++)assert.ok(headings[i].left-headings[i-1].right>=7);}console.log('PASS editor lifetime personal exchanges and separated comparison headings');console.log('PASS editor lifetime profile retains photo ID and earned counts');
 await page.evaluate(()=>{closeProfile(true);goSec('game');cards[0].name='До отмены';undoStack=[snapState()];cards[0].name='После отмены';undo();});assert.equal(await page.evaluate(()=>JSON.parse(store.get('gk_cards_v2')).cards[0].name),'До отмены');console.log('PASS undo persists restored draft');
 const downloadPromise=page.waitForEvent('download');await page.evaluate(()=>$('btnArcExport').click());const download=await downloadPromise;const file=path.join(root,'tests','backup-test.json');await download.saveAs(file);const backup=JSON.parse(fs.readFileSync(file,'utf8'));assert.ok(backup.profiles.p1);assert.ok(backup.photos.p1);assert.ok(backup.draft);console.log('PASS full backup contains profiles, photos and draft');
 await page.evaluate(()=>{archive.games=[];players={};photos={};cards=[];cur=-1;});await page.locator('#inArc').setInputFiles(file);await page.waitForFunction(()=>archive.games.length===1&&!!players.p1&&!!photos.p1);console.log('PASS full backup restores profiles, photos and games');
 const conflict=await page.evaluate(async()=>{let written=false;fbUser={uid:'test'};fbDb={collection:()=>({doc:()=>({get:async()=>({exists:true,data:()=>({...fixture,updatedAt:5})}),set:async()=>{written=true}})})};const g={...fixture,updatedAt:2,baseUpdatedAt:1,sync:'pending'};const ok=await fbPushOne(g,true,false);fbUser=null;return {ok,written,error:g.syncError}});assert.equal(conflict.ok,false);assert.equal(conflict.written,false);assert.equal(conflict.error,'conflict');console.log('PASS concurrent server changes are not silently overwritten');
 const migration=await page.evaluate(async()=>{let ids=[],deleted=[];fbUser={uid:'test'};fbDb={collection:col=>({doc:id=>({get:async()=>({exists:false}),set:async()=>ids.push(col+'/'+id),delete:async()=>deleted.push(col+'/'+id)})}),batch:()=>({set(){},commit:async()=>{}})};const g={...fixture,date:'06.10.2026',docId:'old-date-hash',published:{id:'old-date-hash',col:'games'},updatedAt:2,sync:'pending'};await fbPushOne(g,true,false);const first=g.docId;g.date='07.10.2026';g.updatedAt=3;await fbPushOne(g,true,false);fbUser=null;return {ids,deleted,first,last:g.docId}});assert.equal(migration.first,migration.last);assert.deepEqual(migration.deleted,['games/old-date-hash']);console.log('PASS date correction preserves document ID and cleans legacy record');
 const transportAudit=await page.evaluate(async()=>{
   const g={...JSON.parse(JSON.stringify(fixture)),uid:'stable-id',gid:'old-gid',kind:'private',published:{id:'stable-id',col:'games'},updatedAt:3,sync:'pending'};archive.games=[g];fbUser={uid:'test'};const operations=[];
   fbDb={collection:col=>({doc:id=>({get:async()=>({exists:false}),set:async data=>operations.push({col,id,deleted:!!data._deleted}),delete:async()=>operations.push({removed:col+'/'+id})})})};await fbPushOne(g,true,false);archive.deleted=[{uid:g.uid,date:g.date,kind:'private',updatedAt:4,synced:false}];await flushDeletes();fbUser=null;fbDb=firebase.firestore();archive.deleted=[];
   renderGameLine();const buttons=[...$('gameLine').querySelectorAll('button')];buttons.at(-1).click();return {operations,synced:g.sync,opened:currentUid};
 });assert.equal(transportAudit.synced,'synced');assert.equal(transportAudit.opened,'stable-id');assert.ok(transportAudit.operations.some(x=>x.col==='private'&&!x.deleted));assert.ok(transportAudit.operations.some(x=>x.removed==='games/stable-id'));assert.ok(transportAudit.operations.some(x=>x.col==='private'&&x.deleted));console.log('PASS open/private migration, deletion tombstones and stable-ID game navigation');


 const independent=await page.evaluate(async()=>{
   period='live';game.kind='open';photos={};archive.games=[];cards=[blankCard({...fixture.players[0],name:'Близ'})];cur=0;currentUid='photo-one';
   const source=color=>{const c=document.createElement('canvas');c.width=30;c.height=30;const ctx=c.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,30,30);return c.toDataURL();};
   await new Promise(r=>loadImageTo(cards[0],source('#ff0000'),r));const first=cards[0].imgSrc,firstKey=cards[0].photoKey;archive.games=[arcSnapshot()];
   await new Promise(r=>loadImageTo(cards[0],source('#0000ff'),r));const second=cards[0].imgSrc,secondKey=cards[0].photoKey;currentUid='photo-two';archive.games.push(arcSnapshot());arcSave();
   window.photoExpected={first,second,firstKey,secondKey};
   return {different:first!==second,profileKept:photos.p1.src===first,firstGameKept:photos[firstKey].src===first,separate:firstKey!==secondKey,refs:archive.games.map(g=>g.players[0].photoKey)};
 });assert.equal(independent.different,true);assert.equal(independent.profileKept,true);assert.equal(independent.firstGameKept,true);assert.equal(independent.separate,true);assert.equal(new Set(independent.refs).size,2);console.log('PASS game photos seed empty profile and never overwrite existing profile or previous games');
 await page.evaluate(()=>{goSec('players');openProfile('Близ','p1');});await page.getByRole('button',{name:'Выбрать фото из игр',exact:true}).click();assert.equal(await page.locator('.photo-gallery img').count(),2);await page.screenshot({path:path.join(root,'tests','photo-gallery-mobile.png'),fullPage:true});await page.locator('.photo-gallery button').nth(1).click();await page.waitForFunction(()=>photos.p1.src===photoExpected.second);assert.equal(await page.evaluate(()=>photos[photoExpected.firstKey].src===photoExpected.first&&photos[photoExpected.secondKey].src===photoExpected.second),true);console.log('PASS profile gallery changes profile only');
 await page.locator('#inProfilePhoto').setInputFiles(path.join(root,'icon-192.png'));await page.waitForFunction(()=>photos.p1.src!==photoExpected.second&&photos.p1.src!==photoExpected.first);assert.equal(await page.evaluate(()=>photos[photoExpected.firstKey].src===photoExpected.first&&photos[photoExpected.secondKey].src===photoExpected.second),true);await page.evaluate(()=>window.uploadedProfile=photos.p1.src);console.log('PASS new profile upload leaves game photos unchanged');
 await page.evaluate(()=>{closeProfile(true);goSec('game');arcOpen('photo-one');});await page.waitForFunction(()=>cards[0].imgSrc===photoExpected.first);await page.evaluate(()=>$('btnProfilePhotoToGame').click());await page.waitForFunction(()=>cards[0].imgSrc===uploadedProfile);assert.equal(await page.evaluate(()=>photos[archive.games[0].players[0].photoKey].src===photoExpected.first),true);console.log('PASS explicit profile-to-game copy preserves other games and is saved as a game edit');
 const uploadedKeys=await page.evaluate(async()=>{const sent=[];fbUser={uid:'test'};fbDb={collection:()=>({doc:id=>({get:async()=>({exists:false}),set:async()=>sent.push(id)})})};await fbPushPhotos(archive.games[0].players);fbUser=null;fbDb=firebase.firestore();return sent;});assert.ok(uploadedKeys.includes('p1'));assert.ok(uploadedKeys.includes(independent.refs[0]));console.log('PASS cloud upload sends separate profile and game photo references');
 const baked=await page.evaluate(async()=>{
   const size=src=>new Promise(r=>{const i=new Image();i.onload=()=>r([i.width,i.height]);i.onerror=()=>r([0,0]);i.src=src;});
   period='live';game.kind='open';photos={};archive.games=[];players={};
   cards=[blankCard({name:'Близ',pid:'p1',stats:{rating:'1',acc:'1',shots:'1',kills:'1',deaths:'1',kd:'1',dmg:'1',taken:'1'}})];cur=0;currentUid='bake-game';
   const wide=document.createElement('canvas');wide.width=600;wide.height=300;const wc=wide.getContext('2d');
   wc.fillStyle='#c0392b';wc.fillRect(0,0,600,300);wc.fillStyle='#2980b9';wc.fillRect(0,0,300,150);
   await new Promise(r=>loadImageTo(cards[0],wide.toDataURL(),r));
   cards[0].zoom=1.6;cards[0].ox=50;cards[0].oy=-30;photoRemember(cards[0]);
   const ref=cards[0].photoKey,was=photos[ref].src.length;
   $('btnArcAdd').click();
   for(let i=0;i<60&&!photos[ref].locked;i++)await new Promise(r=>setTimeout(r,100));
   const ph=photos[ref];
   const moved=(()=>{cv.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));return [cards[0].zoom,cards[0].ox,cards[0].oy];})();
   const hidden=$('zoomRow').classList.contains('hidden'),unlockShown=!$('btnPhotoUnlock').classList.contains('hidden');
   const state={locked:!!ph.locked,frame:[ph.zoom,ph.ox,ph.oy],card:moved,side:await size(ph.src),
     saved:archive.games.length,rowFrame:[archive.games[0].players[0].zoom,archive.games[0].players[0].ox],hidden,unlockShown};
   $('btnPhotoUnlock').click();
   return {...state,afterUnlock:photoLocked(cards[0]),zoomShown:!$('zoomRow').classList.contains('hidden')};
 });
 assert.equal(baked.locked,true);assert.deepEqual(baked.frame,[1,0,0]);assert.deepEqual(baked.card,[1,0,0]);
 assert.deepEqual(baked.side,[1040,1880]);   // обрезано ровно по краям карточки
 assert.equal(baked.saved,1);assert.deepEqual(baked.rowFrame,[1,0]);
 assert.equal(baked.hidden,true);assert.equal(baked.unlockShown,true);
 assert.equal(baked.afterUnlock,false);assert.equal(baked.zoomShown,true);
 console.log('PASS archived photo is cropped to the card, frozen against accidental dragging and unlocked on demand');
 const migrated=await page.evaluate(async()=>{
   const size=src=>new Promise(r=>{const i=new Image();i.onload=()=>r([i.width,i.height]);i.onerror=()=>r([0,0]);i.src=src;});
   const c=document.createElement('canvas');c.width=600;c.height=300;c.getContext('2d').fillRect(0,0,600,300);
   photos={'photo-old':{src:c.toDataURL('image/jpeg',.9),zoom:1.7,ox:60,oy:-25}};
   archive.games=[{uid:'g-old',gid:'g-old',date:'01.10.2026',kind:'open',teams:['red','green'],scores:{},rounds:[],updatedAt:1,sync:'synced',
     players:[{name:'Близ',pid:'p1',photoKey:'photo-old',team:'red',place:1,zoom:1.7,ox:60,oy:-25,stats:{rating:'1',acc:'1',shots:'1',kills:'1',deaths:'1',kd:'1',dmg:'1',taken:'1'}}]}];
   cards=[];cur=-1;
   const n=await bakeAllPhotos(true);
   const ph=photos['photo-old'],row=archive.games[0].players[0];
   return {n,locked:!!ph.locked,frame:[ph.zoom,ph.ox,ph.oy],row:[row.zoom,row.ox,row.oy],sync:archive.games[0].sync,side:await size(ph.src)};
 });
 assert.equal(migrated.n,1);assert.equal(migrated.locked,true);
 assert.deepEqual(migrated.frame,[1,0,0]);assert.deepEqual(migrated.row,[1,0,0]);
 assert.deepEqual(migrated.side,[1040,1880]);assert.equal(migrated.sync,'pending');
 console.log('PASS photos from earlier versions are cropped once and their saved framing is reset everywhere');
 const scoped=await page.evaluate(async()=>{fbUser={uid:'test'};let sent=[];players={p1:{pid:'p1',name:'Selected',aliases:[],_syncPending:true,updatedAt:2},p2:{pid:'p2',name:'Unrelated',aliases:[],_syncPending:true,updatedAt:2},p3:{pid:'p3',name:'Split target',aliases:[],_syncPending:true,updatedAt:2}};photos={p1:{src:cloudPhotos.p1.src,updatedAt:2},p2:{src:cloudPhotos.p2.src,updatedAt:2}};archive.games=[{...JSON.parse(JSON.stringify(fixture)),uid:'unrelated',sync:'pending',players:[{...fixture.players[1],pid:'p2'}]}];const mock={collection:col=>({doc:id=>({get:async()=>({exists:false}),set:async data=>sent.push({col,id,marker:data._profileIds}),delete:async()=>{}})}),batch:()=>({set(ref,data){sent.push({col:'players',id:data.pid});},commit:async()=>{}})};fbDb=mock;const first=await fbPushPlayer('p1'),firstSent=sent.map(x=>x.col+'/'+x.id),unrelatedPending=players.p2._syncPending;sent=[];players.p1._syncPending=true;archive.games.push({...JSON.parse(JSON.stringify(fixture)),uid:'split-game',sync:'pending',_profileIds:['p1','p3'],players:[{...fixture.players[0],pid:'p3',photoKey:null}]});const second=await fbPushPlayer('p1'),secondSent=sent.map(x=>x.col+'/'+x.id),markerSent=sent.some(x=>x.marker);fbUser=null;fbDb=firebase.firestore();return {first,firstSent,unrelatedPending,second,secondSent,markerSent};});assert.equal(scoped.first,true);assert.deepEqual(scoped.firstSent,['players/p1','photos/p1']);assert.equal(scoped.unrelatedPending,true);assert.equal(scoped.second,true);assert.ok(scoped.secondSent.includes('games/split-game'));assert.ok(scoped.secondSent.includes('players/p3'));assert.ok(!scoped.secondSent.includes('games/unrelated'));assert.ok(!scoped.secondSent.includes('players/p2'));assert.equal(scoped.markerSent,false);console.log('PASS per-player upload sends selected profile/photo and split dependencies, leaving unrelated changes untouched');
 const thumbs=await page.evaluate(async()=>{
   const big=cloudPhotos['photo-fixture'].src;
   photos={legacy:{src:big,zoom:1,ox:0,oy:0}};await BIG.set('gk_photos_v1',photos);
   await photoLoad();await new Promise(r=>setTimeout(r,600));
   const made=photos.legacy.thumb||'';
   let sent=[];fbUser={uid:'test'};
   fbDb={collection:()=>({doc:id=>({get:async()=>({exists:true,data:()=>({src:big,zoom:1,ox:0,oy:0,updatedAt:Date.now()+1000})}),set:async data=>sent.push({id,thumb:data.thumb===made,src:data.src===big})})})};
   await fbPushPhotos([{pid:'legacy',name:'legacy'}]);
   fbUser=null;fbDb=firebase.firestore();
   return {jpeg:made.startsWith('data:image/jpeg;base64,'),smaller:made.length<photos.legacy.src.length,sent};
 });assert.equal(thumbs.jpeg,true);assert.equal(thumbs.smaller,true);assert.deepEqual(thumbs.sent,[{id:'legacy',thumb:true,src:true}]);console.log('PASS existing photos gain a thumbnail and send it to the cloud');

 await page.evaluate(async()=>{persistDraft();await BIG.set(PHOTO_KEY,photos);await BIG.set(ARC_KEY,archive);await plSave();});
 const editorLink=await context.newPage();editorLink.on('pageerror',e=>errors.push(e.message));await editorLink.goto(url+'index.html?p=p1');await editorLink.waitForSelector('#apProfile:not(.hidden)');assert.equal(await editorLink.getByRole('button',{name:'Выбрать фото из игр',exact:true}).count(),1);await editorLink.close();console.log('PASS editor link opens profile with photo controls');
 const publicPage=await context.newPage();publicPage.on('pageerror',e=>errors.push(e.message));await publicPage.goto(url+'stats.html?g=game-one');await publicPage.waitForSelector('#gameCard canvas');await publicPage.waitForSelector('#awardsCard canvas');assert.equal(await publicPage.evaluate(()=>photoOf(single.players[0]).src===cloudPhotos['photo-fixture'].src&&photoOf(single.players[0]).src!==cloudPhotos.p1.src),true);assert.equal(await publicPage.locator('.ava img').count(),2);assert.equal(await publicPage.locator('.ava').first().evaluate(el=>Math.abs(el.getBoundingClientRect().width-el.getBoundingClientRect().height)),0);console.log('PASS game and award cards; circular photos');
 await publicPage.getByRole('button',{name:'Показать раунды ▾'}).click();
 await publicPage.waitForSelector('#roundsBody .rr-table');
 const pubRounds=await publicPage.evaluate(()=>({
   rows:document.querySelectorAll('#roundsBody .rr-table tr').length,
   feat:document.querySelector('#roundsBody .rr-feat')?.textContent,
   foes:document.querySelector('#roundsBody .rr-foes')?.textContent||'',
   wide:document.documentElement.scrollWidth>innerWidth
 }));
 assert.ok(pubRounds.rows>=3);assert.match(pubRounds.feat,/Первая кровь/);
 assert.match(pubRounds.foes,/Михста ×12/);assert.equal(pubRounds.wide,false);
 await publicPage.getByRole('button',{name:'Скрыть раунды ▴'}).click();
 console.log('PASS public game page opens rounds on demand and loads round exchanges separately');
 await publicPage.locator('.player-row').first().click();await publicPage.waitForSelector('#oneCard canvas');await publicPage.waitForFunction(()=>document.querySelector('#ownHistory')?.textContent.includes('Среднее за 2 игры'));
 assert.match(await publicPage.locator('#ownHistory').textContent(),/С тем же оружием: AK 12/);assert.match(await publicPage.locator('#ownHistory').textContent(),/Среднее за 1 игру/);
 for(const width of [320,360,390]){await publicPage.setViewportSize({width,height:844});const layout=await publicPage.evaluate(()=>{const label=[...document.querySelectorAll('.strow .lb')].find(el=>el.textContent.startsWith('Точность')),head=document.querySelector('.sthead .av'),range=document.createRange();range.selectNodeContents(label);return {lines:range.getClientRects().length,head:head.textContent,headWhite:getComputedStyle(head).whiteSpace,overflow:document.documentElement.scrollWidth>innerWidth};});assert.equal(layout.lines,1);assert.equal(layout.head,'Среднее');assert.equal(layout.headWhite,'nowrap');assert.equal(layout.overflow,false);}console.log('PASS comparison columns and accuracy label stay on one line at 320–390 px');
 console.log('PASS own history comparison excludes current game and groups weapon');console.log('PASS nickname opens player card');await publicPage.screenshot({path:path.join(root,'tests','player-mobile.png'),fullPage:true});
 await publicPage.goto(url+'stats.html?p=p1&period=all');await publicPage.waitForSelector('#profileCard canvas');assert.equal(await publicPage.evaluate(()=>photoOf({pid:'p1',name:'Близ'}).src===cloudPhotos.p1.src),true);assert.equal(await publicPage.getByRole('button',{name:'Выбрать фото из игр',exact:true}).count(),0);assert.match(await publicPage.locator('#view').textContent(),/Награды/);await publicPage.waitForFunction(()=>document.querySelector('.badge small')?.textContent==='×2');assert.match(await publicPage.locator('#view').textContent(),/Помощник/);assert.doesNotMatch(await publicPage.locator('.badge').allTextContents().then(x=>x.join(' ')),/×1/);await publicPage.screenshot({path:path.join(root,'tests','profile-mobile.png'),fullPage:true});assert.match(await publicPage.locator('#profileExchanges').textContent(),/Кто попадал в вас/);assert.match(await publicPage.locator('#profileExchanges').textContent(),/Михста/);assert.equal(await publicPage.evaluate(()=>{const me=table().rows.find(p=>p.key==='p1');return GKCore.exchangeLeaders(GKCore.exchangeHistory(me.list.map(x=>x.g),me.key,profiles)).threat.dmg;}),280);console.log('PASS public lifetime personal exchanges and top-five history');console.log('PASS lifetime earned medals and profile card');
 const aggregatePhoto=await publicPage.evaluate(()=>{const saved=photos.p1;delete photos.p1;const me=table().rows.find(p=>p.pid==='p1'),ph=photoOf(me),hasImage=avatar(me).includes('<img');photos.p1=saved;const preferred=photoOf(table().rows.find(p=>p.pid==='p1'));return {hasImage,game:ph?.src===cloudPhotos['photo-fixture'].src,profile:preferred?.src===cloudPhotos.p1.src};});assert.deepEqual(aggregatePhoto,{hasImage:true,game:true,profile:true});console.log('PASS aggregate avatar and lifetime card share game fallback and prefer profile photo');
 const lightAvatars=await publicPage.evaluate(async()=>{
   const me=table().rows.find(p=>p.pid==='p1');
   photos.p1={...photos.p1,thumb:'data:image/jpeg;base64,/9j/thumb'};
   const usesThumb=avatar(me).includes('/9j/thumb')&&!avatar(me).includes(photos.p1.src);
   delete photos.p1.thumb;const fallback=avatar(me).includes(photos.p1.src);
   let reads=0;const real=db.collection.bind(db);
   db={...db,collection:name=>name==='photos'?{doc:()=>({get:async()=>{reads++;return {exists:false};}})}:real(name)};
   const ghosts=[{pid:'ghost',name:'Призрак'}];
   await photoLoad(ghosts);const first=reads;await photoLoad(ghosts);const second=reads-first;
   return {usesThumb,fallback,first,second};
 });assert.equal(lightAvatars.usesThumb,true);assert.equal(lightAvatars.fallback,true);assert.ok(lightAvatars.first>0);assert.equal(lightAvatars.second,0);console.log('PASS avatars load thumbnails and a missing photo is requested only once');

 await publicPage.goto(url+'stats.html?g=game-one');await publicPage.waitForSelector('#awardsCard canvas');await publicPage.screenshot({path:path.join(root,'tests','game-mobile.png'),fullPage:true});
 await publicPage.route('**/firebasejs/**',r=>r.fulfill({contentType:'text/javascript',body:''}));await publicPage.reload();await publicPage.waitForSelector('#gameCard canvas');assert.match(await publicPage.locator('#info').textContent(),/без связи|сохранённая/);console.log('PASS public cards recover cached game without Firebase library');
 await publicPage.setViewportSize({width:1280,height:900});await publicPage.screenshot({path:path.join(root,'tests','game-desktop.png'),fullPage:true});assert.ok(await publicPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));console.log('PASS desktop layout has no horizontal overflow');
 const swContext=await browser.newContext({serviceWorkers:'allow'});await swContext.addInitScript('(function(){'+fake+'})();');await swContext.route('**/*',r=>{const u=r.request().url();if(u.endsWith('/sw.js'))return r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(root,'sw.js'),'utf8').replace(/const EXTERNAL = \[[\s\S]*?\];/,'const EXTERNAL = [];')});if(u.startsWith(url))return r.continue();return r.fulfill({contentType:u.includes('fonts.googleapis.com')?'text/css':'text/javascript',body:''});});
 const shell=await swContext.newPage();shell.on('pageerror',e=>errors.push(e.message));await shell.goto(url);await shell.waitForFunction(()=>document.querySelector('#verHome')?.textContent.includes(APP_VERSION));await shell.evaluate(()=>navigator.serviceWorker.ready);await shell.waitForFunction(()=>!!navigator.serviceWorker.controller);await swContext.setOffline(true);await shell.reload();await shell.waitForFunction(()=>document.querySelector('#verHome')?.textContent.includes(APP_VERSION));await shell.goto(url+'stats.html?g=game-one');await shell.waitForSelector('#gameCard canvas');console.log('PASS service worker loads both application pages and shared assets offline');
 await swContext.close();
 /* Проверка обновлений: воркер сам ходит на сервер, его запросы Playwright не
    перехватывает, поэтому контекст без route — «новую сборку» отдаёт сервер. */
 const upContext=await browser.newContext({serviceWorkers:'allow'});await upContext.addInitScript('(function(){'+fake+'})();');
 const upPage=await upContext.newPage();upPage.on('pageerror',e=>errors.push(e.message));
 await upPage.goto(url);await upPage.evaluate(()=>navigator.serviceWorker.ready);await upPage.waitForFunction(()=>!!navigator.serviceWorker.controller);
 newBuild=true;await upPage.goto(url);
 await upPage.getByRole('button',{name:'Обновить',exact:true}).waitFor({timeout:20000});
 assert.equal(await upPage.evaluate(async()=>(await (await caches.open((await caches.keys()).find(k=>k.startsWith('gornyy-kot-')))).match('./editor.css')).text().then(t=>t.includes('новая сборка'))),true);
 await upPage.getByRole('button',{name:'Позже',exact:true}).click();assert.equal(await upPage.getByRole('button',{name:'Обновить',exact:true}).count(),0);
 newBuild=false;await upContext.close();console.log('PASS a new build is found in the background and offered without a silent reload');



 const previousPage=await context.newPage();previousPage.on('pageerror',e=>errors.push(e.message));await previousPage.addInitScript('const OriginalDate=Date;globalThis.Date=class extends OriginalDate{constructor(...args){super(...(args.length?args:[\'2026-10-06T12:00:00Z\']));}static now(){return new OriginalDate(\'2026-10-06T12:00:00Z\').getTime();}};');await previousPage.goto(url+'stats.html?p=p1&period=previous-month');await previousPage.waitForSelector('#profileCard canvas');assert.equal(await previousPage.locator('[data-p="previous-month"]').evaluate(el=>el.classList.contains('on')),true);const previous=await previousPage.evaluate(()=>({dates:selectedGames().map(g=>g.date),filters:queryFilters}));assert.deepEqual(previous.dates,['28.09.2026']);assert.ok(previous.filters.some(x=>x[0]==='dateKey'&&x[1]==='>='&&x[2]==='2026-09-01'));assert.ok(previous.filters.some(x=>x[0]==='dateKey'&&x[1]==='<'&&x[2]==='2026-10-01'));await previousPage.locator('[data-p="month"]').click();assert.equal(new URL(previousPage.url()).searchParams.get('period'),'month');await previousPage.locator('[data-p="previous-month"]').click();assert.equal(new URL(previousPage.url()).searchParams.get('period'),'previous-month');await previousPage.close();console.log('PASS previous-month public profile excludes current month and uses bounded server query');
 const profileNav=await context.newPage();profileNav.on('pageerror',e=>errors.push(e.message));await profileNav.goto(url+'index.html?p=p1');await profileNav.waitForSelector('#apProfile:not(.hidden)');await Promise.all([profileNav.waitForURL(u=>u.pathname.endsWith('/stats.html')&&u.searchParams.get('p')==='p1'),profileNav.locator('#btnViewPlayers').click()]);await profileNav.waitForSelector('#profileCard canvas');assert.equal(new URL(profileNav.url()).searchParams.get('preview'),null);assert.equal(new URL(profileNav.url()).searchParams.get('profilePreview'),'1');assert.equal(await profileNav.locator('#gameCard').count(),0);assert.equal(await profileNav.locator('#profileExchanges').count(),1);console.log('PASS admin button opens selected profile in same tab without game preview or popup');await profileNav.goto(url+'index.html?p=p1');await profileNav.waitForSelector('#apProfile:not(.hidden)');await profileNav.evaluate(()=>{archive.games.forEach(g=>{g.sync='synced';g.docId=g.uid;});$('profKind').value='open';});await Promise.all([profileNav.waitForURL(u=>u.pathname.endsWith('/stats.html')&&u.searchParams.get('p')==='p1'),profileNav.locator('#btnViewPlayers').click()]);await profileNav.waitForSelector('#profileCard canvas');assert.equal(new URL(profileNav.url()).searchParams.get('profilePreview'),null);console.log('PASS published profile button opens public player URL');await profileNav.close();
 const slow=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});await slow.addInitScript('(function(){'+fake+'const original=firebase.firestore;globalThis.releasePhotos=null;const gate=new Promise(r=>releasePhotos=r);const db=original();const collect=db.collection.bind(db);db.collection=name=>{const q=collect(name);if(name===\'photos\'||name===\'players\'){const doc=q.doc;q.doc=id=>{const d=doc(id),get=d.get;d.get=async()=>{await gate;return get();};return d;};}return q;};})();');
 await slow.route('**/*',r=>{const u=r.request().url();if(u.startsWith(url))return r.continue();return r.fulfill({contentType:u.includes('fonts.googleapis.com')?'text/css':'text/javascript',body:''});});
 const slowPage=await slow.newPage();slowPage.on('pageerror',e=>errors.push(e.message));await slowPage.goto(url+'stats.html?g=game-one');await slowPage.waitForSelector('#gameCard canvas',{timeout:2500});assert.equal(await slowPage.locator('.player-row').count(),2);assert.equal(await slowPage.locator('.ava img').count(),0);await slowPage.locator('.player-row').first().click();await slowPage.waitForSelector('#oneCard canvas');await slowPage.evaluate(()=>releasePhotos());await slowPage.waitForSelector('#oneCard canvas');await slowPage.waitForFunction(()=>!!photoOf(single.players[0]));assert.equal(await slowPage.locator('#gameCard').count(),0);console.log('PASS cold game renders before slow photos and keeps selected player during background refresh');await slow.close();
 const localEditor=await context.newPage();let releaseEditorSDK;const editorGate=new Promise(r=>releaseEditorSDK=r);await localEditor.route('**/firebasejs/**',async r=>{await editorGate;await r.fulfill({contentType:'text/javascript',body:'(function(){if(globalThis.firebase)return;'+fake+'})();'});});await localEditor.goto(url,{waitUntil:'domcontentloaded'});await localEditor.waitForFunction(()=>document.querySelector('#verHome')?.textContent.includes(APP_VERSION),{timeout:2500});assert.equal(await localEditor.evaluate(()=>typeof firebase),'undefined');console.log('PASS local editor opens while Firebase SDK is still waiting');releaseEditorSDK();await localEditor.waitForFunction(()=>typeof firebase!=='undefined');await localEditor.close();
 const cached=await context.newPage();cached.on('pageerror',e=>errors.push(e.message));let releaseSDK;const sdkGate=new Promise(r=>releaseSDK=r);await cached.route('**/firebasejs/**',async r=>{await sdkGate;await r.fulfill({contentType:'text/javascript',body:'(function(){if(globalThis.firebase)return;'+fake+'})();'});});await cached.goto(url+'stats.html?g=game-one',{waitUntil:'domcontentloaded'});await cached.waitForSelector('#gameCard canvas',{timeout:2500});assert.equal(await cached.evaluate(()=>typeof firebase),'undefined');console.log('PASS cached game renders while Firebase SDK is still waiting');releaseSDK();await cached.waitForFunction(()=>typeof firebase!=='undefined');await cached.close();

 redirectHtml=true;const redirects=await browser.newContext({serviceWorkers:'allow'});await redirects.addInitScript('(function(){'+fake+'})();');await redirects.route('**/*',r=>{const u=r.request().url();if(u.endsWith('/sw.js'))return r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(root,'sw.js'),'utf8').replace(/const EXTERNAL = \[\s\S]*?\];/,'const EXTERNAL = [];')});if(u.startsWith(url))return r.continue();return r.fulfill({contentType:u.includes('fonts.googleapis.com')?'text/css':'text/javascript',body:''});});const redirectPage=await redirects.newPage();await redirectPage.goto(url);await redirectPage.evaluate(()=>navigator.serviceWorker.ready);await redirectPage.waitForFunction(()=>!!navigator.serviceWorker.controller);await redirectPage.goto(url+'stats.html?g=game-one');await redirectPage.waitForSelector('#gameCard canvas');await redirectPage.goto(url+'stats?g=game-one');await redirectPage.waitForSelector('#gameCard canvas');await redirectPage.locator('.player-row').first().click();await redirectPage.waitForSelector('#oneCard canvas');const lifetime=redirectPage.getByRole('link',{name:'Карточка за всё время →',exact:true});assert.equal(new URL(await lifetime.getAttribute('href')).pathname,'/stats');await lifetime.click();await redirectPage.waitForSelector('#profileCard canvas');assert.equal(new URL(redirectPage.url()).searchParams.get('g'),null);assert.equal(new URL(redirectPage.url()).searchParams.get('p'),'p1');await redirectPage.locator('#back').click();await redirectPage.waitForSelector('.player-row');assert.equal(await redirectPage.locator('#profileCard').count(),0);console.log('PASS game player card opens lifetime profile and overall standings on clean URL');await redirects.setOffline(true);await redirectPage.goto(url+'stats.html?g=game-one');await redirectPage.waitForSelector('#gameCard canvas');await redirects.close();redirectHtml=false;console.log('PASS redirected HTML navigation works with service worker online and offline');

 const monthEditor=await context.newPage();monthEditor.on('pageerror',e=>errors.push(e.message));await monthEditor.addInitScript('const OldDate=Date;globalThis.Date=class extends OldDate{constructor(...args){super(...(args.length?args:["2026-10-08T12:00:00Z"]));}static now(){return new OldDate("2026-10-08T12:00:00Z").getTime();}};');await monthEditor.goto(url);await monthEditor.waitForFunction(()=>document.querySelector('#verHome')?.textContent.includes(APP_VERSION));
 const monthState=await monthEditor.evaluate(async()=>{fbUser=null;archive.games=Array.from({length:5},(_,i)=>({...JSON.parse(JSON.stringify(fixture)),uid:'sep-'+i,gid:'sep-'+i,date:['05','12','19','26','27'][i]+'.09.2026',players:Array.from({length:30},(_,j)=>({...JSON.parse(JSON.stringify(fixture.players[0])),pid:j===0?'p1':'month-'+j,name:j===0?'Алекс Самокат длинный ник':'Игрок '+j,stats:{...fixture.players[0].stats,rating:String(200-j*5),kills:String(100-j),deaths:String(j+10),shots:String(2000-j*10)},photoKey:null}))}));players={p1:{pid:'p1',name:'Алекс Самокат длинный ник',aliases:[]}};photos={...cloudPhotos};goSec('period');period='previous-month';$('period').value=period;game.topN=25;applyPeriod();await new Promise(r=>photoApply(r));view='summary';render();return {date:game.date,label:periodLabel(),photo:!!cards[0].img,awardCount:sheet.items.length,text:buildTgText()};});assert.equal(monthState.date,'01.09.2026 — 30.09.2026');assert.equal(monthState.label,'Сентябрь 2026');assert.equal(monthState.photo,true,JSON.stringify(monthState));assert.match(monthState.text,/30 человек, проведено 5 игр/);assert.match(monthState.text,/Бонусы действуют во всех играх октября/);assert.match(monthState.text,/30% —/);assert.match(monthState.text,/20% —/);assert.match(monthState.text,/10% —/);assert.match(await monthEditor.locator('#period option[value="previous-month"]').textContent(),/Сентябрь 2026/);
 assert.equal(await monthEditor.locator('#evenAwards').isChecked(),true);assert.equal(await monthEditor.locator('#oneAward').isChecked(),true);const monthlyDistribution=await monthEditor.evaluate(()=>{const result={count:sheet.items.length,unique:new Set(sheet.items.map(a=>a.pid||a.player)).size,eligible:sheet.items.every(a=>!isOut(cards.find(c=>c.pid===a.pid))),deserved:cards.some(c=>c.awards.some(a=>a.deserved))};game.evenAwards=false;recalcAll();result.withoutToggle=sheet.items.length===new Set(sheet.items.map(a=>a.pid||a.player)).size;const full=cards;cards=cards.slice(0,3);recalcAll();result.small={count:sheet.items.length,unique:new Set(sheet.items.map(a=>a.pid||a.player)).size};cards=full;applyPeriod();return result;});assert.equal(monthlyDistribution.count,15);assert.equal(monthlyDistribution.unique,15);assert.equal(monthlyDistribution.eligible,true);assert.equal(monthlyDistribution.deserved,false);assert.equal(monthlyDistribution.withoutToggle,true);assert.deepEqual(monthlyDistribution.small,{count:3,unique:3});console.log('PASS monthly awards: fifteen unique eligible recipients, forced distribution and no duplicates with three players');
 const neutral=await monthEditor.evaluate(()=>{const a=[{name:'Гробовщик',crit:'2-й по убийствам'},{name:'Снайпер',crit:'3-й по точности'},{name:'Рэмбо',crit:'5-й по выстрелам'},{name:'Воин',crit:'Топ-1 по рейтингу'},{name:'Бро, тебе надо тренироваться',crit:'2-й с конца по K/D'}];const monthly=a.map(monthlyAwardCriterion);period='live';const live=monthlyAwardCriterion(a[0]);period='previous-month';return {monthly,live};});assert.deepEqual(neutral.monthly,['Больше всех убийств','Самая высокая точность','Больше всех выстрелов','Самый высокий рейтинг','Самый низкий K/D']);assert.equal(neutral.live,'Больше всех убийств');await monthEditor.locator('#preview').screenshot({path:path.join(root,'tests','month-summary-V1.4.png')});await monthEditor.evaluate(()=>openAwardsEditor());const awardRow=monthEditor.locator('dialog .award-editor-row').first();await awardRow.locator('label').filter({hasText:'Название'}).locator('input').fill('Моя награда');const occupiedIndex=await monthEditor.evaluate(()=>cards.findIndex(c=>sheet.items[1].pid?c.pid===sheet.items[1].pid:c.name===sheet.items[1].player));assert.equal(await awardRow.locator('label').filter({hasText:'Получатель'}).locator('select option[value="'+occupiedIndex+'"]').evaluate(el=>el.disabled),true);const freeRecipient=await monthEditor.evaluate(()=>{const i=cards.findIndex(c=>!sheet.items.some(a=>a.pid?a.pid===c.pid:a.player===c.name));return {index:String(i),name:cards[i].name};});await awardRow.locator('label').filter({hasText:'Получатель'}).locator('select').selectOption(freeRecipient.index);await awardRow.locator('label').filter({hasText:'Бонус (пусто'}).locator('textarea').fill('+25 HP мой бонус');assert.equal(await monthEditor.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth+2),true);await monthEditor.locator('dialog').getByRole('button',{name:'Готово',exact:true}).click();const editedAwards=await monthEditor.evaluate(()=>{applyPeriod();return {name:sheet.items[0].name,player:sheet.items[0].player,text:buildTgText()};});assert.equal(editedAwards.name,'Моя награда');assert.equal(editedAwards.player,freeRecipient.name);assert.ok(editedAwards.text.includes('🏅 Награда: +25 HP мой бонус'));const repaired=await monthEditor.evaluate(()=>{const a=sheet.items.find(a=>plNorm(a.name)==='гробовщик');a.pid=sheet.items[0].pid;a.player=sheet.items[0].player;saveAwardEdits();applyPeriod();return {count:sheet.items.length,unique:new Set(sheet.items.map(a=>a.pid||a.player)).size};});assert.equal(repaired.count,11);assert.equal(repaired.unique,11);await monthEditor.close();console.log('PASS calendar-named month, full dates, monthly photos, template discounts and persistent award editor');
 assert.deepEqual(errors,[],'browser JavaScript errors');console.log('PASS no browser errors');
}finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
