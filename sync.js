/* Firebase transport. Local changes are saved before any network operation. */
/* ---------- Что устройство уже знает о сервере (хранится здесь же) ----------
   Раньше каждое открытие скачивало всю базу: всех игроков, все игры и каждое фото
   отдельным запросом, а каждая отправка заново читала весь справочник и проверяла
   все фото архива. Это тысячи чтений на одно открытие — дневной лимит Firestore
   кончался за пару десятков открытий. Теперь:
   cur — до какого времени записи (поле updated) коллекция уже прочитана; дальше
     читаем только записанное позже, с запасом SYNC_MARGIN на неточные часы устройств;
   full — когда игры и игроков читали целиком: раз в неделю (и по кнопке «Загрузить
     с сервера») читаем полностью — на случай записей старыми версиями без updated;
   srvPlayers — профили, которые точно есть на сервере: справочник целиком для
     отправки больше не читаем;
   photoSig — отпечаток фото, которое лежит на сервере: если местное такое же,
     его не отправляем и даже не проверяем;
   miss — фото, которых на сервере нет: спрашиваем о них не чаще раза в неделю. */
const SYNC_STORE='gk_sync_meta_v1',SYNC_MARGIN=10*60e3,SYNC_WEEK=7*864e5;
let syncMeta=null,syncMetaT=null;
async function syncMetaLoad(){
  if(syncMeta)return syncMeta;let d=null;try{d=await BIG.get(SYNC_STORE);}catch(e){}
  syncMeta={cur:{},full:0,baseline:false,srvPlayers:[],photoSig:{},miss:{},seen:{},...(d&&typeof d==='object'?d:{})};
  if(!syncMeta.seen)syncMeta.seen={};
  return syncMeta;
}
function syncMetaSave(){clearTimeout(syncMetaT);syncMetaT=setTimeout(()=>{if(syncMeta)BIG.set(SYNC_STORE,syncMeta);},300);}
/* отпечаток фото: длина и хвост картинки и миниатюры, кадрирование. Время правки
   не входит — одинаковые фото с разным временем одинаковы */
function photoSig(ph){return ph&&ph.src?[ph.src.length,ph.src.slice(-48),ph.thumb?ph.thumb.length:0,ph.thumb?ph.thumb.slice(-24):'',ph.zoom,ph.ox,ph.oy].join('|'):'';}
let syncChain=Promise.resolve(),syncTimer=null;
/* roundFoes — личные счёты по раундам. Они весят больше самой игры, а страница
   игроков грузит игры пачками по сорок, поэтому в документ игры не идут:
   отправляем их отдельным документом в rounds и читаем только по запросу. */
function cleanGame(g){const d=JSON.parse(JSON.stringify(g));for(const k of ['sync','published','syncError','conflictRemote','baseUpdatedAt','fingerprint','_profileIds','roundFoes','publishedRounds','evSent','syncErrorText'])delete d[k];return d;}
/* Лишних обращений к серверу не делаем: документ раундов удаляем только если
   он там действительно был.
   Разбор игры (время, смерти, соперники) идёт в тот же документ раундов:
   игроки открывают его вместе с подробностями. Сами события — отдельным
   документом «<id>__ev»: страница игроков их не читает, они нужны ведущему,
   чтобы пересчитать разбор с другого устройства. Отправляем их один раз. */
async function sendRoundFoes(g,id){
  const rows=(g.roundFoes||[]).filter(r=>r&&Object.keys(r).length),ref=fbDb.collection('rounds').doc(id);
  const analysis=await BIG.get('gk_an_'+g.uid);
  if(rows.length||analysis){
    /* разбор — одной строкой JSON: это тысячи мелких полей, а у Firestore лимит
       на число индексируемых полей в документе и запрет на массив в массиве */
    await ref.set({uid:g.uid,docId:id,kind:g.kind||'open',rounds:g.roundFoes||[],analysisJson:analysis?JSON.stringify(analysis):'',updatedAt:g.updatedAt||Date.now()});
    g.publishedRounds=true;
  }
  else if(g.publishedRounds){ await ref.delete().catch(()=>{}); g.publishedRounds=false; }
  if(!g.evSent){
    const ev=await BIG.get('gk_ev_'+g.uid);
    if(ev){ await fbDb.collection('rounds').doc(id+'__ev').set({uid:g.uid,docId:id,kind:g.kind||'open',ev,updatedAt:Date.now()}); g.evSent=true; }
  }
}
/* Одна и та же ли это игра по содержанию. Не сравниваем время правки, служебные
   поля отправки и то, что каждое устройство досчитывает само: награды за всё
   время (их пересчитывает каждый ведущий после загрузки архива) и исходные цифры
   огня по своим. Иначе два устройства, ничего не меняя руками, ловят «конфликт». */
const SYNC_META=['updatedAt','updated','docId','playerIds','dateKey','_deleted','norms','published','publishedKind','saved','sync','syncError','syncErrorText','conflictRemote','baseUpdatedAt','fingerprint','_profileIds','roundFoes','publishedRounds','evSent','facts'];
function canon(v){if(Array.isArray(v))return '['+v.map(canon).join(',')+']';if(v&&typeof v==='object')return '{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+canon(v[k])).join(',')+'}';return JSON.stringify(v);}
function gameEssence(g){
  const d=JSON.parse(JSON.stringify(g||{}));SYNC_META.forEach(k=>delete d[k]);
  (d.players||[]).forEach(p=>{p.awards=(p.awards||[]).filter(a=>!a.life);delete p.ffBase;});
  return canon(d);
}
function sameGame(a,b){try{return gameEssence(a)===gameEssence(b);}catch(e){return false;}}
function docId(g){return GKCore.safeId(typeof g==='string'?g:g.uid||g.gid);}
function queueSync(){if(!fbUser)return;clearTimeout(syncTimer);syncTimer=setTimeout(()=>fbPush(true),1000);}
function touchGame(g){g.updatedAt=Date.now();g.sync='pending';arcSave();queueSync();}
/* Интересные факты считаются из разбора, а он тяжёлый и лежит отдельно. Чтобы
   игрокам не качать его ради четырёх строк, ведущий кладёт выбранные факты
   обычным текстом прямо в документ игры. Если разбора этой игры на устройстве
   нет (архив скачан с сервера), а он у игры бывает, — не трогаем факты на
   сервере: иначе остались бы одни заметки по счёту. */
async function gameFacts(g,remote){
  try{
    const an=await BIG.get('gk_an_'+g.uid);
    if(an||!(g.roundStats||[]).some(r=>r.nums))return {facts:GKAnalysis.shownFacts(an||null,g,4).map(GKAnalysis.plain)};
  }catch(e){}
  return remote&&remote.uid===g.uid&&Array.isArray(remote.facts)?{facts:remote.facts}:{};
}
async function sendGame(g){
  /* прежний адрес — только настоящий: у игр, сохранённых в архив до первой
     отправки, он мог остаться пустым, и удаление «старой копии» падало */
  const id=docId(g),col=COL(g),prev=g.published||(g.docId?{id:g.docId,col:g.publishedKind==='private'?'private':col}:null);
  const old=prev&&prev.id?prev:null;
  const revision=g.updatedAt||Date.now();g.sync='uploading';arcRender();
  try{
    const current=await fbDb.collection(col).doc(id).get();
    if(current.exists&&current.data().uid===g.uid&&current.data()._deleted&&(current.data().updatedAt||0)>=(g.updatedAt||0)){
      if(!(archive.deleted||[]).some(x=>x.uid===g.uid))(archive.deleted||(archive.deleted=[])).push({...current.data(),synced:true});
      archive.games=archive.games.filter(x=>x.uid!==g.uid);arcSave();arcRender();return true;
    }
    let revision2=revision;
    if(current.exists&&current.data().uid===g.uid&&!current.data()._deleted){const remote=current.data();if((g.baseUpdatedAt!==undefined&&remote.updatedAt!==g.baseUpdatedAt&&remote.updatedAt!==revision)||(g.baseUpdatedAt===undefined&&(remote.updatedAt||0)>revision)){
      /* на сервере то же самое, только с другим временем правки — это не конфликт */
      if(sameGame(remote,g)){revision2=Math.max(revision,remote.updatedAt||0);g.updatedAt=revision2;}
      else{g.conflictRemote=remote;throw Error('conflict');}}}
    const payload=Object.assign(cleanGame(g),{docId:id,playerIds:[...new Set(g.players.map(p=>p.pid).filter(Boolean))],dateKey:(g.date||'').split('.').reverse().join('-'),updatedAt:revision2,updated:Date.now(),_deleted:false,norms:normsFor(g.kind||'open',g)},await gameFacts(g,current.exists?current.data():null));
    await fbDb.collection(col).doc(id).set(payload);
    /* Игра уже на сервере — запоминаем это сразу. Раньше сбой на следующих шагах
       (подробности раундов, разбор) помечал всю отправку ошибкой: игра на сайте
       была, а приложение считало её неотправленной и не давало ссылку. */
    g.docId=id;g.published={id,col};g.publishedKind=g.kind||'open';g.baseUpdatedAt=revision2;delete g.conflictRemote;
    try{ await sendRoundFoes(g,id); }catch(e){ throw Object.assign(e,{stage:'rounds'}); }
    if(old&&(old.id!==id||old.col!==col)){await fbDb.collection(old.col).doc(old.id).delete();if(old.id!==id){if(g.publishedRounds)await fbDb.collection('rounds').doc(old.id).delete().catch(()=>{});await fbDb.collection('rounds').doc(old.id+'__ev').delete().catch(()=>{});}}
    g.sync=g.updatedAt===revision2?'synced':'pending';g.syncError='';g.syncErrorText='';arcSave();arcRender();archiveState();return true;
  }catch(e){g.sync='error';g.syncError=e.code||e.message;g.syncErrorText=(e.stage==='rounds'?'rounds: ':'')+String(e.message||'').slice(0,300);arcSave();arcRender();return false;}
}
/* Причина ошибки отправки — словами, чтобы ведущий видел её на телефоне,
   а не только в подсказке при наведении мыши. */
function syncReason(g){
  const c=g.syncError||'',m=g.syncErrorText||'',rounds=m.startsWith('rounds: ');
  const tail=rounds?' Сама игра опубликована, ссылка работает; подробности раундов уйдут при следующей отправке.':'';
  if(c==='conflict')return 'Эту игру уже изменили на другом устройстве (другой ведущий). Нажмите «!» у игры и выберите, какую версию оставить.';
  if(c==='permission-denied')return 'Сервер не дал записать: этот аккаунт не в списке ведущих.'+tail;
  if(c==='unauthenticated')return 'Вход ведущего истёк — войдите заново в «Архив → Общая база».';
  if(c==='resource-exhausted')return 'Сервер исчерпал дневной лимит записей — повторите позже.'+tail;
  if(c==='unavailable'||c==='deadline-exceeded')return 'Нет связи с сервером — повторите отправку.'+tail;
  if(c==='invalid-argument')return 'Сервер отклонил данные: '+m.replace(/^rounds: /,'')+tail;
  return 'Ошибка отправки: '+(m.replace(/^rounds: /,'')||c)+tail;
}
async function fbPushOne(g,quiet,withMedia=true){
  if(!fbDb||!fbUser||!g)return false;
  const run=()=>sendGame(g);const task=syncChain.then(run,run);syncChain=task.catch(()=>{});const ok=await task;
  if(ok){if(withMedia){if(!await fbPushProfiles()){if(!quiet)toast('Игра отправлена, но справочник не отправлен.');return false;}try{await fbPushPhotos(g.players);}catch(e){fbState(e.message);if(!quiet)toast('Игра отправлена, но часть фотографий не отправлена.');return false;}}if(!quiet)toast('Игра и фотографии опубликованы');}
  else toast((g.docId?'Игра на сервере, но отправлена не полностью. ':'Не удалось опубликовать игру. ')+syncReason(g));return ok;
}
async function fbPushProfiles(includeLegacy=false,onlyPids=null){
  if(!fbDb||!fbUser)return;
  const M=await syncMetaLoad(),known=new Set(M.srvPlayers);
  try{
    /* Обычная отправка справочник не читает: отправляем изменённые здесь профили и те,
       которых на сервере ещё нет. Читаем, только пока устройство ни разу не загрузило
       справочник целиком, по кнопке «Синхронизировать» (includeLegacy) и при отправке
       одного игрока — там не публикуем неизменённую местную копию поверх более новой. */
    const read=includeLegacy||!!onlyPids||!M.baseline;
    const remote=new Map();
    if(onlyPids){for(const pid of onlyPids){const d=await fbDb.collection('players').doc(GKCore.safeId(pid)).get();if(d.exists)remote.set(pid,d.data());}}
    else if(read)(await fbDb.collection('players').get()).forEach(d=>{const p=d.data();remote.set(p.pid,p);});
    remote.forEach((_,pid)=>known.add(pid));
    const onServer=pid=>read?remote.has(pid):known.has(pid);
    const list=Object.values(players).filter(p=>(!onlyPids||onlyPids.has(p.pid))&&(p._syncPending||!onServer(p.pid)||(includeLegacy&&p._syncPending===undefined&&(p.updatedAt||0)>=(remote.get(p.pid).updatedAt||0)&&profileContent(p)!==profileContent(remote.get(p.pid)))));
    for(let i=0;i<list.length;i+=400){const batch=fbDb.batch(),sent=list.slice(i,i+400).map(p=>({p,content:profileContent(p)}));sent.forEach(({p})=>batch.set(fbDb.collection('players').doc(GKCore.safeId(p.pid)),{pid:p.pid,name:p.name,aliases:p.aliases||[],gear:p.gear||'',note:p.note||'',mergedInto:p.mergedInto||null,updatedAt:p.updatedAt||Date.now(),updated:Date.now(),_deleted:!!p._deleted}));await batch.commit();sent.forEach(({p,content})=>{known.add(p.pid);if(profileContent(p)===content)p._syncPending=false;});}
    if(!onlyPids&&read)M.baseline=true;
    M.srvPlayers=[...known];syncMetaSave();
    await plSave(false);return true;
  }
  catch(e){fbState('Игры сохранены; справочник не отправлен: '+(e.code||e.message));return false;}
}
async function fbPushPlayer(pid){
  if(!fbDb||!fbUser){toast('Войдите как ведущий в «Архив → Общая база», затем отправьте игрока.');return false;}
  if(!players[pid])return false;
  clearTimeout(syncTimer);
  const ids=new Set([pid]);Object.values(players).filter(p=>p.mergedInto===pid).forEach(p=>ids.add(p.pid));
  const related=archive.games.filter(g=>g.sync!=='synced'&&((g._profileIds||[]).some(id=>ids.has(id))||(g.players||[]).some(p=>ids.has(p.pid))));
  related.forEach(g=>(g._profileIds||[]).forEach(id=>ids.add(id)));
  try{
    /* Профиль и его фото от игр не зависят: раньше любая связанная игра с конфликтом
       (архив устройства отстал от телефона) останавливала отправку, и правка фото
       профиля так и не уходила. Теперь профиль и фото уходят всегда, игры — отдельно. */
    let gamesFailed=0;
    for(const g of related)if(!await fbPushOne(g,true,false))gamesFailed++;
    if(!await fbPushProfiles(true,ids)){toast('Профиль не отправлен. Проверьте сообщение в общей базе.');return false;}
    await fbPushPhotos([...related.flatMap(g=>g.players||[]),...[...ids].filter(id=>players[id]).map(id=>({pid:id,name:players[id].name}))]);
    fbState('Игрок отправлен: '+players[pid].name);
    if(gamesFailed){toast(`Профиль и фото отправлены. Связанных игр не отправлено: ${gamesFailed} — причина у игры в архиве (знак «!»)`);return false;}
    toast('Игрок отправлен'+(related.length?` · связанных игр: ${related.length}`:''));return true;
  }catch(e){fbState('Игрок отправлен не полностью: '+(e.code||e.message));toast('Часть изменений игрока не отправлена. Повторите отправку.');return false;}
}
async function fbPushPhotos(rows){
  if(!fbDb||!fbUser)return 0;
  const M=await syncMetaLoad();
  const list=rows||archive.games.flatMap(g=>g.players||[]),keys=new Set([...list.flatMap(p=>[p.pid||photoKey(p.name),p.photoKey].filter(Boolean)),...(!rows?Object.keys(players):[])]);let n=0,failed=0,adopted=0;
  for(const k of keys){const ph=photos[k]||photos[photoKey(list.find(p=>p.pid===k)?.name)];if(!ph?.src)continue;
    const id=GKCore.safeId(k);
    /* на сервере уже ровно это фото — ни отправлять, ни проверять нечего */
    if(M.photoSig[id]===photoSig(ph))continue;
    try{const ref=fbDb.collection('photos').doc(id),snap=await ref.get(),remote=snap.exists?snap.data():null;
      /* Чужая копия новее — свою не навязываем, а берём её: иначе проверяли бы
         это фото при каждой отправке. Исключение: если картинка там та же самая,
         а миниатюры нет, миниатюру дослать можно — это не перезапись. */
      if(remote&&(remote.updatedAt||remote.updated||0)>(ph.updatedAt||ph.updated||0)){
        if(remote.src===ph.src&&ph.thumb&&!remote.thumb){const up={...remote,thumb:ph.thumb,updated:Date.now()};await ref.set(up);M.photoSig[id]=photoSig(up);n++;continue;}
        if(photos[k]){photos[k]=remote;adopted++;}
        M.photoSig[id]=photoSig(remote);continue;
      }
      if(remote&&['src','thumb','zoom','ox','oy'].every(field=>remote[field]===ph[field])){M.photoSig[id]=photoSig(ph);continue;}
      await ref.set({...ph,updatedAt:ph.updatedAt||ph.updated||Date.now(),updated:Date.now()});M.photoSig[id]=photoSig(ph);n++;
    }catch(e){failed++;fbState('Фото не отправлено: '+(e.code||e.message));}}
  syncMetaSave();
  if(adopted){photoPersist();photoApply(()=>render());}
  if(failed)throw Error(`Не отправлено фотографий: ${failed}. Повторите выгрузку.`);
  return n;
}
async function flushDeletes(){
  for(const d of archive.deleted||[]){if(d.synced)continue;const col=d.kind==='private'?'private':'games',id=docId(d);
    const payload={uid:d.uid,docId:id,date:d.date,kind:d.kind||'open',dateKey:d.date.split('.').reverse().join('-'),updatedAt:d.updatedAt,updated:Date.now(),_deleted:true};
    await fbDb.collection(col).doc(id).set(payload);
    await fbDb.collection('rounds').doc(id).delete().catch(()=>{});
    await fbDb.collection('rounds').doc(id+'__ev').delete().catch(()=>{});
    if(d.docId&&d.docId!==id){await fbDb.collection(col).doc(d.docId).delete();await fbDb.collection('rounds').doc(d.docId).delete().catch(()=>{});await fbDb.collection('rounds').doc(d.docId+'__ev').delete().catch(()=>{});}d.synced=true;}
  arcSave();
}
async function fbPush(quiet=false){
  if(!fbDb||!fbUser){if(!quiet)toast('Сначала войдите');return;}
  /* фоновая отправка — только после загрузки с сервера: иначе устройство не знает,
     что там уже есть, и отправило бы лишнее */
  if(quiet&&!archivePulled){pushAfterPull=true;return;}
  fbState('Синхронизация…');let ok=0,failed=0;
  for(const g of archive.games){if(g.sync==='synced'&&quiet)continue;if(await fbPushOne(g,true,false))ok++;else failed++;}
  try{await flushDeletes();const profOk=await fbPushProfiles(!quiet);await fbPushPhotos();if(!profOk){if(!quiet)toast("Игры и фото отправлены, но справочник не отправлен. Проверьте сообщение в общей базе.");return;}fbState(failed?`Не отправлено игр: ${failed}. Можно повторить.`:`Синхронизировано · ${ok} игр`);}catch(e){fbState('Синхронизация не завершена: '+(e.code||e.message));if(!quiet)toast('Часть данных не отправлена. Повторите выгрузку.');return;}
  if(!quiet)toast(failed?'Часть изменений ожидает повторной отправки':draftDirty()?'Архив синхронизирован. Изменения текущей игры не сохранены — нажмите «Обновить».':'Синхронизация завершена');
}
/* Фото по ключу; у старых записей ключ мог быть записан иначе — пробуем варианты.
   true — нашлось, false — на сервере нет, null — не удалось спросить. */
async function loadCloudPhoto(k,name,M){
  const ids=[GKCore.safeId(k),String(k).replace(/[\/\s]/g,'_'),GKCore.safeId(photoKey(name)),photoKey(name).replace(/[\/\s]/g,'_')];
  for(const id of [...new Set(ids)].filter(Boolean)){try{const d=await fbDb.collection('photos').doc(id).get();if(d.exists){const incoming=d.data();if(!photos[k]||(incoming.updatedAt||incoming.updated||0)>=(photos[k].updatedAt||photos[k].updated||0))photos[k]=incoming;if(M){M.photoSig[id]=photoSig(incoming);delete M.miss[GKCore.safeId(k)];M.seen[GKCore.safeId(k)]=Date.now();}return true;}}catch(e){return null;}}
  if(M)M.miss[GKCore.safeId(k)]=Date.now();
  return false;
}
/* Фото по мере надобности. Раньше при каждой загрузке с сервера приложение
   добирало все фото архива, которых нет на устройстве, — сотни чтений, причём
   у зрителя и у нового устройства каждый раз. Теперь фото просит то, что его
   показывает (карточка игры, профиль, итоги периода), пачками по 8. Чего нет и на
   сервере, не спрашиваем неделю. Неудачу из-за связи повторим после следующей
   загрузки с сервера. */
const photoWant=new Map(),photoTried=new Set();let photoWantT=null,photoFetching=false;
const photoKnown=k=>!!(k&&syncMeta&&syncMeta.photoSig[GKCore.safeId(k)]);
const photoMissing=k=>!!(k&&syncMeta&&syncMeta.miss[GKCore.safeId(k)]&&Date.now()-syncMeta.miss[GKCore.safeId(k)]<SYNC_WEEK);
function photoNeed(k,name,refresh){
  if(!fbDb||!k)return;const id=GKCore.safeId(k);
  if(photoTried.has(id)||photoWant.has(id))return;
  if(!refresh&&photoMissing(k))return;
  photoWant.set(id,{k,name:String(k).startsWith('photo-')?'':name});
  clearTimeout(photoWantT);photoWantT=setTimeout(photoFetchRun,150);
}
/* у зрителя список фото не читается (так в правилах базы), поэтому показанное фото
   профиля раз в неделю перепроверяем по одному; фото игр («photo-…») не меняются */
function photoFresh(k,name){
  if(!syncMeta||!fbDb)return;const t=syncMeta.seen[GKCore.safeId(k)]||0;
  if(Date.now()-t>SYNC_WEEK)photoNeed(k,name,true);
}
async function photoFetchRun(){
  if(photoFetching)return;photoFetching=true;let got=0;
  try{
    const M=await syncMetaLoad();
    while(photoWant.size){
      const batch=[...photoWant].slice(0,8);batch.forEach(([id])=>{photoWant.delete(id);photoTried.add(id);});
      const r=await Promise.all(batch.map(([,w])=>loadCloudPhoto(w.k,w.name,M)));
      got+=r.filter(x=>x===true).length;
      if(r.includes(null)){photoWant.forEach((_,id)=>photoTried.add(id));photoWant.clear();break;}   // нет связи — до следующей загрузки
    }
    syncMetaSave();
  }finally{photoFetching=false;}
  if(got){await photoPersist();photoInfo();renderArcPlayers();photoApply(n=>{if(n){renderList();render();}});}
}
/* Ведущий одним запросом забирает фото, записанные на сервер после прошлой загрузки:
   так фото на устройстве не устаревают. Новое устройство ничего заранее не качает. */
async function pullPhotos(M,start){
  photoTried.clear();
  if(!fbUser)return;
  let c=M.cur.photos||0;
  /* устройство с фото, но без отметки (обновились со старой версии) — всё старше
     недели у него уже есть: старая версия перечитывала фото при каждом открытии */
  if(!c&&Object.keys(photos).length)c=start-SYNC_WEEK;
  if(c){
    const snap=await fbDb.collection('photos').where('updated','>=',c-SYNC_MARGIN).get();
    const want=new Map();
    archive.games.flatMap(g=>g.players||[]).forEach(p=>[keyOf(p),p.photoKey].filter(Boolean).forEach(k=>{const id=GKCore.safeId(k);if(!want.has(id))want.set(id,k);}));
    Object.keys(photos).forEach(k=>want.set(GKCore.safeId(k),k));
    snap.forEach(d=>{const x=d.data(),k=want.get(d.id);M.photoSig[d.id]=photoSig(x);delete M.miss[d.id];if(!k)return;
      if(!photos[k]||(x.updatedAt||x.updated||0)>=(photos[k].updatedAt||photos[k].updated||0))photos[k]=x;});
  }
  M.cur.photos=Math.min(Date.now(),Math.max(M.cur.photos||0,start-SYNC_MARGIN));
}
let archivePulled=false,lastPull=0,pullChain=Promise.resolve(),pushAfterPull=false;
/* Приложение на телефоне часто часами висит открытым в фоне, а архив с сервера
   читается только при запуске и входе — игры других ведущих не появлялись.
   Вернулись в приложение — забираем новое, но не чаще раза в 5 минут. */
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible'&&fbDb&&Date.now()-lastPull>5*60000)fbPull(true);
});
/* загрузки идут по очереди: вторая не начнётся, пока не закончилась первая */
function fbPull(quiet){const run=()=>fbPullRun(quiet);const t=pullChain.then(run,run);pullChain=t.catch(()=>{});return t;}
async function fbPullRun(quiet){
  if(!fbDb)return;
  try{
    const M=await syncMetaLoad(),start=Date.now();lastPull=start;
    /* целиком — по кнопке, раз в неделю и на устройстве, которое ещё ни разу не читало */
    const full=!quiet||!M.full||start-M.full>SYNC_WEEK;
    const query=col=>{const c=M.cur[col]||0;return full||!c?fbDb.collection(col).get():fbDb.collection(col).where('updated','>=',c-SYNC_MARGIN).get();};
    /* новая отметка: всё записанное до начала этой загрузки мы видели; часы чужого
       устройства, ушедшие вперёд, отметку дальше «сейчас» не сдвинут */
    const nextCur={},mark=(col,snap)=>{let mx=Math.max(M.cur[col]||0,start-SYNC_MARGIN);snap.forEach(d=>{const u=+d.data().updated||0;if(u>mx)mx=u;});nextCur[col]=Math.min(Date.now(),mx);};
    let add=0,upd=0,profileUpdates=0,profilePending=0,profileError='';
    try{const ps=await query('players');const known=new Set(M.srvPlayers);ps.forEach(d=>{
      const p=d.data();if(!p.pid)return;known.add(p.pid);const local=players[p.pid];
      if(local?._syncPending){profilePending++;return;}
      // Explicit download repairs timestamps stamped on untouched profiles by older versions.
      if(!local||!quiet||(p.updatedAt||0)>(local.updatedAt||0)){
        if(!local||profileContent(local)!==profileContent(p))profileUpdates++;
        players[p.pid]=p;
      }
    });M.srvPlayers=[...known];mark('players',ps);if(full)M.baseline=true;await plSave(false);}catch(e){profileError=e.code||e.message;if(fbUser)fbState('Справочник недоступен: '+profileError);}
    const take=(snap,col)=>snap.forEach(d=>{const g=d.data();if(!g||typeof g!=='object')return;if(!g.uid)g.uid=g.gid||d.id;
      if(g._deleted){const existing=archive.deleted?.find(x=>x.uid===g.uid);if(!existing)(archive.deleted||(archive.deleted=[])).push({...g,synced:true});archive.games=archive.games.filter(x=>x.uid!==g.uid);return;}
      const gone=(archive.deleted||[]).find(x=>x.uid===g.uid);
      if(gone){
        /* на сервере игра живая и записана туда позже нашего удаления — её вернули на другом
           устройстве (updated — время записи на сервер); убираем из списка удалённых */
        if(!gone.synced||Math.max(g.updated||0,g.updatedAt||0)<=(gone.updatedAt||0))return;
        archive.deleted=archive.deleted.filter(x=>x!==gone);revived++;
      }
      try{GKCore.validateGame(g);}catch(e){return;}
      const i=archive.games.findIndex(x=>x.uid===g.uid);const local=archive.games[i];
      if(local&&['pending','error','uploading'].includes(local.sync))return;
      const loaded={...g,docId:d.id,published:{id:d.id,col},publishedKind:g.kind||'open',baseUpdatedAt:g.updatedAt||0,sync:d.id===docId(g)?'synced':'pending'};
      if(i<0){archive.games.push(loaded);add++;}else if((g.updatedAt||0)>(local.updatedAt||0)){archive.games[i]=loaded;upd++;}
      /* старые документы без индексов (дата, игроки) страница игроков не находит:
         по дате — в зачёте периода, по игрокам — в истории профиля. Отправляем их
         заново, время правки не трогаем — игра не менялась */
      if(fbUser&&(!g.dateKey||!Array.isArray(g.playerIds))){const x=archive.games.find(z=>z.uid===g.uid);if(x&&x.sync==='synced'){x.sync='pending';reindex++;}}
    });
    let reindex=0,revived=0;const gs=await query('games');take(gs,'games');mark('games',gs);archivePulled=true;
    if(fbUser){const pv=await query('private');take(pv,'private');mark('private',pv);}
    plSync();
    try{await pullPhotos(M,start);}catch(e){console.warn('фото не загружены',e);}
    Object.assign(M.cur,nextCur);if(full)M.full=start;syncMetaSave();
    applyLifeAwards();
    freezeGamePhotos();photoPersist();photoInfo();archive.games.sort((a,b)=>cmpDate(a.date,b.date));arcSave();arcRender();renderHome();renderArcPlayers();photoApply(()=>render());openLinkedProfile();
    if(reindex||pushAfterPull){pushAfterPull=false;queueSync();}
    if(!quiet)toast(`С сервера: игр добавлено ${add}, обновлено ${upd}${revived?`, возвращено удалённых ${revived}`:''}; профилей обновлено ${profileUpdates}${profilePending?`; местных изменений не заменено: ${profilePending}`:''}${profileError?`; справочник не загружен: ${profileError}`:''}`);else fbState(`В архиве ${archive.games.length} игр`);
  }catch(e){fbState(e&&e.code==='resource-exhausted'?'Сервер исчерпал дневной лимит чтений. Доступен сохранённый архив.':'Нет связи. Доступен сохранённый архив.');if(!quiet)toast('Не удалось прочитать сервер');}
}
async function deleteGame(g){
  if(!g||!confirm(`Удалить игру ${g.date}? Удаление будет синхронизировано с сервером.`))return;
  (archive.deleted||(archive.deleted=[])).push({uid:g.uid,docId:g.docId||'',date:g.date,kind:g.kind||'open',updatedAt:Date.now(),synced:false});
  archive.games=archive.games.filter(x=>x.uid!==g.uid);if(currentUid===g.uid){currentUid=null;editingGid=null;}applyLifeAwards();arcSave();arcRender();renderHome();archiveState();save();
  if(fbUser){try{await flushDeletes();toast('Игра удалена');}catch(e){toast('Игра удалена локально. Удаление с сервера ожидает связи.');}}else toast('Игра удалена локально. Войдите для удаления с сервера.');
}
/* На другом устройстве личных счётов раунда локально нет — забираем по запросу. */
async function pullRoundFoes(g){
  if(!fbDb||!g)return [];
  const id=g.docId||docId(g);
  try{const d=await fbDb.collection('rounds').doc(id).get();if(!d.exists)return [];
    const rows=d.data().rounds||[];g.roundFoes=rows;arcSave();
    if(d.data().analysisJson)await BIG.set('gk_an_'+g.uid,JSON.parse(d.data().analysisJson));
    return rows;}catch(e){return [];}
}
