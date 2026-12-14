'use strict';
/* ============================================================
   РАСПИСАНИЕ ОТКРЫТЫХ ИГР — коллекция events в Firestore.
   Её читают сайт клуба (gorny-kot.pages.dev, через REST) и страница игроков,
   поэтому схема полей зафиксирована: date "YYYY-MM-DD", time/end "HH:MM",
   place, title, price, capacity, going, maybe, note, link, status, updatedAt.
   Числа пишем целыми числами, не строками.
   Онлайн-записи нет: ведущий кнопками +1/−1 меняет счётчики. Счётчики меняем
   через increment, а не перезаписью: два ведущих жмут одновременно — ничего
   не теряется. Firestore сам сразу показывает новое значение и сам же
   откатывает его, если сервер отказал.
   Без связи показываем последнюю загруженную версию, а менять не даём:
   очередь, как у игр, тут не нужна — счётчик проще нажать ещё раз.
   ============================================================ */
let schedEvents=[], schedLive=false, schedError='', schedUnsub=null, schedShowPast=false, schedEditing=null;
const SCHED_CACHE='gk_events_v1';
const SCHED_PLACES=['legendary','crystal-trout','lego-city'];
const SCHED_TG='https://t.me/Batumilazer';

try{ const raw=store.get(SCHED_CACHE); if(raw) schedEvents=JSON.parse(raw)||[]; }catch(e){}

function schedReason(e){
  const c=e&&e.code||'';
  if(c==='permission-denied') return 'сервер не дал доступа. Если это первое включение расписания — выложите новые правила базы в Firebase Console.';
  if(c==='unavailable'||c==='deadline-exceeded') return 'нет связи с сервером.';
  if(c==='unauthenticated') return 'вход ведущего истёк, войдите заново в «Архив → Общая база».';
  return (e&&(e.code||e.message))||'неизвестная ошибка';
}
/* Подписка на коллекцию: изменения другого ведущего видны сразу. */
function schedStart(){
  if(!fbDb||schedUnsub) return;
  schedError='';
  schedUnsub=fbDb.collection('events').onSnapshot(snap=>{
    /* без сети Firestore может прислать пустой список «из кэша» — не затираем им сохранённый */
    if(snap.metadata.fromCache){ schedLive=false; if(snap.empty){ schedRender(); return; } }
    else schedLive=true;
    schedError='';
    schedEvents=snap.docs.map(d=>({...d.data(),id:d.id}));
    store.set(SCHED_CACHE,JSON.stringify(schedEvents));
    schedRender();
  },err=>{ schedLive=false; schedUnsub=null; schedError=schedReason(err); schedRender(); });
}
document.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='visible'&&fbDb&&!schedUnsub) schedStart(); });
window.addEventListener('online',()=>{ if(fbDb&&!schedUnsub) schedStart(); schedRender(); });
window.addEventListener('offline',()=>schedRender());

/* Почему сейчас нельзя менять расписание; пустая строка — можно. */
function schedBlocked(){
  if(!fbUser) return 'Смотреть расписание можно без входа. Чтобы менять его, войдите как ведущий в «Архив → Общая база».';
  if(!fbDb||!schedLive||!navigator.onLine) return 'Нет связи с сервером — показано последнее загруженное расписание. Менять его можно, когда появится сеть.';
  return '';
}
/* Запись на сервер не должна висеть молча: без ответа 15 секунд — говорим об этом. */
async function schedWrite(job,ok){
  const why=schedBlocked(); if(why){ toast(why); return false; }
  let timer;
  const slow=new Promise(r=>{ timer=setTimeout(()=>r('slow'),15000); });
  try{
    const res=await Promise.race([job(),slow]);
    if(res==='slow'){ toast('Сервер долго не отвечает. Изменение уйдёт, когда восстановится связь.'); return false; }
    if(ok) toast(ok); return true;
  }catch(e){ toast('Не сохранилось: '+schedReason(e)); return false; }
  finally{ clearTimeout(timer); }
}
function schedBump(id,field,d){
  const e=schedEvents.find(x=>x.id===id); if(!e) return;
  if((+e[field]||0)+d<0) return;
  schedWrite(()=>fbDb.collection('events').doc(id).update({[field]:firebase.firestore.FieldValue.increment(d),updatedAt:Date.now()}));
}

const schedPlural=(n,one,few,many)=>n%10===1&&n%100!==11?one:n%10>=2&&n%10<=4&&(n%100<10||n%100>=20)?few:many;
function schedItem(e,today){
  const f=GKCore.eventFill(e), off=e.status==='cancelled', past=e.date<today, locked=!!schedBlocked();
  const time=(e.time||'')+(e.end?'–'+e.end:'');
  const meta=[time,GKCore.eventPlace(e.place),e.price?e.price+'\u00a0₾':''].filter(Boolean).join(' · ');
  const left=f.left===null?'Без ограничения мест':f.left?`Осталось ${f.left} ${schedPlural(f.left,'место','места','мест')} из ${f.cap}`:`Мест нет · всего ${f.cap}`;
  const counter=(field,label,v)=>`<div class="schedcnt"><span>${label}</span>
    <button data-id="${esc(e.id)}" data-f="${field}" data-d="-1" ${locked||v<=0?'disabled':''} aria-label="${label}: минус один">−1</button>
    <b>${v}</b>
    <button data-id="${esc(e.id)}" data-f="${field}" data-d="1" ${locked?'disabled':''} aria-label="${label}: плюс один">+1</button></div>`;
  return `<div class="schedit${off?' off':''}${past?' past':''}">
    <div class="schedtop">
      <div class="scheddate"><b>${esc(GKCore.eventDate(e.date,{day:'numeric'}))}</b><span>${esc(GKCore.eventDate(e.date,{month:'short'}).replace('.',''))}</span><small>${esc(GKCore.eventDate(e.date,{weekday:'short'}))}</small></div>
      <div class="schedmain"><b>${esc(e.title||'Открытая игра')}${off?' <em>ОТМЕНЕНА</em>':''}</b><span>${esc(meta)}</span>${e.note?`<small>${esc(e.note)}</small>`:''}</div>
      <button class="schedopen" data-edit="${esc(e.id)}">Изменить</button>
    </div>
    ${off?`<button class="btn" data-restore="${esc(e.id)}" ${locked?'disabled':''}>Вернуть игру в расписание</button>`:`
    ${f.cap?`<div class="schedbar"><span style="width:${f.pct}%"></span><span class="maybe" style="width:${f.pctMaybe}%"></span></div>`:''}
    <div class="schedcnts">${counter('going','ЗАПИСАЛИСЬ',f.going)}${counter('maybe','ДУМАЮТ',f.maybe)}</div>
    <div class="schedleft">${esc(left)}</div>`}
  </div>`;
}
function schedRender(){
  const box=$('schedList'); if(!box) return;
  const today=GKCore.eventToday(), why=schedBlocked();
  const all=schedEvents.filter(e=>e&&e.date).sort(GKCore.eventSort);
  const next=all.filter(e=>e.date>=today), past=all.filter(e=>e.date<today).reverse();
  const shown=GKCore.upcomingEvents(all,today).length;
  $('schedInfo').textContent=schedError?'Расписание не загрузилось: '+schedError+(schedEvents.length?' Показано последнее загруженное.':'')
    :why||(shown?`На сайте и странице игроков видно ближайших игр: ${shown}.`:'Ближайших игр нет — добавьте игру, и она появится на сайте клуба.');
  $('btnSchedNew').disabled=!!why;
  let html=next.length?next.map(e=>schedItem(e,today)).join(''):'<div class="empty">Ближайших игр в расписании нет.</div>';
  if(schedShowPast&&past.length) html+='<h3>ПРОШЕДШИЕ</h3>'+past.map(e=>schedItem(e,today)).join('');
  box.innerHTML=html;
  $('btnSchedPast').classList.toggle('hidden',!past.length);
  $('btnSchedPast').textContent=schedShowPast?'Скрыть прошедшие':`Показать прошедшие (${past.length})`;
  box.querySelectorAll('[data-f]').forEach(b=>b.onclick=()=>schedBump(b.dataset.id,b.dataset.f,+b.dataset.d));
  box.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>schedOpen(b.dataset.edit));
  box.querySelectorAll('[data-restore]').forEach(b=>b.onclick=()=>schedWrite(()=>fbDb.collection('events').doc(b.dataset.restore).update({status:'open',updatedAt:Date.now()}),'Игра снова в расписании'));
  /* открытую в форме игру удалил другой ведущий — форму закрываем */
  if(schedEditing&&!schedEvents.some(e=>e.id===schedEditing)) schedClose();
  else if(schedEditing) schedFormButtons();
}

/* ---------- форма ---------- */
function schedFormButtons(){
  const e=schedEvents.find(x=>x.id===schedEditing), locked=!!schedBlocked();
  $('schedFormTitle').textContent=e?'ИГРА '+GKCore.eventDate(e.date,{day:'numeric',month:'long'}).toUpperCase():'НОВАЯ ИГРА';
  ['btnEvDup','btnEvCancel','btnEvDel'].forEach(id=>$(id).classList.toggle('hidden',!e));
  $('btnEvCancel').textContent=e&&e.status==='cancelled'?'Вернуть игру в расписание':'Отменить игру';
  ['btnEvSave','btnEvDup','btnEvCancel','btnEvDel'].forEach(id=>{$(id).disabled=locked;});
}
function schedOpen(id){
  const e=id?schedEvents.find(x=>x.id===id):null;
  schedEditing=e?e.id:null;
  const place=e?String(e.place||''):'legendary', known=SCHED_PLACES.includes(place);
  $('evDate').value=e?e.date:GKCore.eventToday();
  $('evTime').value=e?e.time||'':'19:00';
  $('evEnd').value=e?e.end||'':GKCore.eventEnd('19:00');
  $('evPlace').value=known?place:'other';
  $('evPlaceOther').value=known?'':place;
  $('evPlaceOtherBox').classList.toggle('hidden',known);
  $('evPrice').value=e?e.price??'':30;
  $('evCapacity').value=e?e.capacity??'':24;
  $('evTitle').value=e?e.title||'':'';
  $('evNote').value=e?e.note||'':'';
  $('evLink').value=e?e.link||'':'';
  $('evEnd').dataset.auto=e?'':'1';
  schedFormButtons();
  $('schedForm').classList.remove('hidden');
  $('schedForm').scrollIntoView({behavior:'smooth',block:'start'});
}
function schedClose(){ schedEditing=null; $('schedForm').classList.add('hidden'); }
/* Поля формы → поля документа. null — поле пустое (при правке оно удаляется). */
function schedFormRead(){
  const date=$('evDate').value, time=$('evTime').value;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^\d{2}:\d{2}$/.test(time)){ toast('Укажите дату и время начала'); return null; }
  const place=$('evPlace').value==='other'?$('evPlaceOther').value.trim():$('evPlace').value;
  if(!place){ toast('Укажите место'); return null; }
  const int=id=>{ const n=parseInt($(id).value,10); return Number.isFinite(n)&&n>0?n:null; };
  const text=id=>$(id).value.trim()||null;
  let link=text('evLink');
  if(link&&link.startsWith('@')) link='https://t.me/'+link.slice(1);
  else if(link&&!/^https?:\/\//i.test(link)) link='https://'+link;
  return {date,time,end:$('evEnd').value||null,place,title:text('evTitle'),price:int('evPrice'),capacity:int('evCapacity'),note:text('evNote'),link};
}
const schedClean=o=>Object.fromEntries(Object.entries(o).filter(([,v])=>v!==null&&v!==undefined));
async function schedSave(){
  const data=schedFormRead(); if(!data) return;
  const id=schedEditing, col=()=>fbDb.collection('events');
  let ok;
  if(id){
    /* счётчики и отмену форма не трогает: их меняют кнопки, в том числе у другого ведущего */
    const del=firebase.firestore.FieldValue.delete();
    const upd=Object.fromEntries(Object.entries(data).map(([k,v])=>[k,v===null?del:v]));
    ok=await schedWrite(()=>col().doc(id).update({...upd,updatedAt:Date.now()}),'Игра сохранена');
  }else ok=await schedWrite(()=>col().add({...schedClean(data),going:0,maybe:0,status:'open',updatedAt:Date.now()}),'Игра добавлена в расписание');
  if(ok) schedClose();
}
async function schedDuplicate(){
  const data=schedFormRead(); if(!data) return;
  const copy={...schedClean(data),date:GKCore.eventShift(data.date,7),going:0,maybe:0,status:'open',updatedAt:Date.now()};
  if(await schedWrite(()=>fbDb.collection('events').add(copy),'Копия создана: '+GKCore.eventDate(copy.date,{weekday:'short',day:'numeric',month:'long'}))) schedClose();
}
async function schedToggleCancel(){
  const e=schedEvents.find(x=>x.id===schedEditing); if(!e) return;
  const off=e.status==='cancelled';
  if(!off&&!confirm(`Отменить игру ${GKCore.eventDate(e.date,{day:'numeric',month:'long'})}? Она пропадёт с сайта, вернуть можно здесь же.`)) return;
  if(await schedWrite(()=>fbDb.collection('events').doc(e.id).update({status:off?'open':'cancelled',updatedAt:Date.now()}),off?'Игра снова в расписании':'Игра отменена')) schedClose();
}
async function schedDelete(){
  const e=schedEvents.find(x=>x.id===schedEditing); if(!e) return;
  if(!confirm(`Удалить игру ${GKCore.eventDate(e.date,{day:'numeric',month:'long'})} из расписания совсем? Это нельзя отменить.`)) return;
  if(await schedWrite(()=>fbDb.collection('events').doc(e.id).delete(),'Игра удалена')) schedClose();
}

$('btnSchedNew').onclick=()=>schedOpen(null);
$('btnSchedPast').onclick=()=>{ schedShowPast=!schedShowPast; schedRender(); };
$('btnEvSave').onclick=schedSave;
$('btnEvDup').onclick=schedDuplicate;
$('btnEvCancel').onclick=schedToggleCancel;
$('btnEvDel').onclick=schedDelete;
$('btnEvClose').onclick=schedClose;
$('evPlace').onchange=()=>{ const other=$('evPlace').value==='other'; $('evPlaceOtherBox').classList.toggle('hidden',!other); if(other) $('evPlaceOther').focus(); };
/* конец по умолчанию — через 2 часа после начала, пока его не меняли руками */
$('evTime').oninput=()=>{ if($('evEnd').dataset.auto==='1'||!$('evEnd').value) { $('evEnd').value=GKCore.eventEnd($('evTime').value); $('evEnd').dataset.auto='1'; } };
$('evEnd').oninput=()=>{ $('evEnd').dataset.auto=''; };
schedRender();
if(fbDb) schedStart();
