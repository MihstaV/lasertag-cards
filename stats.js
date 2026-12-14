'use strict';
const $=id=>document.getElementById(id),esc=GKCore.html,num=GKCore.num,teams=GKCore.teams;
const one=v=>num(v).toFixed(1).replace('.',','),two=v=>num(v).toFixed(2).replace('.',','),int=v=>String(Math.round(num(v)));
let db=null,games=[],photos={},profiles={},period='month',mainTab='top',single=null,openPlayer=null,cursor=null,more=true,loading=false,renderToken=0,offline=false,legacyMode=false,activeOne=null,localProfileKind=null;
const {BIG}=GKStorage;
const photoFetched=new Set(),canvasPaints=new Map();
/* Фото лежат по записи на фото: одним значением браузер больше ~127 МБ не пишет.
   'ph:' — альбом приложения ведущего (предпросмотр), 'pp:' — фото, уже показанные
   на этой странице. Старые записи одним значением читаем и переносим. */
const photoPut=new Map();
async function photoStore(pre,legacyKey){const [m,old]=await Promise.all([BIG.getPrefix(pre),BIG.get(legacyKey)]);
  if(old&&typeof old==='object'){const add=Object.entries(old).filter(([k,v])=>v&&!m[k]);add.forEach(([k,v])=>m[k]=v);
    if(pre==='pp:'&&await BIG.putPrefix(pre,add,[]))BIG.del(legacyKey);}
  Object.entries(m).forEach(([k,v])=>photoPut.set(k,v));return m;}
function photoKeep(){const puts=[...photoFetched].filter(k=>photos[k]&&photoPut.get(k)!==photos[k]).map(k=>[k,photos[k]]);
  if(!puts.length)return Promise.resolve(true);puts.forEach(([k,v])=>photoPut.set(k,v));return BIG.putPrefix('pp:',puts,[]);}
/* Подписи месяцев — по сегодняшней дате. Страница может висеть открытой с прошлого
   месяца: при возврате на неё обновляем подписи и, если месяц сменился, игры. */
let periodMonthSeen=GKCore.periodDates('month');
function periodLabels(){
  for(const value of ['month','previous-month']){const tab=document.querySelector('[data-p="'+value+'"]');if(tab)tab.textContent=GKCore.periodName(value);}
  const now=GKCore.periodDates('month');if(now===periodMonthSeen)return;periodMonthSeen=now;
  if(period!=='all'){playerLoaded.clear();if(db)loadPage(true);else render();}
}
periodLabels();
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')periodLabels();});
document.fonts?.addEventListener('loadingdone',()=>{for(const [canvas,paint] of canvasPaints){if(canvas.isConnected)paint();else canvasPaints.delete(canvas);}});
const key=p=>GKCore.key(p),nameOf=p=>profiles[p.pid]?.name||p.name;
/* игрок попросил не показывать его в чужих личных счетах (настройка его профиля) */
GKCore.isNoFoes=pid=>!!(profiles[pid]&&profiles[pid].noFoes);
const plural=n=>n%10===1&&n%100!==11?'игра':n%10>=2&&n%10<=4&&(n%100<10||n%100>=20)?'игры':'игр';
function cutoff(){return GKCore.calendarRange(period)[0];}
function selectedGames(list=games){const [from,to]=GKCore.calendarRange(period);return list.filter(g=>{const d=GKCore.date(g.date);return !g._deleted&&(localProfileKind?(localProfileKind==='any'||(g.kind||'open')===localProfileKind):(g.kind||'open')==='open')&&(!from||d&&d>=from&&d<to);});}
function sortedGames(list){return list.slice().sort((a,b)=>(GKCore.date(a.date)||0)-(GKCore.date(b.date)||0));}
function table(list=games){
  const by=new Map();const selected=sortedGames(selectedGames(list));
  selected.forEach(g=>g.players.filter(p=>!p.exclude).forEach(p=>{const k=key(p),s=p.stats||{};let a=by.get(k);if(!a){a={key:k,pid:p.pid,name:nameOf(p),team:p.team,games:0,rating:0,shots:0,hits:0,kills:0,deaths:0,dmg:0,taken:0,best:0,bestDate:'',dps:0,medals:{},list:[]};by.set(k,a);}
    a.name=nameOf(p);a.team=p.team;a.games++;a.rating+=num(s.rating);a.shots+=num(s.shots);a.hits+=num(s.acc)/100*num(s.shots);for(const n of ['kills','deaths','dmg','taken'])a[n]+=num(s[n]);if(num(s.rating)>a.best){a.best=num(s.rating);a.bestDate=g.date;}a.dps=Math.max(a.dps,num(p.dps));
    GKCore.earnedFor(g,p).forEach(w=>GKCore.tallyMedal(a.medals,w));a.list.push({g,p});
  }));
  const rows=[...by.values()].map(a=>{const source=photos[a.pid]?.src?null:a.list.slice().reverse().find(({p})=>photoOf(p)?.src)?.p;return {...a,photoKey:source?.photoKey,acc:a.shots?a.hits/a.shots*100:0,kd:GKCore.kd(a),avg:a.rating/a.games};}).sort((a,b)=>b.rating-a.rating);return {rows,count:selected.length};
}
function photoOf(p){if(single?.kind==='private')return p.photoKey&&p.photoKey!==p.pid&&p.photoKey!==GKCore.norm(p.name)?photos[p.photoKey]||null:null;if(p.photoKey&&p.photoKey!==p.pid&&p.photoKey!==GKCore.norm(p.name))return photos[p.photoKey]||null;return photos[p.pid]||photos[p.photoKey]||photos[GKCore.norm(p.name)]||null;}
function avatar(p,size=44){const ph=photoOf(p);const style=`width:${size}px;height:${size}px;flex:0 0 ${size}px`;
  /* кружку хватает миниатюры: полный снимок весит до 800 КБ */
  const src=ph&&/^data:image\/(jpeg|png|webp);base64,/.test(ph.thumb||'')?ph.thumb:ph?.src;
  return src&&/^data:image\/(jpeg|png|webp);base64,/.test(src)?`<span class="ava" style="${style}"><img alt="${esc(nameOf(p))}" loading="lazy" src="${esc(src)}" style="transform:translate(${num(ph.ox)/1080*100}%,${num(ph.oy)/1920*100}%) scale(${Math.max(.3,num(ph.zoom)||1)})"></span>`:`<span class="ava no-photo" style="${style}" title="${esc(nameOf(p))}">${GKCore.silhouette.svg((teams[p.team]?.color||'#8b95a5')+'55',(teams[p.team]?.color||'#8b95a5')+'99','#1a1f28')}</span>`;}
/* Рядом со строкой игрока — «+»: добавить в сравнение (до трёх). Если список
   отсортирован не по рейтингу, справа вместо рейтинга — то, по чему сортируем. */
function rowPlayer(p,index,scope,ratingColor,extra){const color=ratingColor||teams[p.team]?.color||'#e9edf3',k=p.key||key(p),on=cmp.includes(k);return `<div class="prow"><button class="row player-row" data-key="${esc(scope==='single'?String(index):p.key)}"><span class="pos">${scope==='single'?(p.exclude?'—':p.place):index+1}</span>${avatar(p)}<span class="nm">${esc(nameOf(p))}<span class="sub">${scope==='single'?(p.exclude?'вне зачёта · ':'')+int(p.stats?.kills)+' убийств · '+int(p.stats?.deaths)+' смертей':p.games+' '+plural(p.games)+' · K/D '+two(p.kd)}</span></span>${extra?`<span class="val">${esc(extra.v)}<small>${esc(extra.l)}</small></span>`:`<span class="val" style="color:${color}">${one(scope==='single'?p.stats?.rating:p.rating)}<small>рейтинг</small></span>`}</button><button class="cmp-add${on?' on':''}" data-cmp="${esc(k)}" title="${on?'Убрать из сравнения':'Добавить в сравнение'}">${cmpAddInner(on)}</button></div>`;}
/* «+» сам по себе непонятен — под ним подпись */
function cmpAddInner(on){return on?'<b>✓</b><small>в сравнении</small>':'<b>+</b><small>сравнить</small>';}
function bindRows(scope){document.querySelectorAll('.player-row').forEach(el=>el.onclick=()=>{if(scope==='single')showOne(+el.dataset.key);else {openPlayer=el.dataset.key;render();}});document.querySelectorAll('.cmp-add').forEach(el=>el.onclick=()=>toggleCmp(el.dataset.cmp));}
function note(){return offline?'Нет связи — показаны данные, сохранённые на этом устройстве.':more?'Показана загруженная часть архива. Загрузите ещё для полного зачёта.':'Архив загружен полностью.';}
function moreButton(){return more?'<button class="morebtn" id="loadMore">Загрузить ещё игры</button>':'';}
function bindMore(){if($('loadMore'))$('loadMore').onclick=()=>loadPage();}
/* Сортировка списков: нажатие на выбранный признак ещё раз меняет направление. */
const TOP_SORT=[['rating','Сумма рейтинга'],['avg','Средний рейтинг'],['games','Игр'],['kd','K/D'],['kills','Убийства'],['acc','Точность']];
const GAME_SORT=[['place','Место'],['kills','Убийства'],['deaths','Смерти'],['kd','K/D'],['acc','Точность'],['dmg','Урон']];
const topSort={k:'rating',desc:true},gameSort={k:'place',desc:false};
function sortBar(opts,st,id){return `<div class="sortbar" id="${id}"><span>Сортировка</span>${opts.map(([k,l])=>`<button class="chip${st.k===k?' on':''}" data-sort="${k}">${l}${st.k===k?(st.desc?' ▾':' ▴'):''}</button>`).join('')}</div>`;}
function bindSort(id,st,firstDesc){const bar=$(id);if(!bar)return;bar.querySelectorAll('[data-sort]').forEach(b=>b.onclick=()=>{const k=b.dataset.sort;if(st.k===k)st.desc=!st.desc;else{st.k=k;st.desc=firstDesc(k);}render();});}
function renderTop(){const {rows,count}=table();$('info').textContent=`${count} игр · ${rows.length} игроков. ${note()}`;
  const v=r=>r[topSort.k],list=rows.slice().sort((a,b)=>(topSort.desc?v(b)-v(a):v(a)-v(b))||b.rating-a.rating);
  const extra=r=>({avg:{v:one(r.avg),l:'в среднем'},games:{v:r.games,l:plural(r.games)},kd:{v:two(r.kd),l:'K/D'},kills:{v:int(r.kills),l:'убийств'},acc:{v:two(r.acc)+'%',l:'точность'}})[topSort.k]||null;
  $('view').innerHTML=(rows.length?'<div class="who">«Сравнить» у игрока — добавить его в сравнение, до трёх человек.</div>'+sortBar(TOP_SORT,topSort,'topSort'):'')+(list.map((p,i)=>rowPlayer(p,i,'top',GKCore.ratingColor(p.rating,rows.at(-1)?.rating,rows[0]?.rating),extra(p))).join('')||'<div class="empty">За этот период игр пока нет.</div>');$('view').insertAdjacentHTML('beforeend',moreButton());bindRows('top');bindSort('topSort',topSort,()=>true);bindMore();}
function cardData(p,g){const ph=photoOf(p);return {...p,name:nameOf(p),stats:{...p.stats,kd:p.manual?.kd?p.stats.kd:two(GKCore.kd(p.stats||{}))},date:g?.date||'',showLogo:p.showLogo!==false,showFooter:p.showFooter!==false,showAwards:p.showAwards!==false,showFoes:p.showFoes!==false,showNote:p.gamesCount?false:!!p.showNote,bg:p.bg||'blur',zoom:p.photoKey&&p.photoKey!==p.pid?(p.zoom??ph?.zoom??1):(ph?.zoom??p.zoom??1),ox:p.photoKey&&p.photoKey!==p.pid?(p.ox??ph?.ox??0):(ph?.ox??p.ox??0),oy:p.photoKey&&p.photoKey!==p.pid?(p.oy??ph?.oy??0):(ph?.oy??p.oy??0),awards:(p.awards||[]).map(a=>({...a,icon:a.icon||GKCore.medalIcons[GKCore.norm(a.name)]||'medal',note:a.note||[a.crit,a.val].filter(Boolean).join(' — ')}))};}
async function canvasCard(host,type,g,p){
  const token=renderToken;await GKRenderer.ready(type==='card'?(p.awards||[]).map(a=>a.life?GKRenderer.awardIcon(a):a.icon||GKCore.medalIcons[GKCore.norm(a.name)]||'medal'):type==='sheet'?GKCore.sheetAwards(g).map(a=>a.icon):[]);const rows=(g.players||[]).map(x=>cardData(x,g));const card=p?cardData(p,g):null;if(card)card.img=await GKRenderer.imageOf(photoOf(p)?.src);if(token!==renderToken||!host?.isConnected)return;
  const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1920;canvas.className='result-canvas';canvas.setAttribute('aria-label',type==='card'?`Карточка ${p.name}`:type==='summary'?'Результаты игры':'Распределённые награды');
  const paint=()=>GKRenderer.draw(canvas.getContext('2d'),type,{cards:rows,game:g,sheet:{title:g.sheet?.title||'Награды и отличия',sub:g.sheet?.sub||'Распределённые награды игры',items:GKCore.sheetAwards(g)},publicView:true},card);paint();canvasPaints.set(canvas,paint);
  host.append(canvas);const b=document.createElement('button');b.className='morebtn';b.textContent='Скачать карточку PNG';b.onclick=()=>canvas.toBlob(blob=>{if(!blob)return;const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=(p?.name||type)+'_'+(g.date||'профиль')+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4000);});host.append(b);
}
function medalList(medals){return Object.entries(medals).sort((a,b)=>b[1]-a[1]).map(([n,c])=>`<span class="badge">${esc(n)} ${c>1?`<small>×${c}</small>`:""}</span>`).join('')||'<p class="who">Пока нет заслуженных или ручных наград.</p>';}
/* ---------- достижения за всё время ----------
   Считаются по всем загруженным играм игрока, а не по выбранному периоду:
   это путь игрока целиком. Правила — GKCore.life, те же, что у ведущего. */
const TIER_ORDER=['legendary','epic','rare','common'];
function lifeRows(k){
  const kindOk=g=>localProfileKind?(localProfileKind==='any'||(g.kind||'open')===localProfileKind):(g.kind||'open')==='open';
  const seen=new Set();
  /* награды за всё время — по всем известным играм, вместе с догруженной историей игроков */
  return games.concat(...extraGames.values()).filter(g=>!g._deleted&&kindOk(g)&&!seen.has(g.uid||g.docId)&&seen.add(g.uid||g.docId))
    .flatMap(g=>(g.players||[]).filter(x=>key(x)===k).slice(0,1).map(p=>({g,p})));
}
function lifeHtml(k){
  const rows=lifeRows(k);if(!rows.length)return '';
  const L=GKCore.life,pr=L.profile(rows,k),st=pr.stats,pct=(a,b)=>b?Math.round(a/b*100)+'%':'—';
  const item=a=>{
    const bar=!a.got&&a.goal&&a.cur!==null?`<i class="life-bar"><i style="width:${Math.round(a.cur/a.goal*100)}%"></i></i><small>${a.cur} из ${a.goal}</small>`:'';
    const when=a.got?`<small>${a.got.val?esc(a.got.val)+' · ':''}получена ${esc(a.got.date)}</small>`:'';
    return `<div class="life-item t-${a.tier}${a.got?' got':''}"><img src="${esc(ART[a.icon]||'')}" alt=""><div><b>${esc(a.name)}</b><span>${esc(a.crit)}</span>${when}${bar}</div><em>${L.TIERS[a.tier]}</em></div>`;};
  const byTier=(a,b)=>TIER_ORDER.indexOf(a.tier)-TIER_ORDER.indexOf(b.tier);
  const got=pr.list.filter(a=>a.got).sort(byTier),wait=pr.list.filter(a=>!a.got).sort((a,b)=>(b.goal&&b.cur!==null?b.cur/b.goal:0)-(a.goal&&a.cur!==null?a.cur/a.goal:0)||byTier(a,b));
  const facts=[
    st.rw+st.rl?`<div class="cell"><b>${pct(st.rw,st.rw+st.rl)}</b><span>раундов выиграно · ${st.rw}–${st.rl}</span></div>`:'',
    st.gw+st.gl?`<div class="cell"><b>${pct(st.gw,st.gw+st.gl)}</b><span>игр выиграно · ${st.gw}–${st.gl}</span></div>`:'',
    st.pal&&st.pal.same?`<div class="cell"><b>${esc(st.pal.name)}</b><span>чаще всего вместе · ${st.pal.same} из ${st.pal.n}</span></div>`:'',
    st.foe&&st.foe.n-st.foe.same?`<div class="cell"><b>${esc(st.foe.name)}</b><span>чаще всего против · ${st.foe.n-st.foe.same} из ${st.foe.n}</span></div>`:''].join('');
  return `<section class="card"><h2>Достижения</h2><div class="who">За всё время: ${rows.length} ${plural(rows.length)}. Винрейт — по счёту, который вписывает ведущий: за игрока считается команда, где он был в этом раунде.</div>`+
    (facts?`<div class="grid">${facts}</div>`:'')+
    (got.length?`<h3 class="life-h">Получены · ${got.length}</h3>${got.map(item).join('')}`:'')+
    (wait.length?`<details class="life-more"${got.length?'':' open'}><summary>Впереди · ${wait.length}${pr.secret?' и ещё '+pr.secret+' секретная':''}</summary>${wait.map(item).join('')}</details>`:'')+'</section>';
}
function renderPlayer(){
  const main=table(),seen=main.rows.find(p=>p.key===openPlayer);
  /* догруженная история игрока идёт только в его профиль; место — по общему топу */
  const extra=(extraGames.get(seen?.pid||openPlayer)||[]).filter(g=>!games.some(x=>x.uid===g.uid));
  const {rows}=extra.length?table(games.concat(extra)):main;const me=rows.find(p=>p.key===openPlayer);if(!me){const requested=openPlayer;$('view').innerHTML='<button class="back" id="back">← ко всем игрокам</button><p class="who">Профиль пока отсутствует в загруженных играх.</p>'+moreButton();$('back').onclick=()=>{openPlayer=null;render();};bindMore();ensurePlayerHistory(requested);return;}
  $('info').textContent=localProfileKind?'Локальный предпросмотр профиля из архива ведущего.':note();const rank=(main.rows.findIndex(p=>p.key===openPlayer)+1)||rows.indexOf(me)+1;
  const p={...me,name:me.name,place:rank,gamesCount:me.games,stats:{rating:one(me.rating),acc:two(me.acc),shots:int(me.shots),kills:int(me.kills),deaths:int(me.deaths),kd:two(me.kd),dmg:int(me.dmg),taken:int(me.taken)},awards:[...GKCore.life.profile(lifeRows(me.key),me.key).list.filter(a=>a.got).sort((a,b)=>TIER_ORDER.indexOf(a.tier)-TIER_ORDER.indexOf(b.tier)).slice(0,3).map(a=>({name:a.name,icon:a.icon,crit:a.crit,earned:true})),...Object.entries(me.medals).map(([name,n])=>({name,icon:GKCore.medalIcons[GKCore.norm(name)]||'medal',count:n,earned:true}))],exchanges:GKCore.exchangeHistory(me.list.map(x=>x.g),me.key,profiles),showFoes:true};
  $('view').innerHTML=`<button class="back" id="back">← ко всем игрокам</button><div class="canvas-host" id="profileCard"></div>${cmpButton(me.key)}<section class="card"><h2>Награды</h2><div class="who">За ${period==='all'?'все игры':'выбранный период'} · заслуженные и выданные вручную награды</div>${medalList(me.medals)}</section>${lifeHtml(me.key)}<section class="card" id="profileExchanges">${GKCore.exchangeHtml(p.exchanges)}</section><section class="card"><h2>Рейтинг по играм</h2><canvas id="progress" width="700" height="220"></canvas></section><section class="card"><h2>Игры</h2>${me.list.slice().reverse().map(({g,p})=>`<a class="row" href="${gameUrl(g)}"><span class="nm">${esc(g.date)}<span class="sub">${esc(g.place||'')} · ${esc(p.place)} место${p.id!==undefined&&p.id!==''?' · ID '+esc(p.id):''}${p.weapon?' · '+esc(p.weapon):''}</span></span><span class="val" style="color:${teams[p.team]?.color||'#fff'}">${one(p.stats.rating)}</span></a>`).join('')}</section>${moreButton()}`;
  $('back').onclick=()=>{openPlayer=null;render();};bindCmpButton();bindMore();canvasCard($('profileCard'),'card',{players:[p],teams:[me.team||'green'],date:'',kind:'open'},p);drawProgress(me.list);ensurePlayerHistory(me.pid);
}
const historyRequests=new Map();
function historyFor(pid){
  if(!historyRequests.has(pid))historyRequests.set(pid,db.collection('games').where('playerIds','array-contains',pid).get().then(snap=>{const list=[];snap.forEach(d=>list.push({...d.data(),docId:d.id}));return list;}).catch(e=>{historyRequests.delete(pid);throw e;}));
  return historyRequests.get(pid);
}
const playerLoaded=new Set(),extraGames=new Map();
/* История игрока не смешивается с общим списком: иначе топ и архив менялись бы
   от того, чей профиль открыли. */
async function ensurePlayerHistory(pid){if(!pid||playerLoaded.has(pid)||offline||!db)return;playerLoaded.add(pid);try{const list=(await historyFor(pid)).filter(g=>{if(g._deleted)return false;try{GKCore.validateGame(g);return true;}catch(e){return false;}});extraGames.set(pid,list);if(list.some(g=>!games.some(x=>x.uid===g.uid))){render();refreshMedia(list.flatMap(g=>g.players||[]));}}catch(e){$('info').textContent+=' История игрока пока загружена частично.';}}
function drawProgress(list){const ctx=$('progress').getContext('2d'),points=sortedGames(list.map(x=>({...x.g,player:x.p}))),max=Math.max(1,...points.map(g=>num(g.player.stats.rating)));ctx.clearRect(0,0,700,220);ctx.strokeStyle='#3dff57';ctx.lineWidth=3;ctx.beginPath();points.forEach((g,i)=>{const x=25+i*650/Math.max(1,points.length-1),y=180-num(g.player.stats.rating)/max*145;i?ctx.lineTo(x,y):ctx.moveTo(x,y);});ctx.stroke();ctx.fillStyle='#3dff57';points.forEach((g,i)=>{ctx.beginPath();ctx.arc(25+i*650/Math.max(1,points.length-1),180-num(g.player.stats.rating)/max*145,4,0,Math.PI*2);ctx.fill();});ctx.fillStyle='#99a3b2';ctx.font='14px Arial';if(points.length){ctx.fillText(points[0].date,25,212);ctx.textAlign='right';ctx.fillText(points.at(-1).date,675,212);}}
function statsUrl(params={}){const u=new URL(location.href);u.search='';u.hash='';Object.entries(params).forEach(([k,v])=>u.searchParams.set(k,v));return esc(u.href);}
function gameUrl(g){return statsUrl({g:g.docId||g.uid,t:g.kind==='private'?'private':'games'});}
function scoreHtml(g,scores){return (g.teams||[]).map(t=>`<span style="color:${teams[t]?.color||'#fff'}">${esc(scores?.[t]??'0')}</span>`).join(' <span class="who">—</span> ');}
function renderGame(){
  const g=single;$('info').textContent=offline?'Показана сохранённая игра без связи с сервером.':'';const rows=(g.players||[]).slice().sort((a,b)=>(!!a.exclude-!!b.exclude)||(a.place||99)-(b.place||99));
  const sv=(p,k)=>k==='place'?num(p.place)||99:k==='kd'?statsOf(p).kd:num(p.stats?.[k]);
  /* вне общих результатов (босс, ушедший после раунда) — всегда в конце: карточка и размены есть, места нет */
  const shown=rows.slice().sort((a,b)=>(!!a.exclude-!!b.exclude)||(gameSort.desc?sv(b,gameSort.k)-sv(a,gameSort.k):sv(a,gameSort.k)-sv(b,gameSort.k)));
  const outN=rows.filter(p=>p.exclude).length;
  const extra=p=>({kills:{v:int(p.stats?.kills),l:'убийств'},deaths:{v:int(p.stats?.deaths),l:'смертей'},kd:{v:two(statsOf(p).kd),l:'K/D'},acc:{v:(p.stats?.acc??0)+'%',l:'точность'},dmg:{v:int(p.stats?.dmg),l:'урон'}})[gameSort.k]||null;
  $('view').innerHTML=`${g.kind==='private'?'':`<a class="back" href="${statsUrl()}">← к общему зачёту</a>`}<h2>Игра ${esc(g.date)}</h2><div class="who">${esc(g.place||'')} · ${rows.length-outN} игроков${outN?' · вне зачёта: '+outN:''}</div><div class="canvas-host" id="gameCard"></div><h2>Лист наград</h2><div class="canvas-host" id="awardsCard"></div><section class="card"><h2>Игроки</h2><div class="who">«Сравнить» у игрока — добавить его в сравнение, до трёх человек.</div>${sortBar(GAME_SORT,gameSort,'gameSort')}${shown.map(p=>rowPlayer(p,rows.indexOf(p),'single',null,extra(p))).join('')}</section>${factsSection(g)}${roundsSection(g)}`;
  bindRows('single');bindSort('gameSort',gameSort,k=>k!=='place');canvasCard($('gameCard'),'summary',g);canvasCard($('awardsCard'),'sheet',g);bindRounds(g);bindFacts(g);
}
/* Раунды лежат в игре, а личные счёты раунда — отдельным документом:
   он весит больше всей игры, поэтому грузится только по нажатию. */
/* Интересные факты: где команда много убивала, но проиграла раунд, самая
   длинная и самая результативная жизнь и т. п. Разбор грузится по нажатию —
   страница игры остаётся лёгкой. */
/* Фактов в большой игре набирается десяток — показываем четыре. Выбор у каждой
   игры свой и постоянный: обновление страницы его не меняет. Опубликованная игра
   несёт их в себе (поле facts) — тогда показываем сразу, без разбора. Игры,
   выложенные раньше, и предпросмотр ведущего считают их из разбора. */
const FACTS_SHOWN=4;
function factsSection(g){
  if(!(g.roundStats||[]).length)return '';
  return '<section class="card"><h2>Интересные факты</h2><div class="who">Что видно по событиям и счёту раундов.</div>'+
    '<button class="morebtn" id="showFacts">Показать ▾</button><div id="factsBody" class="hidden"></div></section>';
}
function bindFacts(g){
  const btn=$('showFacts');if(!btn)return;
  btn.onclick=async()=>{
    const box=$('factsBody');
    if(!box.classList.contains('hidden')){box.classList.add('hidden');btn.textContent='Показать ▾';return;}
    const q=new URLSearchParams(location.search),preview=q.has('local')||q.has('preview')||q.has('profilePreview');
    let list;
    if(Array.isArray(g.facts)&&!preview)list=g.facts.map(esc);
    else{
      btn.textContent='Загружаю…';
      const doc=await roundDoc(g);if(!box.isConnected)return;
      list=GKAnalysis.shownFacts(doc.analysis,g,FACTS_SHOWN);
    }
    box.innerHTML=list.length?'<ul class="an-list an-facts">'+list.map(x=>'<li>'+x+'</li>').join('')+'</ul>':'<p class="who">Ничего необычного не нашлось.</p>';
    box.classList.remove('hidden');btn.textContent='Скрыть ▴';
  };
}
function roundsSection(g){
  if(!(g.roundStats||[]).length)return '';
  return '<section class="card"><h2>Раунды</h2><div class="who">Подробности по каждому раунду: '+
    'кто начал, лучшие серии, личные счёты. В итоги игры это не входит.</div>'+
    '<button class="morebtn" id="showRounds">Показать раунды ▾</button>'+
    '<div id="roundsBody" class="hidden"></div></section>';
}
/* В том же документе лежит разбор игры: время в бою, смерти, соперники.
   В предпросмотре ведущего разбор берём с его устройства — он свежее сервера. */
const roundDocCache=new Map();
function roundDoc(g){
  const id=g.docId||g.uid;if(!id)return Promise.resolve({rounds:[],analysis:null});
  if(!roundDocCache.has(id))roundDocCache.set(id,(async()=>{
    const q=new URLSearchParams(location.search),local=(q.has('local')||q.has('preview')||q.has('profilePreview'))&&g.uid?await BIG.get('gk_an_'+g.uid):null;
    const key='gk_rounds_'+id;let doc=await BIG.get(key);
    doc=Array.isArray(doc)?{rounds:doc,analysis:null}:doc||{rounds:[],analysis:null};
    try{ if(db){const d=await db.collection('rounds').doc(id).get();if(d.exists){const x=d.data();let an=null;try{an=x.analysisJson?JSON.parse(x.analysisJson):null;}catch(e){}doc={rounds:x.rounds||[],analysis:an};await BIG.set(key,doc);}} }catch(e){}
    if(local)doc={...doc,analysis:local};
    return doc;
  })());
  return roundDocCache.get(id);
}
function bindRounds(g){
  const btn=$('showRounds');if(!btn)return;
  btn.onclick=async()=>{
    const box=$('roundsBody');
    if(!box.classList.contains('hidden')){box.classList.add('hidden');btn.textContent='Показать раунды ▾';return;}
    btn.textContent='Загружаю…';
    const doc=await roundDoc(g);
    if(!box.isConnected)return;
    box.innerHTML=GKCore.roundReportHtml(g,doc.rounds,false,doc.analysis);
    box.classList.remove('hidden');btn.textContent='Скрыть раунды ▴';
  };
}
function showOne(index){
  renderToken++;const rows=single.players.slice().sort((a,b)=>(a.place||99)-(b.place||99));const p=rows[index];if(!p)return;activeOne=key(p);
  $('view').innerHTML=`<button class="back" id="back">← к результатам игры</button><div class="canvas-host" id="oneCard"></div>${single.kind==='private'?'':`<a class="morebtn" href="${statsUrl({p:p.pid||key(p),period:'all',...(new URLSearchParams(location.search).has('preview')||new URLSearchParams(location.search).has('local')?{profilePreview:'1'}:{})})}">Карточка за всё время →</a>`}${cmpButton(key(p))}<section class="card" id="cmpAll"></section>`;
  const an=document.createElement('section');an.className='card an-box';an.innerHTML='<h2>Разбор игры</h2><p class="who">Загрузка…</p>';
  /* разбор — сразу под карточкой: ради него игрок сюда и приходит */
  const firstCard=$('view').querySelector('.card');if(firstCard)$('view').insertBefore(an,firstCard);else $('view').append(an);
  const token=renderToken;roundDoc(single).then(doc=>{if(token!==renderToken||!an.isConnected)return;
    /* у старых игр разбора нет — не показываем пустой блок у каждого игрока */
    if(!doc.analysis){an.remove();return;}GKAnalysis.mount(an,doc.analysis,single,p.name);});
  /* сравнение: сразу — то, что есть в самой игре; свои игры игрока догружаются */
  const cmpHost=$('cmpAll'),cmpState={rows:null,note:''};
  drawCmp(cmpHost,p,cmpState);
  ownHistory(p,single).then(r=>{if(token!==renderToken)return;Object.assign(cmpState,r);drawCmp(cmpHost,p,cmpState);}).catch(()=>{cmpState.rows=[];drawCmp(cmpHost,p,cmpState);});
  $('back').onclick=()=>{activeOne=null;render();};canvasCard($('oneCard'),'card',single,p);bindCmpButton();$('view').querySelectorAll('[data-open]').forEach(b=>{const label=b.textContent;b.onclick=()=>{const closed=$(b.dataset.open).classList.toggle('hidden');b.textContent=closed?label:'Свернуть ▴';};});
}
function renderGames(){
  $('info').textContent=note();$('view').innerHTML=sortedGames(selectedGames()).reverse().map(g=>`<a class="row" href="${gameUrl(g)}"><span class="nm">${esc(g.date)}<span class="sub">${esc(g.place||'')} · ${g.players.length} игроков</span></span><span class="val">${scoreHtml(g,g.scores)}</span></a>`).join('')+moreButton();bindMore();
}
/* Ближайшие открытые игры — коллекция events, её ведёт ведущий в разделе «Расписание».
   Отбор тот же, что у сайта клуба: с сегодняшнего дня, без отменённых, до 4 игр.
   Показываем только на общей странице, не в игре и не в профиле. Пока расписание
   не загружено (нет сети, правила базы ещё не выложены) — блока нет совсем. */
let upcoming=null;
const EV_SIGNUP='https://t.me/Batumilazer',EV_CHANNEL='https://t.me/batumilaz';
function renderEvents(){
  const box=$('events');if(!box)return;
  const hide=!!(single||cmpOpen||openPlayer)||upcoming===null;box.style.display=hide?'none':'';if(hide)return;
  const list=GKCore.upcomingEvents(upcoming);
  if(!list.length){box.innerHTML=`<div class="evnone">Ближайших открытых игр пока нет. Анонсы — в <a href="${EV_CHANNEL}" target="_blank" rel="noopener">Телеграм-канале клуба</a>.</div>`;return;}
  const word=(n,a,b,c)=>n%10===1&&n%100!==11?a:n%10>=2&&n%10<=4&&(n%100<10||n%100>=20)?b:c;
  box.innerHTML='<div class="evtitle">БЛИЖАЙШИЕ ОТКРЫТЫЕ ИГРЫ</div>'+list.map(e=>{
    const f=GKCore.eventFill(e),time=(e.time||'')+(e.end?'–'+e.end:''),link=/^https?:\/\//i.test(e.link||'')?e.link:EV_SIGNUP;
    const meta=[time,GKCore.eventPlace(e.place),e.price?e.price+'\u00a0₾':''].filter(Boolean).join(' · ');
    const counts=[`<b>${f.going}</b> ${word(f.going,'записался','записались','записались')}`];
    if(f.maybe)counts.push(`<b>${f.maybe}</b> ${word(f.maybe,'думает','думают','думают')}`);
    if(f.left!==null)counts.push(f.left?`<b>${f.left}</b> ${word(f.left,'место осталось','места осталось','мест осталось')}`:'<b>мест нет</b>');
    return `<div class="ev">
      <div class="evdate"><b>${esc(GKCore.eventDate(e.date,{day:'numeric'}))}</b><span>${esc(GKCore.eventDate(e.date,{month:'short'}).replace('.',''))}</span><small>${esc(GKCore.eventDate(e.date,{weekday:'short'}))}</small></div>
      <div class="evbody"><b>${esc(e.title||'Открытая игра')}</b><span class="evmeta">${esc(meta)}</span>${e.note?`<span class="evnote">${esc(e.note)}</span>`:''}
        ${f.cap?`<div class="evbar" role="img" aria-label="${f.going} из ${f.cap}"><span style="width:${f.pct}%"></span><span class="maybe" style="width:${f.pctMaybe}%"></span></div>`:''}
        <span class="evcounts">${counts.join(' · ')}</span></div>
      <a class="evbtn" href="${esc(link)}" target="_blank" rel="noopener">Записаться</a>
    </div>`;}).join('');
}
async function loadEvents(){
  try{const snap=await db.collection('events').get();upcoming=snap.docs.map(d=>d.data());BIG.set('gk_public_events',upcoming);renderEvents();}
  catch(e){/* нет сети или правила базы ещё не выложены — остаётся сохранённое, если было */}
}
function render(){renderToken++;canvasPaints.clear();renderEvents();$('tabsMain').style.display=single||cmpOpen?'none':'';$('tabsPeriod').style.display=single?'none':'';if(cmpOpen)renderCompare();else if(single){const i=activeOne===null?-1:single.players.slice().sort((a,b)=>(a.place||99)-(b.place||99)).findIndex(p=>key(p)===activeOne);if(i>=0)showOne(i);else renderGame();}else if(openPlayer)renderPlayer();else mainTab==='games'?renderGames():renderTop();cmpBar();}
async function cacheGames(){const old=await BIG.get('gk_public_games')||[];const by=new Map(old.map(g=>[g.uid||g.docId,g]));games.forEach(g=>by.set(g.uid||g.docId,g));await BIG.set('gk_public_games',[...by.values()]);await BIG.set('gk_public_profiles',profiles);await BIG.set('gk_public_photos',photos);}
async function photoLoad(rows){
  const jobs=[],seen=new Set();rows.forEach(p=>(single?.kind==='private'?[p.photoKey&&p.photoKey!==p.pid&&p.photoKey!==GKCore.norm(p.name)?p.photoKey:null]:[p.photoKey,p.pid||GKCore.norm(p.name)]).filter(Boolean).forEach(k=>{if(seen.has(k)||photoFetched.has(k))return;seen.add(k);jobs.push({k,name:p.name});}));
  for(let i=0;i<jobs.length;i+=8)await Promise.all(jobs.slice(i,i+8).map(async ({k,name})=>{
    const ids=(single?.kind==='private'||k.startsWith('photo-'))?[GKCore.safeId(k)]:[GKCore.safeId(k),String(k).replace(/[\/\s]/g,'_'),GKCore.safeId(GKCore.norm(name)),GKCore.norm(name).replace(/[\/\s]/g,'_')];
    for(const id of [...new Set(ids)].filter(Boolean)){try{const d=await db.collection('photos').doc(id).get();if(d.exists){photos[k]=d.data();photoFetched.add(k);return;}}catch(e){return;}}
    /* фото нет ни под одним ключом — помним и это, иначе каждое обновление
       списка снова делает до четырёх запросов впустую */
    photoFetched.add(k);
  }));
}
let pageSeq=0;
async function loadPage(reset=false){
  /* догрузку при идущем запросе пропускаем, а смену периода — нет: она главнее */
  if(loading&&!reset)return;const my=++pageSeq;loading=true;$('info').textContent='Загрузка игр…';
  let cur=reset?null:cursor,legacy=reset?false:legacyMode;
  try{let q=db.collection('games');const from=cutoff();if(!legacy){if(from){const iso=[from.getFullYear(),String(from.getMonth()+1).padStart(2,'0'),String(from.getDate()).padStart(2,'0')].join('-');q=q.where('dateKey','>=',iso);const to=GKCore.calendarRange(period)[1],end=[to.getFullYear(),String(to.getMonth()+1).padStart(2,'0'),String(to.getDate()).padStart(2,'0')].join('-');q=q.where('dateKey','<',end);}q=q.orderBy('dateKey','desc');}q=q.limit(40);if(cur)q=q.startAfter(cur);let snap=await q.get();if(my!==pageSeq)return;
    // Legacy documents get dateKey on next publication. Keep old archives readable.
    if(reset&&snap.empty){legacy=true;snap=await db.collection('games').limit(40).get();if(my!==pageSeq)return;}
    if(reset)games=[];legacyMode=legacy;more=snap.size===40;
    cursor=snap.docs.at(-1)||cur;snap.forEach(d=>{const g=d.data();if(g._deleted){games.push({...g,docId:d.id});return;}try{GKCore.validateGame(g);if(!games.some(x=>x.uid===g.uid))games.push({...g,docId:d.id});}catch(e){}});
    offline=false;refreshMedia(games.flatMap(g=>g.players||[]));cacheGames();
  }catch(e){if(my!==pageSeq)return;offline=true;games=await BIG.get('gk_public_games')||[];more=false;}finally{if(my===pageSeq){loading=false;render();}}
}
async function refreshMedia(rows){
  await Promise.all([photoLoad(rows),profileLoad(rows)]);await Promise.all([photoKeep(),BIG.set('gk_public_profiles',profiles)]);
  render();
}
const profileFetched=new Set();
async function profileLoad(rows){
  if(!db)return;const ids=[...new Set(rows.map(p=>p.pid).filter(id=>id&&!profileFetched.has(id)))];
  for(let i=0;i<ids.length;i+=8)await Promise.all(ids.slice(i,i+8).map(async pid=>{try{const d=await db.collection('players').doc(GKCore.safeId(pid)).get();if(d.exists&&!d.data()._deleted)profiles[pid]=d.data();profileFetched.add(pid);}catch(e){}}));
}
async function start(){
  const q=new URLSearchParams(location.search);cmp=(q.get('cmp')||'').split(',').filter(Boolean).slice(0,3);period=['all','previous-month'].includes(q.get('period'))?q.get('period'):['3m','season'].includes(q.get('period'))?'3m':'month';openPlayer=q.get('p')||decodeURIComponent(location.hash.slice(1))||null;
  document.querySelectorAll('#tabsPeriod .tab').forEach(t=>{t.classList.toggle('on',t.dataset.p===period);t.onclick=()=>{period=t.dataset.p;const u=new URL(location.href);u.searchParams.set('period',period);history.replaceState(null,'',u.href);document.querySelectorAll('#tabsPeriod .tab').forEach(x=>x.classList.toggle('on',x===t));playerLoaded.clear();if(db)loadPage(true);else render();};});
  document.querySelectorAll('#tabsMain .tab').forEach(t=>t.onclick=()=>{mainTab=t.dataset.v;openPlayer=null;document.querySelectorAll('#tabsMain .tab').forEach(x=>x.classList.toggle('on',x===t));render();});$('logo').src=LOGO_DATA;
  try{
    if(q.has('profilePreview')){
      localProfileKind=['open','private','any'].includes(q.get('kind'))?q.get('kind'):'open';
      const [a,ph,pr]=await Promise.all([BIG.get('gk_archive_v1'),photoStore('ph:','gk_photos_v1'),BIG.get('gk_players_v1')]);
      games=a?.games||[];photos=ph||{};profiles=pr||{};more=false;offline=true;if(!openPlayer)throw Error('Игрок не выбран');render();return;
    }
    if(q.has('local')||q.has('preview')){
      const [a,ph,pr]=await Promise.all([BIG.get('gk_archive_v1'),photoStore('ph:','gk_photos_v1'),BIG.get('gk_players_v1')]);
      if(q.has('local'))single=a?.games?.find(g=>g.uid===q.get('local'));else {const raw=GKStorage.store.get('gk_cards_v2')||await BIG.get('gk_cards_v2'),d=typeof raw==='string'?JSON.parse(raw):raw;if(d)single={...d.game,uid:d.currentUid||d.game.uid,players:d.cards,sheet:d.sheet};}
      photos=ph||{};profiles=pr||{};if(!single)throw Error('Предпросмотр не найден');render();return;
    }
    const col=q.get('t')==='private'?'private':'games',cacheKey='gk_game_'+col+'_'+q.get('g');
    const [ph,pr,cached]=await Promise.all([photoStore('pp:','gk_public_photos'),BIG.get('gk_public_profiles'),BIG.get(q.get('g')?cacheKey:'gk_public_games')]);photos=ph||{};profiles=pr||{};
    if(cached){offline=true;if(q.get('g'))single=cached;else games=cached;if(single||games.length)render();}
    if(!q.get('g'))BIG.get('gk_public_events').then(v=>{if(Array.isArray(v)&&upcoming===null){upcoming=v;renderEvents();}});
    await GKRuntime.firebase();firebase.initializeApp(FB_CONFIG);db=firebase.firestore();
    if(q.get('g')){
      try{const d=await db.collection(col).doc(q.get('g')).get();if(!d.exists||d.data()._deleted){single=null;await BIG.set(cacheKey,null);throw Error('Игра не найдена');}single={...d.data(),docId:d.id};offline=false;render();BIG.set(cacheKey,single);refreshMedia(single.players||[]);}
      catch(e){if(!single)throw e;offline=true;$('info').textContent='Показана сохранённая игра без связи с сервером.';}return;
    }
    loadEvents();
    await loadPage(true);if(openPlayer&&!table().rows.some(p=>p.key===openPlayer)){const match=table().rows.find(p=>p.name===openPlayer);if(match){openPlayer=match.key;render();}else if(q.get('p')){await ensurePlayerHistory(q.get('p'));render();}}
  }catch(e){offline=true;more=false;if(single||games.length){render();return;}$('view').innerHTML='<div class="empty">'+esc(e.message||'Не удалось загрузить игры')+'<br>Откройте страницу, когда появится сеть.</div>';}
}




function cmpRow(label, me, avg, better, dec){
  const d = avg ? (me - avg) / avg * 100 : 0;
  const cls = better === 'none' ? '' : (better === 'more' ? (d >= 0 ? 'pos' : 'neg') : (d <= 0 ? 'pos' : 'neg'));
  const f = (v) => dec ? v.toFixed(dec).replace('.', ',') : String(Math.round(v));
  return `<div class="strow"><span class="lb">${label}</span>
    <span class="me">${f(me)}</span><span class="av">${f(avg)}</span>
    <span class="df ${cls}">${avg ? (d > 0 ? '+' : '') + Math.round(d) + '%' : '—'}</span></div>`;
}
function cmpTable(mine, avg){
  return `<div class="sthead"><span class="lb">ПОКАЗАТЕЛЬ</span><span class="me">У ВАС</span>
      <span class="av">Среднее</span><span class="df">РАЗНИЦА</span></div>` +
    cmpRow('Рейтинг', mine.rating, avg.rating, 'more', 1) +
    cmpRow('Точность, %', mine.acc, avg.acc, 'more', 2) +
    cmpRow('K/D', mine.kd, avg.kd, 'more', 2) +
    cmpRow('Выстрелы', mine.shots, avg.shots, 'none', 0) +
    cmpRow('Убийства', mine.kills, avg.kills, 'more', 0) +
    cmpRow('Смерти', mine.deaths, avg.deaths, 'less', 0) +
    cmpRow('Урон нанесён', mine.dmg, avg.dmg, 'more', 0) +
    cmpRow('Урон получен', mine.taken, avg.taken, 'less', 0);
}
/* ---------- сравнение: одна таблица, база выбирается кнопками сверху ----------
   Средние «этой игры» считаются здесь. Все игры, то же оружие и тот же автомат (ID) —
   их считает ведущий при публикации (norms), ему доступен весь архив. Свои игры игрока
   (все, с тем же оружием, тем же автоматом) догружаются отдельно; каждая игра весит одинаково.
   «Только локация» — фильтр поверх всех баз: те же средние, но только по играм на
   площадке этой игры. Выбранная база и фильтр запоминаются в браузере. */
const CMP_KEY='gk_cmp_base',CMP_PLACE='gk_cmp_place';
function avgOfNorm(a){return {rating:a.rating/a.n,shots:a.shots/a.n,kills:a.kills/a.n,deaths:a.deaths/a.n,dmg:a.dmg/a.n,taken:a.taken/a.n,
  acc:a.shots?a.hits/a.shots*100:0,kd:a.deaths?a.kills/a.deaths:a.kills};}
/* «в 1 игре / в 5 играх», «за 1 игру / за 3 игры / за 5 игр», «по 1 игре / по 5 играм» */
const inGames=n=>n+' '+(n%10===1&&n%100!==11?'игре':'играх');
const forGames=n=>n+' '+(n%10===1&&n%100!==11?'игру':n%10>=2&&n%10<=4&&(n%100<10||n%100>=20)?'игры':'игр');
const kitIdsOf=p=>String(p.id??'').split('+').map(x=>x.trim()).filter(Boolean);
const samePlace=(g,h)=>!!g.place&&GKCore.norm(g.place)===GKCore.norm(h.place||'');
function cmpBases(p,rows,onPlace){
  const out=[],nm=single.norms,word=single.kind==='private'?'приватным':'открытым';
  const where=onPlace?' на локации «'+esc(single.place)+'»':'';
  if(single.cmpGame!==false){
    const others=(single.players||[]).filter(x=>x!==p&&!x.exclude).map(statsOf);
    if(others.length){const n=others.length,sum=k=>others.reduce((a,b)=>a+b[k],0);
      out.push({id:'game',label:'Эта игра',who:'Среднее по остальным участникам этой игры · '+n+' человек',
        avg:{rating:sum('rating')/n,shots:sum('shots')/n,kills:sum('kills')/n,deaths:sum('deaths')/n,dmg:sum('dmg')/n,taken:sum('taken')/n,
          acc:sum('shots')?sum('hits')/sum('shots')*100:0,kd:sum('deaths')?sum('kills')/sum('deaths'):sum('kills')}});}
  }
  const src=!nm||single.cmpAll===false?null:onPlace?(nm.place||{})[GKCore.norm(single.place||'')]:nm;
  if(src){
    const res=a=>a.n+' '+(a.n%10===1&&a.n%100!==11?'результат':a.n%10>=2&&a.n%10<=4&&(a.n%100<10||a.n%100>=20)?'результата':'результатов')+' в '+inGames(a.games);
    if(src.n)out.push({id:'all',label:'Все игры',who:'Средний результат за игру по '+src.games+' '+word+' '+(src.games%10===1&&src.games%100!==11?'игре':'играм')+where,avg:avgOfNorm(src)});
    const w=src.weapon&&src.weapon[GKCore.weaponKey(p.weapon)];
    if(w&&w.n)out.push({id:'weapon',label:'Оружие',who:'Все игроки с оружием «'+esc(p.weapon)+'»'+where+' · '+res(w),avg:avgOfNorm(w)});
    kitIdsOf(p).forEach((id,i)=>{const k=src.kit&&src.kit[id];
      if(k&&k.n)out.push({id:'kit'+i,label:'Автомат ID '+id,who:'Все, кто играл автоматом ID '+esc(id)+where+' · '+res(k),avg:avgOfNorm(k)});});
  }
  if(rows){
    const R=onPlace?rows.filter(x=>samePlace(x.g,single)):rows;
    const add=(id,label,who,items)=>{if(items.length)out.push({id,label,who:who+where+' · среднее за '+forGames(items.length)+', эта игра не в счёт',avg:GKCore.averageStats(items.map(x=>x.p))});};
    add('own','Мои игры','Ваши другие игры',R);
    const weapon=GKCore.weaponKey(p.weapon);
    if(weapon)add('ownW','Мои · оружие','Ваши игры с оружием «'+esc(p.weapon)+'»',R.filter(x=>GKCore.weaponKey(x.p.weapon)===weapon));
    const ids=kitIdsOf(p);
    if(ids.length)add('ownK','Мои · автомат','Ваши игры автоматом ID '+esc(ids.join(' + ')),R.filter(x=>kitIdsOf(x.p).some(id=>ids.includes(id))));
  }
  return out;
}
/* state: rows — свои другие игры игрока (null, пока грузятся), note — пояснение под таблицей */
function drawCmp(host,p,state){
  if(!host.isConnected)return;
  let sel=null,onPlace=false;try{sel=localStorage.getItem(CMP_KEY);onPlace=!!single.place&&localStorage.getItem(CMP_PLACE)==='1';}catch(e){}
  const bases=cmpBases(p,state.rows,onPlace),cur=bases.find(b=>b.id===sel)||bases[0];
  const nm=single.norms;
  const notes=[state.rows?'':'<p class="who">Загружаю ваши другие игры…</p>',
    onPlace&&nm&&!nm.place?'<p class="who">Средние всех игроков по локации появятся, когда ведущий переопубликует игры; ваши игры на этой локации уже учтены.</p>':'',
    state.note||''].join('');
  const toggle=single.place?'<label class="check cmp-place"><input type="checkbox" id="cmpPlace"'+(onPlace?' checked':'')+'> Только локация «'+esc(single.place)+'»</label>':'';
  host.innerHTML='<h2>Сравнение</h2>'+(bases.length?'<div class="sortbar cmp-bases"><span>С чем</span>'+bases.map(b=>'<button class="chip'+(b===cur?' on':'')+'" data-base="'+esc(b.id)+'">'+esc(b.label)+'</button>').join('')+'</div>':'')+toggle+
    (cur?'<div class="who">'+cur.who+'</div>'+cmpTable(statsOf(p),cur.avg):'<p class="who">'+(onPlace?'На этой локации сравнить пока не с чем.':'Сравнить пока не с чем.')+'</p>')+notes;
  host.querySelectorAll('[data-base]').forEach(btn=>btn.onclick=()=>{try{localStorage.setItem(CMP_KEY,btn.dataset.base);}catch(e){}drawCmp(host,p,state);});
  const t=host.querySelector('#cmpPlace');if(t)t.onchange=()=>{try{localStorage.setItem(CMP_PLACE,t.checked?'1':'0');}catch(e){}drawCmp(host,p,state);};
}
/* свои другие игры игрока — из кэша и истории с сервера */
async function ownHistory(p,g){
  const q=new URLSearchParams(location.search),local=q.has('local')||q.has('preview');
  let list=[],partial=offline||!p.pid;const privateHistory=(g.kind==='private'&&!local);
  try{
    if(local)list=(await BIG.get('gk_archive_v1'))?.games||[];
    else if(!privateHistory){
      list=await BIG.get('gk_public_games')||[];
      if(db&&!offline&&p.pid){
        const remote=await historyFor(p.pid),by=new Map(list.map(x=>[x.uid||x.docId,x]));
        remote.forEach(x=>by.set(x.uid||x.docId,x));
        list=[...by.values()];await BIG.set('gk_public_games',list);
      }
    }
  }catch(e){partial=true;}
  let note='';
  if(privateHistory)note='<p class="who">История других приватных игр по публичной ссылке недоступна.</p>';
  else if(partial)note='<p class="who">Ваша история может быть неполной: показаны доступные сохранённые игры.'+(!p.pid?' Старые записи сопоставлены по имени.':'')+'</p>';
  return {rows:GKCore.otherGames(list,g,p),note};
}
function statsOf(p){
  const s = p.stats || {};
  const shots = num(s.shots), hits = num(s.acc) / 100 * shots;
  return { rating: num(s.rating), shots, hits, kills: num(s.kills), deaths: num(s.deaths),
    dmg: num(s.dmg), taken: num(s.taken),
    acc: shots ? hits / shots * 100 : 0,
    kd: p.manual?.kd?num(s.kd):GKCore.kd(s) };
}

/* ---------- сравнение игроков ----------
   До трёх игроков рядом. На странице игры — цифры этой игры (вся игра или
   раунд), в общем зачёте — за выбранный период. Выбор живёт в адресе
   страницы: сравнением можно поделиться ссылкой, и он не теряется, когда
   переходишь от игры к общему зачёту. */
let cmp=[],cmpOpen=false;
const cmpState={sel:'game',sort:null,desc:true};
function cmpSave(){const u=new URL(location.href);if(cmp.length)u.searchParams.set('cmp',cmp.join(','));else u.searchParams.delete('cmp');history.replaceState(null,'',u.href);}
function cmpName(k){
  const p=single?.players?.find(x=>key(x)===k);if(p)return nameOf(p);
  const r=table().rows.find(x=>x.key===k);if(r)return r.name;
  for(const g of games){const x=(g.players||[]).find(y=>key(y)===k);if(x)return nameOf(x);}
  return k;
}
function cmpButton(k){return `<button class="morebtn" id="cmpOne" data-cmp="${esc(k)}">${cmp.includes(k)?'Убрать из сравнения':'Добавить в сравнение'}</button>`;}
function bindCmpButton(){const b=$('cmpOne');if(b)b.onclick=()=>toggleCmp(b.dataset.cmp);}
function toggleCmp(k){
  const i=cmp.indexOf(k);
  if(i>=0)cmp.splice(i,1);
  else if(cmp.length>=3){cmpBar('Сравнить можно до трёх игроков — уберите кого-нибудь');return;}
  else cmp.push(k);
  cmpSave();
  document.querySelectorAll('.cmp-add').forEach(b=>{const on=cmp.includes(b.dataset.cmp);b.classList.toggle('on',on);b.innerHTML=cmpAddInner(on);b.title=on?'Убрать из сравнения':'Добавить в сравнение';});
  const one=$('cmpOne');if(one)one.textContent=cmp.includes(one.dataset.cmp)?'Убрать из сравнения':'Добавить в сравнение';
  if(cmpOpen)render();else cmpBar();
}
function cmpBar(msg){
  let bar=$('cmpBar');
  if(!bar){bar=document.createElement('div');bar.id='cmpBar';bar.className='cmp-bar';document.body.append(bar);}
  const hide=!cmp.length||cmpOpen;bar.classList.toggle('hidden',hide);document.body.classList.toggle('with-cmp',!hide);if(hide)return;
  const hint=msg||(cmp.length<2?'Добавьте ещё игрока — до трёх':'');
  bar.innerHTML=`<div class="cmp-names">${cmp.map(k=>`<span class="chip on">${esc(cmpName(k))}<button data-x="${esc(k)}" aria-label="Убрать из сравнения">✕</button></span>`).join('')}</div>`+
    `<div class="cmp-act">${hint?`<span class="cmp-hint">${esc(hint)}</span>`:''}<button class="tab on" id="cmpGo"${cmp.length<2?' disabled':''}>Сравнить</button><button class="tab" id="cmpClear">Сбросить</button></div>`;
  bar.querySelectorAll('[data-x]').forEach(b=>b.onclick=()=>toggleCmp(b.dataset.x));
  $('cmpGo').onclick=()=>{cmpOpen=true;cmpState.sort=null;window.scrollTo(0,0);render();};
  $('cmpClear').onclick=()=>{cmp=[];cmpSave();render();};
}
const pc=(a,b)=>b?a/b*100:null;
const CMP_GAME=[['Рейтинг',c=>c.b.rating,'more',1],['Точность, %',c=>c.b.acc,'more',2],['K/D',c=>c.b.kd,'more',2],['Убийства',c=>c.b.kills,'more',0],
  ['Смерти',c=>c.b.deaths,'less',0],['Урон нанесён',c=>c.b.dmg,'more',0],['Урон получен',c=>c.b.taken,'less',0],['Выстрелы',c=>c.b.shots,'none',0]];
const CMP_PERIOD=[['Игр',c=>c.b.games,'none',0],['Сумма рейтинга',c=>c.b.rating,'more',1],['Средний рейтинг',c=>c.b.avg,'more',1],['Точность, %',c=>c.b.acc,'more',2],
  ['K/D',c=>c.b.kd,'more',2],['Убийств за игру',c=>c.b.kills/c.b.games,'more',1],['Смертей за игру',c=>c.b.deaths/c.b.games,'less',1],
  ['Урон за игру',c=>c.b.dmg/c.b.games,'more',0],['Получено урона за игру',c=>c.b.taken/c.b.games,'less',0]];
/* ожидание волны от игрока не зависит — его не подсвечиваем; размены и затяжные бои — не хорошо и не плохо */
const CMP_AN=[['Живым, % времени боя',c=>pc(c.s.al,c.s.al+c.s.dd),'more',0],['Смертей за 10 минут боя',c=>c.s.al+c.s.dd?c.s.deaths/(c.s.al+c.s.dd)*600:null,'less',1],
  ['Ждал возрождения по одному, с',c=>c.s.wait.single.n?c.s.wait.single.s/c.s.wait.single.n:null,'less',0],['Ждал волну, с',c=>c.s.wait.waves.n?c.s.wait.waves.s/c.s.wait.waves.n:null,'none',0],
  ['Быстрых смертей, %',c=>pc(c.s.quick,c.s.deaths),'less',0],['Без ответного огня, %',c=>pc(c.s.nr,c.s.deaths),'less',0],['Перестреляли, %',c=>pc(c.s.out,c.s.deaths),'less',0],
  ['Размены, %',c=>pc(c.s.tr,c.s.deaths),'none',0],['Затяжной бой, %',c=>pc(c.s.lg,c.s.deaths),'none',0],
  ['Медиана жизни, с',c=>GKAnalysis.lifeStats(c.s).median,'more',1],['Убийств за жизнь',c=>GKAnalysis.lifeStats(c.s).perLife,'more',2],
  ['Погиб до 20 с после выхода, %',c=>GKAnalysis.lifeStats(c.s).fastShare,'less',0],['Держался после первого попадания, с',c=>GKAnalysis.lifeStats(c.s).afterHit,'more',1],
  ['Смерти под огнём двоих и больше, %',c=>pc(c.s.m2,c.s.deaths),'less',0],['Погиб до 5 с после своего убийства, %',c=>pc(c.s.ak5,c.s.deaths),'less',0],
  ['Вероятно, на перезарядке',c=>c.s.rl,'less',0],['Лучшая жизнь, убийств',c=>GKAnalysis.lifeStats(c.s).best,'more',0]];
function cmpDraw(host,cols,groups,pairs,note,redraw){
  /* пара, которая ни разу друг в друга не попала (обычно — одна команда), только шумит */
  pairs=pairs.filter(p=>p[2].some(Boolean)||p[3].some(Boolean));
  const metrics=groups.flatMap(g=>g[1]),by=metrics.find(m=>m[0]===cmpState.sort);
  const val=(c,m)=>{const v=m[1](c);return v===null||v===undefined||!isFinite(v)?null:v;};
  let order=cols.slice();
  if(by)order.sort((a,b)=>{const x=val(a,by),y=val(b,by);if(x===null)return 1;if(y===null)return -1;return cmpState.desc?y-x:x-y;});
  const fmt=(v,d)=>v===null?'—':d?v.toFixed(d).replace('.',','):String(Math.round(v));
  const rows=groups.map(([title,list])=>`<tr class="cmp-group"><td colspan="${order.length+1}">${title}</td></tr>`+list.map(m=>{
    const vs=order.map(c=>val(c,m)),known=vs.filter(v=>v!==null);
    const best=m[2]==='none'||known.length<2||Math.max(...known)===Math.min(...known)?null:m[2]==='more'?Math.max(...known):Math.min(...known);
    return `<tr><td class="cmp-m${by===m?' on':''}" data-m="${esc(m[0])}">${m[0]}${by===m?(cmpState.desc?' ▾':' ▴'):''}</td>${vs.map(v=>`<td${v!==null&&v===best?' class="best"':''}>${fmt(v,m[3])}</td>`).join('')}</tr>`;}).join('')).join('');
  const vsHtml=pairs.length?`<h3>Друг против друга</h3><div class="rr-wrap"><table class="rr-table"><tr><th>Кто → кого</th><th>Попал</th><th>Урон</th><th>Убил</th></tr>${
    pairs.map(([a,b,x,y])=>`<tr><td>${esc(a)} → ${esc(b)}</td><td>${x[0]}</td><td>${x[1]}</td><td>${x[2]}</td></tr><tr><td>${esc(b)} → ${esc(a)}</td><td>${y[0]}</td><td>${y[1]}</td><td>${y[2]}</td></tr>`+
      `<tr class="an-total"><td>Баланс ${esc(a)}</td><td></td><td></td><td class="${x[2]>y[2]?'an-pos':x[2]<y[2]?'an-neg':''}">${x[2]>y[2]?'+':x[2]<y[2]?'−':''}${Math.abs(x[2]-y[2])}</td></tr>`).join('')}</table></div>`:'';
  host.innerHTML=`<p class="who">Лучшее значение в строке подсвечено. Нажмите на показатель, чтобы расставить игроков по нему.${note?' '+note:''}</p>`+
    `<div class="rr-wrap"><table class="rr-table cmp-table"><tr><th></th>${order.map(c=>`<th style="color:${c.color}">${esc(c.name)}</th>`).join('')}</tr>${rows}</table></div>`+vsHtml;
  host.querySelectorAll('[data-m]').forEach(td=>td.onclick=()=>{const m=metrics.find(x=>x[0]===td.dataset.m);
    if(cmpState.sort===m[0])cmpState.desc=!cmpState.desc;else{cmpState.sort=m[0];cmpState.desc=m[2]!=='less';}redraw();});
}
function renderCompare(){
  const token=renderToken,inGame=!!single;
  $('info').textContent=inGame?'':note();
  $('view').innerHTML=`<button class="back" id="back">← ${inGame?'к результатам игры':'ко всем игрокам'}</button><h2>Сравнение игроков</h2>`+
    `<div class="who">${inGame?'Игра '+esc(single.date):esc(GKCore.periodName(period))+(GKCore.periodDates(period)?' · '+esc(GKCore.periodDates(period)):'')}</div>`+
    `<div id="cmpTabs"></div><section class="card" id="cmpBody"><p class="who">Загрузка…</p></section>`;
  $('back').onclick=()=>{cmpOpen=false;render();};
  if(cmp.length<2){$('cmpBody').innerHTML='<p class="who">Выберите хотя бы двух игроков: «+» у игрока в списке.</p>';return;}
  (inGame?compareGame:comparePeriod)(token);
}
async function compareGame(token){
  const g=single,players=cmp.map(k=>(g.players||[]).find(p=>key(p)===k)).filter(Boolean);
  const missing=cmp.filter(k=>!(g.players||[]).some(p=>key(p)===k)).map(cmpName);
  const doc=await roundDoc(g);if(token!==renderToken)return;
  const an=doc.analysis,rs=g.roundStats||[];
  const draw=()=>{
    const sel=cmpState.sel==='game'||!rs[cmpState.sel]?'game':cmpState.sel;
    const idx=sel==='game'?rs.map((r,i)=>i).filter(i=>!rs[i].off):[sel];
    $('cmpTabs').innerHTML=rs.length?`<div class="an-tabs"><button class="tab${sel==='game'?' on':''}" data-sel="game">Вся игра</button>${rs.map((r,i)=>players.some(p=>r.players.some(x=>x.name===p.name))?`<button class="tab${sel===i?' on':''}" data-sel="${i}">${esc(r.title||('Раунд '+(i+1)))}</button>`:'').join('')}</div>`:'';
    $('cmpTabs').querySelectorAll('[data-sel]').forEach(b=>b.onclick=()=>{cmpState.sel=b.dataset.sel==='game'?'game':+b.dataset.sel;draw();});
    /* цифры раунда — из итогов раунда, всей игры — с карточки */
    const base=p=>{if(sel==='game')return statsOf(p);const r=rs[sel].players.find(x=>x.name===p.name);return r?statsOf({stats:r.stats}):null;};
    const cols=players.map(p=>({name:nameOf(p),color:teams[p.team]?.color||'#e9edf3',b:base(p),s:an?GKAnalysis.summary(an,g,idx,p.name):null})).filter(c=>c.b);
    const groups=[['Основное',CMP_GAME]];if(an)groups.push(['Время в бою и смерти',CMP_AN]);
    const pairs=[];if(an)for(let i=0;i<players.length;i++)for(let j=i+1;j<players.length;j++){const a=players[i],b=players[j];
      pairs.push([nameOf(a),nameOf(b),GKAnalysis.versus(an,idx,a.name,b.name),GKAnalysis.versus(an,idx,b.name,a.name)]);}
    const note=(missing.length?'Нет в этой игре: '+missing.join(', ')+'.':'')+(an?'':' Разбора у этой игры нет — только основные цифры.');
    cmpDraw($('cmpBody'),cols,groups,pairs,note.trim(),draw);
  };
  draw();
}
/* За период разбор лежит в каждой игре отдельно: грузим документ раундов
   каждой игры этих игроков (по одному запросу, дальше — из памяти телефона)
   и складываем. Пока грузится, показываем основные цифры. */
async function comparePeriod(token){
  $('cmpTabs').innerHTML='';
  const rows=cmp.map(k=>table().rows.find(r=>r.key===k)).filter(Boolean);
  const missing=cmp.filter(k=>!rows.some(r=>r.key===k)).map(cmpName);
  const cols=rows.map(r=>({key:r.key,name:r.name,color:'#e9edf3',b:r,s:null}));
  const pairs=[];
  const draw=note=>cmpDraw($('cmpBody'),cols,[['Основное',CMP_PERIOD]].concat(cols.some(c=>c.s)?[['Время в бою и смерти',CMP_AN]]:[]),pairs,note,()=>draw(note));
  const miss=missing.length?'Нет в загруженных играх периода: '+missing.join(', ')+'.':'';
  const list=[...new Map(rows.flatMap(r=>r.list.map(x=>[x.g.uid||x.g.docId,x.g]))).values()];
  draw((miss+' Загружаю разбор игр: '+list.length+'…').trim());
  const docs=new Map();
  for(let i=0;i<list.length;i+=6){await Promise.all(list.slice(i,i+6).map(async g=>{docs.set(g,(await roundDoc(g)).analysis);}));if(token!==renderToken)return;}
  let withAn=0;
  list.forEach(g=>{const an=docs.get(g);if(!an)return;withAn++;
    const idx=GKAnalysis.picked(an,g,'game'),here=cols.map(c=>({c,p:(g.players||[]).find(p=>key(p)===c.key)}));
    here.forEach(({c,p})=>{if(!p)return;const s=GKAnalysis.summary(an,g,idx,p.name);c.s=c.s?GKAnalysis.addSummary(c.s,s):s;});
    for(let i=0;i<here.length;i++)for(let j=i+1;j<here.length;j++){const a=here[i],b=here[j];if(!a.p||!b.p)continue;
      let pr=pairs.find(x=>x[0]===a.c.name&&x[1]===b.c.name);if(!pr)pairs.push(pr=[a.c.name,b.c.name,[0,0,0],[0,0,0]]);
      const x=GKAnalysis.versus(an,idx,a.p.name,b.p.name),y=GKAnalysis.versus(an,idx,b.p.name,a.p.name);[0,1,2].forEach(n=>{pr[2][n]+=x[n];pr[3][n]+=y[n];});}
  });
  /* без разбора в части игр время и смерти считаем только по играм с разбором — у игрока без них пусто */
  cols.forEach(c=>{if(!c.s)c.s=GKAnalysis.blankSummary();});
  draw((miss+' Основные цифры — по '+list.length+' '+plural(list.length)+'; время в бою и смерти — по играм с разбором: '+withAn+'.').trim());
}

/* запуск — в самом конце: выше объявлены состояние сравнения и сортировки */
GKRuntime.serviceWorker();
start();
