let nextImportUid=null;
let editorReady=false,linkedProfileOpened=false;
function openLinkedProfile(){
  if(!editorReady||linkedProfileOpened)return;
  const pid=new URLSearchParams(location.search).get('p');if(!pid)return;
  const pr=players[pid];if(!pr||pr._deleted)return;
  linkedProfileOpened=true;goSec('players');openProfile(pr.name,pid);
}
function freezeGamePhotos(){
  let changed=false;
  const live=period==='live'?cards:slots.live?.cards||[];
  live.forEach(c=>{
    if(c.photoKey&&c.photoKey!==c.pid&&c.photoKey!==photoKey(c.name))return;
    const ph=c.imgSrc?{src:c.imgSrc,zoom:c.zoom,ox:c.ox,oy:c.oy}:photoOf(c.name,c.pid,c.photoKey);if(!ph?.src)return;
    c.photoKey='photo-'+newUid();photos[c.photoKey]={...ph};changed=true;
  });
  /* Ключ «замороженного» фото в архиве — из игры и игрока, одинаковый на всех
     устройствах: раньше каждое придумывало свой, и телефон с компьютером получали
     две разные версии одной игры. Время правки не трогаем — игра не менялась. */
  archive.games.forEach(g=>{let touched=false;g.players.forEach(p=>{
    if(p.photoKey&&p.photoKey!==p.pid&&p.photoKey!==photoKey(p.name))return;
    const ph=photoOf(p.name,p.pid,p.photoKey);if(!ph?.src)return;
    p.photoKey='photo-'+g.uid+'-'+keyOf(p);photos[p.photoKey]={...ph};touched=true;
  });if(touched){g.sync='pending';changed=true;}});
  if(changed){photoSave();arcSave();}return changed;
}
function profilePhotoChoices(pid){
  const seen=new Set(),out=[];
  archive.games.forEach(g=>g.players.filter(p=>keyOf(p)===pid).forEach(p=>{
    const ph=photoOf(p.name,p.pid,p.photoKey);if(!ph?.src||seen.has(ph.src))return;
    seen.add(ph.src);out.push({photo:{...ph,zoom:p.zoom??ph.zoom,ox:p.ox??ph.ox,oy:p.oy??ph.oy},label:g.date+' · '+(g.place||'игра')});
  }));return out;
}
function setProfilePhoto(pid,ph){
  freezeGamePhotos();photos[pid]={...ph,updatedAt:Date.now()};photoSave();
  if(period==='player'&&profileKey===pid){refreshProfile();renderProfileBox();}
  renderArcPlayers();
}
async function chooseProfilePhoto(){
  const pid=profileKey;
  /* фото прошлых игр этого игрока, которых нет на устройстве, сначала берём с сервера */
  const keys=[...new Set(archive.games.flatMap(g=>g.players.filter(p=>keyOf(p)===pid).map(p=>p.photoKey||'')).filter(k=>k&&!photos[k]&&!photoMissing(k)))];
  if(keys.length&&fbDb){toast('Загружаю фото из прошлых игр…');const M=await syncMetaLoad();for(let i=0;i<keys.length;i+=8)await Promise.all(keys.slice(i,i+8).map(k=>loadCloudPhoto(k,'',M)));syncMetaSave();photoPersist();}
  if(profileKey!==pid)return;
  const d=dialogShell('Фото общей карточки'),choices=profilePhotoChoices(pid);
  const note=document.createElement('p');note.textContent='Выберите фото из прошлых игр. Фото в играх останутся прежними.';d.append(note);
  const list=document.createElement('div');list.className='photo-gallery';
  choices.forEach(x=>{const b=actionButton('',()=>{setProfilePhoto(pid,x.photo);d.close();});const im=document.createElement('img');im.src=x.photo.src;im.alt=x.label;const label=document.createElement('span');label.textContent=x.label;b.append(im,label);list.append(b);});
  if(!choices.length)list.textContent='В играх этого игрока пока нет сохранённых фото.';
  d.append(list,actionButton('Загрузить новое фото',()=>{d.close();$('inProfilePhoto').click();}),actionButton('Закрыть',()=>d.close()));d.showModal();
}
function renderProfilePhotos(host){
  const h=document.createElement('h3');h.textContent='Фото общей карточки';host.append(h);
  host.append(actionButton('Выбрать фото из игр',chooseProfilePhoto),actionButton('Загрузить новое фото',()=>$('inProfilePhoto').click()));
  const note=document.createElement('p');note.className='hint';note.textContent='Фото профиля меняется отдельно от фото в играх.';host.append(note);
  host.append(actionButton('Копировать редакторскую ссылку',async()=>{const u=new URL('index.html',location.href);u.searchParams.set('p',profileKey);try{await navigator.clipboard.writeText(u.href);toast('Редакторская ссылка скопирована');}catch(e){prompt('Редакторская ссылка',u.href);}}));
}
function fingerprintState(state){return JSON.stringify({game:Object.fromEntries(GAME_FIELDS.map(k=>[k,state.game[k]])),cards:state.cards.map(c=>{const x={...c};delete x.img;delete x.imgSrc;return x;}),sheet:state.sheet});}
function sceneFingerprint(){return fingerprintState({game,cards,sheet});}
let savedFingerprint='';
function draftDirty(){return period==='live'&&cards.length&&(!currentUid||sceneFingerprint()!==savedFingerprint);}
function canReplace(){const previous=period==='live'?null:slots.live;const dirty=previous?previous.cards.length&&(!previous.currentUid||fingerprintState(previous)!==previous.savedFingerprint):draftDirty();return !dirty||confirm('В текущей игре есть несохранённые изменения. Заменить её? Черновик будет заменён.');}
/* новая игра начинается с двух часов: длительность из файла не подставляем, часы вписывает ведущий */
function prepareImportMode(){if(period==='player')closeProfile(true);if(period!=='live'&&slots.live)Object.assign(game,slots.live.game);period='live';game.hours='2';game.ff={...(game.ff||{}),strongFoes:true};document.querySelectorAll('.tab').forEach(t=>t.style.display='');}
function resolveConflict(g){const d=dialogShell('Игра изменена на другом устройстве');const p=document.createElement('p');p.textContent='Выберите, какую версию оставить. Локальная версия сохранена в архиве.';d.append(p,actionButton('Оставить мою версию',()=>{g.baseUpdatedAt=g.conflictRemote.updatedAt;g.updatedAt=Math.max(Date.now(),g.baseUpdatedAt+1);g.sync='pending';delete g.syncError;d.close();fbPushOne(g,false);}),actionButton('Принять версию с сервера',()=>{const i=archive.games.findIndex(x=>x.uid===g.uid);archive.games[i]={...g.conflictRemote,published:g.published,docId:g.docId,baseUpdatedAt:g.conflictRemote.updatedAt,sync:'synced'};arcSave();arcRender();d.close();}),actionButton('Решить позже',()=>d.close()));d.showModal();}
function dialogShell(title){
  const d=document.createElement('dialog');d.className='review-dialog';const h=document.createElement('h2');h.textContent=title;d.append(h);document.body.append(d);d.addEventListener('close',()=>d.remove());return d;
}
function actionButton(label,fn){const b=document.createElement('button');b.type='button';b.className='btn';b.textContent=label;b.onclick=fn;return b;}
/* Комплект включили, но им не играли: все показатели нулевые.
   Такая строка молча забирает награды за минимумы — Неуязвимого,
   Пацифиста, Миротворца и прочие. Спрашиваем, что с ней делать. */
function emptyRows(list){
  return list.filter(c=>{
    const s=c.stats||{};
    return ['shots','kills','deaths','dmg','taken'].every(k=>GKCore.num(s[k])===0);
  });
}
function reviewEmptyRows(list,done){
  const empty=emptyRows(list);
  if(!empty.length)return done(list);
  const d=dialogShell('Комплекты без статистики');
  const p=document.createElement('p');
  p.textContent=empty.length===1
    ? 'Одна строка пришла с нулями по всем показателям. Обычно это комплект, который включили, но им не играли.'
    : `${empty.length} строки пришли с нулями по всем показателям. Обычно это комплекты, которые включили, но ими не играли.`;
  const who=document.createElement('p');who.className='hint';
  who.textContent=empty.map(c=>c.name+(c.id?' · ID '+c.id:'')).join(', ');
  const why=document.createElement('p');why.className='hint';
  why.textContent='Если оставить, они заберут награды за худшие показатели: Неуязвимый, Пацифист, Миротворец и другие.';
  d.append(p,who,why,
    actionButton('Убрать эти строки',()=>{d.close();done(list.filter(c=>!empty.includes(c)));}),
    actionButton('Оставить — это живые игроки',()=>{d.close();done(list);}));
  d.showModal();
}

/* Поле ввода в общем стиле приложения. Голый <label><input> остаётся
   со светлым системным фоном и на тёмной теме не читается. */
function labeledInput(labelText,value,onchange,placeholder){
  const wrap=document.createElement('div');wrap.className='field';
  const label=document.createElement('label');label.textContent=labelText;
  const input=document.createElement('input');input.value=value??'';
  if(placeholder)input.placeholder=placeholder;
  input.onchange=()=>onchange(input.value);
  wrap.append(label,input);wrap.input=input;return wrap;
}
/* Комплект не считывали: статистика собрана из чужих журналов, своих
   выстрелов и полученного урона у человека нет. По умолчанию такие строки
   в игру не идут — иначе они заберут все награды за минимумы. Босса,
   которого всё-таки считали, можно оставить вне общих результатов. */
function reviewUnreadKits(names,done){
  const d=dialogShell('Комплекты, которые не считывали');
  const p=document.createElement('p');
  p.textContent=names.length===1
    ? 'В файле помечено, что этот комплект не считывали: '+names[0]+'.'
    : 'В файле помечено, что эти комплекты не считывали: '+names.join(', ')+'.';
  const why=document.createElement('p');why.className='hint';
  why.textContent='О них известно только то, что видели чужие автоматы: нет выстрелов, точности и полученного урона. Карточка и место в рейтинге получатся неверными.';
  d.append(p,why,
    actionButton('Убрать из игры',()=>{d.close();done(false);}),
    actionButton('Оставить вне общих результатов',()=>{d.close();done(true);}));
  d.addEventListener('close',()=>done(false),{once:true});
  d.showModal();
}
/* Автоматы под одним именем или одним ID. Так ведущие помечают игрока
   с двумя пушками, но бывает и случайное совпадение у разных людей, поэтому
   решение по каждой группе за ведущим. Под одним игроком строки сливаются
   целиком, вместе с раундами; разные игроки остаются со своими именами —
   их видно в диалоге, и их можно поправить на карточке. */
function reviewTwinKits(groups,list,done){
  const d=dialogShell('Похоже на одного игрока с двумя автоматами');
  const p=document.createElement('p');
  p.textContent='У этих автоматов одно имя или один ID. Выберите, что это было.';
  const why=document.createElement('p');why.className='hint';
  why.textContent='«Сразу двумя»: убийства и урон складываются, а смерти и полученный урон берутся по большему — '+
    'их засчитывают обоим автоматам. «По очереди»: складывается всё.';
  const box=document.createElement('div');box.className='import-list';
  const picks=groups.map(names=>{
    const rows=names.map(n=>list.find(c=>c.name===n)).filter(Boolean);
    const row=document.createElement('div');
    const who=document.createElement('b');who.textContent=names.join(' · ');
    const info=rows.map(c=>{const s=document.createElement('div');s.className='hint';
      s.textContent=c.name+' — '+(c.id!==''&&c.id!==undefined?'ID '+c.id:'без ID')+(c.weapon?', '+c.weapon:'')+
        ': убийств '+nz(c.stats.kills)+', смертей '+nz(c.stats.deaths);return s;});
    const sel=document.createElement('select');
    [['max','Один игрок, сразу двумя'],['sum','Один игрок, по очереди'],['apart','Разные игроки']]
      .forEach(([v,t])=>{const o=document.createElement('option');o.value=v;o.textContent=t;sel.append(o);});
    row.append(who,...info,sel);box.append(row);
    return {names,sel};
  });
  let answered=false;
  const finish=all=>{ if(answered)return; answered=true; d.close();
    done(all?picks.filter(x=>x.sel.value!=='apart').map(x=>({names:x.names,mode:x.sel.value})):[]); };
  d.append(p,why,box,actionButton('Готово',()=>finish(true)),actionButton('Все — разные игроки',()=>finish(false)));
  d.addEventListener('close',()=>finish(false),{once:true});
  d.showModal();
}
/* Обновление игры из файла: комплекты, которые не нашлись среди игроков
   ни по нику, ни по ID. Чаще всего это удалённый игрок — тогда «нет в игре».
   Если ник меняли до неузнаваемости, игрока выбирают из списка; если в старой
   выгрузке этого человека не было — добавляют новым. */
function reviewKitMatch(rows,names,done){
  const d=dialogShell('Чьи это комплекты?');
  const p=document.createElement('p');
  p.textContent='Эти комплекты из файла не совпали с игроками открытой игры ни по нику, ни по ID.';
  const box=document.createElement('div');box.className='import-list';
  const sels=rows.map(c=>{
    const row=document.createElement('div');const who=document.createElement('b');who.textContent=c.name;
    const info=document.createElement('div');info.className='hint';
    info.textContent=(c.id!==''&&c.id!==undefined?'ID '+c.id:'без ID')+': убийств '+nz(c.stats.kills)+', смертей '+nz(c.stats.deaths);
    const sel=document.createElement('select');
    [['','Нет в игре — пропустить'],['+new','Добавить как нового игрока'],...names.map(n=>[n,n])].forEach(([v,t])=>{const o=document.createElement('option');o.value=v;o.textContent=t;sel.append(o);});
    row.append(who,info,sel);box.append(row);return sel;
  });
  let answered=false;const finish=v=>{ if(answered)return; answered=true; d.close(); done(v); };
  d.append(p,box,actionButton('Готово',()=>finish(sels.map(s=>s.value))),actionButton('Отмена',()=>finish(null)));
  d.addEventListener('close',()=>finish(null),{once:true});
  d.showModal();
}
/* Id игры из файла становится нашим: повторная выгрузка той же игры обновит
   запись в архиве, а не создаст вторую. Но если под этим id уже лежит игра
   другого дня — id у них не уникален, и молча затирать чужую игру нельзя. */
function ltGameUid(d){
  const clash=archive.games.find(g=>!g._deleted&&g.uid===d.uid&&g.date&&g.date!==d.date);
  if(!d.uid||!clash)return Promise.resolve(d.uid||nextImportUid||newUid());
  return new Promise(resolve=>{
    const dl=dialogShell('Такой id игры уже в архиве');
    const p=document.createElement('p');
    p.textContent=`Под этим id сохранена игра от ${clash.date}, а в файле игра от ${d.date}. Приложение-источник выдало одинаковый id двум играм.`;
    const hint=document.createElement('p');hint.className='hint';
    hint.textContent='«Обновить» заменит игру от '+clash.date+' целиком.';
    dl.append(p,hint,
      actionButton('Сохранить как новую игру',()=>{dl.close();resolve(newUid());}),
      actionButton(`Обновить игру от ${clash.date}`,()=>{dl.close();resolve(d.uid);}));
    dl.addEventListener('close',()=>resolve(newUid()),{once:true});
    dl.showModal();
  });
}
function previewImport(rows,date){
  return new Promise(resolve=>{
    const d=dialogShell('Проверка отчёта');const message=document.createElement('p');message.textContent=`${date} · ${rows.length} игроков. Проверьте состав перед загрузкой.`;d.append(message);
    const list=document.createElement('div');list.className='import-list';rows.forEach(p=>{const row=document.createElement('div');row.textContent=`${p.name} · ${TEAMS[p.team]?.name||p.team||''} · рейтинг ${p.stats?.rating??p.rating??0}`;list.append(row);});d.append(list);
    const same=archive.games.find(g=>g.date===date&&g.players.length===rows.length&&g.players.map(p=>GKCore.norm(p.name)).sort().join('|')===rows.map(p=>GKCore.norm(p.name)).sort().join('|'));
    let replace=null;if(same){const label=document.createElement('label');replace=document.createElement('input');replace.type='checkbox';replace.checked=true;label.append(replace,document.createTextNode(' Обновить уже существующую игру с этой датой и составом'));d.append(label);}
    let accepted=false;d.append(actionButton('Загрузить игру',()=>{accepted=true;nextImportUid=replace?.checked?same.uid:null;d.close();resolve(true);}),actionButton('Отмена',()=>{d.close();resolve(false);}));
    d.addEventListener('cancel',()=>resolve(false));d.addEventListener('close',()=>{if(!accepted)resolve(false);});d.showModal();
  });
}
function newProfile(name){const pid=newUid();players[pid]={pid,name:name.trim(),aliases:[],gear:'',note:'',updatedAt:Date.now()};plSave();return pid;}
/* Сколько игр за каждым профилем и когда он играл в последний раз. Приватные
   игры не в счёт: их игроки живут только внутри своей игры. */
function profileWeight(){
  const w=new Map();
  archive.games.forEach(g=>{
    if(g._deleted||(g.kind||'open')==='private')return;const date=String(g.date||'').split('.').reverse().join('');
    (g.players||[]).forEach(p=>{if(!p.pid)return;const cur=w.get(p.pid)||{games:0,last:''};cur.games++;if(date>cur.last)cur.last=date;w.set(p.pid,cur);});
  });
  return w;
}
/* Ключ даты в профиле — «20261003»; обратно в «03.10.2026». */
function weightDate(k){return k?k.slice(6,8)+'.'+k.slice(4,6)+'.'+k.slice(0,4):'';}
/* Из нескольких тёзок берём того, кто играл последним: на открытые игры ходят
   одни и те же люди, и свежая игра — лучший признак, что это он. При равной
   дате предпочитаем того, у кого игр больше. */
function bestProfile(matches,weight){
  return matches.slice().sort((a,b)=>{
    const x=weight.get(a.pid)||{games:0,last:''},y=weight.get(b.pid)||{games:0,last:''};
    return y.last.localeCompare(x.last)||y.games-x.games||(b.updatedAt||0)-(a.updatedAt||0);
  })[0];
}
/* Привязка строк игры к общим профилям. Совпало имя — берём профиль, новое
   имя — заводим игрока. Несколько тёзок больше не останавливают сохранение:
   выбирается самый играющий, строка помечается как догадка, и её видно в
   списке игроков и под карточкой — «Выбрать другого» меняет выбор. */
function bindProfiles(){
  if(game.kind==='private'){detachPrivateProfiles();return;}
  let weight=null;
  cards.forEach(c=>{
    if(c.pid&&players[c.pid]&&!players[c.pid]._deleted)return;
    let matches=Object.values(players).filter(p=>!p._deleted&&(plNorm(p.name)===plNorm(c.name)||(p.aliases||[]).some(a=>plNorm(a)===plNorm(c.name))));
    /* профиль без единой игры — не тёзка: если кто-то с этим именем уже играл, пустые не в счёт */
    if(matches.length>1){weight=weight||profileWeight();const played=matches.filter(p=>(weight.get(p.pid)?.games||0)>0);if(played.length)matches=played;}
    c.bindingOptions=matches.length;
    c.bindingGuess=matches.length>1;
    if(!matches.length)c.pid=newProfile(c.name);
    else if(matches.length===1)c.pid=matches[0].pid;
    else c.pid=bestProfile(matches,weight=weight||profileWeight()).pid;
  });
  photoApply(()=>{render();renderList();renderBinding();});
}
/* Строки, где имя совпало с несколькими профилями: «Близ (ID 22)». Пока они
   есть, под карточкой висит предупреждение с номерами — по нажатию открывается
   нужная строка, а не поиск виноватого по пятнадцати игрокам. */
function guessedRows(){
  return cards.map((c,i)=>({c,i})).filter(({c})=>c.bindingGuess);
}
function renderBindWarn(){
  const box=$('bindWarn');if(!box)return;
  const rows=period==='live'&&game.kind!=='private'&&view==='card'?guessedRows():[];
  box.replaceChildren();box.hidden=!rows.length;
  if(!rows.length)return;
  const text=document.createElement('span');
  text.textContent='Имя совпало с несколькими профилями — выбран тот, кто играл последним. Проверьте: ';
  box.append(text);
  rows.forEach(({c,i})=>{
    const go=document.createElement('button');go.className='btn ghost';
    go.textContent=c.name+(c.id?' · ID '+c.id:'');
    go.onclick=()=>{cur=i;renderList();render();renderBinding();chooseProfile(c);};
    box.append(go);
  });
}
function detachPrivateProfiles(){
  cards.forEach(c=>{
    const profile=photoOf(c.name,c.pid);
    const shared=!!c.photoKey&&(c.photoKey===c.pid||c.photoKey===photoKey(c.name));
    const oldAuto=!currentUid&&!c.photoSource&&profile?.src&&c.imgSrc===profile.src;
    if(c.photoSource==='profile-auto'||shared||oldAuto){c.img=null;c.imgSrc=null;c.photoKey=null;c.photoSource=null;c.zoom=1;c.ox=0;c.oy=0;}
    c.pid='';c.bindingGuess=false;c.bindingOptions=0;
  });
}
function renderBinding(){
  renderBindWarn();
  const box=$('playerBinding');if(!box)return;box.replaceChildren();if(period!=='live'||game.kind==='private'||cur<0||view!=='card')return;
  const c=cards[cur],p=players[c.pid];const info=document.createElement('span');
  const own=p?archive.games.filter(g=>!g._deleted&&(g.kind||'open')!=='private'&&g.players.some(x=>x.pid===p.pid)):[];
  const last=own.map(g=>g.date).sort((a,b)=>String(a).split('.').reverse().join('').localeCompare(String(b).split('.').reverse().join(''))).pop();
  info.textContent=!p?'Профиль не выбран — создайте нового игрока или выберите из списка'
    :c.bindingGuess?`Тёзок с этим именем: ${c.bindingOptions}. Взят последний игравший: «${p.name}» · ${own.length} игр${last?' · последняя '+last:''}`
    :`Общий профиль: ${p.name}`;
  if(c.bindingGuess)info.className='guesshint';
  box.append(info);
  box.append(actionButton('Создать нового игрока',()=>{const name=prompt('Имя нового игрока',c.name);if(!name?.trim())return;bindCard(c,newProfile(name));}),actionButton('Выбрать другого',()=>chooseProfile(c)));
}
function bindCard(c,pid){
  const own=c.photoKey&&c.photoKey!==c.pid&&c.photoKey!==photoKey(c.name);
  const old=c.name;c.pid=pid;c.bindingGuess=false;c.name=players[pid].name;syncName(c,old);
  if(!own){c.img=null;c.imgSrc=null;c.photoKey=null;}else photoRemember(c);
  sheet.items=collectAwards();renderSheetList();
  photoApply(()=>{render();renderList();syncUI();});renderBinding();renderList();syncUI();render();save();
}
function chooseProfile(c){
  const d=dialogShell('Выбрать общий профиль');const search=document.createElement('input');search.placeholder='Имя или прежний ник';
  /* тёзки — сразу перед глазами, искать их заново не нужно */
  if(c.bindingGuess)search.value=c.name;
  d.append(search);const list=document.createElement('div');list.className='import-list';d.append(list);
  /* в списке видно, кто и когда играл последним — по этому и выбирают */
  const weight=profileWeight();
  /* профили без игр в выборе не показываем — кроме уже выбранного */
  const update=()=>{list.replaceChildren();Object.values(players)
    .filter(p=>!p._deleted&&((weight.get(p.pid)?.games||0)>0||p.pid===c.pid)&&(!search.value||[p.name,...p.aliases||[]].some(n=>plNorm(n).includes(plNorm(search.value)))))
    .sort((a,b)=>{const x=weight.get(a.pid)||{games:0,last:''},y=weight.get(b.pid)||{games:0,last:''};return y.last.localeCompare(x.last)||a.name.localeCompare(b.name);})
    .forEach(p=>{const w=weight.get(p.pid)||{games:0,last:''};
      list.append(actionButton(`${p.name} · ${w.games} игр${w.last?' · последняя '+weightDate(w.last):' · ещё не играл'} · ${p.pid.slice(-6)}`,()=>{bindCard(c,p.pid);d.close();}));});};search.oninput=update;update();d.append(actionButton('Отмена',()=>d.close()));d.showModal();
}
/* Дубликаты в справочнике — главная причина, по которой одно имя совпадает с
   несколькими профилями: при импорте заводится новая запись, если общая база
   ещё не подтянулась. Здесь они видны группами и сводятся в один профиль —
   остаётся тот, кто играл последним. */
function twinGroups(){
  const by=new Map();
  Object.values(players).filter(p=>!p._deleted&&p.name&&p.name.trim()).forEach(p=>{
    const k=plNorm(p.name);if(!by.has(k))by.set(k,[]);by.get(k).push(p);
  });
  const weight=profileWeight();
  return [...by.values()].filter(list=>list.length>1).map(list=>{
    const keep=bestProfile(list,weight),w=weight.get(keep.pid)||{games:0,last:''};
    return {keep,rest:list.filter(p=>p.pid!==keep.pid),games:list.reduce((n,p)=>n+(weight.get(p.pid)?.games||0),0),last:weightDate(w.last)};
  }).sort((a,b)=>a.keep.name.localeCompare(b.keep.name));
}
/* Профили без единой открытой игры: заводятся при загрузке, когда общая база
   ещё не подтянулась, и остаются после объединений. Удаляем мягко (_deleted),
   как при объединении, и не трогаем тех, кто стоит в открытой сейчас игре. */
function emptyProfiles(){
  const w=profileWeight(),busy=new Set([cards,slots.live?.cards||[],slots.period?.cards||[]].flat().map(c=>c.pid).filter(Boolean));
  /* с фото, никами или заметкой — это кто-то настоящий, его не трогаем */
  return Object.values(players).filter(p=>!p._deleted&&!(w.get(p.pid)?.games)&&!busy.has(p.pid)
    &&!photos[p.pid]?.src&&!photoKnown(p.pid)&&!(p.aliases||[]).length&&!p.note&&!p.gear);
}
async function dropEmptyProfiles(){
  if(!archivePulled){toast('Сначала войдите и дождитесь загрузки архива с сервера: иначе можно удалить тех, чьи игры ещё не скачаны');return;}
  /* фото теперь грузятся по мере надобности: у кандидатов без фото на устройстве
     сначала спрашиваем сервер, иначе удалили бы того, у кого фото есть */
  const ask=emptyProfiles().filter(p=>!photoMissing(p.pid));
  if(ask.length&&fbDb){const M=await syncMetaLoad();for(let i=0;i<ask.length;i+=8)await Promise.all(ask.slice(i,i+8).map(p=>loadCloudPhoto(p.pid,'',M)));syncMetaSave();photoPersist();}
  const list=emptyProfiles();
  if(!list.length){toast('Профилей без игр нет');return;}
  if(!confirm('Удалить из справочника профили без единой игры: '+list.length+'?\n'+list.slice(0,15).map(p=>p.name).join(', ')+(list.length>15?' …':'')))return;
  list.forEach(p=>{p._deleted=true;});
  plSave();plInfo();renderArcPlayers();bindProfiles();renderList();render();
  toast('Удалено профилей без игр: '+list.length);
}
function mergeTwinsDialog(){
  const groups=twinGroups();
  const d=dialogShell('Тёзки в справочнике');
  if(!groups.length){
    const p=document.createElement('p');p.textContent='Повторяющихся имён нет: у каждого имени один профиль.';
    d.append(p,actionButton('Закрыть',()=>d.close()));d.showModal();return;
  }
  const intro=document.createElement('p');
  intro.textContent='Одно имя — несколько профилей. Игры и фотографии перейдут в тот профиль, который играл последним, прежние имена останутся как ники.';
  const list=document.createElement('div');list.className='import-list';const picks=[];
  groups.forEach(g=>{
    const label=document.createElement('label'),cb=document.createElement('input');
    cb.type='checkbox';cb.checked=true;picks.push({cb,g});
    label.append(cb,document.createTextNode(` ${g.keep.name} · профилей ${g.rest.length+1} · игр ${g.games}${g.last?' · остаётся игравший '+g.last:''}`));
    list.append(label);
  });
  d.append(intro,list,
    actionButton('Объединить выбранные',()=>{
      const chosen=picks.filter(x=>x.cb.checked);if(!chosen.length){d.close();return;}
      let moved=0;chosen.forEach(({g})=>g.rest.forEach(p=>{moved+=plMerge(p.pid,g.keep.pid)||0;}));
      bindProfiles();plInfo();renderArcPlayers();renderList();render();d.close();
      toast(`Объединено имён: ${chosen.length} · перенесено строк: ${moved}`);
    }),
    actionButton('Отмена',()=>d.close()));
  d.showModal();
}
function mergeProfilesDialog(){
  const d=dialogShell('Объединить профили');const p=document.createElement('p');p.textContent=`Выбранные профили и их игры перейдут в «${players[profileKey].name}».`;d.append(p);const list=document.createElement('div');list.className='import-list';const picks=[];
  /* поиск — по имени и прежним никам: на телефоне листать сотню профилей неудобно.
     Сначала те, у кого больше игр; удалённые, у которых ещё есть игры, тоже в списке */
  const search=document.createElement('input');search.placeholder='Поиск по имени или нику';d.append(search);
  const w=profileWeight(),rows=[];
  Object.values(players).filter(p=>(!p._deleted||(w.get(p.pid)?.games||0)>0)&&p.pid!==profileKey)
    .sort((a,b)=>(w.get(b.pid)?.games||0)-(w.get(a.pid)?.games||0)||String(a.name).localeCompare(String(b.name)))
    .forEach(p=>{const label=document.createElement('label'),cb=document.createElement('input');cb.type='checkbox';cb.value=p.pid;picks.push(cb);
      label.append(cb,document.createTextNode(` ${p.name} · ${w.get(p.pid)?.games||0} игр${(p.aliases||[]).length?' · ники: '+p.aliases.slice(0,3).join(', '):''} · ${p.pid.slice(-6)}`));
      list.append(label);rows.push({label,cb,text:[p.name,...(p.aliases||[])].map(plNorm).join('|')});});
  search.oninput=()=>{const q=plNorm(search.value);rows.forEach(r=>{r.label.hidden=!!q&&!r.cb.checked&&!r.text.includes(q);});};
  d.append(list);
  d.append(actionButton('Объединить выбранные',()=>{const selected=picks.filter(x=>x.checked);if(!selected.length)return;selected.forEach(x=>plMerge(x.value,profileKey));renderProfileBox();renderArcPlayers();refreshProfile();d.close();toast('Профили объединены. Изменения ожидают синхронизации.');}),actionButton('Отмена',()=>d.close()));d.showModal();
}
function splitProfilesDialog(){
  const d=dialogShell('Перенести игры другому игроку');const list=document.createElement('div');list.className='import-list';const picks=[];
  archive.games.filter(g=>g.players.some(p=>p.pid===profileKey)).forEach(g=>{const label=document.createElement('label'),cb=document.createElement('input');cb.type='checkbox';cb.value=g.uid;picks.push(cb);label.append(cb,document.createTextNode(` ${g.date} · ${g.place||''} · ${g.players.filter(p=>p.pid===profileKey).map(p=>p.name+' (ID '+p.id+')').join(', ')}`));list.append(label);});d.append(list);
  const target=document.createElement('select');const blank=document.createElement('option');blank.value='';blank.textContent='Создать новый профиль';target.append(blank);Object.values(players).filter(p=>!p._deleted&&p.pid!==profileKey).forEach(p=>{const o=document.createElement('option');o.value=p.pid;o.textContent=p.name+' · '+p.pid.slice(-6);target.append(o);});d.append(target);
  const name=document.createElement('input');name.placeholder='Имя нового игрока';d.append(name);target.onchange=()=>name.hidden=!!target.value;
  d.append(actionButton('Перенести выбранные игры',()=>{const selected=picks.filter(x=>x.checked);if(!selected.length){toast('Выберите игры');return;}if(!target.value&&!name.value.trim()){toast('Введите имя нового игрока');return;}const pid=target.value||newProfile(name.value);selected.forEach(x=>plSplit(profileKey,x.value,pid));renderProfileBox();renderArcPlayers();refreshProfile();d.close();toast('Игры перенесены. Проверьте профиль получателя.');}),actionButton('Отмена',()=>d.close()));d.showModal();
}
function renderEarned(games,pid,host){
  const count={};games.forEach(g=>(g.players||[]).filter(p=>keyOf(p)===pid).forEach(p=>GKCore.earnedFor(g,p).forEach(a=>count[a.name]=(count[a.name]||0)+1)));
  host.replaceChildren();const title=document.createElement('h3');title.textContent='НАГРАДЫ';host.append(title);Object.entries(count).sort((a,b)=>b[1]-a[1]).forEach(([name,n])=>{const row=document.createElement('div');row.className='strow';row.textContent=`${name}${n>1?" ×"+n:""}`;host.append(row);});if(!Object.keys(count).length){const p=document.createElement('p');p.textContent='Пока нет заслуженных или ручных наград';host.append(p);}
}
function updateProfileExtras(){
  if(period!=='player')return;const list=profGamesList();renderEarned(list,profileKey,$('profEarned'));$('profExchanges').innerHTML=GKCore.exchangeHtml(GKCore.exchangeHistory(list,profileKey,players));const box=$('profGraph');box.replaceChildren();
  const points=list.map(g=>({date:g.date,value:nz(g.players.find(p=>keyOf(p)===profileKey)?.stats?.rating)})).sort((a,b)=>cmpDate(a.date,b.date));if(points.length<2)return;
  const canvas=document.createElement('canvas');canvas.width=700;canvas.height=180;canvas.style.width='100%';canvas.setAttribute('aria-label','Рейтинг игрока по играм');box.append(canvas);const ctx=canvas.getContext('2d');const max=Math.max(...points.map(p=>p.value),1);ctx.strokeStyle=TEAMS[cards[0]?.team||'green'].color;ctx.lineWidth=3;ctx.beginPath();points.forEach((p,i)=>{const x=20+i*660/(points.length-1),y=145-p.value/max*120;i?ctx.lineTo(x,y):ctx.moveTo(x,y);});ctx.stroke();ctx.fillStyle='#aab3c0';ctx.font='14px Arial';ctx.fillText(points[0].date,20,173);ctx.textAlign='right';ctx.fillText(points.at(-1).date,680,173);
}
