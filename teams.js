'use strict';
/* ============================================================
   ДЕЛЕНИЕ НА КОМАНДЫ (автобаланс).
   Ведущий отмечает, кто пришёл, добавляет новичков и пожелания «вместе» /
   «против», приложение делит людей на команды с близкой средней силой.
   Сила и рейтинг новичка — GKCore.playerPowers / newbieRating, само деление —
   GKCore.balanceTeams. Отметки, новички и пожелания хранятся на этом
   устройстве (gk_teams_v1) и переживают перезапуск: делят обычно прямо перед игрой.
   ============================================================ */
const TM_KEY='gk_teams_v1';
/* power — сила, вписанная ведущим вручную: id → число; держится, пока её не сбросят */
/* small — id игрока, у которого при неровном числе людей команда меньше (13 → у него 6, против 7) */
/* sizes — свои размеры команд ([7, 9]) или null — поровну */
/* mix — смешивать опытных и новичков (ровнять состав команд по уровню игры) */
/* cur — текущие команды: id → номер команды (0 — первая). Ставится делением, кружком
   в строке игрока или применённым вариантом; без номера — человек пока без команды */
let tm={picked:[],newbies:[],wishes:[],count:2,power:{},small:'',sizes:null,mix:true,cur:{}}, tmVariant=0, tmLast=null, tmCache=null;
/* tmSug — открытые варианты «доделить» или «усилить»: {title, kind, list}; живут до любой правки */
let tmSug=null;
try{ const raw=store.get(TM_KEY); if(raw) tm={...tm,...JSON.parse(raw)}; }catch(e){}
const tmSave=()=>store.set(TM_KEY,JSON.stringify(tm));

/* все, кто играл в открытых играх, + новички этого деления; свежие игроки — выше */
function tmPeople(){
  if(tmCache&&tmCache.n===archive.games.length&&tmCache.u===archive.games.reduce((a,g)=>Math.max(a,g.updatedAt||0),0)) return tmCache;
  const games=archive.games.filter(g=>(g.kind||'open')!=='private');
  const newbie=GKCore.newbieRating(games), powers=GKCore.playerPowers(games,newbie);
  const last=new Map();
  games.forEach(g=>(g.players||[]).forEach(p=>{ if(p.exclude) return; const k=GKCore.key(p), d=GKCore.date(g.date);
    const x=last.get(k); if(!x||d>x.d) last.set(k,{d,date:g.date,name:plName(p.pid,p.name)}); }));
  const list=[...powers].map(([k,v])=>({id:k,name:(last.get(k)||{}).name||k,last:(last.get(k)||{}).date||'',d:(last.get(k)||{}).d||0,...v}))
    .filter(p=>!(players[p.id]&&players[p.id].mergedInto)).sort((a,b)=>b.d-a.d||b.power-a.power);
  tmCache={n:archive.games.length,u:archive.games.reduce((a,g)=>Math.max(a,g.updatedAt||0),0),newbie,list,
    /* для сравнения — постоянные игроки, от пяти игр */
    avg:(l=>l.length?Math.round(l.reduce((s,p)=>s+p.rating,0)/l.length):0)(list.filter(p=>p.games>=5))};
  return tmCache;
}
function tmAll(){
  const P=tmPeople();
  const set=tm.power||{};
  return P.list.concat(tm.newbies.map(n=>({id:n.id,name:n.name,games:0,rating:P.newbie,power:P.newbie,newbie:true})))
    .map(p=>Number.isFinite(set[p.id])?{...p,auto:p.power,power:set[p.id],manual:true}:p);
}
const tmById=()=>new Map(tmAll().map(p=>[p.id,p]));
const tmNum=v=>String(Math.round(v*10)/10).replace('.',',');

/* список всех открыт только по кнопке «Добавить игроков»; если никого не отметили — сразу */
let tmOpen=!tm.picked.length;
/* строка игрока: в «Играют» — сила и ✕ (снять отметку), в общем списке — нажатие отмечает */
const tmTeamName=i=>(GKCore.teams[TEAM_ORDER[i]]||{}).name||('Команда '+(i+1));
const tmColor=i=>(GKCore.teams[TEAM_ORDER[i]]||{}).color||'#888';
const tmTeamOf=id=>{ const t=tm.cur[id]; return Number.isInteger(t)&&t>=0&&t<tm.count?t:-1; };
function tmRow(p,inGame){
  /* в «Играют» вместо галочки — кружок команды: нажатие переводит в следующую, после последней — без команды */
  const t=inGame?tmTeamOf(p.id):-1;
  return `<div class="pitem${inGame?' sel':''}" data-id="${esc(p.id)}">
    ${inGame?`<button class="tmdot${t<0?' none':''}" data-team="${esc(p.id)}" style="${t<0?'':`background:${tmColor(t)};border-color:${tmColor(t)}`}" title="${t<0?'Без команды':esc(tmTeamName(t))} — нажмите, чтобы сменить команду"></button>`:'<span class="tmcheck">+</span>'}
    <span class="nm">${esc(p.name)}<span class="psub">${p.newbie?'новичок':`${p.games} ${plural(p.games,'игра','игры','игр')}${p.winRate!=null?' · побед '+Math.round(p.winRate*100)+'%':''} · последняя ${esc(p.last)}`}${p.manual?' · расчётная '+tmNum(p.auto):''}</span></span>
    <button class="tmpow${p.manual?' manual':''}" data-pow="${esc(p.id)}" title="Изменить силу">${tmNum(p.power)}${p.manual?' ✎':''}</button>
    ${inGame?`<button class="tmdel" data-del="${esc(p.id)}" title="${p.newbie?'Убрать новичка':'Убрать из игры'}">✕</button>`:''}</div>`;
}
function tmRender(){
  if(!$('tmList')) return;
  const P=tmPeople(), all=tmAll(), byId=new Map(all.map(p=>[p.id,p]));
  tm.picked=tm.picked.filter(id=>byId.has(id));
  const picked=new Set(tm.picked), q=$('tmSearch').value.trim().toLowerCase();
  /* команды — только у тех, кто играет, и только среди выбранного числа команд */
  tm.cur=tm.cur||{}; Object.keys(tm.cur).forEach(id=>{ if(!picked.has(id)||tmTeamOf(id)<0) delete tm.cur[id]; });
  $('tmInfo').textContent=`Рейтинг новичка: ${tmNum(P.newbie)} — средний рейтинг людей в их первой игре. У постоянных игроков (от пяти игр) — ${P.avg}.`;
  $('tmCount').value=String(tm.count);
  $('tmPicked').value=picked.size+' '+plural(picked.size,'игрок','игрока','игроков');
  tmSizesRender(picked.size);
  $('tmMix').checked=tm.mix!==false;
  /* ИГРАЮТ — в порядке отметки, последний отмеченный сверху */
  $('tmPlayingH').textContent='ИГРАЮТ'+(picked.size?' · '+picked.size:'');
  $('tmPlaying').innerHTML=tm.picked.slice().reverse().map(id=>tmRow(byId.get(id),true)).join('')
    ||'<div class="arcinfo">Пока никого. Нажмите «Добавить игроков».</div>';
  $('tmPicker').classList.toggle('hidden',!tmOpen);
  /* та же кнопка сворачивает список, если передумали */
  $('btnTmOpen').textContent=tmOpen?'Свернуть список':'Добавить игроков';
  /* общий список — только те, кого ещё нет в игре */
  const typed=$('tmSearch').value.trim();
  if(tmOpen){
    const rows=all.filter(p=>!picked.has(p.id)&&!p.newbie&&(!q||p.name.toLowerCase().includes(q)));
    /* набрали имя, которого нет в списке, — сразу предлагаем добавить его новичком */
    const exact=typed&&all.some(p=>p.name.toLowerCase()===typed.toLowerCase());
    const lim=q?200:80;
    /* нашлись похожие — строка новичка после них, чтобы Enter брал найденного игрока */
    const add=typed&&!exact?`<div class="pitem tmadd" data-add="1"><span class="tmcheck">+</span><span class="nm">Добавить «${esc(typed)}» новичком<span class="psub">${rows.length?'если это не кто-то из найденных выше':'в списке игроков такого нет'}</span></span></div>`:'';
    $('tmList').innerHTML=rows.slice(0,lim).map(p=>tmRow(p,false)).join('')+add
      +(rows.length>lim?'<div class="arcinfo">Показаны не все — найдите человека поиском.</div>':'')
      +(!rows.length&&!typed?'<div class="arcinfo">Все игроки уже отмечены.</div>':'');
  }
  const click=(box)=>box.querySelectorAll('.pitem').forEach(el=>el.onclick=e=>{
    if(el.dataset.add){ tmAddNewbie(typed); return; }
    const pow=e.target.closest('[data-pow]'); if(pow){ tmEditPower(byId.get(pow.dataset.pow)); return; }
    const dot=e.target.closest('[data-team]');
    if(dot){ const id=dot.dataset.team, t=tmTeamOf(id)+1; if(t>=tm.count) delete tm.cur[id]; else tm.cur[id]=t; tmChanged(); return; }
    const del=e.target.closest('[data-del]');
    if(del){ const id=del.dataset.del; tm.picked=tm.picked.filter(x=>x!==id); tm.newbies=tm.newbies.filter(n=>n.id!==id); tmChanged(); return; }
    if(box.id!=='tmList') return;
    tm.picked=[...tm.picked,el.dataset.id];
    if(typed){ $('tmSearch').value=''; }
    tmChanged(); toast((byId.get(el.dataset.id)||{}).name+' — в игре');
    if(typed) $('tmSearch').focus();
  });
  click($('tmPlaying')); if(tmOpen) click($('tmList'));
  /* пожелания: выбирать можно только из отмеченных */
  const opts=tm.picked.map(id=>byId.get(id)).sort((a,b)=>a.name.localeCompare(b.name,'ru')).map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
  const keepA=$('tmWishA').value, keepB=$('tmWishB').value;
  $('tmWishA').innerHTML=opts; $('tmWishB').innerHTML=opts;
  if(keepA) $('tmWishA').value=keepA; if(keepB) $('tmWishB').value=keepB;
  $('btnTmWish').disabled=tm.picked.length<2;
  /* выбор держим, даже если игрока сегодня нет: в следующий раз сработает сам */
  const sp=tm.small&&byId.get(tm.small);
  $('tmSmall').innerHTML='<option value="">ни у кого</option>'+opts
    +(sp&&!picked.has(tm.small)?`<option value="${esc(sp.id)}">${esc(sp.name)} — сегодня не играет</option>`:'');
  $('tmSmall').value=sp?tm.small:'';
  $('tmWishes').innerHTML=tm.wishes.map((w,i)=>{const a=byId.get(w.a),b=byId.get(w.b),on=picked.has(w.a)&&picked.has(w.b);
    return `<div class="tmwish${on?'':' off'}"><span>${esc(a?a.name:'?')} ${w.type==='together'?'вместе с':'против'} ${esc(b?b.name:'?')}${on?'':' · кого-то нет в игре'}</span><button data-w="${i}" title="Убрать пожелание">✕</button></div>`;}).join('');
  $('tmWishes').querySelectorAll('[data-w]').forEach(b=>b.onclick=()=>{ tm.wishes.splice(+b.dataset.w,1); tmChanged(); });
  $('btnTmSplit').disabled=picked.size<tm.count;
  tmShow();
}
/* состав поменялся — прежнее деление уже не про этих людей */
function tmChanged(){ tmSave(); tmLast=null; tmVariant=0; tmSug=null; tmRender(); }
/* люди, их сила и пожелания для расчёта; null — размеры команд не сходятся (уже сказали) */
function tmArgs(){
  const byId=tmById(), picked=tm.picked.filter(id=>byId.has(id));
  const on=w=>picked.includes(w.a)&&picked.includes(w.b);
  let sizes=null;
  if(tm.sizes){ const s=tmSizesNow(), total=s.reduce((a,v)=>a+v,0);
    if(total!==picked.length){ toast(`Размеры команд в сумме ${total}, а играют ${picked.length}`); return null; }
    if(s.some(v=>v<1)){ toast('В каждой команде должен быть хотя бы один человек'); return null; }
    sizes=s; }
  return {byId,picked,items:picked.map(id=>({id,power:byId.get(id).power})),
    opts:{teams:tm.count,sizes,smallFor:tm.small||null,tierWeight:tm.mix===false?0:undefined,
      together:tm.wishes.filter(w=>w.type==='together'&&on(w)).map(w=>[w.a,w.b]),
      apart:tm.wishes.filter(w=>w.type==='apart'&&on(w)).map(w=>[w.a,w.b])}};
}
const tmHasTeams=()=>tm.picked.some(id=>tmTeamOf(id)>=0);
const tmSetCur=teams=>{ tm.cur={}; teams.forEach((l,t)=>l.forEach(id=>{ tm.cur[id]=t; })); };

function tmSplit(next){
  if(tm.picked.length<tm.count){ toast('Отметьте хотя бы '+tm.count+' игроков'); return; }
  /* команды уже играют (составлены вручную, доделаны или с прошлого раза) — не перемешать случайно */
  if(!next&&!tmLast&&tmHasTeams()&&!confirm('Поделить всех заново? Текущие команды перемешаются.\n\nЧтобы только добавить новых людей, оставив остальных на местах, — «Добавить новых в команды».')) return;
  const A=tmArgs(); if(!A) return;
  const variant=next?tmVariant+1:0;
  const res=GKCore.balanceTeams(A.items,{...A.opts,variant});
  if(!res){ toast('Не получилось поделить — проверьте пожелания'); return; }
  tmSetCur(res.teams); tmSave(); tmSug=null; tmLast=res; tmVariant=variant; tmRender();
  if(next&&res.variants<2) toast('Других вариантов с таким же балансом нет');
}
/* доделить, сохранив команды: новых — в команды, из старых двигаем как можно меньше */
function tmKeep(){
  const A=tmArgs(); if(!A) return;
  const r=GKCore.keepTeams(A.items,tm.cur,A.opts);
  if(!r){ toast('Отметьте хотя бы '+tm.count+' игроков'); return; }
  if(r.tooMany){ toast('Без команды слишком много людей — проще «Распределить» всех заново'); return; }
  if(!r.options.length){ toast('Без больших перестановок не получается — лучше «Распределить» заново'); return; }
  tmSug={kind:'keep',title:'Как добавить, почти никого не трогая',list:r.options}; tmShow(true);
}
/* усилить команду t: одна-две перестановки, от «чуть сильнее» до «намного сильнее» */
function tmBoost(t){
  const A=tmArgs(); if(!A) return;
  const list=GKCore.strengthenTeam(A.items,tm.cur,t,A.opts);
  if(!list.length){ toast('Не нашлось, как усилить, не нарушив пожеланий и размеров команд'); return; }
  tmSug={kind:'boost',team:t,title:'Как усилить: '+tmTeamName(t),list}; tmShow(true);
}
function tmShow(scroll){
  const box=$('tmResult'); if(!box) return;
  const byId=tmById(), picked=tm.picked.filter(id=>byId.has(id));
  const teams=[...Array(tm.count)].map(()=>[]), free=[];
  picked.forEach(id=>{ const t=tmTeamOf(id); (t<0?free:teams[t]).push(id); });
  if(teams.every(l=>!l.length)){ box.innerHTML=''; return; }
  const nm=id=>esc((byId.get(id)||{}).name||'?');
  const stat=l=>{ const s=l.reduce((a,id)=>a+byId.get(id).power,0); return {sum:Math.round(s),avg:l.length?s/l.length:0}; };
  const st=teams.map(stat), full=teams.map((l,i)=>i).filter(i=>teams[i].length);
  const spread=a=>a.length?Math.max(...a)-Math.min(...a):0;
  const diff=spread(full.map(i=>st[i].avg)), sumDiff=spread(full.map(i=>st[i].sum));
  const equal=spread(full.map(i=>teams[i].length))===0;
  const r=tmLast;
  const broken=r?r.broken.map(b=>`${nm(b.a)} ${b.type==='together'?'и':'против'} ${nm(b.b)}`):[];
  /* перестановки варианта: «Петя → Красные» (новый) или «Джамбо: Красные → Зелёные» */
  const chg=c=>c.from<0?`${nm(c.id)} → ${esc(tmTeamName(c.to))}`:`${nm(c.id)}: ${esc(tmTeamName(c.from))} → ${esc(tmTeamName(c.to))}`;
  const sugHead=o=>tmSug.kind==='keep'
    ?(o.moves?`${o.moves} ${plural(o.moves,'перемещение','перемещения','перемещений')}`:'Без перемещений')+` · разница средней силы ${tmNum(o.diff)} · суммы ${o.sumDiff}`
    :`Сила +${tmNum(o.gain)} · ${o.lead>=0?'перевес над соперником '+tmNum(o.lead):'всё ещё слабее на '+tmNum(-o.lead)}`;
  const sug=tmSug?`<div class="tmsug" id="tmSug"><div class="tmsughead"><b>${esc(tmSug.title)}</b><button class="tmdel" id="btnTmSugClose" title="Закрыть варианты">✕</button></div>
    ${tmSug.list.map((o,i)=>`<div class="tmsugitem"><div><b>${sugHead(o)}</b><span class="psub">${o.changes.map(chg).join('; ')||'всё остаётся как есть'}${o.bad?' · не все пожелания учтены':''}</span></div><button class="btn" data-apply="${i}">Применить</button></div>`).join('')}</div>`:'';
  box.innerHTML=`<div class="tmteams">${teams.map((t,i)=>`<div class="tmteam" style="border-color:${tmColor(i)}">
      <b style="color:${tmColor(i)}">${esc(tmTeamName(i))}</b><small>${t.length?`${t.length} ${plural(t.length,'игрок','игрока','игроков')} · средняя сила ${tmNum(st[i].avg)} · сумма ${st[i].sum}`:'пока никого'}</small>
      ${t.map(id=>byId.get(id)).sort((a,b)=>b.power-a.power).map(p=>`<div class="tmp"><span>${esc(p.name)}</span><i>${tmNum(p.power)}</i></div>`).join('')}
      ${full.length>=2&&t.length?`<button class="btn tmboost" data-boost="${i}">Усилить</button>`:''}
    </div>`).join('')}</div>
    ${free.length?`<div class="warnline"><span>Без команды: ${free.map(nm).join(', ')}</span></div>`:''}
    <div class="arcinfo">Разница средней силы: ${tmNum(diff)} · суммы: ${sumDiff}${equal?'':' (людей не поровну — у меньшей команды средняя выше, так и задумано)'}${r&&r.variants>1?` · вариант ${(tmVariant%r.variants)+1} из ${r.variants}`:''}</div>
    ${broken.length?`<div class="warnline">Не получилось учесть: ${broken.join('; ')}.</div>`:''}
    <button class="btn" id="btnTmKeep">${free.length?'Добавить новых в команды':'Подровнять, сохранив команды'}</button>
    ${sug}
    <div class="schedpair">${r?'<button class="btn" id="btnTmAgain">Другой вариант</button>':''}<button class="btn" id="btnTmCopy"${r?'':' style="grid-column:1/-1"'}>Скопировать для Телеграма</button></div>`;
  if(r) $('btnTmAgain').onclick=()=>tmSplit(true);
  $('btnTmKeep').onclick=tmKeep;
  box.querySelectorAll('[data-boost]').forEach(b=>b.onclick=()=>tmBoost(+b.dataset.boost));
  if(tmSug){
    $('btnTmSugClose').onclick=()=>{ tmSug=null; tmShow(); };
    box.querySelectorAll('[data-apply]').forEach(b=>b.onclick=()=>{ const o=tmSug.list[+b.dataset.apply];
      tmSetCur(o.teams); tmChanged(); toast(o.changes.length?'Команды обновлены':'Всё осталось как было'); });
    if(scroll) $('tmSug').scrollIntoView({block:'nearest',behavior:'smooth'});
  }
  $('btnTmCopy').onclick=()=>{
    const text=teams.map((t,i)=>t.length?tmTeamName(i)+':\n'+t.map(id=>byId.get(id)).sort((a,b)=>a.name.localeCompare(b.name,'ru')).map(p=>'— '+p.name).join('\n'):'').filter(Boolean).join('\n\n');
    navigator.clipboard.writeText(text).then(()=>toast('Составы скопированы')).catch(()=>prompt('Составы:',text));
  };
}

$('tmSearch').oninput=tmRender;
$('tmMix').onchange=()=>{ tm.mix=$('tmMix').checked; tmChanged(); };
/* свои размеры: по полю на команду; по умолчанию — поровну от числа играющих */
function tmSizesNow(){ return [...$('tmSizes').querySelectorAll('input')].map(i=>parseInt(i.value,10)||0); }
function tmSizesRender(n){
  $('tmSizeMode').value=tm.sizes?'own':'';
  $('tmSizes').classList.toggle('hidden',!tm.sizes);
  if(!tm.sizes){ $('tmSizes').innerHTML=''; return; }
  if(tm.sizes.length!==tm.count) tm.sizes=[...Array(tm.count).keys()].map(t=>Math.floor(n/tm.count)+(t<n%tm.count?1:0));
  const total=tm.sizes.reduce((a,v)=>a+v,0);
  const name=i=>(GKCore.teams[TEAM_ORDER[i]]||{}).name||('Команда '+(i+1));
  $('tmSizes').innerHTML=`<div class="tmsizerow">${tm.sizes.map((v,i)=>`<div class="field"><label>${esc(name(i)).toUpperCase()}</label><input type="number" inputmode="numeric" min="1" value="${v}" data-i="${i}"></div>`).join('')}</div>
    <div class="${total===n?'arcinfo':'warnline'}">В сумме ${total} из ${n} ${plural(n,'играющего','играющих','играющих')}${total===n?'':' — поправьте размеры'}.</div>`;
  $('tmSizes').querySelectorAll('input').forEach(inp=>inp.onchange=()=>{ tm.sizes[+inp.dataset.i]=Math.max(1,parseInt(inp.value,10)||1); tmChanged(); });
}
$('tmSizeMode').onchange=()=>{ tm.sizes=$('tmSizeMode').value?[]:null; if(tm.sizes){ const n=tm.picked.length; tm.sizes=[...Array(tm.count).keys()].map(t=>Math.floor(n/tm.count)+(t<n%tm.count?1:0)); } tmChanged(); };
$('tmSmall').onchange=()=>{ tm.small=$('tmSmall').value; tmChanged(); };
$('tmCount').onchange=()=>{ tm.count=+$('tmCount').value; tmChanged(); };
$('btnTmSplit').onclick=()=>tmSplit(false);
$('btnTmClear').onclick=()=>{ if(tm.picked.length&&!confirm('Снять отметки со всех игроков и убрать добавленных новичков?')) return; tm.picked=[]; tm.newbies=[]; tm.cur={}; tmChanged(); };
/* своя сила игрока: пустое поле — вернуть расчётную */
function tmEditPower(p){
  if(!p) return;
  const auto=p.manual?p.auto:p.power;
  const v=prompt(`Сила игрока ${p.name}. Расчётная — ${tmNum(auto)}. Пустое поле вернёт расчётную.`,p.manual?tmNum(p.power):'');
  if(v===null) return;
  tm.power=tm.power||{};
  const n=parseFloat(String(v).replace(',','.'));
  if(!String(v).trim()) delete tm.power[p.id];
  else if(Number.isFinite(n)&&n>=0&&n<=1000) tm.power[p.id]=Math.round(n*10)/10;
  else { toast('Нужно число, например 85'); return; }
  tmChanged();
}
function tmAddNewbie(name){
  name=String(name||'').trim(); if(!name) return;
  const id='new:'+Date.now().toString(36);
  tm.newbies.push({id,name}); tm.picked.push(id);
  $('tmSearch').value=''; tmChanged(); toast(name+' — новичок, в игре');
}
/* имя из поиска, если набрано; иначе спрашиваем */
$('btnTmOpen').onclick=()=>{ if(tmOpen){ $('btnTmDone').click(); return; } tmOpen=true; tmRender(); $('tmSearch').focus(); };
$('btnTmDone').onclick=()=>{ tmOpen=false; $('tmSearch').value=''; tmRender(); $('tmPlayingH').scrollIntoView({block:'start',behavior:'smooth'}); };
$('btnTmNew').onclick=()=>tmAddNewbie($('tmSearch').value.trim()||prompt('Имя новичка')||'');
$('tmSearch').onkeydown=e=>{ if(e.key!=='Enter') return; const el=$('tmList').querySelector('.pitem'); if(el) el.click(); };
$('btnTmWish').onclick=()=>{
  const a=$('tmWishA').value,b=$('tmWishB').value,type=$('tmWishType').value;
  if(!a||!b||a===b){ toast('Выберите двух разных игроков'); return; }
  tm.wishes=tm.wishes.filter(w=>!((w.a===a&&w.b===b)||(w.a===b&&w.b===a)));
  tm.wishes.push({a,b,type}); tmChanged();
};
