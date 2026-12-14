/* ============================================================
   ГОРНЫЙ КОТ — генератор карточек, итогов игры и листа наград
   ============================================================ */

const APP_VERSION = 'V1.16.9';

const ART_IMG = {};
const hasFoes=c=>!!Object.keys(c.hitsBy||{}).length||!!Object.keys(c.woundsBy||{}).length;
const W = 1080, H = 1920;
const TEAMS=GKCore.teams;
const COLOR_MAP = {'красный':'red','красная':'red','красные':'red',
  'зеленый':'green','зелёный':'green','зеленая':'green','зелёные':'green',
  'желтый':'yellow','жёлтый':'yellow','желтые':'yellow','синий':'blue','синие':'blue'};

const MEDAL_ICON=GKCore.medalIcons;
/* значок награды за всё время — по её правилу (lid), а не по названию */
const lifeIcon=a=>a&&a.lid&&GKCore.life&&(GKCore.life.AWARDS.find(x=>x.id===a.lid)||{}).icon||'';
const MODE_NAMES = ['Командный бой','Штурм здания','Захват контрольных точек','Захват флага',
  'Противостояние','Каждый сам за себя','Последний герой'];
const MEDAL_NAMES = ['Снайпер','Одноглазый','Рэмбо','Экономный','Гробовщик','Пацифист','Камикадзе',
  'Заговорённый','Разрушитель','Миротворец','Меченый','Неуязвимый','Воин','Проклятый','Доминатор',
  'Знаменосец','Импостер','Бро, тебе надо тренироваться','Последний герой',
  'Захватчик','Рашер','Почти защитник'];

const ICON_LIST = ['last_hero','sniper','broken_scope','ammo_belt','magazine','tomb','shield','headband',
  'broken_shield','dove','head_target','laurel_star','dumbbell','banner','impostor','white_flag',
  'crown','gravestone','neo',
  'medal','peace','clover','jolly','skull','heart','boom','target','swords','sword','ammo','eye',
  'chart','grave','flag','coin'];
const ICON_RU = {
  sniper:'Прицел', broken_scope:'Разбитый прицел', ammo_belt:'Пулемётная лента', magazine:'Магазин',
  tomb:'Могила и лопата', shield:'Щит серебряный', headband:'Повязка «банзай»',
  broken_shield:'Пробитый щит', dove:'Голубь с веткой', head_target:'Голова в прицеле',
  laurel_star:'Звезда в венке', dumbbell:'Гантеля', banner:'Знамя', impostor:'Предатель',
  white_flag:'Белый флаг', crown:'Корона', gravestone:'Надгробие', neo:'Нео',
  last_hero:'Последний герой',
  medal:'Медаль (контур)', peace:'Пацифик', clover:'Клевер', jolly:'Череп и кости', skull:'Череп',
  heart:'Сердце', boom:'Взрыв', target:'Мишень', swords:'Мечи', sword:'Меч', ammo:'Патроны',
  eye:'Глаз', chart:'График', grave:'Крест', flag:'Флажок', coin:'Монета'};

/* ============================================================
   РАСЧЁТ РЕЙТИНГА И РАЗДАЧА НАГРАД — как в таблице клуба
   Рейтинг = (УронН/УронП * (100 + Точность*2) / 3 + УронН/500 + Убийства/5)
             * коэффициент команды
   ============================================================ */
const nz=GKCore.num, calcRating=GKCore.rating, calcKD=GKCore.kd, esc=GKCore.html;

/* описание наград — в assets.js, поля см. там */
const AWARD_RULES=GKCore.rules;
/* «Воин» и «Проклятый» всегда уходят первому и последнему в рейтинге, без перераспределения */
const FIXED_RULES = new Set(AWARD_RULES.map((r,i)=>r.fixed?i:-1).filter(i=>i>=0));
/* Награда за то, чего в игре не было, не выдаётся и поля такие не показываем:
   флаги есть только в играх с флагами, урон по своим — только в новой статистике. */
const DATA_FIELDS={flags:['flags','flagsIn'],points:['pts','ptsNear'],friendly:['fDmg','fKills'],streak:['streak'],lastHero:['lastHero']};
function dataHas(what,list=cards){
  if(what==='flags'&&game.hasFlags)return true;
  return (DATA_FIELDS[what]||[]).some(k=>list.some(c=>nz(c.stats&&c.stats[k])>0));
}
const MONTH_AWARD_NAMES=['воин','проклятый','гробовщик','пацифист','камикадзе','заговорённый','миротворец','меченый','неуязвимый','снайпер','одноглазый','рэмбо','экономный','доминатор','бро, тебе надо тренироваться'];
/* В итогах периода «меньше всех» (рейтинг, убийства, смерти, урон, выстрелы) считаем
   в среднем за игру: по сумме сыгравший две игры легко обходит того, кто
   сыграл пять. «Больше всех» — по сумме, как раньше. Точность и K/D и так средние. */
const PER_GAME_KEYS=new Set(['rating','kills','deaths','dmg','taken','shots']);
function isPeriodTotals(){return ['month','previous-month','3m','all'].includes(period);}
function perGame(rule){return isPeriodTotals()&&rule.dir==='min'&&PER_GAME_KEYS.has(rule.key);}
function awardValue(rule,c){const v=GKCore.statOf(c.stats,rule.key);return perGame(rule)?v/Math.max(1,nz(c.gamesCount)):v;}
function ruleStats(rule,c){return perGame(rule)?{...c.stats,[rule.key]:awardValue(rule,c)}:c.stats;}
/* среднее за игру: от сотни — целым числом, меньше — с десятыми («12,4», «840») */
function awardValText(rule,v){if(!perGame(rule)||rule.fmt==='rat')return fmtAwardVal(v,rule.fmt);return v>=100?String(Math.round(v)):v.toFixed(1).replace(/\.0$/,'').replace('.',',');}
function isMonthlyAwards(){return period==='month'||period==='previous-month';}
function singleMonthlyAward(){return isMonthlyAwards()&&game.oneAward!==false;}
function fmtAwardVal(v,kind){
  if(kind==='acc') return v.toFixed(2).replace('.',',')+'%';
  if(kind==='rat') return v.toFixed(1).replace('.',',');
  if(kind==='kd')  return v.toFixed(2).replace('.',',');
  return String(Math.round(v));
}

/* пересчитать рейтинг, K/D, места и заново раздать награды */
/* сколько игр нужно за период, чтобы претендовать на награду */
function minGamesNow(){
  if(period==='live') return 0;
  const m=game.minGames||{};
  return nz((period==='month'||period==='previous-month') ? m.month : period==='3m' ? m.season : m.all);
}
function isOut(c){
  if(c.exclude) return true;        // вне общих результатов — значит и вне наград
  const list=(game.noAwards||[]).map(s=>String(s).trim().toLowerCase()).filter(Boolean);
  if(list.includes(String(c.name||'').trim().toLowerCase())) return true;
  const min=minGamesNow();
  if(min && (c.gamesCount||0) < min) return true;   // мало отыграл — в зачёт наград не идёт
  return false;
}
/* множители урона «по сильным соперникам дороже» для открытой игры (галочка strongFoes):
   нужен точный урон по каждому сопернику (JSON с событиями) */
function foeFactorsNow(){
  if(period!=='live'||game.kind==='private'||!(game.ff||{}).strongFoes||!cards.some(c=>c.dmgTo))return null;
  const w=GKCore.foeWeights(archive.games,game.date||nowDate(),currentUid);
  return w?GKCore.foeFactors(cards,w):null;
}
function recalcAll(){
  if(!cards.length) return 0;
  const foeF=foeFactorsNow();
  cards.forEach(c=>{
    c.manual=c.manual||{};
    const coef=nz((game.coef||{})[c.team])||1;
    if(period==='live') applyFriendly(c);
    let rs=GKCore.ratingStats(c.stats,liveFF());
    if(foeF&&foeF.has(c.name)) rs={...rs,dmg:nz(rs.dmg)*foeF.get(c.name)};
    if(!c.manual.rating) c.stats.rating=calcRating(rs,coef).toFixed(1).replace('.',',');
    if(!c.manual.kd)     c.stats.kd=calcKD(c.stats).toFixed(2).replace('.',',');
    c.awards=(c.awards||[]).filter(a=>a.manual||a.life);   // вписанные руками и награды за всё время остаются
  });
  /* медаль, выданную вручную, автоматика второй раз не раздаёт */
  const manualNames=new Set();
  cards.forEach(c=>c.awards.forEach(a=>manualNames.add(String(a.name||'').toLowerCase())));
  const skip=new Set();
  AWARD_RULES.forEach((r,ri)=>{ if(manualNames.has(r.name.toLowerCase())) skip.add(ri); });

  let given=0;

  /* для каждой награды — игроки, отсортированные по её показателю.
     Инструкторы и прочие исключённые в раздачу не попадают вовсе. */
  const pool = cards.map((c,i)=>i).filter(i=>!isOut(cards[i]));
  AWARD_RULES.forEach((r,ri)=>{
    if(r.needs&&!dataHas(r.needs))skip.add(ri);
    if(r.gameOnly&&period!=='live')skip.add(ri);
  });
  const orders = AWARD_RULES.map(rule=>({
    valOf: i=>awardValue(rule,cards[i]),
    list: GKCore.ruleOrder(rule,i=>ruleStats(rule,cards[i]),pool)
  }));
  if(!pool.length){
    cards.sort((a,b)=>nz(b.stats.rating)-nz(a.stats.rating));
    cards.forEach((c,i)=>c.place=i+1);
    sheet.items=collectAwards();
    if(minGamesNow()) toast(`Никто не отыграл ${minGamesNow()} игр — награды не выданы`);
    return 0;
  }

  function give(ri,pos,deserved){
    const rule=AWARD_RULES[ri], o=orders[ri], i=o.list[pos];
    if(i===undefined) return;
    const value=o.valOf(i), val=awardValText(rule,value);
    /* награду «каждому, кто прошёл порог» никто ни у кого не отбирает:
       у всех её получателей заслуга одна и та же */
    const crit = rule.all||pos===0 ? rule.crit
      : (rule.dir==='max' ? `${pos+1}-й по ${rule.label}` : `${pos+1}-й с конца по ${rule.label}`);
    const avg=perGame(rule)||undefined;
    const award={ name:rule.name, crit, val, avg, note:GKCore.awardText({name:rule.name,crit,avg})+' — '+val,
      icon: MEDAL_ICON[rule.name.toLowerCase()] || 'medal',
      deserved: !!deserved, earned: rule.all||pos===0, rank:rule.all?0:pos, rule:ri };
    if(rule.count) award.count=Math.round(value);
    cards[i].awards.push(award);
    if(!deserved) given++;
  }
  /* награды «каждому»: раздаём всем, кто прошёл порог, и в распределении не участвуем */
  function giveAll(){
    AWARD_RULES.forEach((r,ri)=>{ if(r.all&&!skip.has(ri)) orders[ri].list.forEach((_,pos)=>give(ri,pos)); });
  }
  /* настоящий лидер получает медаль себе на карточку, даже если выдали её другому */
  function giveDeserved(ri,pos){
    if(!game.deserved || pos===0) return;
    const i=orders[ri].list[0];
    if(i===undefined) return;
    const nm=AWARD_RULES[ri].name.toLowerCase();
    if(cards[i].awards.some(a=>String(a.name||'').toLowerCase()===nm)) return;
    give(ri,0,true);
  }

  if(singleMonthlyAward()){
    // В месяце распределяем только награды отчёта и просматриваем весь зачёт.
    const done=new Set(),used=new Set(cards.filter(c=>c.awards.some(a=>!a.deserved)).map(keyOf));
    const active=MONTH_AWARD_NAMES.map(name=>AWARD_RULES.findIndex(r=>plNorm(r.name)===name)).filter(ri=>ri>=0&&!skip.has(ri));
    const assign=(ri,pos)=>{const pi=orders[ri].list[pos];if(pi===undefined||used.has(keyOf(cards[pi])))return;give(ri,pos);done.add(ri);used.add(keyOf(cards[pi]));};
    FIXED_RULES.forEach(ri=>{if(active.includes(ri))assign(ri,0);});
    const candidates=[];
    active.forEach((ri,priority)=>orders[ri].list.forEach((pi,pos)=>candidates.push({ri,pos,priority})));
    candidates.sort((a,b)=>a.pos-b.pos||a.priority-b.priority);
    candidates.forEach(c=>{if(!done.has(c.ri))assign(c.ri,c.pos);});
  }else if(!game.evenAwards){
    AWARD_RULES.forEach((r,ri)=>{ if(!skip.has(ri)&&!r.all) give(ri,0); });
    giveAll();
  }else{
    /* Раздаём так, чтобы каждая награда досталась своему игроку и при этом
       ушла как можно ближе к вершине: сначала все первые места, потом вторые
       и так далее. Один игрок — одна награда, пока хватает людей. */
    const MAX_POS=2;                 // дальше третьего места награда не уходит
    const doneRule0=new Set(), donePlayer0=new Set();
    FIXED_RULES.forEach(ri=>{
      if(skip.has(ri)) return;
      give(ri,0);
      doneRule0.add(ri); donePlayer0.add(orders[ri].list[0]);
    });
    giveAll();
    const realAwards=i=>cards[i].awards.filter(a=>!a.deserved).length;
    const cand=[];
    orders.forEach((o,ri)=>{ if(skip.has(ri) || doneRule0.has(ri) || AWARD_RULES[ri].all) return;
      o.list.slice(0,MAX_POS+1).forEach((pi,pos)=>{
        if(realAwards(pi)) return;        // у него уже есть медаль — пропускаем
        cand.push({ri,pi,pos});
      }); });
    cand.sort((a,b)=> a.pos-b.pos || a.ri-b.ri);

    const doneRule=new Set(doneRule0), donePlayer=new Set(donePlayer0);
    cand.forEach(c=>{
      if(doneRule.has(c.ri) || donePlayer.has(c.pi)) return;
      give(c.ri,c.pos);
      giveDeserved(c.ri,c.pos);
      doneRule.add(c.ri); donePlayer.add(c.pi);
    });

    /* Если свободных в тройке не осталось, награда возвращается тому,
       кто её действительно заслужил — первому по показателю.
       Раздавать вторую «ради равномерности» смысла нет. */
    if(period==='live') AWARD_RULES.forEach((r,ri)=>{
      if(doneRule.has(ri) || skip.has(ri) || r.all) return;
      if(!orders[ri].list.length) return;
      give(ri,0);
    });
  }

  const curCard = cards[cur];
  cards.sort((a,b)=>nz(b.stats.rating)-nz(a.stats.rating));
  /* места считаем только среди тех, кто в зачёте: босс не сдвигает остальных */
  let seat=0;
  cards.forEach(c=>{ c.place=c.exclude?0:++seat; });
  const back = cards.indexOf(curCard);
  cur = back>=0 ? back : Math.min(Math.max(cur,0),cards.length-1);
  sheet.items=collectAwards();
  return given;
}

/* ---------- состояние ---------- */
let cards = [];
let cur = -1;
let games = [];
let logoImg = null;
let view = 'card';

let game = {
  title:'Результаты игры', date:'', mode:'Контрольные точки',
  teams:['red','green'], scores:{red:'0',green:'0',yellow:'0',blue:'0'},
  kind:'open', place:'Legendary', hours:'2', cmpGame:true, cmpAll:true,
  rounds:[], hasFlags:false, roundStats:[], showScore:true, showRounds:true, showSum:true, showTable:true,
  coef:{red:1,green:1,yellow:1,blue:1}, evenAwards:false,
  ff:{noTaken:false,noDealt:false,minus:false,flagFree:true,pointFree:true},   // flagFree / pointFree: правила флагоносца и перехвата точки в рейтинге   // огонь по своим: что убрать из статистики и вычесть в рейтинге
  noAwards:[], topN:10, deserved:true,
  kitNames:{},     // комплект (MAC) → имя на карточке: по нему события JSON находят игрока
  minGames:{month:2, season:5, all:5}
};
const GAME_FIELDS=Object.keys(game);
const TEAM_ORDER = ['red','green','yellow','blue'];

/* приводим старые сохранения к новому виду: две команды -> список команд */
function migrateGame(){
  if(!Array.isArray(game.teams) || !game.teams.length)
    game.teams=[game.teamA||'red', game.teamB||'green'];
  game.teams=TEAM_ORDER.filter(t=>game.teams.includes(t));
  if(game.teams.length<2) game.teams=['red','green'];
  game.scores=Object.assign({red:'0',green:'0',yellow:'0',blue:'0'},game.scores||{});
  if(game.scoreA!==undefined){ game.scores[game.teams[0]]=game.scoreA; delete game.scoreA; }
  if(game.scoreB!==undefined){ game.scores[game.teams[1]]=game.scoreB; delete game.scoreB; }
  game.rounds=(game.rounds||[]).map(r=>{
    if(r.s) return r;
    const s={}; s[game.teams[0]]=String(r.a??'0'); s[game.teams[1]]=String(r.b??'0');
    return {mode:r.mode||'', s};
  });
  game.rounds.forEach(r=>game.teams.forEach(t=>{ if(r.s[t]===undefined) r.s[t]='0'; }));
  if(game.showScore===undefined) game.showScore=true;
  if(!game.kind) game.kind='open';
  if(!game.place) game.place='Legendary';
  if(!game.hours) game.hours='2';
  if(game.cmpGame===undefined) game.cmpGame=true;
  if(game.cmpAll===undefined) game.cmpAll=true;
  if(game.deserved===undefined) game.deserved=true;
  /* раньше у первой крови хранилось время от начала раунда — убираем его
     и из готовых показателей, иначе старые игры продолжат его показывать */
  (game.roundStats||[]).forEach(r=>{
    if(r.first&&'sec' in r.first)delete r.first.sec;
    (r.feats||[]).forEach(f=>{ if(f.icon==='first_blood')f.val=''; });
  });
  delete game.teamA; delete game.teamB;
}
let sheet = { title:'Награды и отличия', sub:'Лучшие показатели игры', items:[] };

const $ = id => document.getElementById(id);
const ctx = $('preview').getContext('2d');

function toast(t){ const el=$('toast'); el.textContent=t; el.classList.add('on'); clearTimeout(el._t); el._t=setTimeout(()=>el.classList.remove('on'),2400); }
function nowDate(){ const d=new Date(); return String(d.getDate()).padStart(2,'0')+'.'+String(d.getMonth()+1).padStart(2,'0')+'.'+d.getFullYear(); }

function blankCard(o={}){
  return Object.assign({
    name:'НОВЫЙ ИГРОК', place:1, id:'', date:nowDate(), team:'green',
    stats:{rating:'0',acc:'0',shots:'0',kills:'0',deaths:'0',kd:'0',dmg:'0',taken:'0'},
    awards:[], showNote:false, showLogo:true, showFooter:true, bg:'blur',
    manual:{}, src:null, hitsBy:{}, woundsBy:{}, dps:0, showFoes:true, pid:'', weapon:'', exclude:false,
    gamesCount:0, best:0, bestDate:'', showAwards:true, rankTotal:0,
    photoKey:null, img:null, imgSrc:null, zoom:1, ox:0, oy:0
  }, o);
}

/* ============================================================
   ИКОНКИ
   ============================================================ */
function drawCard(c,card){GKRenderer.draw(c,'card',{cards,game,sheet,period},card);}
function drawSummary(c){GKRenderer.draw(c,'summary',{cards,game,sheet,period});}
function drawSheet(c){GKRenderer.draw(c,'sheet',{cards,game,sheet,period});}
function collectAwards(){return GKCore.sheetAwards({players:cards});}

/* ============================================================
   РЕНДЕР
   ============================================================ */
/* Пока открыта карточка, раздел с ней окрашивается в цвет команды. Раньше
   цвет ставился на весь документ и оставался жить на главной и в архиве:
   кнопка «Добавить игру» становилась красной от чужого выбора. */
function tintStage(team){
  const host=$('stageBlock')?.closest('.sec');
  document.documentElement.style.removeProperty('--accent');
  document.querySelectorAll('.sec').forEach(s=>{if(s!==host)s.style.removeProperty('--accent');});
  if(host)host.style.setProperty('--accent',team.color);
}
function render(){
  if(view==='card'){
    if(cur<0){ ctx.clearRect(0,0,W,H); ctx.fillStyle='#101317'; ctx.fillRect(0,0,W,H); }
    else{
      drawCard(ctx,cards[cur]);
      tintStage(TEAMS[cards[cur].team]||TEAMS.green);
    }
  }
  else if(view==='summary') drawSummary(ctx);
  else if(view==='sheet') drawSheet(ctx);
  renderBinding();
}

/* ============================================================
   РАЗБОР ТАБЛИЦЫ
   ============================================================ */
function num(v){if(v===undefined||v===null||v==='')return null;const n=Number(String(v).replace(',','.'));return Number.isFinite(n)?n:null;}
function fmt(v,d){ const n=num(v); if(n===null) return '0'; return d!==undefined ? n.toFixed(d).replace('.',',') : String(Math.round(n)); }

function parseWorkbook(wb){
  const shName = wb.SheetNames.find(n=>/игр/i.test(n)) || wb.SheetNames[0];
  const A = XLSX.utils.sheet_to_json(wb.Sheets[shName],{header:1,raw:true,defval:null});
  const out=[];
  for(let i=0;i<A.length;i++){
    const row=A[i]||[];
    if(String(row[0]||'').trim()!=='№ игры') continue;

    const num1=A[i+1]||[];
    const gnum = num1[0] ?? out.length+1;
    const score = num1[2]!==null&&num1[2]!==undefined ? String(num1[2]) : '';
    let date = row[4];
    if(date instanceof Date) date = String(date.getDate()).padStart(2,'0')+'.'+String(date.getMonth()+1).padStart(2,'0')+'.'+date.getFullYear();
    else if(typeof date==='number'){ const d=new Date(Date.UTC(1899,11,30+date));
      date=String(d.getUTCDate()).padStart(2,'0')+'.'+String(d.getUTCMonth()+1).padStart(2,'0')+'.'+d.getUTCFullYear(); }
    else date = date ? String(date) : '';

    const players=[];
    for(let j=i+3;j<A.length;j++){
      const r=A[j]||[];
      if(String(r[0]||'').trim()==='№ игры') break;
      const nm=r[4];
      if(nm===null||nm===undefined||String(nm).trim()===''){ if(j>i+3 && (r[2]===null||r[2]===undefined)) break; else continue; }
      players.push({rating:r[1],id:r[2],color:r[3],name:String(nm).trim(),
        acc:r[5],shots:r[6],kills:r[7],deaths:r[8],dmg:r[9],taken:r[10],kd:r[11]});
    }

    const places={};
    for(let j=i+3;j<A.length;j++){
      const r=A[j]||[];
      if(String(r[0]||'').trim()==='№ игры') break;
      const p=num(r[12]), nm=r[15];
      if(p && nm) places[String(nm).trim().toLowerCase()]=p;
    }

    const medals={};
    for(let j=i;j<A.length;j++){
      const r=A[j]||[];
      if(j>i && String(r[0]||'').trim()==='№ игры') break;
      [[18,19,20,21],[22,23,24,25],[26,27,28,29]].forEach(g=>{
        const nm=r[g[2]], md=r[g[3]];
        if(!nm||!md||String(md).trim()==='0'||String(nm).trim()==='0') return;
        const rawVal=r[g[1]];
        const val = rawVal===null||rawVal===undefined ? ''
          : (typeof rawVal==='number' ? (Number.isInteger(rawVal)?String(rawVal):rawVal.toFixed(2).replace('.',',')) : String(rawVal));
        const crit=String(r[g[0]]||'').replace(/\n/g,' ').trim();
        const key=String(nm).trim().toLowerCase();
        (medals[key]=medals[key]||[]).push({
          name:String(md).replace(/\n/g,' ').trim(), crit, val,
          note:[crit,val].filter(Boolean).join(' — ')
        });
      });
    }

    const coefRow=A[i+2-1]||[];
    const coef={red:num(coefRow[5]),green:num(coefRow[6]),yellow:num(coefRow[7]),blue:num(coefRow[8])};
    Object.keys(coef).forEach(k=>{ if(coef[k]===null) coef[k]=1; });

    if(players.length) out.push({num:gnum,date,score,players,places,medals,coef});
  }
  return out;
}

function cardsFromGame(g){
  const withRating=g.players.filter(p=>num(p.rating)!==null).sort((a,b)=>num(b.rating)-num(a.rating));
  return g.players.map(p=>{
    const key=p.name.toLowerCase();
    const place = g.places[key] || (withRating.findIndex(x=>x.name===p.name)+1) || 1;
    const team = COLOR_MAP[String(p.color||'').trim().toLowerCase()] || 'green';
    const awards=(g.medals[key]||[]).map(m=>({
      name:m.name, note:m.note, crit:m.crit, val:m.val,
      icon: MEDAL_ICON[m.name.toLowerCase()] || 'medal'
    }));
    return blankCard({
      name:p.name, place, id:p.id!==null&&p.id!==undefined?String(p.id):'', date:g.date||nowDate(), team, weapon:p.weapon||'',
      stats:{ rating:fmt(p.rating,1), acc:fmt(p.acc,2), shots:fmt(p.shots), kills:fmt(p.kills),
              deaths:fmt(p.deaths), kd:fmt(p.kd,2), dmg:fmt(p.dmg), taken:fmt(p.taken) },
      awards
    });
  });
}

/* ============================================================
   ИНТЕРФЕЙС
   ============================================================ */
document.querySelectorAll('.tab').forEach(t=>{ t.onclick=()=>setView(t.dataset.v); });

function buildTeams(){
  const box=$('teams'); box.innerHTML='';
  Object.entries(TEAMS).forEach(([k,t])=>{
    const d=document.createElement('div');
    d.className='swatch'; d.style.background=t.color; d.title=t.name; d.dataset.k=k;
    d.onclick=()=>{ if(cur<0)return; cards[cur].team=k; recalcSoon(); syncUI(); render(); save(); };
    box.appendChild(d);
  });
}

function renderTeamsUI(){
  const pick=$('teamPick'); pick.innerHTML='';
  TEAM_ORDER.forEach(k=>{
    const t=TEAMS[k];
    const lb=document.createElement('label'); lb.className='check';
    const cb=document.createElement('input'); cb.type='checkbox'; cb.checked=game.teams.includes(k);
    cb.onchange=()=>{
      let list=TEAM_ORDER.filter(x=> x===k ? cb.checked : game.teams.includes(x));
      if(list.length<2){ cb.checked=true; toast('Команд должно быть хотя бы две'); return; }
      if(list.length>4) list=list.slice(0,4);
      game.teams=list;
      game.rounds.forEach(r=>game.teams.forEach(t2=>{ if(r.s[t2]===undefined) r.s[t2]='0'; }));
      renderTeamsUI(); renderRounds(); render(); save();
    };
    const dot=document.createElement('span');
    dot.style.cssText=`display:inline-block;width:10px;height:10px;border-radius:50%;background:${t.color}`;
    lb.append(cb,dot,document.createTextNode(' '+t.name));
    pick.appendChild(lb);
  });

  const sc=$('teamScores'); sc.innerHTML='';
  game.teams.forEach(k=>{
    const f=document.createElement('div'); f.className='field';
    const l=document.createElement('label'); l.textContent='ОЧКИ · '+TEAMS[k].name.toUpperCase();
    l.style.color=TEAMS[k].color;
    const inp=document.createElement('input'); inp.value=game.scores[k]??'0';
    inp.oninput=()=>{ game.scores[k]=inp.value; render(); save(); };
    f.append(l,inp); sc.appendChild(f);
  });
}

/* ---------- объединение строк одного игрока ---------- */
let mergeMode=false, mergePick=new Set();

function hitsOf(s){ return nz(s.acc)/100*nz(s.shots); }

/* ---------- огонь по своим ----------
   ffBase — убийства, смерти и урон как в файле, вместе со своими. Из них по
   настройкам игры получаются цифры карточки, поэтому галочки можно
   включать и выключать сколько угодно — ничего не теряется. */
const FF_KEYS=['kills','deaths','dmg','taken'];
function liveFF(){ return period==='live'?(game.ff||{}):{}; }
function rawStats(c){ return c.ffBase?{...c.stats,...c.ffBase}:c.stats; }
function applyFriendly(c){
  if(!c.ffBase) c.ffBase=Object.fromEntries(FF_KEYS.map(k=>[k,String(nz(c.stats[k]))]));
  Object.assign(c.stats,GKCore.friendly(rawStats(c),liveFF()));
}
/* правка цифры руками: в «файловые» цифры возвращаем то, что убрали галочкой */
function editFriendly(c,k,v){
  if(!c.ffBase||!FF_KEYS.includes(k)) return;
  const removed=nz(c.ffBase[k])-nz(c.stats[k]);
  c.ffBase[k]=String(nz(v)+removed);
}

/* Несколько строк одного человека — в одну. Ею пользуются и кнопка
   «Объединить», и импорт, когда ведущий признал два автомата одним игроком.
   Имя и команду даёт первая строка. */
function mergeRows(list,mode){
  const base=list[0];
  if(list.length<2)return base;

  /* складываем цифры как в файле — вместе с огнём по своим, галочки применятся потом */
  const sum=k=>list.reduce((a,c)=>a+nz(rawStats(c)[k]),0);
  const max=k=>Math.max(...list.map(c=>nz(rawStats(c)[k])));

  const shots=sum('shots');
  const hits=list.reduce((a,c)=>a+hitsOf(c.stats),0);

  base.stats={
    rating:'0', kd:'0',
    acc: shots ? (hits/shots*100).toFixed(2).replace('.',',') : '0',
    shots:String(Math.round(shots)),
    kills:String(Math.round(sum('kills'))),
    dmg:String(Math.round(sum('dmg'))),
    /* при игре сразу двумя смерть и урон засчитываются обоим комплектам,
       поэтому берём наибольшее, а не сумму */
    deaths:String(Math.round(mode==='max' ? max('deaths') : sum('deaths'))),
    taken:String(Math.round(mode==='max' ? max('taken')  : sum('taken')))
  };
  /* флаги, огонь по своим и прочее тоже складываем — иначе без раундов
     (PDF, таблица) они бы просто пропадали; серия — лучшая из двух */
  ['flags','flagsIn','pts','ptsNear','fDmg','fKills','fDeaths','fTaken','fgTaken','fgTakenFr','fgDealt','fgKills',...PT_TAKEN,'aDeaths','bDeaths','bTaken','lastHero'].forEach(k=>{ if(sum(k)>0)base.stats[k]=String(Math.round(sum(k))); });
  delete base.ffBase;
  if(max('streak')>0)base.stats.streak=String(Math.round(max('streak')));
  FOE_MAPS.forEach(f=>{
    if(!list.some(c=>c[f]))return;
    const acc={};
    list.forEach(c=>Object.entries(c[f]||{}).forEach(([k,v])=>acc[k]=(acc[k]||0)+v));
    base[f]=acc;
  });
  base.dps=Math.max(...list.map(c=>c.dps||0));
  /* одинаковый ID у двух пушек одного игрока — это один номер, а не «25 + 25» */
  base.id=[...new Set(list.map(c=>String(c.id??'').trim()).filter(Boolean))].join(' + ');
  base.manual={};
  base.awards=(base.awards||[]).filter(a=>a.manual);

  const drop=new Set(list.slice(1));
  cards=cards.filter(c=>!drop.has(c));
  /* в раундах строки складываются так же, и итог карточки снова
     собирается из раундов — вместе с флагами, сериями и огнём по своим */
  list.slice(1).forEach(c=>renamePlayer(c.name,base.name,mode));
  applyRounds();
  base.src=Object.assign({},base.stats);
  return base;
}
function mergeCards(mode){
  const idx=[...mergePick].sort((a,b)=>a-b);
  if(idx.length<2){ toast('Отметьте хотя бы две строки'); return; }
  /* имя оставляем основное: «Близ», а не «Близ (2)», выданное второму автомату */
  const picked=idx.map(i=>cards[i]);
  const main=picked.find(c=>picked.every(x=>x.name.startsWith(c.name)))||picked[0];
  const list=[main,...picked.filter(c=>c!==main)];
  const base=mergeRows(list,mode);
  cur=cards.indexOf(base);

  mergeMode=false; mergePick.clear();
  $('mergeBar').classList.add('hidden'); $('mergeHint').classList.add('hidden');
  recalcAll();
  renderList(); syncUI(); renderSheetList(); render(); save(); if(view==='rounds')renderRoundReport();
  toast(`Объединено строк: ${list.length} · ${base.name}`);
}

$('pSearch').addEventListener('input',()=>renderList());
$('aSearch').addEventListener('input',()=>renderArcPlayers());
$('btnMerge').onclick=()=>{
  if(cards.length<2){ toast('Нужно хотя бы два игрока'); return; }
  mergeMode=!mergeMode; mergePick.clear();
  $('mergeBar').classList.toggle('hidden',!mergeMode);
  $('mergeHint').classList.toggle('hidden',!mergeMode);
  renderList();
};
$('btnMergeCancel').onclick=()=>{
  mergeMode=false; mergePick.clear();
  $('mergeBar').classList.add('hidden'); $('mergeHint').classList.add('hidden'); renderList();
};
$('btnMergeSum').onclick=()=>mergeCards('sum');
$('btnMergeMax').onclick=()=>mergeCards('max');

function renderList(){
  syncNav(); archiveState(); whatIsThis(); renderGameLine(); renderPlayerLine();
  const box=$('plist');
  if(!cards.length){ box.innerHTML='<div class="empty">Загрузите таблицу или добавьте игрока вручную.</div>'; return; }
  box.innerHTML='';
  const names={};
  cards.forEach(c=>{ const k=c.name.trim().toLowerCase(); names[k]=(names[k]||0)+1; });

  const q=(($('pSearch')||{}).value||'').trim().toLowerCase();
  cards.forEach((c,i)=>{
    if(q && !(c.name.toLowerCase().includes(q) || String(c.id||'').toLowerCase().includes(q))) return;
    const el=document.createElement('div');
    el.className='pitem'+(i===cur?' sel':'')+(mergeMode&&mergePick.has(i)?' pick':'');
    const twin = names[c.name.trim().toLowerCase()]>1 ? '<span class="twin">×2</span>' : '';
    /* имя совпало с несколькими профилями: выбран самый играющий, но это догадка */
    const guess = c.bindingGuess ? '<span class="twin guess" title="Несколько профилей с этим именем">?</span>' : '';
    const nAw = (c.awards||[]).filter(a=>a.name&&a.name.trim()).length;
    el.innerHTML=`${mergeMode?'<span class="mk">'+(mergePick.has(i)?'✓':'')+'</span>':''}
      <span class="dot" style="background:${(TEAMS[c.team]||TEAMS.green).color}"></span>
      <span class="nm">${esc(c.name)}
        <span class="psub">рейтинг ${esc(c.stats.rating)}${c.id?' · ID '+esc(c.id):''}${nAw?' · наград '+nAw:''}</span>
      </span>${guess}${twin}<span class="pl">${esc(c.place)}</span>
      <span class="ph${c.img?' on':''}"></span>`;
    if(mergeMode){
      el.onclick=()=>{ mergePick.has(i)?mergePick.delete(i):mergePick.add(i); renderList(); };
      box.appendChild(el); return;
    }
    const del=document.createElement('button');
    del.className='del'; del.textContent='×'; del.title='Удалить игрока';
    del.onclick=ev=>{
      ev.stopPropagation();
      const nm=cards[i].name;
      cards.splice(i,1);
      if(cur>=cards.length) cur=cards.length-1;
      if(!cards.length) cur=-1;
      if(cards.length) recalcAll();          // награды переезжают к другим
      else sheet.items=[];
      renderList(); if(cur>=0) syncUI(); renderSheetList(); render(); save();
      toast(`«${nm}» удалён, награды пересчитаны`);
    };
    el.appendChild(del);
    el.onclick=()=>{ cur=i; syncUI(); renderList(); render(); };
    box.appendChild(el);
  });
}

function iconSelect(value,onChange){
  const sel=document.createElement('select');
  ICON_LIST.forEach(ic=>{ const o=document.createElement('option'); o.value=ic; o.textContent=ICON_RU[ic];
    if(value===ic)o.selected=true; sel.appendChild(o); });
  sel.onchange=()=>onChange(sel.value);
  return sel;
}

function renderAwards(){
  const box=$('awards'); box.innerHTML='';
  if(cur<0) return;
  cards[cur].awards.forEach((a,i)=>{
    const el=document.createElement('div'); el.className='award';
    const top=document.createElement('div'); top.className='top';
    const sel=iconSelect(a.icon,v=>{a.icon=v;render();save();});
    /* выбираем награду из списка — картинка подставится сама */
    const pick=document.createElement('select');
    const known=MEDAL_NAMES.some(n=>n.toLowerCase()===String(a.name||'').toLowerCase());
    MEDAL_NAMES.forEach(n=>{
      const o=document.createElement('option'); o.value=n; o.textContent=n;
      if(known && n.toLowerCase()===String(a.name).toLowerCase()) o.selected=true;
      pick.appendChild(o);
    });
    const own=document.createElement('option'); own.value='__own'; own.textContent='Своё название';
    if(!known) own.selected=true;
    pick.appendChild(own);

    const inp=document.createElement('input'); inp.value=a.name||''; inp.placeholder='Название';
    inp.style.display = known ? 'none' : '';
    inp.oninput=()=>{ a.name=inp.value; a.manual=true; delete a.sheet;
      const auto=MEDAL_ICON[inp.value.trim().toLowerCase()];
      if(auto){ a.icon=auto; sel.value=auto; }
      render(); save(); };
    pick.onchange=()=>{
      if(pick.value==='__own'){ inp.style.display=''; inp.focus(); return; }
      a.name=pick.value; a.manual=true; delete a.sheet;
      a.icon=MEDAL_ICON[pick.value.toLowerCase()]||'medal';
      sel.value=a.icon; inp.value=pick.value; inp.style.display='none';
      render(); save();
    };
    const x=document.createElement('button'); x.className='x'; x.textContent='×';
    x.onclick=()=>{ cards[cur].awards.splice(i,1);
      /* награда с листа: убираем и с листа, иначе она вернётся на карточку */
      if(a.sheet){ sheet.items=sheet.items.filter(s=>!(sameCard(cards[cur],s)&&plNorm(s.name)===plNorm(a.name))); saveAwardEdits(); renderSheetList(); }
      renderAwards(); render(); save(); };
    top.append(pick,x);
    const mid=document.createElement('div'); mid.className='bot'; mid.append(sel,inp);
    const bot=document.createElement('div'); bot.className='bot';
    const note=document.createElement('input'); note.value=a.note||''; note.placeholder='За что дана';
    note.oninput=()=>{ a.note=note.value; a.crit=note.value; a.manual=true; delete a.sheet; render(); save(); };
    bot.append(note);
    el.append(top,mid,bot); box.appendChild(el);
  });
}

/* Название раунда ведущий вписывает здесь — в выгрузке автоматов осмысленных
   названий нет, только «Раунд 1». Отчёт по раундам берёт то же название,
   поэтому хранить его дважды не нужно: переименование доезжает и туда. */
function renameRoundAt(i,name){
  const r=(game.roundStats||[])[i];
  if(!r)return;
  r.title=String(name||'').trim()||('Раунд '+(i+1));
  const si=scoreRowIndex(i);
  if(si>=0&&game.rounds[si]&&game.rounds[si].mode!==r.title){ game.rounds[si].mode=r.title; renderRounds(); }
}
function renameScoreRow(j,name){
  const list=game.roundStats||[],plain=list.filter(r=>!r.warmup);
  if(plain.length!==game.rounds.length||!plain[j])return;
  plain[j].title=String(name||'').trim()||('Раунд '+(j+1));
  if(view==='rounds')renderRoundReport();
}
function renderRounds(){
  const box=$('rounds'); box.innerHTML='';
  const plain=(game.roundStats||[]).filter(r=>!r.warmup);
  if(plain.length&&plain.length!==game.rounds.length){
    const note=document.createElement('p');note.className='hint';
    note.textContent='Раундов со статистикой '+plain.length+', а строк здесь '+game.rounds.length+
      ' — названия подставятся по порядку, проверьте, что они не перепутались.';
    box.appendChild(note);
  }
  game.rounds.forEach((r,i)=>{
    const el=document.createElement('div'); el.className='round';
    const md=document.createElement('input'); md.className='mode';
    md.value=r.mode||''; md.placeholder='Раунд '+(i+1);
    md.setAttribute('list','modeNames');
    md.oninput=()=>{ r.mode=md.value; renameScoreRow(i,md.value); render(); save(); };
    el.appendChild(md);
    game.teams.forEach(k=>{
      const inp=document.createElement('input');
      inp.value=(r.s&&r.s[k])??'0';
      inp.style.borderColor=TEAMS[k].color+'66';
      inp.title=TEAMS[k].name;
      inp.oninput=()=>{ r.s=r.s||{}; r.s[k]=inp.value; render(); save(); };
      el.appendChild(inp);
    });
    const x=document.createElement('button'); x.className='x'; x.textContent='×';
    x.onclick=()=>{ game.rounds.splice(i,1); renderRounds(); render(); save(); };
    el.appendChild(x);
    box.appendChild(el);
  });
}

function periodAwardKey(){return [period,periodKind,GKCore.periodDates(period)].join('|');}
function periodAwardStore(){try{return JSON.parse(store.get('gk_period_awards_v1')||'{}');}catch{return {};}}
function uniqueMonthlyRecipients(){
  if(!singleMonthlyAward())return;
  const used=new Set();
  sheet.items=sheet.items.filter(a=>{
    if(!a.player)return true;
    const c=cards.find(c=>a.pid?c.pid===a.pid:c.name===a.player),key=c?keyOf(c):(a.pid||plNorm(a.player));
    if(!used.has(key)){used.add(key);return true;}
    const rule=GKCore.ruleOf(a)||AWARD_RULES.find(r=>plNorm(r.name)===plNorm(a.name));
    const free=cards.filter(c=>!isOut(c)&&!used.has(keyOf(c)));
    if(!rule||!free.length)return false;
    const value=c=>awardValue(rule,c);
    free.sort((x,y)=>rule.dir==='max'?value(y)-value(x):value(x)-value(y));
    const replacement=free[0];setRecipient(a,replacement);a.crit=monthlyAwardCriterion({name:a.name,crit:rule.crit,avg:a.avg});used.add(keyOf(replacement));return true;
  });
}
function sameCard(c,a){return !!(c&&a)&&(a.pid?c.pid===a.pid:c.name===a.player);}
function awardRule(it){return GKCore.ruleOf(it)||AWARD_RULES.find(r=>plNorm(r.name)===plNorm(it.name));}
/* очередь претендентов на награду: только те, кто в зачёте, лучший первым */
function awardRanking(rule){const pool=cards.map((_,i)=>i).filter(i=>!isOut(cards[i]));return GKCore.ruleOrder(rule,i=>ruleStats(rule,cards[i]),pool);}
function holderOf(c,except){return sheet.items.find(a=>a!==except&&a.player&&sameCard(c,a));}
/* новый получатель — и его собственное значение показателя */
function setRecipient(it,c){
  it.player=c.name;it.pid=c.pid||'';it.team=c.team;
  const rule=awardRule(it);
  if(rule){it.val=awardValText(rule,awardValue(rule,c));it.avg=perGame(rule)||undefined;}
}
/* следующий по показателю, у кого ещё нет награды за месяц */
function nextRecipient(it){
  const rule=awardRule(it);if(!rule)return null;
  const order=awardRanking(rule),at=order.findIndex(ci=>sameCard(cards[ci],it));
  return order.slice(at+1).map(ci=>cards[ci]).find(c=>!(singleMonthlyAward()&&holderOf(c,it)))||null;
}
/* исключённый из выдачи отдаёт свои награды следующему по списку;
   вписанные руками не трогаем */
function fixOutRecipients(){
  let changed=false;
  sheet.items=sheet.items.filter(it=>{
    if(!it.player||it.manual)return true;
    const c=cards.find(c=>sameCard(c,it));
    if(!c||!isOut(c))return true;
    changed=true;const n=nextRecipient(it);
    if(!n)return false;
    setRecipient(it,n);return true;
  });
  return changed;
}
/* Карточки за период показывают то же, что лист наград. Награды, вписанные
   или исправленные на самой карточке, остаются как есть. */
function syncPeriodCards(){
  if(!isPeriodTotals())return;
  cards.forEach(c=>{
    const own=(c.awards||[]).filter(a=>a.life||(a.manual&&!a.sheet));
    const mine=sheet.items.filter(a=>a.player&&sameCard(c,a)&&!own.some(o=>!o.life&&plNorm(o.name)===plNorm(a.name)));
    c.awards=[...own,...mine.map(a=>({name:a.name,crit:a.crit,val:a.val,avg:a.avg,
      icon:a.icon||MEDAL_ICON[plNorm(a.name)]||'medal',
      note:[GKCore.awardText(a),a.val].filter(Boolean).join(' — '),earned:true,sheet:true}))];
  });
}
/* ручные награды карточек за период хранятся отдельно для каждого периода */
const PERIOD_CARD_KEY='gk_period_card_awards_v1';
function periodCardStore(){try{return JSON.parse(store.get(PERIOD_CARD_KEY)||'{}');}catch{return {};}}
function savePeriodCards(){
  if(!isPeriodTotals()||!cards.length)return;
  const all=periodCardStore(),mine={};
  cards.forEach(c=>{const m=(c.awards||[]).filter(a=>a.manual&&!a.sheet&&!a.life);if(m.length)mine[keyOf(c)]=m;});
  if(Object.keys(mine).length)all[periodAwardKey()]=mine;else delete all[periodAwardKey()];
  store.set(PERIOD_CARD_KEY,JSON.stringify(all));
}
function loadPeriodCards(){
  const mine=periodCardStore()[periodAwardKey()]||{};
  cards.forEach(c=>{const m=mine[keyOf(c)];if(m)c.awards=[...(c.awards||[]),...JSON.parse(JSON.stringify(m))];});
}
/* раздача наград за период: автоматическая, поверх неё — правки из редактора наград */
function buildPeriodAwards(){
  recalcAll();
  const order=MONTH_AWARD_NAMES;
  sheet.items=sheet.items.filter(a=>order.includes(plNorm(a.name))||a.manual).sort((a,b)=>{const ai=order.indexOf(plNorm(a.name)),bi=order.indexOf(plNorm(b.name));return (ai<0?999:ai)-(bi<0?999:bi);});
  const saved=periodAwardStore()[periodAwardKey()];if(saved)sheet.items=JSON.parse(JSON.stringify(saved));
  uniqueMonthlyRecipients();
  sheet.items=sheet.items.map(a=>({...a,crit:monthlyAwardCriterion(a)}));
  if(fixOutRecipients()&&saved){const data=periodAwardStore();data[periodAwardKey()]=sheet.items;store.set('gk_period_awards_v1',JSON.stringify(data));}
  syncPeriodCards();
}
/* пересчёт после исключения игрока или смены порога */
function recalcAwards(){ if(isPeriodTotals()) buildPeriodAwards(); else recalcAll(); }
function saveAwardEdits(){uniqueMonthlyRecipients();if(period!=='live'&&period!=='player'){const data=periodAwardStore();data[periodAwardKey()]=sheet.items;store.set('gk_period_awards_v1',JSON.stringify(data));}syncPeriodCards();renderList();if(cur>=0)renderAwards();render();save();}
function renderSheetList(target){
  const box=target||$('sheetList');box.replaceChildren();
  if(!sheet.items.length){box.textContent='Пока нет наград. Добавьте награду или пересчитайте автоматически.';return;}
  sheet.items.forEach((it,i)=>{
    const el=document.createElement('div');el.className='award award-editor-row';
    const field=(label,node)=>{const wrap=document.createElement('label');wrap.textContent=label;wrap.append(node);el.append(wrap);};
    const edit=(label,key,multi=false)=>{const input=document.createElement(multi?'textarea':'input');input.value=it[key]??'';if(key==='name')input.setAttribute('list','medalNames');input.oninput=()=>{it[key]=input.value;if(key==='name'&&MEDAL_ICON[plNorm(input.value)])it.icon=MEDAL_ICON[plNorm(input.value)];saveAwardEdits();};field(label,input);};
    field('Значок',iconSelect(it.icon,v=>{it.icon=v;saveAwardEdits();}));edit('Название','name');edit('За что','crit');edit('Значение','val');
    const recipient=document.createElement('select');const none=document.createElement('option');none.value='';none.textContent='Выберите игрока';recipient.append(none);
    /* игроки — в порядке показателя этой награды, со значением: видно, кто следующий */
    const rule=awardRule(it),ranking=rule?awardRanking(rule):[];
    const ids=[...ranking,...cards.map((_,ci)=>ci).filter(ci=>!ranking.includes(ci))];
    ids.forEach(ci=>{const c=cards[ci],o=document.createElement('option'),pos=ranking.indexOf(ci),has=holderOf(c,it);o.value=String(ci);
      o.disabled=singleMonthlyAward()&&!!has;
      o.textContent=(pos>=0?(pos+1)+'. ':'')+c.name+(rule?' — '+awardValText(rule,awardValue(rule,c)):'')+(c.gamesCount?' · '+c.gamesCount+' игр':'')+(isOut(c)?' · вне зачёта':'')+(has?' · уже «'+has.name+'»':'');
      recipient.append(o);});
    const index=cards.findIndex(c=>it.pid?c.pid===it.pid:c.name===it.player);recipient.value=index>=0?String(index):'';
    if(index<0&&it.player){const o=document.createElement('option');o.value='legacy';o.textContent=it.player;recipient.append(o);recipient.value='legacy';}
    recipient.onchange=()=>{const c=cards[Number(recipient.value)];if(recipient.value===''||!c)return;if(singleMonthlyAward()&&sheet.items.some(a=>a!==it&&a.player&&(a.pid?a.pid===c.pid:a.player===c.name))){toast('У этого игрока уже есть награда за месяц');recipient.value=index>=0?String(index):'';return;}setRecipient(it,c);saveAwardEdits();renderSheetList(box);};field('Получатель',recipient);
    const next=actionButton('Выдать следующему',()=>{
      if(!rule){toast('Для этой награды нет показателя — выберите получателя в списке');return;}
      const n=nextRecipient(it);if(!n){toast('Дальше по списку нет игроков без награды');return;}
      setRecipient(it,n);saveAwardEdits();renderSheetList(box);toast('«'+it.name+'» → '+n.name+' ('+it.val+')');});
    next.title='Отдать награду следующему по показателю, у кого ещё нет награды';el.lastChild.append(next);
    const bonus=document.createElement('textarea');bonus.rows=2;bonus.value=it.bonus??bonuses[plNorm(it.name)]??'';bonus.oninput=()=>{it.bonus=bonus.value;saveAwardEdits();};field('Бонус (пусто — без бонуса)','');el.lastChild.append(bonus);
    const actions=document.createElement('div');actions.className='award-actions';
    actions.append(actionButton('↑',()=>{if(!i)return;[sheet.items[i-1],sheet.items[i]]=[sheet.items[i],sheet.items[i-1]];saveAwardEdits();renderSheetList(box);}),actionButton('↓',()=>{if(i===sheet.items.length-1)return;[sheet.items[i+1],sheet.items[i]]=[sheet.items[i],sheet.items[i+1]];saveAwardEdits();renderSheetList(box);}),actionButton('Удалить',()=>{sheet.items.splice(i,1);saveAwardEdits();renderSheetList(box);}));el.append(actions);box.append(el);
  });
}
function openAwardsEditor(){
  const d=dialogShell('Редактор наград'),hint=document.createElement('p');hint.textContent=(isMonthlyAwards()?'За месяц — не больше одной награды на игрока. ':'')+'Измените награды на листе: получателя, критерий, значение и бонус. Изменения сохраняются сразу. '+(isPeriodTotals()?'Карточки игроков показывают те же награды; «Выдать следующему» отдаёт награду следующему по показателю, у кого ещё нет награды. Награды, вписанные на самой карточке, остаются как есть.':'Награды на личных карточках редактируются отдельно.');d.append(hint);
  const list=document.createElement('div');d.append(list);renderSheetList(list);
  d.append(actionButton('+ Добавить награду',()=>{sheet.items.push({name:'Новая награда',icon:'medal',crit:'',val:'',player:'',bonus:''});saveAwardEdits();renderSheetList(list);}),actionButton('Пересчитать автоматически',()=>{if(!confirm('Заменить ручные правки наград автоматическим распределением?'))return;if(isPeriodTotals()){const data=periodAwardStore();delete data[periodAwardKey()];store.set('gk_period_awards_v1',JSON.stringify(data));buildPeriodAwards();}else recalcAll();saveAwardEdits();renderSheetList(list);}),actionButton('Готово',()=>{renderSheetList();d.close();}));d.showModal();
}

/* Показатели, которых в старых играх не было. Разделы, где у всей игры нули,
   не показываем: в игре без флагов поля про флаги только мешают. */
const EXTRA_STATS=['flags','flagsIn','pts','ptsNear','fDmg','fKills','streak'];
const EXTRA_GROUPS={grpFlags:'flags',grpPoints:'points',grpFriendly:'friendly',grpStreak:'streak'};
function syncExtraVisibility(){
  let shown=0;
  Object.entries(EXTRA_GROUPS).forEach(([id,what])=>{
    const on=dataHas(what); shown+=on?1:0;
    $(id).classList.toggle('hidden',!on);
  });
  $('extraHint').classList.toggle('hidden',shown===Object.keys(EXTRA_GROUPS).length);
}
function syncUI(){
  if(cur<0) return;
  const c=cards[cur];
  $('fName').value=c.name; $('fPlace').value=c.place; $('fId').value=c.id; $('fDate').value=c.date;
  $('fWeapon').value=c.weapon||'';
  $('s_rating').value=c.stats.rating; $('s_acc').value=c.stats.acc; $('s_shots').value=c.stats.shots;
  $('s_kills').value=c.stats.kills; $('s_deaths').value=c.stats.deaths; $('s_kd').value=c.stats.kd;
  $('s_dmg').value=c.stats.dmg; $('s_taken').value=c.stats.taken;
  EXTRA_STATS.forEach(k=>{ $('s_'+k).value=c.stats[k]||'0'; });
  syncExtraVisibility();
  $('fZoom').value=c.zoom; $('fShowNote').checked=c.showNote; $('fBg').value=c.bg||'blur';
  $('fShowFoes').checked=c.showFoes!==false;
  $('fExclude').checked=!!c.exclude;
  $('fShowAwards').checked=c.showAwards!==false;
  $('fShowFoes').parentElement.style.display = hasFoes(c) ? 'flex' : 'none';
  const locked=photoLocked(c);
  $('btnPhotoUnlock').classList.toggle('hidden',!locked);
  $('zoomRow').classList.toggle('hidden',locked);
  $('photoHint').textContent = locked
    ? 'Фото обрезано по карточке и закреплено — случайным движением его не сдвинуть. Нажмите «Подвинуть фото», чтобы поправить кадр, или замените фото.'
    : 'Двигать фото — перетаскиванием прямо по карточке, масштаб — колесом мыши или двумя пальцами. После сохранения в архив фото обрежется по карточке и закрепится.';
  $('fLogo').checked=c.showLogo; $('fFooter').checked=c.showFooter;
  [...$('teams').children].forEach(d=>d.classList.toggle('on',d.dataset.k===c.team));
  renderAwards(); renderBinding();
}
function syncGameUI(){
  $('gTitle').value=game.title; $('gDate').value=game.date; $('gMode').value=game.mode;
  $('gKind').value=game.kind; syncPlaceUI(); $('gHours').value=game.hours;
  $('gDate2').value=game.date||'';
  $('gCmpGame').checked=game.cmpGame!==false;
  $('gCmpAll').checked=game.cmpAll!==false;
  $('gShowScore').checked=game.showScore;
  $('gShowRounds').checked=game.showRounds; $('gShowSum').checked=game.showSum; $('gShowTable').checked=game.showTable;
  const cf=game.coef||{};
  $('cfRed').value=cf.red ?? 1; $('cfGreen').value=cf.green ?? 1;
  $('cfYellow').value=cf.yellow ?? 1; $('cfBlue').value=cf.blue ?? 1;
  $('evenAwards').checked=!!game.evenAwards;
  $('oneAward').checked=singleMonthlyAward();
  $('oneAward').disabled=!isMonthlyAwards();
  $('deserved').checked=!!game.deserved;
  $('gHasFlags').checked=!!game.hasFlags;
  const ff=game.ff||{}; $('ffNoTaken').checked=!!ff.noTaken; $('ffNoDealt').checked=!!ff.noDealt; $('ffMinus').checked=!!ff.minus; $('ffFlag').checked=!!ff.flagFree; $('ffPoint').checked=!!ff.pointFree; $('ffStrong').checked=!!ff.strongFoes; $('ffStrong').closest('label').hidden=game.kind==='private';
  $('admDeaths').checked=!ff.noAdmDeaths; $('admTaken').checked=!ff.noAdmTaken;
  $('noAwards').value=(game.noAwards||[]).join(', ');
  $('topN').value=game.topN||10;
  const mg=game.minGames||{};
  $('minMonth').value=mg.month ?? 2;
  $('minSeason').value=mg.season ?? 5;
  $('minAll').value=mg.all ?? 5;
  $('aTitle').value=sheet.title; $('aSub').value=sheet.sub;
  renderTeamsUI(); renderRounds(); renderSheetList();
}

function bindField(id,fn){ $(id).addEventListener('input',()=>{ if(cur<0)return; fn(cards[cur],$(id).value); render(); renderList(); save(); }); }
bindField('fName',(c,v)=>{c.name=v;c.pid='';c.img=null;c.imgSrc=null;});
/* Ник правят по буквам, а в раунды переносят один раз, когда правка
   закончена: на полпути имя может случайно совпасть с чужим. */
let nameBefore=null;
$('fName').addEventListener('focus',()=>{ nameBefore=cur>=0?cards[cur].name:null; });
$('fName').addEventListener('change',()=>{
  if(cur>=0&&!syncName(cards[cur],nameBefore)){ render(); renderList(); }
  nameBefore=cur>=0?cards[cur].name:null;
  bindProfiles();renderBinding();save();
});
bindField('fPlace',(c,v)=>c.place=v);
bindField('fId',(c,v)=>c.id=v);
bindField('fWeapon',(c,v)=>c.weapon=v.trim());
bindField('fDate',(c,v)=>c.date=v);
let recalcT=null;
function recalcSoon(){
  clearTimeout(recalcT);
  recalcT=setTimeout(()=>{
    recalcAll();
    renderList(); syncUI(); renderSheetList(); render(); save();
  },700);
}
['acc','shots','kills','deaths','dmg','taken'].forEach(k=>
  bindField('s_'+k,(c,v)=>{ editFriendly(c,k,v); c.stats[k]=v; recalcSoon(); }));
/* Нули в необязательных показателях не храним — документ игры уходит на сервер. */
EXTRA_STATS.forEach(k=>bindField('s_'+k,(c,v)=>{
  if(nz(v)>0) c.stats[k]=String(Math.round(nz(v))); else delete c.stats[k];
  recalcSoon();
}));
/* рейтинг и K/D можно вписать руками — тогда формула их больше не трогает */
['rating','kd'].forEach(k=>bindField('s_'+k,(c,v)=>{
  c.stats[k]=v; c.manual=c.manual||{}; c.manual[k]=true;
  cards.sort((a,b)=>nz(b.stats.rating)-nz(a.stats.rating));
  cards.forEach((x,i)=>x.place=i+1);
  cur=cards.indexOf(c);
}));
$('fZoom').addEventListener('input',()=>{ if(cur<0||photoLocked(cards[cur]))return;
  cards[cur].zoom=parseFloat($('fZoom').value); render(); rememberFrame(); });
$('fBg').onchange=()=>{ if(cur<0)return; cards[cur].bg=$('fBg').value; render(); save(); };
$('fShowNote').onchange=()=>{ if(cur<0)return; cards[cur].showNote=$('fShowNote').checked; render(); save(); };
$('fShowFoes').onchange=()=>{ if(cur<0)return; cards[cur].showFoes=$('fShowFoes').checked; render(); save(); };
$('fExclude').onchange=()=>{ if(cur<0)return; const c=cards[cur]; c.exclude=$('fExclude').checked;
  (game.roundStats||[]).forEach(r=>(r.players||[]).forEach(p=>{ if(p.name===c.name){ if(c.exclude)p.out=true; else delete p.out; } }));
  recalcAwards(); renderList(); renderSheetList(); render(); save(); };
$('fShowAwards').onchange=()=>{ if(cur<0)return; cards[cur].showAwards=$('fShowAwards').checked; render(); save(); };
$('fLogo').onchange=()=>{ if(cur<0)return; cards[cur].showLogo=$('fLogo').checked; render(); save(); };
$('fFooter').onchange=()=>{ if(cur<0)return; cards[cur].showFooter=$('fFooter').checked; render(); save(); };
$('btnAward').onclick=()=>{ if(cur<0)return;
  cards[cur].awards.push({name:'НАГРАДА',note:'',crit:'',val:'',icon:'medal',manual:true});
  renderAwards(); render(); save(); };
$('btnAdd').onclick=()=>{ cards.push(blankCard()); cur=cards.length-1; renderList(); syncUI(); render(); save(); };
$('btnEdit').onclick=()=>{
  const b=$('editBody');
  const closed=b.classList.toggle('closed');
  $('btnEdit').textContent = closed ? 'Редактировать ▾' : 'Свернуть редактор ▴';
};
$('btnPhotoTop').onclick=()=>{ if(cur<0){toast('Сначала выберите игрока');return;} $('inPhoto1').click(); };

function go(step){
  /* в профиле стрелки листают людей из справочника, а не карточки игры */
  if(period==='player'){
    const list=arcPlayers();
    if(!list.length) return;
    renderPlayerLine();
    let i=list.findIndex(p=>(p.pid||photoKey(p.name))===profileKey);
    i=(i+step+list.length)%list.length;
    profileName=list[i].name; profileKey=list[i].pid||photoKey(list[i].name);
    $('apName').textContent=profileName;
    renderProfileBox(); refreshProfile(); whatIsThis(); syncNav();
    return;
  }
  if(!cards.length) return;
  cur=(cur+step+cards.length)%cards.length;
  syncUI(); renderList(); render();
  if(view!=='card') { document.querySelector('.tab[data-v="card"]').click(); }
}
$('btnPrev').onclick=()=>go(-1);
$('btnNext').onclick=()=>go(1);
function syncNav(){
  $('navbar').style.display = view==='card' ? 'flex' : 'none';
  /* в раундах скачивать нечего: это отчёт, а не картинка */
  $('fabPng').classList.toggle('off',view==='rounds');
  /* Раунды — только внутри одной игры. В итогах периода их нет: вкладка,
     строки счёта и галочка «Раунды» скрыты, а не показывают раунды последней игры. */
  const inGame=period==='live';
  document.querySelector('.tab[data-v="rounds"]').classList.toggle('hidden',!inGame||!(game.roundStats||[]).length);
  document.querySelector('.gtab[data-g="rounds"]').classList.toggle('hidden',!inGame||!(game.roundStats||[]).length);
  document.querySelectorAll('.live-only').forEach(el=>el.classList.toggle('hidden',!inGame));
  if(!inGame&&view==='rounds'){ setView('summary'); return; }
  if(period==='player'){
    const list=arcPlayers();
    const i=list.findIndex(p=>(p.pid||photoKey(p.name))===profileKey);
    $('navName').innerHTML=`${esc(profileName||'—')}<small>${i+1} из ${list.length} в справочнике</small>`;
    return;
  }
  if(cur<0||!cards.length){ $('navName').innerHTML='—'; return; }
  const c=cards[cur];
  $('navName').innerHTML=`${esc(c.name)}<small>${cur+1} из ${cards.length} · ${esc(c.place)} место</small>`;
}

/* итоги игры */
$('gDate2').addEventListener('input',()=>{
  game.date=$('gDate2').value;
  $('gDate').value=game.date;
  cards.forEach(c=>c.date=game.date);
  render(); save();
});
$('gKind').onchange=()=>{game.kind=$('gKind').value;if(game.kind==='private')detachPrivateProfiles();else bindProfiles();
  /* урон по сильным соперникам — только в открытых играх */
  if((game.ff||{}).strongFoes&&cards.some(c=>c.dmgTo))recalcAll();
  syncGameUI();renderList();renderBinding();syncUI();render();save();};
/* Две основные площадки — в списке, остальные бывают реже и вписываются
   руками. Часы от площадки не зависят: по умолчанию два, меняет ведущий. */
const PLACES=['Legendary','Crystal Trout'];
function syncPlaceUI(){
  const known=PLACES.includes(game.place);
  $('gPlace').value=known?game.place:'';
  $('gPlaceOther').classList.toggle('hidden',known);
  if(!known)$('gPlaceOther').value=game.place||'';
}
$('gPlace').onchange=()=>{
  game.place=$('gPlace').value||$('gPlaceOther').value.trim();
  syncPlaceUI(); if(!$('gPlace').value)$('gPlaceOther').focus();
  render(); save();
};
$('gPlaceOther').addEventListener('input',()=>{ game.place=$('gPlaceOther').value.trim(); render(); save(); });
$('gHours').addEventListener('input',()=>{ game.hours=$('gHours').value; save(); });
$('gCmpGame').onchange=()=>{ game.cmpGame=$('gCmpGame').checked; save(); };
$('gCmpAll').onchange=()=>{ game.cmpAll=$('gCmpAll').checked; save(); };
[['gTitle','title'],['gDate','date'],['gMode','mode']].forEach(([id,key])=>{
  $(id).addEventListener('input',()=>{ game[key]=$(id).value; render(); save(); });
});
[['cfRed','red'],['cfGreen','green'],['cfYellow','yellow'],['cfBlue','blue']].forEach(p=>{
  $(p[0]).addEventListener('input',()=>{
    game.coef=game.coef||{}; game.coef[p[1]]=$(p[0]).value;
    if(cards.length && period==='live') recalcSoon();
    save();
  });
});
$('btnRecalc2').onclick=()=>$('btnRecalc').click();
[['ffNoTaken','noTaken','Смерти и урон от своих убраны из статистики','Смерти и урон от своих снова в статистике'],
 ['ffNoDealt','noDealt','Убийства и урон по своим убраны из статистики','Убийства и урон по своим снова в статистике'],
 ['ffMinus','minus','Убийства и урон по своим вычитаются из рейтинга','Свои больше не вычитаются из рейтинга'],
 ['ffFlag','flagFree','Правила флагоносца в рейтинге включены','Правила флагоносца в рейтинге выключены'],
 ['ffPoint','pointFree','Урон при перехвате точки рейтинг не снижает','Урон при перехвате точки снова снижает рейтинг'],
 ['ffStrong','strongFoes','Урон по сильным соперникам дороже, по слабым дешевле','Урон по всем соперникам снова стоит одинаково']].forEach(([id,k,on,off])=>{
  $(id).onchange=()=>{
    game.ff={...(game.ff||{}),[k]:$(id).checked};
    if(cards.length&&period==='live'){
      recalcAll(); renderList(); syncUI(); renderSheetList(); render();
      if(k==='noTaken'&&$(id).checked&&!cards.some(c=>nz(rawStats(c).fDeaths)||nz(rawStats(c).fTaken)))
        toast('В этой игре нет данных о смертях от своих — нужен JSON с событиями');
      else if(k==='flagFree'&&$(id).checked&&!cards.some(c=>nz(c.stats.fgTaken)))
        toast('В этой игре нет данных о флагоносцах — нужен JSON с событиями и флагами');
      else if(k==='pointFree'&&$(id).checked&&!cards.some(c=>nz(c.stats.pts)))
        toast('В этой игре нет перехватов точек — нужен JSON из читалки 0.15 с событиями');
      else if(k==='strongFoes'&&$(id).checked&&!cards.some(c=>c.dmgTo))
        toast('В этой игре нет урона по каждому сопернику — нужен JSON с событиями');
      else toast($(id).checked?on:off);
    }
    save();
  };
});
/* пульт и гранаты в бою: по умолчанию засчитываются, галочка снимает по отдельности смерти и урон */
[['admDeaths','noAdmDeaths','bDeaths','Смерти от пульта и гранат засчитываются','Смерти от пульта и гранат не засчитываются'],
 ['admTaken','noAdmTaken','bTaken','Урон от пульта и гранат засчитывается','Урон от пульта и гранат не засчитывается']].forEach(([id,k,stat,on,off])=>{
  $(id).onchange=()=>{
    game.ff={...(game.ff||{}),[k]:!$(id).checked};
    if(cards.length&&period==='live'){
      recalcAll(); renderList(); syncUI(); renderSheetList(); render();
      toast(!cards.some(c=>nz(rawStats(c)[stat]))?(stat==='bTaken'?'В этой игре нет урона от пульта и гранат — нужен JSON с событиями из читалки 0.16':'В этой игре нет смертей от пульта и гранат — нужен JSON из читалки 0.16')
        :$(id).checked?on:off);
    }
    save();
  };
});
$('gHasFlags').onchange=()=>{
  game.hasFlags=$('gHasFlags').checked;
  syncExtraVisibility(); recalcAll(); renderSheetList(); render(); save();
};
$('deserved').onchange=()=>{
  game.deserved=$('deserved').checked;
  if(cards.length){
    recalcAll(); renderList(); syncUI(); renderSheetList(); render();
    toast(game.deserved?'Лидеры получат свои награды на карточку':'Только фактические получатели');
  }
  save();
};
$('oneAward').onchange=()=>{
  game.oneAward=$('oneAward').checked;if(game.oneAward)game.evenAwards=true;
  recalcAll();syncGameUI();renderSheetList();render();save();
};
$('evenAwards').onchange=()=>{
  game.evenAwards=$('evenAwards').checked;
  if(isMonthlyAwards()&&!game.evenAwards){game.oneAward=false;$('oneAward').checked=false;}
  if(cards.length){
    recalcAll();
    renderList(); syncUI(); renderSheetList(); render();
    toast(game.evenAwards?'Награды распределены по разным игрокам':'Награды раздаются строго по максимумам');
  }
  save();
};
$('btnRecalc').onclick=()=>{
  if(!cards.length){ toast('Сначала загрузите отчёт'); return; }
  let back=0;
  cards.forEach(c=>{
    if(c.src){ c.stats=Object.assign({},c.src); back++; }
    c.manual={}; c.awards=[];
  });
  const n=recalcAll();
  renderList(); syncUI(); syncGameUI(); renderSheetList(); render(); save();
  toast(back
    ? `Данные возвращены из отчёта, наград выдано: ${n}`
    : `Пересчитано, наград выдано: ${n}`);
};
['gShowScore','gShowRounds','gShowSum','gShowTable'].forEach(id=>{
  const key={gShowScore:'showScore',gShowRounds:'showRounds',gShowSum:'showSum',gShowTable:'showTable'}[id];
  $(id).onchange=()=>{ game[key]=$(id).checked; render(); save(); };
});
$('btnRound').onclick=()=>{ if(game.rounds.length>=8){toast('Больше восьми раундов не поместится');return;}
  const s={}; game.teams.forEach(k=>s[k]='0');
  game.rounds.push({mode:'',s}); renderRounds(); render(); save(); };

/* лист наград */
$('aTitle').addEventListener('input',()=>{ sheet.title=$('aTitle').value; render(); save(); });
$('aSub').addEventListener('input',()=>{ sheet.sub=$('aSub').value; render(); save(); });
$('btnCollect').onclick=()=>{ sheet.items=collectAwards(); renderSheetList(); render(); save();
  toast(sheet.items.length?`Собрано наград: ${sheet.items.length}`:'В карточках наград нет'); };
$('btnSheetAdd').onclick=()=>{ sheet.items.push({icon:'medal',name:'НАГРАДА',crit:'',val:'',player:'',team:'green'});
  renderSheetList(); render(); save(); };

/* ---------- загрузка таблицы ---------- */
$('btnXlsx').onclick=()=>$('inXlsx').click();
$('inXlsx').onchange=e=>{
  const f=e.target.files[0]; if(!f) return;
  const rd=new FileReader();
  rd.onload=async()=>{
    try{
      await GKRuntime.library('xlsx');
      const wb=XLSX.read(new Uint8Array(rd.result),{type:'array',cellDates:true});
      games=parseWorkbook(wb);
      if(!games.length){ toast('В таблице не нашлось игр с заполненными данными'); return; }
      const sel=$('gameSel'); sel.innerHTML='';
      games.forEach((g,i)=>{ const o=document.createElement('option'); o.value=i;
        o.textContent=`Игра ${g.num}${g.date?' · '+g.date:''} · ${g.players.length} игроков`; sel.appendChild(o); });
      loadGame(0);
      toast(`Загружено игр: ${games.length}`);
    }catch(err){ console.error(err); toast('Не удалось прочитать файл'); }
  };
  rd.readAsArrayBuffer(f);
  e.target.value='';
};
$('gameSel').onchange=()=>loadGame(+$('gameSel').value);

async function loadGame(i){
  const g=games[i];if(!g)return;const next=cardsFromGame(g).sort((a,b)=>a.place-b.place);
  try{GKCore.validateGame({players:next,date:g.date||nowDate(),kind:game.kind});}catch(e){toast(e.message);return;}
  if(!canReplace()||!await previewImport(next,g.date||nowDate()))return;
  const kept=await new Promise(res=>reviewEmptyRows(next,res));
  if(!kept.length){toast('После удаления пустых строк игроков не осталось');return;}
  const joins=await askTwins(kept);
  prepareImportMode();
  cards=kept;currentUid=nextImportUid;editingGid=null;period='live';slots={live:null,period:null};cur=0;
  game.rounds=[];clearRounds();joinTwins(joins);
  cards.forEach(c=>c.src={...c.stats});game.date=g.date||nowDate();game.scores={red:'0',green:'0',yellow:'0',blue:'0'};
  const present=TEAM_ORDER.filter(t=>cards.some(c=>c.team===t));game.teams=present.length>=2?present:['red','green'];migrateGame();
  const m=String(g.score||'').match(/(\d+)\s*[-:]\s*(\d+)/);if(m){game.scores[game.teams[0]]=m[1];game.scores[game.teams[1]]=m[2];}
  if(g.coef)game.coef={red:1,green:1,yellow:1,blue:1,...g.coef};bindProfiles();sheet.items=collectAwards();sheet.title='Награды и отличия';sheet.sub='Распределённые награды игры';
  renderList();syncUI();syncGameUI();render();save();goSec('game');
}

/* ============================================================
   ИМПОРТ PDF-ОТЧЁТА ЛАЗЕРТАГА
   ============================================================ */
/* Метки подробной страницы: русский отчёт и английский */
const PDF_LABELS = {
  'РЕЙТИНГ':'rating',                'RATING':'rating',
  'УБИЙСТВ':'kills',                 'KILLS':'kills',
  'ТОЧНОСТЬ':'acc',                  'ACCURACY':'acc',
  'ВЫСТРЕЛОВ':'shots',               'SHOT FIRED':'shots',
  'ВСЕГО ПОПАДАНИЙ':'hits',          'TOTAL HITS':'hits',
  'УРОН ЗА ВЫСТРЕЛ':'dps',           'DEMAGE PER SHOT':'dps', 'DAMAGE PER SHOT':'dps',
  'НАНЕСЕНО УРОНА':'dmg',            'DAMAGE DONE':'dmg',
  'ВСЕГО РАНЕНИЙ':'wounds',          'TOTAL WOUNDS':'wounds',
  'СМЕРТЕЙ':'deaths',                'GAME OVER':'deaths',
  'ПОЛУЧЕНО УРОНА':'taken',          'DAMAGE GET':'taken',
  'МЕДИК-КОМПЛЕКТЫ':'medkits',       'MEDICINE':'medkits',
  'ПОПОЛНЕНО БОЕЗАПАСОВ':'ammo',     'AMMO BOXES':'ammo',
  'НАРАБОТКА':'time',                'GAME TIME':'time'
};
/* Заголовки сводной таблицы: слово -> колонка */
const PDF_COLS = {
  'ID':'id',
  'ЦВЕТ':'color','COLOR':'color',
  'ОРУЖИЕ':'weapon','TYPE':'weapon',
  'ИГРОК':'name','PLAYER':'name',
  'РЕЙТИНГ':'rating','RATING':'rating',
  'ТОЧНОСТЬ':'acc','ACCURACY':'acc',
  'ВЫСТРЕЛЫ':'shots','SHOTS':'shots',
  'УБИЙСТВА':'kills','KILLS':'kills',
  'СМЕРТИ':'deaths','GAME':'deaths','GAME OVER':'deaths','OVER':null
};
const PDF_TEAM = {'КРАСНЫЙ':'red','КРАСНЫЕ':'red','RED':'red',
  'ЗЕЛЕНЫЙ':'green','ЗЕЛЁНЫЙ':'green','ЗЕЛЕНЫЕ':'green','GREEN':'green',
  'ЖЕЛТЫЙ':'yellow','ЖЁЛТЫЙ':'yellow','YELLOW':'yellow',
  'СИНИЙ':'blue','BLUE':'blue'};
const TEAM_RU = {red:'Красный',green:'Зеленый',yellow:'Желтый',blue:'Синий'};

const RE_DATE   = /(?:СТАТИСТИКА ОТ|STATISTICS FROM)\s+(\d{2}\.\d{2}\.\d{4})/;
const RE_DETAIL = /ПОДРОБНАЯ СТАТИСТИКА ИГРОКА|DETAILED PLAYER STATISTICS/;
const RE_STDATA = /СТАТИСТИЧЕСКИЕ ДАННЫЕ|STATISTICAL DATA/;

let pdfData = null;

function numOf(s){
  if(s===undefined||s===null) return null;
  const t=String(s).replace('%','').replace(/\s/g,'').replace(',','.');
  const n=parseFloat(t);
  return isNaN(n)?null:n;
}
function pdfLines(items){
  const sorted=[...items].sort((a,b)=> b.y-a.y || a.x-b.x);
  const lines=[];
  sorted.forEach(it=>{
    const L=lines.find(l=>Math.abs(l.y-it.y)<4);
    if(L){ L.items.push(it); L.y=(L.y+it.y)/2; }
    else lines.push({y:it.y, items:[it]});
  });
  lines.forEach(l=>l.items.sort((a,b)=>a.x-b.x));
  return lines;
}
const lineText = l => l.items.map(i=>i.s).join(' ');

async function parsePdf(buf){
  const pdf = await pdfjsLib.getDocument({data:buf}).promise;
  const pages=[];
  for(let p=1;p<=pdf.numPages;p++){
    const page=await pdf.getPage(p);
    const tc=await page.getTextContent();
    const items=tc.items.map(i=>({s:String(i.str).trim(), x:i.transform[4], y:i.transform[5]}))
      .filter(i=>i.s);
    pages.push(pdfLines(items));
  }

  const res={date:'', players:[], awards:[]};
  const details=[];   // подробные страницы в порядке следования

  pages.forEach(lines=>{
    const all=lines.map(lineText).join(' | ');

    if(!res.date){ const m=all.match(RE_DATE); if(m) res.date=m[1]; }

    /* --- сводная таблица (может идти на нескольких страницах) --- */
    const hdr=lines.find(l=>{
      const t=lineText(l).toUpperCase();
      return /\bID\b/.test(t) && /(ИГРОК|PLAYER)/.test(t) && /(РЕЙТИНГ|RATING)/.test(t);
    });
    if(hdr){
      const cols={};
      hdr.items.forEach(it=>{
        const t=it.s.toUpperCase();
        const key=PDF_COLS[t] !== undefined ? PDF_COLS[t] : PDF_COLS[t.split(' ')[0]];
        if(key && cols[key]===undefined) cols[key]=it.x;
      });
      const keys=Object.keys(cols);
      lines.filter(l=>l.y<hdr.y-6).sort((a,b)=>b.y-a.y).forEach(l=>{
        const row={};
        l.items.forEach(it=>{
          let best=null,bd=1e9;
          keys.forEach(k=>{ const d=Math.abs(it.x-cols[k]); if(d<bd){bd=d;best=k;} });
          if(bd<90) row[best]=(row[best]?row[best]+' ':'')+it.s;
        });
        const id=numOf(row.id);
        if(id===null || !row.name) return;
        res.players.push({
          name:String(row.name).trim(),
          id:String(Math.round(id)),
          team:PDF_TEAM[(row.color||'').toUpperCase().trim()]||'green',
          weapon:row.weapon||'',
          rating:numOf(row.rating), acc:numOf(row.acc), shots:numOf(row.shots),
          kills:numOf(row.kills), deaths:numOf(row.deaths)
        });
      });
    }

    /* --- подробная страница игрока --- */
    if(RE_DETAIL.test(all)){
      const stLine=lines.find(l=>RE_STDATA.test(lineText(l)));
      const dateLine=lines.find(l=>RE_DATE.test(lineText(l)));
      let nm=null;
      if(stLine && dateLine){
        const cand=lines.filter(l=>l.y<dateLine.y-10 && l.y>stLine.y+10)
          .map(l=>l.items.filter(i=>i.x<520)).flat()
          .filter(i=>i.s.length>1);
        if(cand.length) nm=cand.map(i=>i.s).join(' ').trim();
      }
      if(nm){
        const d={name:nm, hitsBy:{}, woundsBy:{}};
        /* границы колонок берём у заголовков — координаты зависят от версии отчёта */
        let xHits=1e9, xWounds=1e9;
        lines.forEach(l=>{
          const t=lineText(l).toUpperCase();
          if(!/(КОЛИЧЕСТВО ПОПАДАНИЙ|NUMBER OF HITS)/.test(t)) return;
          const starts=l.items.filter(i=>/^(КОЛИЧЕСТВО|NUMBER)(\s|$)/.test(i.s.toUpperCase()))
            .map(i=>i.x).sort((a,b)=>a-b);
          if(starts.length>=2){ xHits=starts[0]; xWounds=starts[1]; }
          else if(starts.length===1){ xHits=starts[0]; }
        });
        const xLeft=Math.min(xHits,300);
        lines.forEach(l=>{
          const left=l.items.filter(i=>i.x<xLeft-10);
          if(left.length>=2){
            const label=left.slice(0,-1).map(i=>i.s).join(' ').toUpperCase().trim();
            const key=PDF_LABELS[label];
            if(key){
              const raw=left[left.length-1].s;
              d[key] = key==='time' ? raw : numOf(raw);
            }
          }
          /* средняя колонка — попадания по игрокам, правая — ранения от них */
          [[xHits-10,xWounds-10,'hitsBy'],[xWounds-10,1e9,'woundsBy']].forEach(g=>{
            const part=l.items.filter(i=>i.x>=g[0] && i.x<g[1]);
            if(part.length<2) return;
            const who=part.slice(0,-1).map(i=>i.s).join(' ').trim();
            const v=numOf(part[part.length-1].s);
            if(v===null || !who || /^[A-ZА-ЯЁ ]*(OF|КОЛИЧЕСТВО|NUMBER)/.test(who.toUpperCase())) return;
            d[g[2]][who]=v;
          });
        });
        details.push(d);
      }
    }
  });

  /* Подробные страницы идут в том же порядке, что строки сводной таблицы,
     поэтому тёзок (двух Андреев) разводим по порядку, а не по имени */
  let ptr=0;
  details.forEach(d=>{
    let i=-1;
    for(let k=ptr;k<res.players.length;k++)
      if(res.players[k].name===d.name){ i=k; break; }
    if(i<0) i=res.players.findIndex(p=>p.name===d.name);
    if(i<0) return;
    Object.keys(d).forEach(k=>{ if(k!=='name') res.players[i][k]=d[k]; });
    ptr=i+1;
  });

  return res;
}

/* ИЗ КАПСА В НОРМАЛЬНЫЙ ВИД: «АРТЁМ 1» -> «Артём 1» */
function capWords(s){
  return String(s||'').toLowerCase().replace(/(^|[\s\-])([а-яёa-z])/g,(m,a,b)=>a+b.toUpperCase());
}
function capFirst(s){
  s=String(s||'').trim(); if(!s) return '';
  return s.charAt(0).toUpperCase()+s.slice(1).toLowerCase();
}

async function applyPdf(d){
  if(!d.players.length){ toast('В PDF не нашлось таблицы игроков'); return; }
  const ranked=[...d.players].sort((a,b)=>(b.rating||0)-(a.rating||0));
  const dec=(v,n)=>v===null||v===undefined?'0':Number(v).toFixed(n).replace('.',',');
  const int=v=>v===null||v===undefined?'0':String(Math.round(v));

  const next = ranked.map((p,i)=>blankCard({
    hitsBy:p.hitsBy||{}, woundsBy:p.woundsBy||{}, dps:p.dps||0, weapon:p.weapon||'',
    name:capWords(p.name), place:i+1, id:p.id||'', date:d.date||nowDate(), team:p.team||'green',
    stats:{ rating:dec(p.rating,1), acc:dec(p.acc,2), shots:int(p.shots), kills:int(p.kills),
            deaths:int(p.deaths), kd:'0', dmg:int(p.dmg), taken:int(p.taken) },
    awards:[]
  }));
  /* комплекты с нулями по всем показателям: спрашиваем, живые ли это игроки */
  const kept=await new Promise(res=>reviewEmptyRows(next,res));
  if(!kept.length){ toast('После удаления пустых строк игроков не осталось'); return; }
  const joins=await askTwins(kept);
  prepareImportMode();
  cards=kept;
  editingGid=null; currentUid=nextImportUid; slots={live:null,period:null}; game.rounds=[];clearRounds(); game.scores={red:'0',green:'0',yellow:'0',blue:'0'};
  joinTwins(joins);
  cards.forEach(c=>c.src=Object.assign({},c.stats));
  if(period!=='live'){ slots.period=snapState(); period='live'; }
  cur=0;
  /* рейтинг из отчёта считается по своей формуле лазертага —
     пересчитываем по формуле клуба и сами раздаём медали */
  const given=recalcAll();
  const noDmg=d.players.filter(p=>p.dmg===undefined||p.dmg===null).map(p=>p.name);
  game.date=d.date||nowDate();
  const present=TEAM_ORDER.filter(t=>cards.some(c=>c.team===t));
  game.teams = present.length>=2 ? present : ['red','green'];
  migrateGame();
  bindProfiles();sheet.title='Награды и отличия';sheet.sub='Распределённые награды игры';
  sheet.items=collectAwards();
  pdfData=d;

  renderList(); syncUI(); syncGameUI(); renderSheetList(); render(); save();goSec('game');
  if(game.kind!=='private') photoApply(n=>{ if(n){ renderList(); render(); toast(`Подставлено фото: ${n}`); } });
  toast(noDmg.length
    ? `Игроков ${cards.length}, наград ${given}. Нет данных по урону: ${noDmg.join(', ')} — впишите вручную`
    : `Из PDF: игроков ${cards.length}, рейтинг пересчитан, наград ${given}`);
}

/* ============================================================
   JSON НОВОГО ПРИЛОЖЕНИЯ (формат ltclub-game)
   В файле уже посчитан итог игры и разбивка по раундам. Берём итог;
   раунды кладём в блок раундов заготовкой — приложение делит игру по
   паузам, поэтому список ведущий правит руками, как и счёт.
   ============================================================ */
const LT_FORMAT='ltclub-game', LT_VERSION=2;
/* Дата игры. Если «Статистика» не знала часов (startKnown: false — так бывает
   на телефонах других ведущих), времени начала в файле нет. Тогда дата — из
   названия «Игра от …», а не из времени выгрузки: выгрузить могли и на
   следующий день, и одна игра получила бы две разные даты. */
function ltDate(j){
  const fmt=d=>[String(d.getDate()).padStart(2,'0'),String(d.getMonth()+1).padStart(2,'0'),d.getFullYear()].join('.');
  const start=GKCore.num(j.start);if(start&&!isNaN(new Date(start).getTime()))return fmt(new Date(start));
  const m=String(j.title||'').match(/(\d{2}\.\d{2}\.\d{4})/);if(m)return m[1];
  const created=GKCore.num(j.created);if(created&&!isNaN(new Date(created).getTime()))return fmt(new Date(created));
  return nowDate();
}
/* Имена вводятся в приложении заново каждую игру. Если их не ввели,
   подставляем номер комплекта — иначе карточка будет без подписи. */
/* Урон, полученный перехватившим точку от 1,5 с до сигнала точки до 1 с после,
   рейтинг не снижает (галочка pointFree): чтобы взять точку, надо стоять у неё
   и стрелять в неё, а не в соперников. Время — по сигналу точки (событие
   pointCapture), выстрел, которым её взяли, — за 0,65 с до него.
   ptTaken — такой урон, ptTakenFr — его часть от своих, ptFgTaken / ptFgTakenFr —
   та его часть, что пришлась на игрока с флагом (чтобы не простить её дважды).
   ptDealt — урон соперника по перехватывающему в его окне: точку взяли, значит,
   защитник не удержал её (подход к точке без перехвата в журнале не виден).
   Награда «Почти защитник» и вдвое больший вес в рейтинге; ptFgDealt —
   часть, где перехватывающий был ещё и с флагом. */
const PT_BEFORE_MS=1500, PT_AFTER_MS=1000;
const PT_TAKEN=['ptTaken','ptTakenFr','ptFgTaken','ptFgTakenFr','ptDealt','ptFgDealt'];
/* Показатели одной строки отчёта. Нулевые необязательные поля не пишем:
   документ игры уходит на сервер, и пустые нули в нём место занимают зря. */
/* Участие у точки. Внутри приложения ptsNear — сколько раз игрок был у точки при
   смене владельца, считая и свои перехваты (так писала читалка 0.15.0); поддержка —
   ptsNear − pts. С 0.15.1 читалка пишет в pointFights только тех, кто был рядом,
   но не перехватил («игрок в одном из двух, никогда в обоих»), — такие файлы
   приводим к прежнему смыслу, складывая участие с перехватами. */
function ltNearSplit(j){
  const m=String(j&&j.generator||'').match(/(\d+)\.(\d+)(?:\.(\d+))?/);
  if(!m)return false;
  const v=[+m[1],+m[2],+(m[3]||0)];
  return v[0]>0||v[1]>15||(v[1]===15&&v[2]>=1);
}
function ltStats(p,fr,nearSplit){
  const int=v=>String(Math.round(GKCore.num(v)));
  const s={ rating:String(GKCore.num(p.rating)).replace('.',','), acc:String(GKCore.num(p.accuracy)).replace('.',','),
    shots:int(p.shots), kills:int(p.kills), deaths:int(p.deaths), kd:'0',
    dmg:int(p.damageDealt), taken:int(p.damageTaken) };
  const near=GKCore.num(p.pointFights)+(nearSplit?GKCore.num(p.pointCaptures):0);
  const extra={flags:p.flagCaptures,flagsIn:p.flagDeliveries,pts:p.pointCaptures,ptsNear:near,streak:p.bestStreak,
    fDmg:p.friendlyDamage,fKills:p.friendlyKills,aDeaths:p.adminDeaths,
    bDeaths:GKCore.num(p.deathsByAdmin)||(fr&&fr.bDeaths),bTaken:fr&&fr.bTaken,
    fDeaths:fr&&fr.fDeaths,fTaken:fr&&fr.fTaken,fgTaken:fr&&fr.fgTaken,fgTakenFr:fr&&fr.fgTakenFr,
    fgDealt:fr&&fr.fgDealt,fgKills:fr&&fr.fgKills,
    ...Object.fromEntries(PT_TAKEN.map(k=>[k,fr&&fr[k]]))};
  Object.entries(extra).forEach(([k,v])=>{ if(GKCore.num(v)>0) s[k]=int(v); });
  return s;
}
/* Из событий: смерти и урон от своих (в итоге файла их нет — там только
   «по своим») и точный урон по каждому сопернику без огня по своим.
   Ключ — «номер раунда|комплект» и «all|комплект» для всей игры.
   У перехвата точки нет by / to (кто взял — capturedBy), строка ниже его пропускает. */
function ltEvents(j){
  const list=Array.isArray(j.events)?j.events:[],keys=j.players||[];
  if(!list.length||!keys.length) return null;
  const out=new Map();
  const slot=(r,i)=>{const k=r+'|'+keys[i];let x=out.get(k);
    if(!x)out.set(k,x={fTaken:0,fDeaths:0,bDeaths:0,bTaken:0,fgTaken:0,fgTakenFr:0,fgDealt:0,fgKills:0,ptTaken:0,ptTakenFr:0,ptFgTaken:0,ptFgTakenFr:0,ptDealt:0,ptFgDealt:0,hitsTo:{},hitsFrom:{},dmgTo:{},dmgFrom:{}});return x;};
  /* окна перехвата по игрокам: окно начинается раньше события, поэтому собираем заранее */
  const shield=new Map();
  list.forEach(e=>{ if(e.type!=='pointCapture')return; const t=GKCore.num(e.t);
    (Array.isArray(e.capturedBy)?e.capturedBy:[]).forEach(i=>{ if(!shield.has(i))shield.set(i,[]); shield.get(i).push([t-PT_BEFORE_MS,t+PT_AFTER_MS]); }); });
  const shielded=(i,t)=>(shield.get(i)||[]).some(([a,b])=>t>=a&&t<=b);
  const add=(m,k,v)=>{m[k]=(m[k]||0)+v;};
  /* флаг у игрока: с взятия до донесения, смерти, лечения или возвращения в игру */
  const carry=new Set(),drop=new Set(['flagDeliver','kill','adminKill','heal','respawn']);
  list.forEach(e=>{
    const a=e.by,b=e.to;if(!(b>=0&&b<keys.length))return;
    const carried=carry.has(b),withFlag=e.type==='hit'&&carried,atPoint=e.type==='hit'&&shielded(b,GKCore.num(e.t));
    if(e.type==='flagCapture')carry.add(b);else if(drop.has(e.type))carry.delete(b);
    [e.round??-1,'all'].forEach(r=>{
      if(e.type==='hit'){
        const d=GKCore.num(e.eff??e.damage);
        if(withFlag){ slot(r,b).fgTaken+=d; if(e.friendly)slot(r,b).fgTakenFr+=d; }
        if(atPoint){ const y=slot(r,b); y.ptTaken+=d; if(e.friendly)y.ptTakenFr+=d;
          if(withFlag){ y.ptFgTaken+=d; if(e.friendly)y.ptFgTakenFr+=d; } }
        if(e.friendly){ slot(r,b).fTaken+=d; return; }
        if(!(a>=0&&a<keys.length))return;
        if(withFlag) slot(r,a).fgDealt+=d;            // попал по чужому флагоносцу
        if(atPoint){ slot(r,a).ptDealt+=d; if(withFlag)slot(r,a).ptFgDealt+=d; }   // по перехватывающему точку
        const x=slot(r,a),y=slot(r,b);
        add(x.hitsTo,keys[b],1);add(x.dmgTo,keys[b],d);add(y.hitsFrom,keys[a],1);add(y.dmgFrom,keys[a],d);
      }else if(e.type==='kill'&&e.reason==='admin'){
        /* читалка 0.16: пульт, граната или босс во время боя — смерть без убийцы,
           остаток здоровья — полученный урон (он уже в damageTaken итога) */
        const y=slot(r,b); y.bDeaths++; y.bTaken+=GKCore.num(e.damage);
      }else if(e.type==='kill'&&e.friendly) slot(r,b).fDeaths++;
      else if(e.type==='kill'&&carried&&a>=0&&a<keys.length) slot(r,a).fgKills++;   // убил флагоносца
    });
  });
  return out;
}
function ltName(p,names){
  const n=String(p.name||names[p.key]||names['id:'+p.id]||'').trim();
  return n||('ID '+(p.id??'?'));
}
/* Почему файл не читается — чтобы ведущий понял, что делать, а не гадал.
   Чаще всего файл из Telegram не докачан или выбран не тот (PDF-отчёт). */
function jsonProblem(text,e){
  const t=text.trim(),kb=Math.max(1,Math.round(text.length/1024));
  if(!t)return 'Файл пустой — скорее всего, он не докачался. Откройте его в Telegram до конца и выберите снова';
  if(t.startsWith('%PDF'))return 'Это PDF-отчёт, а не JSON. Для него — кнопка «Загрузить PDF-отчёт» в разделе «Игра»';
  if(t.startsWith('PK'))return 'Это таблица или архив, а не JSON. Для таблицы — кнопка «Загрузить .xlsx»';
  if(!t.endsWith('}'))return 'Файл обрывается на '+kb+' КБ — похоже, он скачан не до конца. Скачайте его заново и выберите снова';
  return 'Файл не читается как JSON ('+kb+' КБ): '+String(e&&e.message||'').slice(0,120);
}
function parseLtclub(text){
  let j;text=String(text||'').replace(/^\uFEFF/,'');
  try{ j=JSON.parse(text); }catch(e){ throw Error(jsonProblem(text,e)); }
  if(j.format!==LT_FORMAT) throw Error('Ожидался формат '+LT_FORMAT+', а в файле «'+(j.format||'ничего')+'»');
  if(GKCore.num(j.version)>LT_VERSION) throw Error('Версия формата '+j.version+' новее, чем понимает приложение');
  const rows=Array.isArray(j.total)?j.total:(j.total&&j.total.players)||[];
  if(!rows.length) throw Error('В файле нет итога игры');
  const colorOfTeam=new Map((j.teams||[]).map(t=>[t.id,t.color]));
  const names={}; rows.forEach(p=>{ names[p.key]=ltName(p,j.names||{}); });
  const twins=kitTwins(rows,names);
  const teamOf=p=>{ const c=p.color||colorOfTeam.get(p.team); return TEAM_ORDER.includes(c)?c:'green'; };
  /* в разменах у них ключ комплекта (MAC), у нас имя игрока */
  const byName=map=>{const out={};Object.entries(map||{}).forEach(([k,v])=>{const n=names[k]||k;out[n]=(out[n]||0)+GKCore.num(v);});return out;};
  const ev=ltEvents(j),nearSplit=ltNearSplit(j);
  /* с событиями личные счёты — только по соперникам и с точным уроном каждого
     попадания; без событий — попадания из итога, урон по паспорту автомата */
  const foesOf=(x,p)=>!ev?{hitsBy:byName(p.hitsTo),woundsBy:byName(p.hitsFrom)}
    :{hitsBy:byName(x&&x.hitsTo),woundsBy:byName(x&&x.hitsFrom),dmgTo:byName(x&&x.dmgTo),dmgFrom:byName(x&&x.dmgFrom)};
  const players=rows.map(p=>blankCard({
    name:names[p.key], id:p.id??'', team:teamOf(p), weapon:p.weapon||'',
    dps:GKCore.num(p.damagePerHit), date:ltDate(j),
    ...foesOf(ev&&ev.get('all|'+p.key),p),
    stats:ltStats(p,ev&&ev.get('all|'+p.key),nearSplit),
    awards:[]
  }));
  players.sort((a,b)=>GKCore.num(b.stats.rating)-GKCore.num(a.stats.rating)).forEach((c,i)=>c.place=i+1);
  /* Пристрелку забираем вместе со всеми: иногда играют без неё, иногда с ней,
     иногда после неё сбрасывают статистику. Включать её в итог или нет —
     решает ведущий во вкладке раундов. */
  const rounds=(j.rounds||[]).map((r,i)=>({
    num:r.number??i,
    title:String(r.title||('Раунд '+(r.number??i+1))),
    warmup:!!r.warmup, ffa:!!r.ffa, minutes:Math.round(GKCore.num(r.durationMin)),
    /* первая кровь — первое убийство раунда; время от начала не берём:
       после слияния раундов оно уже ни к чему не привязано */
    first:r.firstBlood?{by:names[r.firstBlood.by]||'',to:names[r.firstBlood.to]||''}:null,
    players:(r.players||[]).map(p=>{
      const x=ev&&ev.get((r.number??i)+'|'+p.key);
      const st=ltStats(p,x,nearSplit); delete st.kd;
      return {name:names[p.key]||ltName(p,j.names||{}),team:teamOf(p),stats:st,...foesOf(x,p)};
    })
  }));
  /* Комплект не считывали: о человеке известно только то, что видели чужие
     автоматы — ни своих выстрелов, ни полученного урона. Такую строку по
     умолчанию в игру не берём. */
  const unread=new Set(rows.filter(p=>p.read===false).map(p=>names[p.key]));
  players.forEach(c=>{ if(unread.has(c.name)) c.unreadKit=true; });
  /* события нужны для разбора игры; в файле «только результаты» их нет */
  return { uid:String(j.gameId||''), date:ltDate(j), durationMin:GKCore.num(j.durationMin),
           players, rounds, twins, warmups:rounds.filter(r=>r.warmup).length,
           kitNames:{...names}, pack:GKAnalysis.pack(j) };
}
/* Имя — ключ игрока во всём приложении: по нему связаны раунды, личные счёты
   и размены. Два автомата под одним именем или одним ID — обычно один человек
   с двумя пушками, но в файле это две строки, и под общим именем они затирали
   друг друга: раунды брали цифры одного автомата на обе карточки. Поэтому
   каждый автомат сначала получает своё имя (второму дописываем ID или номер),
   а группы похожих автоматов возвращаем — что с ними делать, решает ведущий. */
function kitTwins(rows,names){
  const low=s=>String(s).trim().toLowerCase(),hasId=p=>p.id!==undefined&&p.id!==null&&p.id!=='';
  const root=rows.map((_,i)=>i),find=i=>root[i]===i?i:(root[i]=find(root[i]));
  const first=new Map();
  rows.forEach((p,i)=>[ 'n:'+low(names[p.key]), hasId(p)?'id:'+p.id:'' ].filter(Boolean).forEach(k=>{
    if(first.has(k))root[find(i)]=find(first.get(k)); else first.set(k,i);
  }));
  /* второму под тем же именем дописываем ID, если он другой, иначе номер */
  const taken=new Map();
  rows.forEach(p=>{
    const base=names[p.key];let n=base,k=2;
    if(taken.has(low(n)))n=base+(hasId(p)&&String(taken.get(low(base)))!==String(p.id)?' (ID '+p.id+')':' ('+k++ +')');
    while(taken.has(low(n)))n=base+' ('+k++ +')';
    taken.set(low(n),hasId(p)?p.id:''); names[p.key]=n;
  });
  const groups=new Map();
  rows.forEach((p,i)=>{ const g=find(i); if(!groups.has(g))groups.set(g,[]); groups.get(g).push(names[p.key]); });
  return [...groups.values()].filter(g=>g.length>1);
}
/* PDF и таблица приходят уже готовыми строками, без автоматов и раундов:
   те же правила применяем к карточкам. Размены из PDF под общим именем
   уже слиты в отчёте, развести их нечем — остаются у первого. */
function askTwins(list){
  const rows=list.map((c,i)=>({key:i,id:String(c.id??'').trim()}));
  const names=Object.fromEntries(list.map((c,i)=>[i,c.name]));
  const groups=kitTwins(rows,names);
  list.forEach((c,i)=>{ c.name=names[i]; });
  return groups.length?new Promise(res=>reviewTwinKits(groups,list,res)):Promise.resolve([]);
}
/* решения ведущего применяем, когда строки уже стали карточками игры */
function joinTwins(joins){
  joins.forEach(({names,mode})=>mergeRows(names.map(n=>cards.find(c=>c.name===n)).filter(Boolean),mode));
}
/* Строки несчитанных комплектов: убрать совсем или оставить вне общих
   результатов. Если убираем, стираем их и из чужих личных счётов —
   иначе на карточках останется «главная угроза», которой нет в игре. */
function dropUnread(list){
  const gone=new Set(list.filter(c=>c.unreadKit).map(c=>c.name));
  const kept=list.filter(c=>!c.unreadKit);
  kept.forEach(c=>FOE_MAPS.forEach(f=>{
    if(!c[f])return;
    c[f]=Object.fromEntries(Object.entries(c[f]||{}).filter(([n])=>!gone.has(n)));
  }));
  return kept;
}
/* ---------- статистика по раундам ----------
   В документе игры живут только итоги раунда — их читает страница игроков.
   Личные счёты раунда (кто в кого попадал) весят больше всего остального,
   поэтому лежат отдельно и грузятся лишь когда их открывают. */
let roundFoes=[],roundFoesTried=new Set();
function renderRoundReport(){
  const box=$('roundReport');if(!box)return;
  if(!(game.roundStats||[]).length){
    box.innerHTML='<p class="hint">Статистика по раундам появится после загрузки JSON новой статистики.</p>';
    return;
  }
  box.innerHTML='<p class="hint">Итоги игры — это сумма раундов с галочкой «в итогах». Снимите её у '+
    'лишнего раунда, слейте соседние — карточки, награды и места пересчитаются сами. '+
    '«Пристрелка» убирает раунд из итогов и из строк счёта, снятая отметка возвращает его. '+
    'В раунде «каждый сам за себя» огонь по своим не считается. '+
    'Игрокам этот отчёт виден на странице игры, но без управления.</p>'+
    GKCore.roundReportHtml(game,roundFoes,true,analysis);
  box.querySelectorAll('input.rr-name').forEach(el=>{
    el.oninput=()=>{ renameRoundAt(+el.dataset.r,el.value); render(); save(); };
  });
  box.querySelectorAll('.rr-on').forEach(el=>{
    el.onchange=()=>toggleRound(+el.dataset.r,el.checked);
  });
  box.querySelectorAll('.rr-warm').forEach(el=>{
    el.onchange=()=>markWarmup(+el.dataset.r,el.checked);
  });
  box.querySelectorAll('.rr-ffa').forEach(el=>{
    el.onchange=()=>markFfa(+el.dataset.r,el.checked);
  });
  box.querySelectorAll('.rr-merge').forEach(el=>{
    el.onclick=()=>mergeRound(+el.dataset.r);
  });
  /* Личные счёты раунда хранятся отдельно. На другом устройстве их ещё нет —
     забираем с сервера и показываем, когда придут. */
  if(!roundFoes.some(r=>Object.keys(r||{}).length)&&fbDb&&editingGid){
    const g=archive.games.find(x=>(x.uid||x.gid)===editingGid);
    if(g&&!roundFoesTried.has(editingGid)){
      roundFoesTried.add(editingGid);
      pullRoundFoes(g).then(rows=>{
        if(!rows.length||view!=='rounds')return;
        roundFoes=rows; renderRoundReport();
      });
    }
  }
}
function clearRounds(){ game.roundStats=[]; game.kitNames={}; roundFoes=[]; analysis=null; if($('roundReport'))$('roundReport').innerHTML=''; }

/* ---------- разбор игры по событиям ----------
   Разбор — производное: события файла + раунды + ники. Поэтому его не
   храним в игре и не кладём в отмену, а пересчитываем после каждой правки
   раундов и ников. События лежат сжатыми у ведущего по uid игры, а если
   их там нет (игру загружали на другом устройстве) — берём с сервера. */
let analysis=null,anJob=0;
const packCache=new Map();
async function loadPack(uid){
  if(packCache.has(uid))return packCache.get(uid);
  let s=await BIG.get('gk_ev_'+uid);
  if(!s&&fbDb){
    try{const g=archive.games.find(x=>x.uid===uid);
      const d=await fbDb.collection('rounds').doc((g&&g.docId||docId(uid))+'__ev').get();
      if(d.exists){s=d.data().ev;await BIG.set('gk_ev_'+uid,s);}}catch(e){}
  }
  const pk=s?await GKAnalysis.unzip(s).catch(()=>null):null;
  if(pk)packCache.set(uid,pk);
  return pk;
}
/* события нового файла кладём под uid игры; повторная загрузка заменяет их */
async function keepPack(uid,pk){
  packCache.delete(uid);
  if(!pk){ await BIG.set('gk_ev_'+uid,null); return; }
  await BIG.set('gk_ev_'+uid,await GKAnalysis.zip(pk)); packCache.set(uid,pk);
  const g=archive.games.find(x=>x.uid===uid); if(g)g.evSent=false;
}
async function refreshAnalysis(){
  const job=++anJob,uid=currentUid;
  if(!uid||!(game.roundStats||[]).some(r=>r.nums)){analysis=null;return;}
  const pk=await loadPack(uid);if(job!==anJob)return;
  /* событий нет нигде — оставляем разбор, посчитанный раньше */
  if(!pk){analysis=await BIG.get('gk_an_'+uid)||null;}
  else{
    analysis=GKAnalysis.analyze(pk,game.roundStats,game.kitNames,cards.map(c=>c.name));
    await BIG.set('gk_an_'+uid,analysis);
  }
  if(job===anJob&&view==='rounds')renderRoundReport();
}
/* Разбор считается новыми правилами — у игр архива он мог устареть. После
   входа ведущего пересчитываем все игры с событиями (событий нет на этом
   устройстве — берём с сервера) и те, у кого разбор изменился, отправляем
   заново. Время правки игры не трогаем: сама игра не менялась. */
async function refreshArchiveAnalysis(){
  let changed=0;
  for(const g of archive.games){
    if(g._deleted||!(g.roundStats||[]).some(r=>r.nums))continue;
    const pk=await loadPack(g.uid);if(!pk)continue;
    const an=GKAnalysis.analyze(pk,g.roundStats,g.kitNames||{},(g.players||[]).map(p=>p.name));
    const old=await BIG.get('gk_an_'+g.uid);
    if(JSON.stringify(old)===JSON.stringify(an))continue;
    await BIG.set('gk_an_'+g.uid,an);
    if(g.sync==='synced'){g.sync='pending';changed++;}
  }
  if(changed){arcSave();arcRender();queueSync();}
}
function setRounds(list){
  const alive=new Set(cards.map(c=>c.name));
  const out=new Set(cards.filter(c=>c.exclude).map(c=>c.name));
  game.roundStats=[]; roundFoes=[];
  (list||[]).forEach(r=>{
    const rows=(r.players||[]).filter(p=>alive.has(p.name));
    if(!rows.length)return;
    game.roundStats.push({
      title:r.title, warmup:!!r.warmup, ffa:!!r.ffa, minutes:r.minutes||0,
      /* номера раундов файла: по ним разбор берёт события, после слияния их несколько */
      ...(r.num!==undefined?{nums:[r.num]}:{}),
      off:!!r.warmup,                       // пристрелка по умолчанию мимо итогов
      first:r.first||null,
      players:rows.map(p=>out.has(p.name)?{name:p.name,team:p.team,out:true,stats:p.stats}
                                         :{name:p.name,team:p.team,stats:p.stats})
    });
    const foes={};
    rows.forEach(p=>{
      const hits=p.hitsBy||{},wounds=p.woundsBy||{};
      if(Object.keys(hits).length||Object.keys(wounds).length){
        foes[p.name]={hitsBy:hits,woundsBy:wounds};
        if(p.dmgTo){ foes[p.name].dmgTo=p.dmgTo; foes[p.name].dmgFrom=p.dmgFrom||{}; }
      }
    });
    roundFoes.push(foes);
  });
  applyRounds();
}

/* ---------- итог игры как сумма выбранных раундов ----------
   Раунды — источник правды: сумма включённых даёт цифры карточек. Поэтому
   пристрелку можно включить, лишний раунд выключить, а два соседних слить —
   итоги, награды и места пересчитаются сами. Игрока, которого нет ни в одном
   раунде, не трогаем: его цифры пришли из итога файла и раундами не описаны. */
const SUM_STATS=['shots','kills','deaths','dmg','taken','flags','flagsIn','pts','ptsNear','aDeaths','bDeaths'];
/* личные счёты: попадания и точный урон (из событий) по соперникам и от них */
const FOE_MAPS=['hitsBy','woundsBy','dmgTo','dmgFrom'];
function sumRows(list){
  const s={},add=(k,v)=>{ if(v)s[k]=(s[k]||0)+v; };
  let hits=0;
  list.forEach(({r,p})=>{
    SUM_STATS.forEach(k=>add(k,nz(p.stats[k])));
    hits+=nz(p.stats.acc)/100*nz(p.stats.shots);
    /* «каждый сам за себя» — там своих нет, огонь по ним в зачёт не идёт */
    if(!r.ffa){ ['fDmg','fKills','fDeaths','fTaken','fgTakenFr','ptTakenFr','ptFgTakenFr'].forEach(k=>add(k,nz(p.stats[k]))); }
    ['fgTaken','fgDealt','fgKills','ptTaken','ptFgTaken','ptDealt','ptFgDealt'].forEach(k=>add(k,nz(p.stats[k])));
    s.streak=Math.max(s.streak||0,nz(p.stats.streak));
  });
  const stats={};
  SUM_STATS.concat(['bTaken','fDmg','fKills','fDeaths','fTaken','fgTaken','fgTakenFr','fgDealt','fgKills',...PT_TAKEN,'streak']).forEach(k=>{ if(s[k]>0)stats[k]=String(Math.round(s[k])); });
  stats.shots=String(Math.round(s.shots||0));
  stats.kills=String(Math.round(s.kills||0));
  stats.deaths=String(Math.round(s.deaths||0));
  stats.dmg=String(Math.round(s.dmg||0));
  stats.taken=String(Math.round(s.taken||0));
  stats.acc=(s.shots?hits/s.shots*100:0).toFixed(2).replace('.',',');
  return stats;
}
function applyRounds(){
  const rounds=game.roundStats||[];
  if(!rounds.length)return;
  refreshFeats();
  cards.forEach(c=>{
    const mine=[],where=[];
    rounds.forEach((r,i)=>{
      const p=r.players.find(x=>x.name===c.name);
      if(!p)return;
      where.push(i);
      if(!r.off)mine.push({r,p,i});
    });
    if(!where.length)return;                 // в раундах его нет — цифры из файла оставляем как есть
    const keep=['rating','kd'];
    const was={}; keep.forEach(k=>was[k]=c.stats[k]);
    c.stats=Object.assign(sumRows(mine),was);
    delete c.ffBase; applyFriendly(c);       // сумма раундов — цифры файла, галочки огня по своим поверх
    const hero=mine.filter(({r,p})=>!p.out&&lastHeroOf(r.players.filter(x=>!x.out))===c.name).length;
    if(hero)c.stats.lastHero=String(hero);
    const acc=Object.fromEntries(FOE_MAPS.map(f=>[f,{}]));let exact=true,any=false;
    mine.forEach(({i})=>{
      const f=(roundFoes[i]||{})[c.name]; if(!f)return;
      any=true; if(!f.dmgTo) exact=false;
      FOE_MAPS.forEach(k=>Object.entries(f[k]||{}).forEach(([n,v])=>acc[k][n]=(acc[k][n]||0)+nz(v)));
    });
    /* размены по раундам есть у игры — пустой итог тоже итог (все его раунды выключены) */
    if(roundFoes.some(r=>r&&Object.keys(r).length)||Object.keys(acc.hitsBy).length||Object.keys(acc.woundsBy).length){
      c.hitsBy=acc.hitsBy; c.woundsBy=acc.woundsBy;
      /* точный урон — только если он есть во всех раундах, иначе считаем по-старому */
      if(any&&exact){ c.dmgTo=acc.dmgTo; c.dmgFrom=acc.dmgFrom; } else { delete c.dmgTo; delete c.dmgFrom; }
    }
  });
  game.hasFlags=cards.some(c=>nz(c.stats.flags)>0||nz(c.stats.flagsIn)>0);
}
function refreshFeats(){
  (game.roundStats||[]).forEach(r=>{ r.feats=roundFeats(r,r.players.filter(p=>!p.out)); });
}
/* Одна строка игрока в раунде из нескольких: два слитых раунда или два
   комплекта одного человека. Рейтинг не складывается — считаем заново по
   клубной формуле. При игре сразу двумя комплектами смерть и урон пишутся
   обоим, поэтому в режиме max берём наибольшее, как и на карточке. */
function joinRows(rows,mode){
  const head=rows[0].p,stats=sumRows(rows);
  if(mode==='max')['deaths','taken'].forEach(k=>{
    stats[k]=String(Math.round(Math.max(...rows.map(x=>nz(x.p.stats[k])))));
  });
  stats.rating=calcRating(GKCore.ratingStats(stats,liveFF(),false,false),nz((game.coef||{})[head.team])||1).toFixed(1).replace('.',',');
  const row={name:head.name,team:head.team,stats};
  if(rows.some(x=>x.p.out))row.out=true;
  return row;
}
/* Раунды, личные счёты и первая кровь знают игроков по имени, поэтому смена
   ника или объединение строк на карточках должны доезжать и сюда — иначе
   раунды живут со старыми именами, а итоги, собранные из раундов, теряют
   игрока. Если под новым именем в раунде уже есть строка, это тот же
   человек: строки сливаются. Размены на карточках переименовываем тоже. */
function renamePlayer(from,to,mode){
  if(!from||!to)return;
  const move=obj=>{
    if(!obj||from===to||!(from in obj))return;
    obj[to]=nz(obj[to])+nz(obj[from]); delete obj[from];
  };
  (game.roundStats||[]).forEach((r,i)=>{
    const mine=r.players.filter(p=>p.name===from||p.name===to);
    if(mine.length>1){
      /* строка с новым именем — главная: от неё берём команду */
      const row=joinRows(mine.slice().sort((a,b)=>(b.name===to)-(a.name===to)).map(p=>({r,p})),mode);
      row.name=to;
      r.players=r.players.flatMap(p=>p===mine[0]?[row]:mine.includes(p)?[]:[p]);
    }else if(mine.length)mine[0].name=to;
    if(r.first){ if(r.first.by===from)r.first.by=to; if(r.first.to===from)r.first.to=to; }
    const foes=roundFoes[i]; if(!foes)return;
    if(from!==to&&foes[from]){
      const t=foes[to]||(foes[to]={hitsBy:{},woundsBy:{}});
      FOE_MAPS.forEach(k=>{ if(!foes[from][k])return; t[k]=t[k]||{}; Object.entries(foes[from][k]).forEach(([n,v])=>t[k][n]=nz(t[k][n])+nz(v)); });
      delete foes[from];
    }
    Object.values(foes).forEach(f=>FOE_MAPS.forEach(k=>move(f[k])));
    if(foes[to]) FOE_MAPS.forEach(k=>{ if(foes[to][k]) delete foes[to][k][to]; });
  });
  cards.forEach(c=>{
    FOE_MAPS.forEach(k=>move(c[k]));
    if(c.name===to) FOE_MAPS.forEach(k=>{ if(c[k]) delete c[k][to]; });
  });
  /* комплекты, записанные на старое имя, теперь его — события находят игрока по новому нику */
  Object.keys(game.kitNames||{}).forEach(k=>{ if(game.kitNames[k]===from)game.kitNames[k]=to; });
  refreshAnalysis();
}
/* Ник на карточке поменяли — переносим его в раунды и счёты. Совпадение
   с другим игроком этой игры — не переименование, а объединение: для него
   есть отдельная кнопка, где видно, что складывается. */
function syncName(c,old){
  if(!old||c.name===old)return true;
  if(cards.some(x=>x!==c&&x.name===c.name)){
    toast(`«${c.name}» уже есть в этой игре — если это один игрок, объедините строки`);
    c.name=old; if(cards[cur]===c)$('fName').value=old;
    return false;
  }
  renamePlayer(old,c.name); refreshFeats();
  if(view==='rounds')renderRoundReport();
  return true;
}
/* пересчёт после правки раундов: цифры, награды, места и все экраны */
function roundsChanged(){
  applyRounds(); recalcAll(); bindProfiles(); sheet.items=collectAwards();
  renderList(); if(cur>=0)syncUI(); renderSheetList(); render(); save();
  renderRoundReport(); refreshAnalysis();
}
function toggleRound(i,on){
  const r=(game.roundStats||[])[i]; if(!r)return;
  r.off=!on; roundsChanged();
  toast(on?`«${r.title}» учитывается в итогах`:`«${r.title}» не идёт в итоги игры`);
}
/* Пристрелку автоматы отмечают не всегда, а иногда отмечают зря. Отметка
   решает две вещи: раунд не идёт в итоги и не занимает строку счёта на листе
   итогов. Снятая отметка возвращает и то и другое. Строки счёта ведём, только
   пока они идут параллельно боевым раундам, — разошлись, не трогаем. */
function markWarmup(i,on){
  const list=game.roundStats||[],r=list[i]; if(!r||!!r.warmup===on)return;
  const si=scoreRowIndex(i),paired=list.filter(x=>!x.warmup).length===game.rounds.length;
  r.warmup=on; r.off=on;
  if(on&&si>=0)game.rounds.splice(si,1);
  if(!on&&paired&&game.rounds.length<8){
    const s=Object.fromEntries(game.teams.map(t=>[t,'0']));
    game.rounds.splice(list.filter(x=>!x.warmup).indexOf(r),0,{mode:r.title,s});
  }
  renderRounds(); roundsChanged();
  toast(on?`«${r.title}» — пристрелка, в итоги не идёт`:`«${r.title}» — боевой раунд, учитывается в итогах`);
}
/* «Каждый сам за себя»: своих нет, поэтому огонь по своим в раунде
   не засчитывается ни в итоги, ни в показатели раунда. */
function markFfa(i,on){
  const r=(game.roundStats||[])[i]; if(!r||!!r.ffa===on)return;
  r.ffa=on; roundsChanged();
  toast(on?`«${r.title}» — каждый сам за себя`:`«${r.title}» — командный раунд`);
}
/* Слить раунд с предыдущим: отметка между ними просто исчезает. */
function mergeRound(i){
  const list=game.roundStats||[],cur0=list[i],prev=list[i-1];
  if(!cur0||!prev)return;
  const si=scoreRowIndex(i);
  const names=[...new Set([...prev.players,...cur0.players].map(p=>p.name))];
  prev.players=names.map(name=>
    joinRows([prev,cur0].map(r=>({r,p:r.players.find(x=>x.name===name)})).filter(x=>x.p)));
  prev.minutes=(prev.minutes||0)+(cur0.minutes||0);
  prev.ffa=prev.ffa&&cur0.ffa;
  prev.warmup=prev.warmup&&cur0.warmup;
  prev.off=prev.off&&cur0.off;
  prev.first=prev.first||cur0.first;
  if(prev.nums||cur0.nums)prev.nums=(prev.nums||[]).concat(cur0.nums||[]);
  list.splice(i,1);
  const a=roundFoes[i-1]||{},b=roundFoes[i]||{};
  Object.entries(b).forEach(([name,f])=>{
    const t=a[name]||(a[name]={hitsBy:{},woundsBy:{}});
    FOE_MAPS.forEach(k=>{ if(!f[k])return; t[k]=t[k]||{}; Object.entries(f[k]).forEach(([n,v])=>t[k][n]=(t[k][n]||0)+nz(v)); });
  });
  roundFoes[i-1]=a; roundFoes.splice(i,1);
  /* строка счёта на листе итогов шла параллельно — сливаем и её */
  if(si>0){
    const x=game.rounds[si-1],y=game.rounds[si];
    if(x&&y){
      game.teams.forEach(t=>{ x.s=x.s||{}; x.s[t]=String(nz(x.s[t])+nz(y.s&&y.s[t])); });
      game.rounds.splice(si,1);
    }
  }
  renderRounds(); roundsChanged();
  toast('Раунды объединены: '+prev.title);
}
/* Строки счёта на листе итогов идут параллельно боевым раундам (пристрелки
   среди них нет). Пока их поровну — ведём вместе, разошлись — не трогаем. */
function scoreRowIndex(i){
  const list=game.roundStats||[],plain=list.filter(r=>!r.warmup),r=list[i];
  if(plain.length!==game.rounds.length||!r||r.warmup)return -1;
  return plain.indexOf(r);
}
/* Раунд без возрождений: никто не умирал дважды. Если в таком раунде остался
   ровно один непогибший — он и есть последний герой. При возрождениях игроки
   умирают по многу раз, и признак не срабатывает.

   Смерть от пульта или гранаты инструктора в счёт не идёт: автоматы пишут её
   отдельно от обычных смертей. Инструктор обычно гасит всех между раундами,
   и выжившему это не должно стоить награды — наоборот, такая отметка лишний
   раз подтверждает, что он дожил до конца. Раунд, где вообще никто не погиб
   в бою, героя не даёт: там сработал только пульт. */
function lastHeroOf(rows){
  if(rows.length<3)return null;
  const deaths=rows.map(p=>nz(p.stats.deaths));
  if(Math.max(...deaths)>1)return null;
  const alive=rows.filter(p=>nz(p.stats.deaths)===0);
  return alive.length===1&&deaths.some(d=>d>0)?alive[0].name:null;
}
function roundFeats(r,rows){
  const feats=[],has=k=>rows.some(p=>nz(p.stats[k])>0);
  if(r.first&&r.first.by)feats.push({label:'Первая кровь',icon:'first_blood',
    who:r.first.by+(r.first.to?' → '+r.first.to:''),val:''});
  const top=(key,label,icon,fmt,min)=>{
    if(!has(key))return;
    const best=rows.slice().sort((a,b)=>nz(b.stats[key])-nz(a.stats[key]))[0];
    const v=nz(best.stats[key]);
    if(!v||(min&&v<min))return;
    feats.push({label,icon,who:best.name,val:fmt?fmt(v,best):String(Math.round(v))});
  };
  top('kills','Больше всех убийств','tomb');
  top('dmg','Больше всех урона','broken_shield');
  top('streak','Лучшая серия за жизнь','multikill',v=>'×'+Math.round(v),2);
  const shooters=rows.filter(p=>nz(p.stats.shots)>=10);
  if(shooters.length){
    const best=shooters.sort((a,b)=>nz(b.stats.acc)-nz(a.stats.acc))[0];
    if(nz(best.stats.acc)>0)feats.push({label:'Точнее всех',icon:'sniper',who:best.name,val:best.stats.acc+'%'});
  }
  const hero=lastHeroOf(rows);
  if(hero)feats.push({label:'Последний герой',icon:'last_hero',who:hero,val:'остался один'});
  top('flagsIn','Больше всех донёс флагов','banner');
  top('fgKills','Больше всех убил флагоносцев','interceptor');
  if(!has('fgKills'))top('fgDealt','Больше всех урона по флагоносцам','interceptor');
  top('pts','Больше всех перехватил точек','point_capture');
  top('ptDealt','Больше всех урона по перехватывающим точку','point_defender');
  /* в раунде «каждый сам за себя» своих нет — и показывать нечего */
  if(!r.ffa)top('fDmg','Больше всех урона по своим','impostor');
  return feats;
}
/* Правила перехвата точки появились в 1.15.3. У черновика и игр, сохранённых
   раньше, этой галочки нет вовсе — при загрузке JSON включаем её, как
   включены правила флагоносца у новых игр. Выключенную ведущим не трогаем. */
function pointRulesDefault(){
  if(!game.ff)game.ff={};
  if(game.ff.pointFree===undefined)game.ff.pointFree=true;
}
/* «Урон по сильным соперникам дороже» — с V1.16.8 и только у новых игр: у игр из
   архива рейтинги остаются, как были. Повторная загрузка файла старой игры правило
   не включает. Галочкой его можно включить или выключить у любой игры. */
function strongFoesDefault(uid){
  game.ff={...(game.ff||{})};
  const old=uid&&archive.games.find(g=>g.uid===uid);
  game.ff.strongFoes=old?!!(old.ff&&old.ff.strongFoes):true;
}
async function applyLtclub(d){
  try{ GKCore.validateGame({players:d.players,date:d.date,kind:game.kind}); }catch(e){ toast(e.message); return; }
  if(!canReplace()||!await previewImport(d.players,d.date)) return;
  let kept=await new Promise(res=>reviewEmptyRows(d.players,res));
  if(!kept.length){ toast('После удаления пустых строк игроков не осталось'); return; }
  const unreadNames=kept.filter(c=>c.unreadKit).map(c=>c.name);
  if(unreadNames.length){
    const keepThem=await new Promise(res=>reviewUnreadKits(unreadNames,res));
    kept = keepThem ? kept.map(c=>c.unreadKit?Object.assign(c,{exclude:true}):c) : dropUnread(kept);
    if(!kept.length){ toast('После удаления несчитанных комплектов игроков не осталось'); return; }
  }
  kept.forEach(c=>{ delete c.unreadKit; });
  const alive=new Set(kept.map(c=>c.name));
  const twins=(d.twins||[]).map(g=>g.filter(n=>alive.has(n))).filter(g=>g.length>1);
  const joins=twins.length?await new Promise(res=>reviewTwinKits(twins,kept,res)):[];
  const uid=await ltGameUid(d);
  prepareImportMode();
  cards=kept; cur=0; editingGid=null; slots={live:null,period:null};
  currentUid=uid; pointRulesDefault(); strongFoesDefault(uid);
  game.date=d.date; game.scores={red:'0',green:'0',yellow:'0',blue:'0'};
  /* команда, от которой остался только исключённый босс, в итогах не нужна */
  const present=TEAM_ORDER.filter(t=>cards.some(c=>c.team===t&&!c.exclude));
  game.teams=present.length>=2?present:['red','green'];
  game.rounds=d.rounds.filter(r=>!r.warmup).slice(0,8).map(r=>({mode:r.title,s:{}}));
  game.kitNames=d.kitNames||{};
  await keepPack(uid,d.pack);
  setRounds(d.rounds);
  /* объединяем после раундов: строки складываются и в каждом раунде */
  joinTwins(joins);
  cards.forEach(c=>c.src={...c.stats});
  migrateGame();
  const given=recalcAll();
  bindProfiles(); sheet.title='Награды и отличия'; sheet.sub='Распределённые награды игры';
  sheet.items=collectAwards();
  renderList(); syncUI(); syncGameUI(); renderRounds(); renderSheetList(); render(); save(); goSec('game');
  refreshAnalysis();
  if(game.kind!=='private') photoApply(n=>{ if(n){ renderList(); render(); } });
  const outside=cards.filter(c=>c.exclude).map(c=>c.name);
  const extra=(d.rounds.length>8?' · раундов больше восьми, лишние не добавлены':'')
    +(outside.length?` · вне общих результатов: ${outside.join(', ')}`:'');
  toast(`Из JSON: игроков ${cards.length}, наград ${given}, раундов ${Math.min(d.rounds.length,8)} · счёт и названия раундов впишите сами${extra}`);
}
/* ---------- обновить открытую игру из файла ----------
   Старые игры загружены, когда разбора ещё не было, а «Статистика» с тех пор
   научилась правильно делить раунды. Повторная загрузка не должна стоить
   ведущему его работы: цифры и раунды берём из файла, а всё, что он правил
   руками, — с открытой игры. Сохраняются ники, объединения строк, удалённые
   игроки, фото и их кадр, привязка к профилям, команды, «вне общих
   результатов», награды и рейтинг/K/D, вписанные вручную, название, место,
   часы и счёт игры. Отменить обновление можно кнопкой «Отменить». */
const baseName=n=>String(n).replace(/\s\((ID [^)]*|\d+)\)$/,'');
function kitTargets(d,list){
  const low=s=>String(s).trim().toLowerCase(),keyOf={};
  Object.entries(d.kitNames||{}).forEach(([k,n])=>keyOf[n]=k);
  const byName=new Map(list.map(c=>[low(c.name),c.name]));
  /* ID объединённой строки — «25 + 26»: каждый из номеров ведёт к ней */
  const ids=new Map(list.map(c=>[c.name,String(c.id??'').split('+').map(s=>s.trim()).filter(Boolean)]));
  const byId=new Map();ids.forEach((arr,n)=>arr.forEach(id=>byId.set(id,byId.has(id)&&byId.get(id)!==n?null:n)));
  /* сначала надёжное: тот же комплект или тот же ник */
  const links=d.players.map(r=>{
    const old=(game.kitNames||{})[keyOf[r.name]];
    return {row:r,target:(old&&byName.get(low(old)))||byName.get(low(r.name))||null};
  });
  const used=new Set(links.map(x=>x.target).filter(Boolean));
  /* потом догадки. «Близ (2)» — второй автомат того же игрока, его к «Близ».
     По ID — только к игроку, которому ещё не нашлась строка, или к уже
     объединённому из автоматов с разными ID: номера комплектов между
     выгрузками иногда переписывают, и по ID можно склеить двух разных людей */
  links.forEach(x=>{
    if(x.target)return;
    const r=x.row,id=String(r.id??'').trim(),base=baseName(r.name);
    const byBase=base!==r.name?byName.get(low(base)):null,n=id&&byId.get(id);
    x.target=byBase||(n&&(!used.has(n)||ids.get(n).length>1)?n:null);
    if(x.target)used.add(x.target);
  });
  return links;
}
async function updateFromLtclub(d){
  try{ GKCore.validateGame({players:d.players,date:d.date,kind:game.kind}); }catch(e){ toast(e.message); return; }
  const before=cards.map(c=>({...c,stats:{...c.stats},src:c.src?{...c.src}:null,manual:{...(c.manual||{})},awards:(c.awards||[]).map(a=>({...a}))}));
  const hadRounds=(game.roundStats||[]).length,oldRounds=JSON.parse(JSON.stringify(game.roundStats||[]));
  let links=kitTargets(d,before);
  /* комплект без пары: пустой — молча мимо, остальные решает ведущий */
  const lost=links.filter(x=>!x.target&&!emptyRows([x.row]).length);
  if(lost.length){
    const pick=await new Promise(res=>reviewKitMatch(lost.map(x=>x.row),before.map(c=>c.name),res));
    if(!pick)return;
    lost.forEach((x,i)=>{x.target=pick[i]==='+new'?x.row.name:pick[i]||null;});
  }
  links=links.filter(x=>x.target);
  if(!links.length){ toast('Ни один комплект файла не совпал с игроками игры'); return; }
  const uid=currentUid; pointRulesDefault();
  /* строки файла, которых в игре нет, убираем и из чужих личных счётов */
  const keepRows=new Set(links.map(x=>x.row));
  d.players.forEach(r=>{ r.unreadKit=!keepRows.has(r); });
  cards=dropUnread(d.players); cards.forEach(c=>{ delete c.unreadKit; });
  game.kitNames=d.kitNames||{};
  await keepPack(uid,d.pack);
  setRounds(d.rounds);
  /* несколько комплектов на одного игрока — объединяем как раньше: если смерти
     у него были по большему из автоматов, значит играл сразу двумя */
  const groups=new Map();
  links.forEach(x=>{ if(!groups.has(x.target))groups.set(x.target,[]); groups.get(x.target).push(cards.find(c=>c.name===x.row.name)); });
  groups.forEach((list,target)=>{
    if(list.length<2)return;
    const was=before.find(c=>c.name===target),deaths=list.map(c=>nz(c.stats.deaths));
    if(!was){ mergeRows(list,'max'); return; }
    const sum=deaths.reduce((a,b)=>a+b,0),max=Math.max(...deaths),had=nz(was&&was.stats.deaths);
    mergeRows(list,Math.abs(had-max)<Math.abs(had-sum)?'max':'sum');
  });
  /* ники — через временные имена: два игрока могли поменяться никами */
  /* «ID 42» — не ник, а заглушка, когда имя в «Статистике» не вписали.
     Если в новом файле имя есть, берём его. */
  const stub=n=>/^ID \S+$/.test(n),taken=new Set(before.map(c=>c.name));
  const heads=[...groups].map(([target,list])=>{const fresh=baseName(list[0].name);
    return {target,c:list[0],name:stub(target)&&!stub(fresh)&&!taken.has(fresh)?fresh:target};});
  heads.forEach((h,i)=>{ const from=h.c.name; h.c.name='\u0001'+i; renamePlayer(from,h.c.name); });
  heads.forEach(h=>{ const from=h.c.name; h.c.name=h.name; renamePlayer(from,h.name); });
  /* с файла — только цифры; всё остальное у карточки остаётся как было */
  const edits={};
  cards=heads.map(({target,c,name})=>{
    const was=before.find(x=>x.name===target);
    if(!was)return c;                       // новый игрок из файла
    const out={...was,name,stats:c.stats,hitsBy:c.hitsBy,woundsBy:c.woundsBy,dmgTo:c.dmgTo,dmgFrom:c.dmgFrom,dps:c.dps||was.dps};
    delete out.ffBase;
    ['rating','kd'].forEach(k=>{ if(was.manual[k])out.stats[k]=was.stats[k]; });
    /* без раундов правка цифры видна как отличие от файла — её и сохраняем
       (вписываем после пересчёта по раундам, иначе он бы её затёр) */
    if(!hadRounds&&was.src)Object.keys(was.stats).forEach(k=>{
      if(!['rating','kd'].includes(k)&&was.stats[k]!==was.src[k])(edits[name]||(edits[name]={}))[k]=was.stats[k]; });
    return out;
  });
  /* игроков, которых в файле нет (вписаны руками), не трогаем */
  before.forEach(c=>{ if(!groups.has(c.name))cards.push(c); });
  /* отметки раундов переносим, только если раунды те же */
  const same=oldRounds.length===game.roundStats.length;
  if(same)game.roundStats.forEach((r,i)=>{ const o=oldRounds[i]; Object.assign(r,{title:o.title,warmup:!!o.warmup,off:!!o.off,ffa:!!o.ffa}); });
  applyRounds();
  cards.forEach(c=>{ c.src={...c.stats}; Object.assign(c.stats,edits[c.name]||{}); });
  recalcAll(); bindProfiles(); sheet.items=collectAwards();
  cur=Math.min(Math.max(cur,0),cards.length-1);
  renderList(); syncUI(); syncGameUI(); renderRounds(); renderSheetList(); render(); save(); goSec('game');
  refreshAnalysis();
  photoApply(n=>{ if(n){ renderList(); render(); } });
  const dropped=d.players.length-links.length;
  toast('Игра обновлена из файла, правки сохранены'+(dropped?' · комплектов мимо игры: '+dropped:'')+
    (same?'':' · раунды взяты из файла — проверьте отметки пристрелки и «каждый сам за себя»')+' · сохраните в архив');
}
/* Открыта игра из архива — спрашиваем, обновить её или загрузить новую. */
/* Спрашиваем, только если в файле, похоже, та же игра: тот же id из «Статистики»
   или тот же день. Другая игра (инструктор прислал вчерашнюю, а открыта старая) —
   это всегда новая игра, вопрос только сбивал бы с толку. */
function chooseLtMode(d){
  if(!(editingGid&&currentUid&&cards.length&&period==='live'))return Promise.resolve('new');
  if(!((d.uid&&d.uid===currentUid)||(d.date&&d.date===game.date)))return Promise.resolve('new');
  return new Promise(res=>{
    const dl=dialogShell('Обновить открытую игру?');
    const p=document.createElement('p');
    p.textContent='Открыта игра от '+(game.date||'—')+', в файле — игра от '+d.date+'.'+(game.date&&game.date!==d.date?' Даты не совпадают!':'');
    const hint=document.createElement('p');hint.className='hint';
    hint.textContent='«Обновить» возьмёт из файла цифры, раунды и события для разбора. Ники, объединения, удалённые игроки, фото, профили, ручные награды и рейтинг останутся как есть.';
    let done=false;const go=v=>{ if(done)return; done=true; dl.close(); res(v); };
    dl.append(p,hint,actionButton('Обновить эту игру',()=>go('update')),actionButton('Загрузить как новую',()=>go('new')),actionButton('Отмена',()=>go(null)));
    dl.addEventListener('close',()=>go(null),{once:true});
    dl.showModal();
  });
}
$('btnJson').onclick=()=>$('inJson').click();
$('inJson').onchange=e=>{
  const f=e.target.files[0]; if(!f) return;
  const rd=new FileReader();
  rd.onload=async()=>{
    try{ const d=parseLtclub(String(rd.result)),mode=await chooseLtMode(d);
      if(mode==='update')await updateFromLtclub(d); else if(mode==='new')await applyLtclub(d); }
    catch(err){ console.error(err); toast('Не удалось разобрать файл: '+err.message); }
  };
  rd.readAsText(f);
  e.target.value='';
};

$('btnPdf').onclick=()=>$('inPdf').click();
$('inPdf').onchange=async e=>{
  const f=e.target.files[0]; if(!f) return;
  try{await GKRuntime.library('pdf');}catch(e){toast(e.message);return;}
  pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  const rd=new FileReader();
  rd.onload=async()=>{
    try{const data=await parsePdf(new Uint8Array(rd.result));if(!data.players.length)throw Error('Нет игроков');const check=data.players.map(p=>({name:p.name,team:p.team||'green',stats:p}));GKCore.validateGame({players:check,date:data.date||nowDate(),kind:game.kind});if(canReplace()&&await previewImport(check,data.date||nowDate()))await applyPdf(data);} 
    catch(err){ console.error(err); toast('Не удалось разобрать PDF: '+err.message); }
  };
  rd.readAsArrayBuffer(f);
  e.target.value='';
};

/* ============================================================
   ПРОФИЛИ ИГРОКОВ — только для открытых игр.
   В приватных каждый Артём остаётся сам по себе: там разовые гости.
   ============================================================ */
const PL_KEY='gk_players_v1';
let players={};          // pid -> {pid, name, aliases[], gear, note, noFoes}
/* noFoes — не показывать игрока в чужих личных счетах и «Соперниках» */
GKCore.isNoFoes=pid=>!!(players[pid]&&players[pid].noFoes);
const profileSaved=new Map();
/* содержание профиля без служебных времён: updated — время записи на сервер */
function profileContent(p){const {updatedAt,updated,_syncPending,...data}=p;return JSON.stringify(data);}

async function plLoad(){
  try{
    const d=await BIG.get(PL_KEY);
    if(d && typeof d==='object') players=d;
    Object.values(players).forEach(p=>profileSaved.set(p.pid,profileContent(p)));
  }catch(e){ players={}; }
}
function plSave(stamp=true){
  let changed=false;
  Object.values(players).forEach(p=>{const content=profileContent(p);if(stamp&&profileSaved.get(p.pid)!==content){p.updatedAt=Date.now();p._syncPending=true;changed=true;}profileSaved.set(p.pid,content);});
  if(changed)queueSync();
  return BIG.set(PL_KEY,players).then(ok=>{if(!ok)toast('Не удалось сохранить справочник — скачайте полную копию');});
}

function plNorm(s){ return String(s||'').trim().toLowerCase(); }
function plFind(name){
  const k=plNorm(name);
  if(!k) return null;
  return Object.values(players).find(pr=>
    !pr._deleted && (plNorm(pr.name)===k || (pr.aliases||[]).some(a=>plNorm(a)===k))) || null;
}
/* находим профиль по имени, а если такого нет — заводим новый */
function plEnsure(name){
  const found=plFind(name);
  if(found) return found.pid;
  const pid=newUid();
  players[pid]={pid, name:String(name||'').trim(), aliases:[], gear:'', note:''};
  return pid;
}
function plName(pid, fallback){
  const pr=players[pid];
  return pr ? pr.name : (fallback||'');
}
/* ключ, по которому игрок узнаётся в сводках */
function keyOf(p){ return p && p.pid ? p.pid : photoKey(p && p.name); }

/* расставляем профили по всем открытым играм архива */
/* Игры, которые ссылаются на удалённый профиль. Объединение, сделанное на одном
   устройстве, переносит только игры его архива; а два встречных объединения
   (A в B на одном устройстве, B в A на другом) удаляют оба профиля, и игрок
   распадается на два «призрака», которых нельзя ни найти, ни объединить.
   Идём по цепочке «куда объединён» до живого профиля; если цепочка замкнулась
   или оборвалась — оживляем в ней того, у кого больше игр (при равенстве — по pid,
   чтобы все устройства выбрали одного и того же). */
function plRepairMerged(){
  const w=profileWeight();let fixed=0;
  const chainOf=pid=>{const list=[],seen=new Set();let p=players[pid];
    while(p&&!seen.has(p.pid)){seen.add(p.pid);list.push(p);if(!p._deleted||!p.mergedInto)break;p=players[p.mergedInto];}
    return list;};
  const target=new Map();
  const resolve=pid=>{
    if(target.has(pid))return target.get(pid);
    const chain=chainOf(pid),end=chain[chain.length-1];
    let keep=end&&!end._deleted?end:null;
    if(!keep&&chain.length){
      keep=chain.slice().sort((a,b)=>(w.get(b.pid)?.games||0)-(w.get(a.pid)?.games||0)||String(a.pid).localeCompare(String(b.pid)))[0];
      delete keep._deleted;delete keep.mergedInto;
      const names=chain.filter(p=>p!==keep).flatMap(p=>[p.name,...(p.aliases||[])]);
      keep.aliases=[...new Set([...(keep.aliases||[]),...names])].filter(n=>n&&plNorm(n)!==plNorm(keep.name));
      chain.forEach(p=>{if(p!==keep){p._deleted=true;p.mergedInto=keep.pid;}});
      fixed++;
    }
    chain.forEach(p=>target.set(p.pid,keep));
    return keep;
  };
  archive.games.forEach(g=>{
    if((g.kind||'open')==='private')return;let changed=false;
    (g.players||[]).forEach(p=>{
      if(!p.pid||!players[p.pid]?._deleted)return;
      const keep=resolve(p.pid);if(!keep||keep.pid===p.pid)return;
      if(p.photoKey===p.pid)p.photoKey=keep.pid;
      if(!photos[keep.pid]&&photos[p.pid])photos[keep.pid]=photos[p.pid];
      p.pid=keep.pid;changed=true;fixed++;
    });
    if(changed){g.updatedAt=Date.now();g.sync='pending';}
  });
  [cards,slots.live?.cards||[],slots.period?.cards||[]].forEach(list=>list.forEach(c=>{
    if(c.pid&&players[c.pid]?._deleted){const keep=resolve(c.pid);if(keep)c.pid=keep.pid;}}));
  return fixed;
}
function plSync(){
  let touched=plRepairMerged();
  archive.games.forEach(g=>{
    if((g.kind||'open')==='private') return;
    (g.players||[]).forEach(p=>{
      if(!p.pid){p.pid=plEnsure(p.name);p.photoKey=p.photoKey||p.pid;g.updatedAt=Date.now();g.sync='pending';touched++;}
      if(!players[p.pid]){players[p.pid]={pid:p.pid,name:p.name,aliases:[],gear:'',note:'',updatedAt:0};touched++;}
    });
  });
  if(touched){ plSave(); arcSave(); }
  return touched;
}

function plRename(pid, name){
  const pr=players[pid]; if(!pr || !name.trim()) return;
  const old=pr.name.trim();
  if(plNorm(old)!==plNorm(name) && old && !(pr.aliases||[]).some(a=>plNorm(a)===plNorm(old)))
    pr.aliases=(pr.aliases||[]).concat(old);
  pr.name=name.trim();
  plSave();
}
function plMerge(fromPid,toPid){
  const a=players[fromPid],b=players[toPid];if(!a||!b||fromPid===toPid)return 0;
  /* объединяем в этот профиль — значит, он живой; встречное объединение в «a» снимаем,
     иначе оба профиля останутся удалёнными друг в друга */
  if(b._deleted||b.mergedInto===fromPid){delete b._deleted;delete b.mergedInto;}
  b.aliases=[...new Set([...(b.aliases||[]),a.name,...(a.aliases||[])])].filter(x=>plNorm(x)!==plNorm(b.name));let n=0;
  archive.games.forEach(g=>{let changed=false;g.players.forEach(p=>{if(p.pid===fromPid){p.pid=toPid;if(p.photoKey===fromPid)p.photoKey=toPid;n++;changed=true;}});if(changed){g._profileIds=[...new Set([...(g._profileIds||[]),fromPid,toPid])];touchGame(g);}});
  [cards,slots.live?.cards||[],slots.period?.cards||[]].forEach(list=>list.forEach(c=>{if(c.pid===fromPid)c.pid=toPid;}));if(!photos[toPid]&&photos[fromPid])photos[toPid]=photos[fromPid];a._deleted=true;a.mergedInto=toPid;plSave();photoSave();return n;
}
/* строку одной игры отвязываем в новый профиль — это был другой человек */
function plSplit(pid,gameUid,targetPid){
  const g=archive.games.find(x=>x.uid===gameUid);if(!g)return null;
  const rows=g.players.filter(p=>p.pid===pid);if(!rows.length)return null;
  if(!targetPid){const name=prompt('Имя другого игрока',rows[0].name);if(!name?.trim())return null;targetPid=newProfile(name);}
  rows.forEach(row=>{row.pid=targetPid;});g._profileIds=[...new Set([...(g._profileIds||[]),pid,targetPid])];if(period==='live'&&currentUid===gameUid)cards.forEach(c=>{if(c.pid===pid)c.pid=targetPid;});for(const state of [slots.live,slots.period])if(state?.currentUid===gameUid)state.cards.forEach(c=>{if(c.pid===pid)c.pid=targetPid;});touchGame(g);plSave();return targetPid;
}

/* ============================================================
   ФОТОАЛЬБОМ: фотографии игроков живут отдельно от игр
   ============================================================ */
/* С V1.16.9 каждое фото — отдельная запись 'ph:<ключ>'. Раньше весь альбом лежал
   одним значением 'gk_photos_v1', а больше ~127 МБ браузер за раз не пишет: альбом
   из 470 фото (138 МБ) молча не сохранялся, и фото скачивались при каждом открытии. */
const PHOTO_KEY='gk_photos_v1',PHOTO_PRE='ph:';
let photos={};
const photoStored=new Map();   // ключ → отпечаток записи, как она лежит на устройстве
function photoMark(ph){return ph&&typeof ph==='object'?[photoSig(ph),ph.locked?1:0,ph.auto||'',ph.updatedAt||ph.updated||0].join('|'):'';}
let photoPersistRun=Promise.resolve(true);
/* пишем только изменённые и удалённые записи */
function photoPersist(){
  const run=async()=>{
    const puts=[],dels=[];
    Object.entries(photos).forEach(([k,v])=>{if(!v)return;const m=photoMark(v);if(photoStored.get(k)!==m)puts.push([k,v,m]);});
    photoStored.forEach((_,k)=>{if(!photos[k])dels.push(k);});
    if(!puts.length&&!dels.length)return true;
    const ok=await BIG.putPrefix(PHOTO_PRE,puts.map(([k,v])=>[k,v]),dels);
    if(ok){puts.forEach(([k,,m])=>photoStored.set(k,m));dels.forEach(k=>photoStored.delete(k));}
    return ok;
  };
  const t=photoPersistRun.then(run,run);photoPersistRun=t.catch(()=>false);return t;
}
async function photoLoad(){
  let legacy=null;
  try{
    photos=await BIG.getPrefix(PHOTO_PRE);
    Object.entries(photos).forEach(([k,v])=>photoStored.set(k,photoMark(v)));
    const d=await BIG.get(PHOTO_KEY);
    if(d && typeof d==='object') legacy=d;
    else{ const r=store.get(PHOTO_KEY); if(r){ try{legacy=JSON.parse(r)||null;}catch(e){} } }
    if(legacy)Object.entries(legacy).forEach(([k,v])=>{ if(v&&!photos[k])photos[k]=v; });
  }catch(e){ photos={}; }
  /* раньше хранилась только картинка — приводим к новому виду */
  Object.keys(photos).forEach(k=>{
    if(typeof photos[k]==='string') photos[k]={src:photos[k],zoom:1,ox:0,oy:0};
  });
  /* перенос старого альбома: старую запись убираем, только когда всё записалось */
  if(legacy&&await photoPersist()){ await BIG.del(PHOTO_KEY); store.del(PHOTO_KEY); }
  thumbBackfill();
}
/* Снимки, сделанные до появления миниатюр, догоняем по одному в фоне:
   без этого экономия трафика коснулась бы только новых фотографий. */
async function thumbBackfill(){
  const left=Object.keys(photos).filter(k=>photos[k]&&photos[k].src&&!photos[k].thumb);
  if(!left.length)return;
  let made=0;
  for(const k of left){
    const src=photos[k].src;
    const thumb=await makeThumb(src);
    if(thumb&&photos[k]&&photos[k].src===src){photos[k].thumb=thumb;made++;}
  }
  if(made)photoSave();
}
/* ключ записи, из которой берётся фото (для «свежести» у зрителей) */
function photoRefOf(name,pid,ref){
  if(ref&&photos[ref])return ref;
  if(ref&&ref!==pid&&ref!==photoKey(name))return '';
  if(pid&&photos[pid])return pid;
  return photos[photoKey(name)]?photoKey(name):'';
}
function photoOf(name, pid, ref){
  if(ref && photos[ref]) return photos[ref];
  if(ref&&ref!==pid&&ref!==photoKey(name))return null;
  if(pid && photos[pid]) return photos[pid];
  return photos[photoKey(name)] || null;
}
function photoSave(){
  photoPersist().then(ok=>{
    if(!ok) toast('Не удалось сохранить фото — очистите фотоальбом в разделе «Игроки»');
  });
  photoInfo();queueSync();
}
function photoInfo(){
  const el=$('photoInfo'); if(!el) return;
  const n=Object.keys(photos).length;
  const kb=Math.round(Object.values(photos).reduce((a,p)=>a+String(p&&p.src||'').length+String(p&&p.thumb||'').length,0)/1024);
  const size=kb>10240?`${Math.round(kb/1024)} МБ`:`${kb} КБ`;
  el.textContent = n ? `Фотографий на устройстве: ${n} · занято ${size}. Остальные загрузятся с сервера, когда понадобятся.` : 'На устройстве фото нет: они загрузятся с сервера, когда понадобятся';
}
function photoKey(name){ return String(name||'').trim().toLowerCase(); }
/* Аватарка в списке — кружок 44 px, а полное фото весит до 800 КБ.
   Держим рядом маленькую копию: страница игроков грузит её вместо оригинала. */
const THUMB_SIDE=192;
function makeThumb(src){
  return new Promise(resolve=>{
    const im=new Image();
    im.onload=()=>{
      try{
        const side=Math.min(THUMB_SIDE,Math.max(im.width,im.height));
        const k=side/Math.max(im.width,im.height);
        const cn=document.createElement('canvas');
        cn.width=Math.max(1,Math.round(im.width*k));cn.height=Math.max(1,Math.round(im.height*k));
        cn.getContext('2d').drawImage(im,0,0,cn.width,cn.height);
        resolve(cn.toDataURL('image/jpeg',.72));
      }catch(e){resolve('');}
    };
    im.onerror=()=>resolve('');
    im.src=src;
  });
}
/* ---------- запечённое фото ----------
   Пока игра живая, фото двигают и масштабируют. При сохранении в архив мы
   рисуем его так, как оно видно на карточке, обрезаем по краям карточки и
   дальше храним только обрезанное: карточка больше не съезжает от случайного
   движения пальцем, а памяти уходит заметно меньше. Вернуть движение можно
   кнопкой «Подвинуть фото». */
const CARD_PAD=20, BAKE_W=W-CARD_PAD*2, BAKE_H=H-CARD_PAD*2, BAKE_LIMIT=420000;
function photoRecordRef(card){
  if(!card)return '';
  if(card.photoKey&&photos[card.photoKey])return card.photoKey;
  if(game.kind==='private'&&period==='live')return '';   // в приватной игре общие фото не трогаем
  const pid=card.pid||photoKey(card.name);
  if(photos[pid])return pid;
  const byName=photoKey(card.name);
  return photos[byName]?byName:'';
}
function photoLocked(card){ const ref=photoRecordRef(card); return !!(ref&&photos[ref]&&photos[ref].locked); }
/* Рисуем ровно то, что видно на карточке: фон под фото тот же, что у карточки,
   иначе при масштабе меньше единицы по краям появились бы чёрные поля. */
function bakeSrc(src,frame,bg){
  return new Promise(resolve=>{
    const im=new Image();
    im.onload=()=>{
      try{
        const cn=document.createElement('canvas');cn.width=BAKE_W;cn.height=BAKE_H;
        const c=cn.getContext('2d');
        c.fillStyle='#07080a';c.fillRect(0,0,BAKE_W,BAKE_H);
        c.translate(-CARD_PAD,-CARD_PAD);
        const cover=Math.max(BAKE_W/im.width,BAKE_H/im.height);
        if(bg!=='black'){
          const bs=cover*1.25,bw=im.width*bs,bh=im.height*bs;
          c.save();try{c.filter='blur(34px)';}catch(e){}
          c.drawImage(im,(W-bw)/2,(H-bh)/2,bw,bh);c.restore();
          c.fillStyle='rgba(0,0,0,.45)';c.fillRect(0,0,W,H);
        }
        const sc=cover*(frame.zoom||1),dw=im.width*sc,dh=im.height*sc;
        c.drawImage(im,(W-dw)/2+(frame.ox||0),(H-dh)/2+(frame.oy||0),dw,dh);
        let q=.85,out=cn.toDataURL('image/jpeg',q);
        while(out.length>BAKE_LIMIT&&q>.5){ q-=.07; out=cn.toDataURL('image/jpeg',q); }
        resolve(out);
      }catch(e){ resolve(''); }
    };
    im.onerror=()=>resolve('');
    im.src=src;
  });
}
async function bakeInto(ref,frame,bg){
  const ph=photos[ref];
  if(!ph||!ph.src||ph.locked)return false;
  const out=await bakeSrc(ph.src,frame||ph,bg);
  if(!out)return false;
  photos[ref]={src:out,thumb:'',zoom:1,ox:0,oy:0,locked:true,updatedAt:Date.now()};
  /* фото профиля, снятое с этого игрового фото, обрезаем так же */
  const copies=Object.keys(photos).filter(k=>k!==ref&&photos[k]&&photos[k].auto===ref&&photos[k].src===ph.src);
  copies.forEach(k=>{photos[k]={...photos[ref],auto:ref};});
  makeThumb(out).then(t=>{ if(!t)return; [ref,...copies].forEach(k=>{if(photos[k]&&photos[k].src===out)photos[k].thumb=t;}); photoSave(); });
  return true;
}
/* После обрезки кадр внутри фото уже учтён — сбрасываем его всюду,
   иначе карточка применит масштаб и сдвиг второй раз. */
function resetFrames(ref){
  archive.games.forEach(g=>{
    let touched=false;
    (g.players||[]).forEach(p=>{
      if(p.photoKey!==ref)return;
      if(nz(p.zoom)!==1||nz(p.ox)||nz(p.oy)){ p.zoom=1;p.ox=0;p.oy=0;touched=true; }
    });
    if(touched)touchGame(g);
  });
  cards.forEach(c=>{
    if(photoRecordRef(c)!==ref)return;
    c.zoom=1;c.ox=0;c.oy=0;c.img=null;c.imgSrc=photos[ref].src;
  });
}
/* Фото всех карточек игры — вызывается перед сохранением в архив. */
async function bakeCards(){
  let n=0;
  for(const c of cards){
    const ref=photoRecordRef(c);
    if(!ref||!photos[ref].src)continue;
    if(!photos[ref].locked&&await bakeInto(ref,{zoom:nz(c.zoom)||1,ox:nz(c.ox),oy:nz(c.oy)},c.bg))n++;
    c.imgSrc=photos[ref].src; c.zoom=1; c.ox=0; c.oy=0; c.img=null;
  }
  if(n){ photoSave(); await new Promise(res=>photoApply(()=>res())); }
  return n;
}
/* Разовая обрезка снимков, загруженных до этой версии. */
async function bakeAllPhotos(quiet){
  const keys=Object.keys(photos).filter(k=>photos[k]&&photos[k].src&&!photos[k].locked);
  let n=0;
  for(const k of keys){ if(await bakeInto(k,null,'blur')){ n++; resetFrames(k); } }
  if(n){ photoSave(); arcSave(); if(period==='live')save(); renderList(); render(); }
  if(!quiet)toast(n?`Обрезано по карточке: ${n} фото`:'Все фото уже обрезаны');
  return n;
}
async function bakeBackfill(){
  if(store.get('gk_photos_baked'))return;
  const n=await bakeAllPhotos(true);
  store.set('gk_photos_baked','1');
  if(n)toast(`Фото обрезаны по карточке: ${n} · памяти стало меньше`);
}
function photoRemember(card){
  if(!card || !card.imgSrc || !card.name) return;
  const profile=period==='player',pid=card.pid||photoKey(card.name);
  if(!profile&&period!=='live')return;
  if(profile)freezeGamePhotos();
  if(!profile&&(!card.photoKey||card.photoKey===pid||card.photoKey===photoKey(card.name)))card.photoKey='photo-'+newUid();
  const ref=profile?pid:card.photoKey;
  const prev=photos[ref];
  photos[ref]={
    src:card.imgSrc,
    thumb:prev&&prev.src===card.imgSrc?prev.thumb:'',
    zoom:card.zoom ?? 1, ox:card.ox ?? 0, oy:card.oy ?? 0, locked:false, updatedAt:Date.now()
  };
  if(!photos[ref].thumb)makeThumb(card.imgSrc).then(t=>{
    if(t&&photos[ref]&&photos[ref].src===card.imgSrc){photos[ref].thumb=t;photoSave();}
  });
  /* Первое фото игрока заодно становится фото профиля. Копия помнит, из какого
     игрового фото сделана (auto), и повторяет его кадр: раньше она снималась в
     момент загрузки, до приближения, и в профиль уходил целый снимок (например,
     групповое фото). Фото профиля, выбранное отдельно, не трогаем. */
  const own=photos[pid];
  if(!profile&&game.kind!=='private'){
    if(own&&own.auto===ref&&own.src===card.imgSrc)photos[pid]={...photos[ref],auto:ref};
    else if(!photoOf(card.name,card.pid)){
      /* фото профиля на устройстве нет — но оно может быть на сервере (фото теперь
         грузятся по мере надобности). Копию делаем, только если сервер его не знает. */
      const copy=()=>{ if(!photoOf(card.name,card.pid)&&photos[ref]){photos[pid]={...photos[ref],auto:ref};photoSave();} };
      if(photoKnown(pid)||photoKnown(photoKey(card.name))){}
      else if(fbDb)syncMetaLoad().then(M=>loadCloudPhoto(pid,card.name,M)).then(r=>{ if(r===false)copy(); else if(r){photoPersist();} });
      else copy();
    }
  }
  photoSave();
  save();
}
/* запоминаем кадрирование не на каждое касание, а когда человек отпустил */
let frameT=null;
function rememberFrame(){
  if(cur<0 || !cards[cur] || !cards[cur].imgSrc) return;
  clearTimeout(frameT);
  const card=cards[cur],mode=period;
  frameT=setTimeout(()=>{if(period===mode&&cards.includes(card))photoRemember(card);},400);
}
/* подставляем сохранённые фото в карточки, у которых их нет */
function photoApply(cb){
  const mode=period;
  const privateGame=mode==='live'&&game.kind==='private';
  const photo=c=>privateGame?(c.photoKey&&c.photoKey!==c.pid&&c.photoKey!==photoKey(c.name)?photos[c.photoKey]:null):photoOf(c.name,c.pid,c.photoKey);
  /* Фото с сервера берём только для показанных карточек: на устройстве нет — просим;
     у зрителя (без входа) фото профиля раз в неделю сверяем с сервером. */
  cards.forEach(c=>{
    if(c.imgSrc)return;
    const frozen=c.photoKey&&c.photoKey!==c.pid&&c.photoKey!==photoKey(c.name);
    if(!photo(c)){ if(frozen)photoNeed(c.photoKey,''); else if(!privateGame)photoNeed(c.pid||photoKey(c.name),c.name); return; }
    if(!privateGame&&!fbUser){ const k=photoRefOf(c.name,c.pid,c.photoKey); if(k&&!String(k).startsWith('photo-'))photoFresh(k,c.name); }
  });
  const need=cards.filter(c=>!c.img && (c.imgSrc||photo(c)));
  if(!need.length){ cb&&cb(0); return; }
  let done=0;
  need.forEach(c=>{
    const ph=c.imgSrc?{src:c.imgSrc,zoom:c.zoom,ox:c.ox,oy:c.oy}:photo(c);
    const inherited=!c.imgSrc&&!privateGame&&(!c.photoKey||c.photoKey===c.pid||c.photoKey===photoKey(c.name));
    const sourcePid=c.pid,sourceRef=c.photoKey;
    const im=new Image();
    im.onload=()=>{
      if(mode!==period||!cards.includes(c)||c.pid!==sourcePid||c.photoKey!==sourceRef||(mode==='live'&&privateGame!==(game.kind==='private'))){if(++done===need.length)cb&&cb(done);return;}
      const currentLive=mode===period&&period==='live'&&cards.includes(c);
      const cleanArchive=currentLive&&currentUid&&!draftDirty();
      c.img=im; c.imgSrc=ph.src;
      if(inherited)c.photoSource='profile-auto';
      /* возвращаем тот кадр, который настроили руками */
      if(!c.photoKey||c.photoKey===c.pid||c.photoKey===photoKey(c.name)){c.zoom=ph.zoom ?? 1; c.ox=ph.ox ?? 0; c.oy=ph.oy ?? 0;}
      if(currentLive&&!currentUid)photoRemember(c);
      if(cleanArchive){savedFingerprint=sceneFingerprint();archiveState();}
      if(++done===need.length) cb&&cb(need.length);
    };
    im.onerror=()=>{ if(++done===need.length) cb&&cb(need.length); };
    im.src=ph.src;
  });
}
function plInfo(){
  const el=$('plInfo'); if(!el) return;
  const n=Object.keys(players).length;
  const withAlias=Object.values(players).filter(p=>(p.aliases||[]).length).length;
  el.textContent = n ? `Профилей: ${n}${withAlias?` · с прежними никами: ${withAlias}`:''}` : 'Профилей пока нет';
}
$('btnPlSync').onclick=()=>{
  const n=plSync();
  plInfo(); renderArcPlayers();
  toast(n?`Привязано строк: ${n}`:'Все строки уже привязаны');
};
$('btnPlTwins').onclick=mergeTwinsDialog;
$('btnPlEmpty').onclick=dropEmptyProfiles;
$('btnPhotoBake').onclick=async()=>{
  toast('Обрезаю фото по карточкам…');
  await bakeAllPhotos();
  photoApply(()=>{renderList();render();});
};
$('btnPhotoClear').onclick=()=>{
  photos={}; store.del(PHOTO_KEY); BIG.del(PHOTO_KEY); photoPersist(); photoInfo();
  toast('Фото на устройстве удалены. На сервере они остались и загрузятся снова, когда понадобятся');
};

/* ============================================================
   АРХИВ ИГР — копится в браузере, пригодится для общего рейтинга
   ============================================================ */
const ARC_KEY='gk_archive_v1';
/* постоянный идентификатор игры: дата и состав — только её свойства,
   две игры одного дня одним составом больше не затирают друг друга */
function newUid(){
  try{ if(crypto && crypto.randomUUID) return crypto.randomUUID(); }catch(e){}
  return 'g-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
}
let currentUid=null;   // игра, с которой работаем прямо сейчас
let archive={v:1, games:[]};

async function arcLoad(){
  try{
    const d=await BIG.get(ARC_KEY);
    if(d && Array.isArray(d.games)){ archive=d; }
    else{
      /* переезд со старого хранилища */
      const raw=store.get(ARC_KEY);
      if(raw){
        const old=JSON.parse(raw);
        if(old && Array.isArray(old.games)){
          archive=old; await BIG.set(ARC_KEY,archive); store.del(ARC_KEY);
        }
      }
    }
  }catch(e){ console.warn('архив не прочитался',e); }
  archive.deleted=archive.deleted||[];
  archive.games.forEach(g=>{if(!g.uid)g.uid=g.gid||newUid();if(!g.sync)g.sync=g.docId===docId(g)?'synced':'pending';if(g.published&&!g.published.id)delete g.published;if(g.docId&&!g.published)g.published={id:g.docId,col:COL(g)};});
}
function arcSave(){
  BIG.set(ARC_KEY,archive).then(ok=>{
    if(!ok && !store.set(ARC_KEY,JSON.stringify(archive)))
      toast('Не удалось сохранить архив — скачайте копию');
  });
}
function arcSnapshot(){
  if(!currentUid)currentUid=newUid();
  const data={...JSON.parse(JSON.stringify(Object.fromEntries(GAME_FIELDS.map(k=>[k,game[k]])))),uid:currentUid,updatedAt:Date.now(),gid:currentUid,date:game.date||nowDate(),saved:new Date().toISOString(),sheet:{title:sheet.title,sub:sheet.sub,items:sheet.items},players:cards.map(c=>{const p={...c};delete p.img;delete p.imgSrc;delete p.bindingGuess;delete p.bindingOptions;delete p.bindingAmbiguous;p.photoKey=c.photoKey||c.pid||photoKey(c.name);return p;})};
  if(roundFoes.some(r=>Object.keys(r||{}).length))data.roundFoes=JSON.parse(JSON.stringify(roundFoes));
  return data;
}
function arcInfo(){
  const el=$('arcInfo');
  if(!archive.games.length){ el.textContent='Архив пуст'; return; }
  const names=new Set();
  archive.games.forEach(g=>g.players.forEach(p=>names.add(keyOf(p))));
  const dates=archive.games.map(g=>g.date).filter(Boolean).sort();
  const off=archive.games.filter(g=>g.sync!=='synced').length;
  el.innerHTML=`Игр: ${archive.games.length} · игроков: ${names.size}`+
    (dates.length?` · с ${dates[0]} по ${dates[dates.length-1]}`:'')+
    (off?`<br><b style="color:#ff8f3d">Не выгружено на сервер: ${off}</b> — на других устройствах их не видно`:'');
}
function arcRender(){
  arcInfo();
  const box=$('arcList'); box.innerHTML='';
  [...archive.games].reverse().filter(g=>!$('arcSearch').value||[g.date,g.place,...g.players.map(p=>p.name)].join(' ').toLowerCase().includes($('arcSearch').value.toLowerCase())).forEach(g=>{
    const el=document.createElement('div'); el.className='arcitem';
    const onServer=g.sync==='synced';
    el.innerHTML=`<span class="ad">${esc(g.date||'—')}</span>
      <span class="ac">${g.players.length} игроков · ${g.kind==='private'?'приватная':'открытая'}${g.sync==='error'?`<small class="ae">${esc(syncReason(g))}</small>`:''}</span>
      <span class="cloud${onServer?' ok':''}" title="${onServer?'на сервере':g.sync==='error'?'ошибка отправки':'ожидает синхронизации'}">${onServer?'☁':g.sync==='error'?'!':'•'}</span>`;
    el.onclick=()=>arcOpen(g.uid);
    const lk=document.createElement('button'); lk.className='ax'; lk.textContent='↗';
    lk.title='Ссылка на эту игру';
    lk.onclick=ev=>{ ev.stopPropagation(); shareGame(g); };
    el.appendChild(lk);
    if(g.syncError==='conflict'){const conflict=document.createElement('button');conflict.className='ax';conflict.textContent='!';conflict.title='Разрешить конфликт изменений';conflict.onclick=ev=>{ev.stopPropagation();resolveConflict(g);};el.append(conflict);}
    const x=document.createElement('button'); x.className='ax'; x.textContent='×';
    x.title='Убрать из архива';
    x.onclick=ev=>{ev.stopPropagation();deleteGame(g);};
    el.appendChild(x); box.appendChild(el);
  });
}
function arcOpen(gid){
  /* не даём молча потерять игру, которую ещё не сохранили */
  if(draftDirty()){
    if(!confirm('Текущая игра не сохранена в архив. Открыть другую и потерять её?')) return;
  }
  const g=archive.games.find(z=>(z.uid||z.gid)===gid || z.gid===gid);
  if(!g) return;
  /* игру открыли из профиля игрока: профиль закрываем, иначе он так и висел
     в «Игроках» вместо списка, а «ко всем игрокам» уже не срабатывало */
  if(period==='player') closeProfile(true);
  if(period!=='live'){ slots.period=snapState(); period='live'; }
  editingGid=gid; currentUid=g.uid||g.gid;
  cards=g.players.map(p=>blankCard({
    ...p,
    name:p.name, id:p.id, team:p.team, place:p.place, date:g.date, pid:p.pid||'',
    stats:Object.assign({},p.stats),
    awards:(p.awards||[]).map(a=>Object.assign({},a,{
      note:[GKCore.awardText(a),a.val].filter(Boolean).join(' — '),
      icon: a.life?(lifeIcon(a)||a.icon||'medal'):(MEDAL_ICON[String(a.name||'').toLowerCase()]||a.icon||'medal') })),
    hitsBy:p.hitsBy||{}, woundsBy:p.woundsBy||{}, dps:p.dps||0,
    ...(p.dmgTo?{dmgTo:p.dmgTo,dmgFrom:p.dmgFrom||{}}:{}), ...(p.ffBase?{ffBase:{...p.ffBase}}:{}),
    src:Object.assign({},p.stats), zoom:p.zoom??1,ox:p.ox??0,oy:p.oy??0,bg:p.bg||'blur',showNote:!!p.showNote,showAwards:p.showAwards!==false
  }));
  cur=0;
  Object.assign(game,Object.fromEntries(Object.entries(g).filter(([k])=>GAME_FIELDS.includes(k))));
  /* правило «по сильным дороже» — только если оно было у этой игры, а не у прошлой открытой */
  game.ff={...(game.ff||{}),strongFoes:!!(g.ff&&g.ff.strongFoes)};
  game.date=g.date; game.title=g.title||game.title;
  game.kind=g.kind||'open'; game.place=g.place||game.place; game.hours=g.hours||game.hours;
  game.cmpGame=g.cmpGame!==false; game.cmpAll=g.cmpAll!==false;
  game.teams=(g.teams&&g.teams.length?g.teams:game.teams).slice();
  Object.assign(game.scores,g.scores||{});
  game.rounds=JSON.parse(JSON.stringify(g.rounds||[]));
  game.roundStats=JSON.parse(JSON.stringify(g.roundStats||[]));
  game.kitNames={...(g.kitNames||{})};
  roundFoes=JSON.parse(JSON.stringify(g.roundFoes||[]));
  if(g.coef) Object.assign(game.coef,g.coef);
  migrateGame();
  sheet=g.sheet?{...g.sheet,items:Array.isArray(g.sheet.items)?g.sheet.items.map(a=>({...a})):collectAwards()}:{title:'Награды и отличия',sub:'Распределённые награды игры',items:collectAwards()};
  savedFingerprint=sceneFingerprint();
  renderList(); syncUI(); syncGameUI(); renderSheetList(); render(); save();
  refreshAnalysis();
  photoApply(n=>{ if(n){ renderList(); render(); } });
  goSec('game');
  toast(`Открыта игра от ${esc(g.date)}`);
}
/* Фото уходит в архив уже обрезанным по карточке, поэтому перед сохранением
   иногда нужно подождать: ждём только когда есть что обрезать. */
function photoNeedsBake(){
  return cards.some(c=>{ const ref=photoRecordRef(c); return ref&&photos[ref].src&&!photos[ref].locked; });
}
$('btnArcAdd').onclick=()=>{
  if(period!=='live'){ toast('Вернитесь к текущей игре'); return; }
  if(!cards.length){ toast('Сначала загрузите игру'); return; }
  if(!photoNeedsBake()) return saveToArchive();
  toast('Готовлю фото по размеру карточки…');
  bakeCards().then(()=>{ syncUI(); saveToArchive(); });
};
/* ---------- награды за всё время ----------
   Раздаём по всему архиву открытых игр в порядке дат (правила — GKCore.life):
   награда, полученная впервые, ложится на карточку той игры. Игру, где набор
   таких наград поменялся, отправляем на сервер заново — так их видят игроки.
   Новая игра или правка старой может сдвинуть награды и в других играх. */
function applyLifeAwards(){
  const open=archive.games.filter(g=>!g._deleted&&(g.kind||'open')==='open');
  const {events}=GKCore.life.timeline(open);
  const sig=list=>JSON.stringify(list.map(a=>a.lid+'|'+a.val+'|'+a.icon));
  const mine=(gid,p)=>(events.get(gid)||[]).filter(e=>e.key===GKCore.key(p)).map(e=>({...e.award}));
  const put=(p,want)=>{const had=(p.awards||[]).filter(a=>a.life);if(sig(had)===sig(want))return false;
    p.awards=(p.awards||[]).filter(a=>!a.life).concat(want);return true;};
  let any=false;
  open.forEach(g=>{let changed=false;(g.players||[]).forEach(p=>{if(put(p,mine(g.uid||g.docId,p)))changed=true;});
    /* Награды за всё время каждое устройство считает само, поэтому время правки
       не сдвигаем: иначе другое устройство видит игру «изменённой» и просит её
       синхронизировать. На сервер всё равно отправляем — для страницы игроков. */
    if(changed){g.sync='pending';any=true;}});
  if(any){arcSave();arcRender();queueSync();}
  /* открытая игра: те же награды и на её карточках; если она уже в архиве,
     это не несохранённая правка */
  if(currentUid&&period==='live'&&(game.kind||'open')==='open'&&cards.length){
    let ch=false;cards.forEach(c=>{if(put(c,mine(currentUid,c)))ch=true;});
    if(ch){if(archive.games.some(g=>g.uid===currentUid))savedFingerprint=sceneFingerprint();renderList();if(cur>=0)syncUI();render();}
  }
}
function saveToArchive(){
  bindProfiles();
  const snap=arcSnapshot();try{GKCore.validateGame(snap);}catch(e){toast(e.message);return;}snap.sync='pending';savedFingerprint=sceneFingerprint();
  /* правим ту же запись, что открыта, даже если поменяли дату или состав */
  let i=archive.games.findIndex(g=>g.uid===snap.uid);
  if(i>=0){
    /* адрес на сервере — только если игру туда уже отправляли: пустой адрес
       при отправке превращался в «удалить старую копию по пустому пути» */
    snap.docId=archive.games[i].docId||'';const pub=archive.games[i].published;snap.published=pub&&pub.id?pub:snap.docId?{id:snap.docId,col:COL(archive.games[i])}:undefined;snap.publishedKind=archive.games[i].kind||'open';snap.baseUpdatedAt=archive.games[i].baseUpdatedAt;
    archive.games[i]=snap; editingGid=snap.gid;
    toast('Игра в архиве обновлена');
  }
  else{ archive.games.push(snap); editingGid=snap.gid;
    toast(`Игра от ${snap.date} сохранена · всего игр: ${archive.games.length}`); }
  archive.games.sort((a,b)=>String(a.date).split('.').reverse().join('')
    .localeCompare(String(b.date).split('.').reverse().join('')));
  applyLifeAwards();
  arcSave(); arcRender(); archiveState(); renderHome(); renderList();
  const saved=archive.games.find(g=>g.uid===snap.uid);
  if(fbUser && saved) fbPushOne(saved,true).then(ok=>{ if(ok) arcRender(); });
  else if(!fbUser) toast('Сохранено на этом устройстве. Войдите в «Архиве», чтобы игра попала на сервер');
}
$('btnArcDel').onclick=()=>{const g=archive.games.find(g=>g.uid===currentUid);if(g)deleteGame(g);};
$('btnArcExport').onclick=async()=>{persistDraft();const data={...archive,v:2,profiles:players,photos,draft:store.get('gk_cards_v2')||await BIG.get('gk_cards_v2'),exportedAt:new Date().toISOString()};download(new Blob([JSON.stringify(data)],{type:'application/json'}),'ГорныйКот_полная_копия_'+safe(nowDate())+'.json');};
$('btnArcImport').onclick=()=>$('inArc').click();
$('inArc').onchange=e=>{
  const f=e.target.files[0]; if(!f) return;
  const rd=new FileReader();
  rd.onload=()=>{
    try{
      const d=JSON.parse(rd.result);
      GKCore.validateBackup(d);
      if(!confirm(`Восстановить / объединить копию: ${d.games.length} игр, ${Object.keys(d.profiles||{}).length} профилей, ${Object.keys(d.photos||{}).length} фото?`))return;
      let add=0, upd=0;
      Object.assign(players,d.profiles||{});Object.assign(photos,d.photos||{});archive.deleted=[...(archive.deleted||[]),...(d.deleted||[])];
      if(d.draft){const draft=typeof d.draft==='string'?d.draft:JSON.stringify(d.draft);store.set('gk_cards_v2',draft);}plSave();photoSave();
      d.games.forEach(g=>{
        if(!g.uid) g.uid=g.gid||newUid();
        if(archive.deleted.some(x=>x.uid===g.uid))return;g.sync='pending';
        const i=archive.games.findIndex(z=>(z.uid||z.gid)===(g.uid||g.gid));
        if(i<0){ archive.games.push(g); add++; }
        else if((g.updatedAt||0) > (archive.games[i].updatedAt||0)){ archive.games[i]=g; upd++; }
      });
      archive.games.sort((a,b)=>String(a.date).split('.').reverse().join('')
        .localeCompare(String(b.date).split('.').reverse().join('')));
      archive.games=archive.games.filter(g=>!archive.deleted.some(x=>x.uid===g.uid));plSync();arcSave();arcRender();renderHome();renderArcPlayers();queueSync();
      toast(add||upd ? `Добавлено: ${add}, обновлено: ${upd}` : 'Новых игр в файле нет');
      if(d.draft)restore().then(()=>{migrateGame();renderList();if(cur>=0)syncUI();syncGameUI();render();photoApply(()=>render());});
    }catch(err){toast('Импорт отменён: '+err.message);}
  };
  rd.readAsText(f); e.target.value='';
};

/* ============================================================
   СВОДКА ЗА ПЕРИОД: складываем игры из архива в одну таблицу
   ============================================================ */
let period='live', periodKind='open', liveState=null;

function parseDate(s){
  const m=String(s||'').match(/(\d{2})\.(\d{2})\.(\d{4})/);
  return m ? new Date(+m[3], +m[2]-1, +m[1]) : null;
}
function periodGames(){
  const [from,to]=GKCore.calendarRange(period);
  return archive.games.filter(g=>{
    if(periodKind!=='any' && (g.kind||'open')!==periodKind) return false;
    if(!from) return true;
    const d=parseDate(g.date);
    return !!d&&d>=from&&d<to;
  });
}
function aggregate(){
  const games=periodGames();
  dpsMap={};
  games.forEach(g=>g.players.forEach(p=>{
    if(p.dps) dpsMap[photoKey(p.name)]=Math.max(dpsMap[photoKey(p.name)]||0,p.dps);
  }));
  const by={};
  games.forEach(g=>{
    /* босс и прочие вне общих результатов в периодный зачёт не идут */
    g.players.filter(p=>!p.exclude).forEach(p=>{
      const key=keyOf(p);
      const a = by[key] || (by[key]={ name:p.name, pid:p.pid, team:p.team, games:0, rating:0,
        shots:0, hits:0, kills:0, deaths:0, dmg:0, taken:0, dps:0,
        flags:0, flagsIn:0, pts:0, ptsNear:0, fDmg:0, fKills:0, streak:0,
        hitsBy:{}, woundsBy:{}, best:0, bestDate:'' });
      const s=p.stats||{};
      a.games++;
      const r=nz(s.rating);
      a.rating+=r;
      if(r>a.best){ a.best=r; a.bestDate=g.date; }
      a.shots+=nz(s.shots);
      a.hits+=nz(s.acc)/100*nz(s.shots);
      a.kills+=nz(s.kills); a.deaths+=nz(s.deaths);
      a.dmg+=nz(s.dmg); a.taken+=nz(s.taken);
      a.dps=Math.max(a.dps,p.dps||0);
      ['flags','flagsIn','pts','ptsNear','fDmg','fKills'].forEach(k=>a[k]+=nz(s[k]));
      a.streak=Math.max(a.streak,nz(s.streak));   // мультикилл — не сумма, а лучший за период
      a.team=p.team;
      if(p.photoKey&&photos[p.photoKey]?.src)a.photoKey=p.photoKey;
      Object.entries(p.hitsBy||{}).forEach(([k,v])=>a.hitsBy[k]=(a.hitsBy[k]||0)+v);
      Object.entries(p.woundsBy||{}).forEach(([k,v])=>a.woundsBy[k]=(a.woundsBy[k]||0)+v);
    });
  });

  const list=Object.values(by).sort((x,y)=>y.rating-x.rating);
  return {games, cards: list.map((a,i)=>blankCard({
    name:plName(a.pid,a.name), pid:a.pid||'', photoKey:photoOf(a.name,a.pid)?a.pid:a.photoKey, team:a.team, place:i+1, id:'', date:'',
    gamesCount:a.games, best:a.best, bestDate:a.bestDate,
    manual:{rating:true, kd:true},
    stats:{
      rating: a.rating.toFixed(1).replace('.',','),
      acc: a.shots ? (a.hits/a.shots*100).toFixed(2).replace('.',',') : '0',
      shots:String(Math.round(a.shots)), kills:String(Math.round(a.kills)),
      deaths:String(Math.round(a.deaths)),
      kd: (a.deaths ? a.kills/a.deaths : a.kills).toFixed(2).replace('.',','),
      dmg:String(Math.round(a.dmg)), taken:String(Math.round(a.taken)),
      ...Object.fromEntries(['flags','flagsIn','pts','ptsNear','fDmg','fKills','streak'].filter(k=>a[k]>0).map(k=>[k,String(Math.round(a[k]))]))
    },
    exchanges:GKCore.exchangeHistory(games,a.pid||photoKey(a.name),players),
    dps:a.dps, hitsBy:a.hitsBy, woundsBy:a.woundsBy
  }))};
}
function periodLabel(){
  if(period==='month'||period==='previous-month')return GKCore.periodName(period);
  return {live:'Текущая игра', month:'Месяц', 'previous-month':'Прошлый месяц', '3m':'Сезон', all:'За всё время'}[period];
}
/* как заслугу видят игроки: без мест, «самый высокий», «больше всех» */
function monthlyAwardCriterion(a){ return GKCore.awardText(a); }
function applyPeriod(){
  const {games,cards:list}=aggregate();
  if(!list.length){
    cards=[]; cur=-1; sheet.items=[];
    $('periodInfo').textContent='За этот период в архиве нет игр';
    renderList(); renderSheetList(); render();
    return;
  }
  cards=list; cur=0;
  if(isMonthlyAwards()){game.evenAwards=true;game.oneAward=true;}
  game.title=`${periodLabel()} · ${periodKind==='private'?'приватные':periodKind==='open'?'открытые':'все'} игры`;
  game.date=GKCore.periodDates(period)||(games.length ? `${games[0].date} — ${games[games.length-1].date}` : '');
  game.periodGames=games.length;   // для шапки картинки итогов периода
  game.showScore=false; game.showRounds=false; game.showSum=false; game.showTable=true;
  sheet.title='Лучшие за период'; sheet.sub=game.title;
  loadPeriodCards();
  buildPeriodAwards();
  $('periodInfo').textContent=`Игр в сводке: ${games.length} · игроков: ${list.length}`;
  renderList(); syncUI(); syncGameUI(); renderSheetList(); render();
  photoApply(()=>{renderList();render();});
}
$('period').onchange=()=>{
  if($('period').value==='live'){ $('period').value=period==='live'?'month':period; return; }
  if(period==='live') slots.live=snapState();
  period=$('period').value; applyPeriod(); whatIsThis();
};
$('periodKind').onchange=()=>{ periodKind=$('periodKind').value;
  if(period!=='live'){ applyPeriod(); whatIsThis(); } };

/* ============================================================
   ТЕКСТ ИТОГОВ ДЛЯ ТЕЛЕГРАМА
   ============================================================ */
const BONUS_KEY='gk_bonus_v1';
const AWARD_EMOJI={
  'воин':'🏆','проклятый':'☠️','гробовщик':'💀','пацифист':'🕊',
  'камикадзе':'💣','заговорённый':'🍀','разрушитель':'💥','миротворец':'🤝',
  'меченый':'🛡','неуязвимый':'🦺','снайпер':'🎯','одноглазый':'🗯',
  'рэмбо':'🔫','экономный':'📦','доминатор':'⚔️','бро, тебе надо тренироваться':'🏋️',
  'знаменосец':'🚩','перехватчик':'🛑','импостер':'🔪','последний герой':'⭐'
};
let bonuses={
  'рэмбо':'+2 магазина, чтобы дольше не возвращаться за боезапасом',
  'гробовщик':'автоматическая перезарядка, чтобы ничто не отвлекало от прицела',
  'камикадзе':'+25 HP, чтобы дольше жил под обстрелом',
  'разрушитель':'+2 магазина, чтобы не раскрывать позицию, когда закончатся патроны',
  'меченый':'+25 HP, чтобы даже впитав много урона продолжал игру',
  'одноглазый':'+20% к боезапасу, чтобы компенсировать количеством выстрелов',
  'снайпер':'автоматическая перезарядка, чтобы ничто не отвлекало от прицела',
  'доминатор':'сохранение патронов при перезарядке, чтобы всегда быть с полным магазином',
  'проклятый':'+25 HP, чтобы реже умирала',
  'бро, тебе надо тренироваться':'+25 HP, чтобы реже умирал',
  'воин':'выбор любого оружия на следующей игре',
  /* награды «меньше всех» в итогах месяца: бонус впишите в «Бонусы за награды» */
  'пацифист':'', 'миротворец':'', 'неуязвимый':'', 'экономный':''
};
try{ const b=store.get(BONUS_KEY); if(b) bonuses=Object.assign(bonuses,JSON.parse(b)); }catch(e){}
if(bonuses['проклятый']==='+20 HP, чтобы реже умирал')bonuses['проклятый']='+25 HP, чтобы реже умирала';

const MONTHS=['января','февраля','марта','апреля','мая','июня',
  'июля','августа','сентября','октября','ноября','декабря'];
function periodTitle(){
  const games=periodGames();
  if(period==='all') return 'всё время';
  if(period==='3m') return 'сезон (три месяца)';
  const d=GKCore.calendarRange(period)[0]||(games.length?parseDate(games[games.length-1].date):new Date());
  return (d?MONTHS[d.getMonth()]:'месяц');
}
function buildTgText(){
  if(period==='live'){ toast('Выберите период — месяц, сезон или всё время'); return ''; }
  const games=periodGames();
  if(!games.length){ toast('В архиве нет игр за этот период'); return ''; }
  const people=new Set();
  games.forEach(g=>g.players.forEach(p=>people.add(keyOf(p))));
  const kindWord = periodKind==='private' ? 'приватных' : periodKind==='any' ? '' : 'открытых';

  const L=[];
  L.push(`🎯 Итоги ${kindWord} игр — ${periodTitle()}`.replace('  ',' '));
  L.push('');
  L.push(`За период у нас сыграло ${people.size} человек, проведено ${games.length} ${plural(games.length,'игра','игры','игр')}.`);
  const min=minGamesNow();
  if(min>1) L.push(`В зачёт наград идут те, кто отыграл ${min} ${plural(min,'игру','игры','игр')} и больше.`);
  L.push('Игроки с самыми выдающимися показателями получают бонусы на все игры следующего периода 👇');
  L.push('');

  sheet.items.forEach(a=>{
    const key=String(a.name||'').toLowerCase();
    const em=AWARD_EMOJI[key]||'🏅';
    L.push(`${em} ${a.name} — ${monthlyAwardCriterion(a).toLowerCase()}${a.val?' — '+a.val:''}`);
    L.push(a.player);
    const b=a.bonus??bonuses[key];
    if(b) L.push(`🏅 Награда: ${b}`);
    L.push('');
  });

  const top=[...cards].sort((a,b)=>nz(b.stats.rating)-nz(a.stats.rating)).slice(0,10);
  const next=GKCore.calendarRange(period)[1],nextName=next?next.toLocaleDateString('ru-RU',{month:'long'}):'следующем периоде';
  const nextIn=next?['январе','феврале','марте','апреле','мае','июне','июле','августе','сентябре','октябре','ноябре','декабре'][next.getMonth()]:'следующем периоде';
  L.push((period==='month'||period==='previous-month'?'Топы месяца':period==='3m'?'Топы сезона':'Лидеры рейтинга')+' получают скидки на участие в '+nextIn);
  L.push('📊 Топ-'+top.length+' по рейтингу');
  top.forEach((c,i)=>{if(i===0)L.push('30% —');if(i===3)L.push('20% —');if(i===7)L.push('10% —');L.push((i+1)+'. '+c.name+' — '+c.stats.rating);});
  L.push('','Бонусы действуют во всех играх '+(period==='month'||period==='previous-month'?MONTHS[next.getMonth()]:'следующего периода')+'.','Поздравляю всех, кто взял награды. Кто не взял — приходите, чтобы взять!');
  return L.join('\n');
}
function plural(n,one,few,many){
  const a=n%10, b=n%100;
  if(a===1&&b!==11) return one;
  if(a>=2&&a<=4&&(b<10||b>=20)) return few;
  return many;
}
$('btnTgText').onclick=()=>{ const t=buildTgText(); if(t){ $('tgOut').value=t; toast('Текст готов'); } };
$('btnTgCopy').onclick=async()=>{
  const t=$('tgOut').value; if(!t){ toast('Сначала соберите текст'); return; }
  try{ await navigator.clipboard.writeText(t); toast('Скопировано'); }
  catch(e){ $('tgOut').select(); toast('Выделено — скопируйте вручную'); }
};
$('btnTgBonus').onclick=()=>{
 const d=dialogShell('Бонусы за награды');Object.entries(bonuses).forEach(([key,value])=>{const label=document.createElement('label');label.className='bonus-field';label.textContent=key;const input=document.createElement('textarea');input.value=value;input.rows=2;input.oninput=()=>{bonuses[key]=input.value;store.set(BONUS_KEY,JSON.stringify(bonuses));};label.append(input);d.append(label);});d.append(actionButton('Готово',()=>d.close()));d.showModal();
};
$('btnPeriodAwards').onclick=openAwardsEditor;
$('btnEditSheet').onclick=openAwardsEditor;

$('noAwards').addEventListener('input',()=>{
  game.noAwards=$('noAwards').value.split(',').map(s=>s.trim()).filter(Boolean);
  if(cards.length){ recalcAwards(); renderList(); syncUI(); renderSheetList(); render(); }
  save();
});
$('topN').addEventListener('input',()=>{ game.topN=$('topN').value; render(); save(); });
[['minMonth','month'],['minSeason','season'],['minAll','all']].forEach(pair=>{
  $(pair[0]).addEventListener('input',()=>{
    game.minGames=Object.assign({month:2,season:5,all:5},game.minGames||{});
    game.minGames[pair[1]]=nz($(pair[0]).value);
    if(cards.length && period!=='live'){
      recalcAwards(); renderList(); syncUI(); renderSheetList(); render();
    }
    save();
  });
});

/* ---------- выгрузка в .xlsx ---------- */
$('btnExport').onclick=async()=>{
  try{await GKRuntime.library('xlsx');}catch(e){toast(e.message);return;}
  if(!cards.length){ toast('Сначала загрузите отчёт'); return; }
  const src = pdfData ? pdfData.players : null;

  /* лист под вашу таблицу: колонка A пустая, данные с B — как в блоке игры */
  const a1=[['', 'Рейтинг','ID','Цвет','Имя','Точность','Выстрелы','Убийства','Смерти','УронН','УронП','K/D']];
  [...cards].sort((x,y)=>(+x.id||0)-(+y.id||0)).forEach(c=>{
    const s=c.stats||{};
    const kd=c.manual?.kd?numOf(s.kd):GKCore.kd(s);
    a1.push(['', numOf(s.rating), +c.id||c.id, TEAM_RU[c.team]||'', c.name,
      numOf(s.acc), numOf(s.shots),numOf(s.kills),numOf(s.deaths),
      numOf(s.dmg),numOf(s.taken),kd]);
  });

  /* всё, что есть в отчёте, включая то, чего нет в вашей таблице */
  const a2=[['ID','Имя','Цвет','Оружие','Рейтинг','Точность','Выстрелы','Всего попаданий',
    'Урон за выстрел','Нанесено урона','Убийств','Всего ранений','Смертей','Получено урона',
    'Медик-комплекты','Пополнено боезапасов','Наработка','K/D']];
  if(src) [...src].sort((x,y)=>(+x.id||0)-(+y.id||0)).forEach(p=>{
    a2.push([+p.id||p.id, p.name, TEAM_RU[p.team]||'', p.weapon||'', p.rating, p.acc, p.shots,
      p.hits, p.dps, p.dmg, p.kills, p.wounds, p.deaths, p.taken, p.medkits, p.ammo, p.time,
      p.deaths ? p.kills/p.deaths : p.kills]);
  });

  const a3=[['Критерий','Значение','Имя','Медаль']];
  sheet.items.forEach(it=>a3.push([GKCore.awardText(it),it.val,it.player,it.name]));

  const wb=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a1), 'Для таблицы');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a2), 'Полные данные');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a3), 'Медали');
  XLSX.writeFile(wb, `Игра_${safe(game.date||nowDate())}.xlsx`);
  toast('Файл готов. Лист «Для таблицы» — колонки B…L, вставляйте в блок игры');
};

/* ---------- фото ---------- */
/* Большие снимки с телефона ужимаем, иначе браузер съедает всю память */
const MAX_SIDE = 1800;
function loadImageTo(card,src,cb){
  const mode=period;
  const im=new Image();
  im.onload=()=>{
    let scale=Math.min(1,MAX_SIDE/Math.max(im.width,im.height)),quality=.88,out;
    const cn=document.createElement('canvas');
    do{cn.width=Math.max(1,Math.round(im.width*scale));cn.height=Math.max(1,Math.round(im.height*scale));cn.getContext('2d').drawImage(im,0,0,cn.width,cn.height);out=cn.toDataURL('image/jpeg',quality);if(out.length>800000){if(quality>.55)quality-=.1;else scale*=.8;}}while(out.length>800000&&scale>.05);
    const img=new Image();img.onload=()=>{if(period!==mode)return;card.img=img;card.imgSrc=out;card.photoSource='game-upload';if(period==='live')card.photoKey='photo-'+newUid();card.zoom=1;card.ox=0;card.oy=0;photoRemember(card);cb&&cb();};img.src=out;
  };
  im.onerror=()=>toast('Не удалось прочитать фотографию');
  im.src=src;
}
$('btnPhoto1').onclick=()=>$('inPhoto1').click();
$('btnPhotoUnlock').onclick=()=>{
  if(cur<0)return;
  const ref=photoRecordRef(cards[cur]);
  if(!ref){ toast('У этой карточки нет сохранённого фото'); return; }
  photos[ref].locked=false; photoSave(); syncUI();
  toast('Фото снова можно двигать и масштабировать');
};
$('inProfilePhoto').onchange=e=>{
  const file=e.target.files[0],pid=profileKey,name=profileName;e.target.value='';if(!file||period!=='player')return;
  const rd=new FileReader();rd.onload=()=>{if(period!=='player'||profileKey!==pid)return;loadImageTo(blankCard({pid,name}),rd.result,()=>{if(profileKey===pid){refreshProfile();renderProfileBox();}});};rd.readAsDataURL(file);
};
$('btnProfilePhotoToGame').onclick=async()=>{
  if(period!=='live'||cur<0)return;const card=cards[cur];
  if(!photoOf(card.name,card.pid)?.src&&fbDb){const M=await syncMetaLoad();if(await loadCloudPhoto(card.pid||photoKey(card.name),card.name,M)){syncMetaSave();photoPersist();}}
  if(period!=='live'||!cards.includes(card))return;
  const ph=photoOf(card.name,card.pid);if(!ph?.src){toast('В общей карточке пока нет фото');return;}
  const im=new Image();im.onload=()=>{if(period!=='live'||!cards.includes(card))return;card.img=im;card.imgSrc=ph.src;card.photoSource='game-upload';card.photoKey='photo-'+newUid();card.zoom=ph.zoom??1;card.ox=ph.ox??0;card.oy=ph.oy??0;photoRemember(card);syncUI();render();renderList();};im.src=ph.src;
};
$('inPhoto1').onchange=e=>{
  const f=e.target.files[0]; if(!f||cur<0) return;
  const rd=new FileReader(); rd.onload=()=>loadImageTo(cards[cur],rd.result,()=>{render();renderList();});
  rd.readAsDataURL(f); e.target.value='';
};
$('btnLogo').onclick=()=>$('inLogo').click();
$('inLogo').onchange=e=>{
  const f=e.target.files[0]; if(!f) return;
  const rd=new FileReader(); rd.onload=()=>{ const im=new Image(); im.onload=()=>{logoImg=im;render();}; im.src=rd.result; };
  rd.readAsDataURL(f); e.target.value='';
};

let dragDepth=0;
window.addEventListener('dragenter',e=>{ e.preventDefault(); if(++dragDepth===1) $('drop').classList.add('on'); });
window.addEventListener('dragover',e=>e.preventDefault());
window.addEventListener('dragleave',()=>{ if(--dragDepth<=0){dragDepth=0;$('drop').classList.remove('on');} });
window.addEventListener('drop',e=>{
  e.preventDefault(); dragDepth=0; $('drop').classList.remove('on');
  const f=[...e.dataTransfer.files].find(x=>x.type.startsWith('image/'));
  if(!f) return;
  if(cur<0){ cards.push(blankCard()); cur=cards.length-1; }
  const rd=new FileReader(); rd.onload=()=>loadImageTo(cards[cur],rd.result,()=>{render();renderList();syncUI();});
  rd.readAsDataURL(f);
});

const cv=$('preview');
const pts=new Map();
let dragging=false, sx=0, sy=0, ox0=0, oy0=0, pinch0=0, zoom0=1;
function scaleFactor(){ return W / cv.getBoundingClientRect().width; }
function dist(){
  const a=[...pts.values()];
  return Math.hypot(a[0].x-a[1].x, a[0].y-a[1].y);
}
cv.addEventListener('pointerdown',e=>{
  if(view!=='card'||cur<0||!cards[cur].img) return;
  if(photoLocked(cards[cur])) return;
  cv.setPointerCapture(e.pointerId);
  pts.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pts.size===2){ dragging=false; pinch0=dist(); zoom0=cards[cur].zoom; }
  else { dragging=true; cv.classList.add('drag');
    sx=e.clientX; sy=e.clientY; ox0=cards[cur].ox; oy0=cards[cur].oy; }
});
cv.addEventListener('pointermove',e=>{
  if(!pts.has(e.pointerId)) return;
  pts.set(e.pointerId,{x:e.clientX,y:e.clientY});
  const c=cards[cur]; if(!c) return;
  if(pts.size===2 && pinch0){
    const k=dist()/pinch0;
    c.zoom=Math.min(3.5,Math.max(0.3,zoom0*k));
    $('fZoom').value=c.zoom; render(); return;
  }
  if(dragging){
    const k=scaleFactor();
    c.ox=ox0+(e.clientX-sx)*k; c.oy=oy0+(e.clientY-sy)*k; render();
  }
});
function endPointer(e){
  pts.delete(e.pointerId);
  if(pts.size<2) pinch0=0;
  if(!pts.size){ dragging=false; cv.classList.remove('drag'); }
}
cv.addEventListener('pointerup',e=>{ endPointer(e); rememberFrame(); });
cv.addEventListener('pointercancel',endPointer);
cv.addEventListener('wheel',e=>{
  if(view!=='card'||cur<0||!cards[cur].img) return;
  if(photoLocked(cards[cur])) return;
  e.preventDefault();
  const c=cards[cur];
  c.zoom=Math.min(3.5,Math.max(0.3,c.zoom*(e.deltaY<0?1.06:0.94)));
  $('fZoom').value=c.zoom; render(); rememberFrame();
},{passive:false});
cv.style.touchAction='none';

/* двойное касание по карточке сбрасывает кадр */
cv.addEventListener('dblclick',()=>{
  if(cur<0||!cards[cur].img||photoLocked(cards[cur])) return;
  const c=cards[cur]; c.zoom=1; c.ox=0; c.oy=0;
  $('fZoom').value=1; render(); rememberFrame();
});

/* ---------- экспорт ---------- */
const safe=s=>String(s).replace(/[\\/:*?"<>|]/g,'-').trim();
function cardFile(c){ return `ГК_${safe(c.date||'')}_${String(c.place).padStart(2,'0')}место_${safe(c.name)}.png`; }
function renderTo(fn){
  const cn=document.createElement('canvas'); cn.width=W; cn.height=H;
  fn(cn.getContext('2d'));
  return new Promise(res=>cn.toBlob(res,'image/png'));
}
function download(blob,name){
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=name; a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),4000);
}
$('btnPng').onclick=async()=>{
  await GKRenderer.ready();
  await new Promise(resolve=>photoApply(resolve));
  if(view==='card'){ if(cur<0)return; download(await renderTo(c=>drawCard(c,cards[cur])), cardFile(cards[cur])); }
  else if(view==='summary') download(await renderTo(drawSummary), `ГК_${safe(game.date)}_итоги.png`);
  else download(await renderTo(drawSheet), `ГК_${safe(game.date)}_награды.png`);
};
$('btnAll').onclick=async()=>{
  try{await GKRuntime.library('zip');await GKRenderer.ready();}catch(e){toast(e.message);return;}
  if(!cards.length) return;
  await new Promise(resolve=>photoApply(resolve));
  toast('Собираю картинки…');
  const files=[];
  const usedNames=new Set();
  for(const c of cards){const base=cardFile(c);let name=base,index=2;while(usedNames.has(name))name=base.replace(/\.png$/,`_${index++}.png`);usedNames.add(name);files.push([name,await renderTo(x=>drawCard(x,c))]);}
  files.push([`ГК_${safe(game.date)}_итоги.png`, await renderTo(drawSummary)]);
  if(sheet.items.length) files.push([`ГК_${safe(game.date)}_награды.png`, await renderTo(drawSheet)]);
  if(window.JSZip){
    const zip=new JSZip(); files.forEach(([n,b])=>zip.file(n,b));
    download(await zip.generateAsync({type:'blob'}), `Горный_Кот_${safe(game.date)}.zip`);
  }else{
    for(const [n,b] of files){ download(b,n); await new Promise(r=>setTimeout(r,400)); }
  }
  toast(`Готово: ${files.length} картинок`);
};

/* ============================================================
   БОЛЬШИЕ ДАННЫЕ — в IndexedDB: архив и фотографии там не упираются
   в тесный лимит и не теряются при переполнении.
   ============================================================ */
const {BIG,store}=GKStorage;

/* ---------- отмена действия ---------- */
let undoStack=[], lastSnap=null, lastPush=0;
function snapState(){
  return {
    currentUid,editingGid,savedFingerprint,
    cards: cards.map(c=>Object.assign({},c,{
      stats:Object.assign({},c.stats),
      awards:(c.awards||[]).map(a=>Object.assign({},a)),
      manual:Object.assign({},c.manual||{}),
      src:c.src?Object.assign({},c.src):null })),
    cur,
    game: JSON.parse(JSON.stringify(game)),
    roundFoes: JSON.parse(JSON.stringify(roundFoes)),
    sheet:{ title:sheet.title, sub:sheet.sub, items:sheet.items.map(i=>Object.assign({},i)) }
  };
}
function undo(){
  const s=undoStack.pop();
  if(!s){ toast('Отменять нечего'); return; }
  cards=s.cards;cur=s.cur;currentUid=s.currentUid;editingGid=s.editingGid;savedFingerprint=s.savedFingerprint||'';
  Object.keys(game).forEach(k=>delete game[k]); Object.assign(game,s.game);
  roundFoes=s.roundFoes||[];
  sheet=s.sheet;
  lastSnap=snapState(); lastPush=Date.now();
  renderList(); if(cur>=0) syncUI(); syncGameUI(); renderSheetList(); render();
  persistDraft();archiveState();refreshAnalysis();
  toast(`Отменено${undoStack.length?' · шагов назад: '+undoStack.length:''}`);
}
$('btnUndo').onclick=undo;
window.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='z'&&!e.target.closest('input,textarea,[contenteditable]')){ e.preventDefault(); undo(); }
});

/* ---------- автосохранение ---------- */
let saveT=null;
function save(){
  savePeriodCards();
  const now=Date.now();if(lastSnap&&now-lastPush>900){undoStack.push(lastSnap);lastPush=now;if(undoStack.length>50)undoStack.shift();}lastSnap=snapState();clearTimeout(saveT);saveT=setTimeout(persistDraft,600);archiveState();
}
async function restore(){
  try{const raw=store.get('gk_cards_v2')||await BIG.get('gk_cards_v2');if(!raw)return false;const d=typeof raw==='string'?JSON.parse(raw):raw;if(!Array.isArray(d.cards))return false;cards=d.cards.map(c=>blankCard(c));cur=cards.length?Math.min(d.cur??0,cards.length-1):-1;if(d.game)Object.assign(game,d.game);if(d.sheet)Object.assign(sheet,d.sheet);roundFoes=d.roundFoes||[];currentUid=d.currentUid||null;editingGid=d.editingGid||null;savedFingerprint=d.savedFingerprint||'';return true;}catch(e){return false;}
}

/* ============================================================
   ОБЩАЯ БАЗА НА FIREBASE
   Читать может кто угодно, писать — только ведущий после входа.
   ============================================================ */

let fbDb=null, fbUser=null;


function fbState(text){ $('fbInfo').textContent=text; }

async function fbInit(){
  try{await GKRuntime.firebase(true);}catch(e){fbState('Нет связи с сервером — доступен локальный архив');return;}
  if(!window.firebase){ fbState('Нет связи с сервером — работает только архив в браузере'); return; }
  try{
    firebase.initializeApp(FB_CONFIG);
    fbDb=firebase.firestore();
    firebase.auth().onAuthStateChanged(u=>{
      fbUser=u;
      $('fbLoginBox').classList.toggle('hidden',!!u);
      $('fbSyncBox').classList.toggle('hidden',!u);
      fbState(u ? 'Вы вошли как '+u.email : 'Смотреть базу можно без входа, выгружать — только ведущему');
      if(typeof schedRender==='function') schedRender();
      /* Загрузка с сервера — одна на запуск: этот обработчик срабатывает сразу при
         старте (вошёл ведущий или нет) и потом при входе и выходе. Раньше загрузка
         шла ещё и отдельно при старте — у ведущего база читалась дважды. */
      const pulled=fbPull(true);
      if(u) pulled.then(async()=>{arcRender();
        /* разбор архива пересчитываем один раз после обновления приложения:
           меняются только правила разбора, а не сами игры */
        if(store.get('gk_an_done')!==APP_VERSION){await refreshArchiveAnalysis();store.set('gk_an_done',APP_VERSION);}
        refreshNormsOnce();if(archive.games.some(g=>g.sync==='pending'))queueSync();});
    });
    if(typeof schedStart==='function') schedStart();
  }catch(e){ console.warn(e); fbState('Сервер недоступен'); }
}

/* Ограничение попыток входа. Пока идёт запрос, кнопка не нажимается; после трёх
   неудач подряд — пауза 30 секунд, дальше каждая неудача удваивает её, до 15 минут.
   Счёт хранится на устройстве и сбрасывается после удачного входа. Это защита от
   случайных и простых повторов из приложения; сам Firebase вдобавок ограничивает
   частые неудачные входы на своей стороне (ошибка too-many-requests). */
const LOGIN_KEY='gk_login_tries', LOGIN_FREE=3, LOGIN_PAUSE=30e3, LOGIN_MAX=15*60e3;
const loginState=()=>{ try{ return JSON.parse(store.get(LOGIN_KEY)||'')||{fails:0,until:0}; }catch(e){ return {fails:0,until:0}; } };
const loginWait=()=>Math.max(0,loginState().until-Date.now());
const loginLeft=ms=>{ const s=Math.ceil(ms/1000); return s<60?s+' '+plural(s,'секунду','секунды','секунд'):Math.ceil(s/60)+' '+plural(Math.ceil(s/60),'минуту','минуты','минут'); };
const LOGIN_ERR={'auth/invalid-credential':'неверная почта или пароль','auth/wrong-password':'неверная почта или пароль',
  'auth/user-not-found':'неверная почта или пароль','auth/invalid-email':'почта записана с ошибкой',
  'auth/too-many-requests':'слишком много попыток, сервер временно закрыл вход — подождите несколько минут',
  'auth/network-request-failed':'нет связи с сервером','auth/user-disabled':'эта учётная запись отключена'};
let loginBusy=false;
$('btnFbLogin').onclick=async()=>{
  if(loginBusy) return;
  const wait=loginWait();
  if(wait){ toast('Слишком много неудачных попыток. Попробуйте через '+loginLeft(wait)); return; }
  const mail=$('fbMail').value.trim(), pass=$('fbPass').value;
  if(!mail||!pass){ toast('Введите почту и пароль'); return; }
  if(!window.firebase||!firebase.apps.length){ toast('Нет связи с сервером'); return; }
  loginBusy=true; $('btnFbLogin').disabled=true;
  try{
    await firebase.auth().signInWithEmailAndPassword(mail,pass);
    $('fbPass').value=''; store.del(LOGIN_KEY);
    toast('Вход выполнен');
  }catch(e){
    /* нет связи — не попытка подбора, паузу не копим */
    if(e.code!=='auth/network-request-failed'){
      const st=loginState(); st.fails++;
      if(st.fails>=LOGIN_FREE) st.until=Date.now()+Math.min(LOGIN_MAX,LOGIN_PAUSE*2**(st.fails-LOGIN_FREE));
      store.set(LOGIN_KEY,JSON.stringify(st));
    }
    const w=loginWait();
    toast('Не вышло: '+(LOGIN_ERR[e.code]||e.code||e.message)+(w?'. Следующая попытка — через '+loginLeft(w):''));
  }finally{ loginBusy=false; $('btnFbLogin').disabled=false; }
};
$('btnFbLogout').onclick=()=>firebase.auth().signOut();

const COL = g => (g.kind==='private' ? 'private' : 'games');

/* Средние по всем играм того же типа. Кладём их в сам документ игры,
   чтобы страница игрока могла показать сравнение, не имея доступа к базе. */
/* Средние по всем играм этого вида — для «А как у всех». Для игры, которую
   публикуем, ещё и средние по каждому типу оружия и по каждому ID комплекта,
   что в ней есть: игроку интересно, хорошо ли он играл именно с этим
   автоматом. Считаем у ведущего — у него весь архив, а странице игроков
   пришлось бы ради этого грузить все игры. */
const kitIds=p=>String(p.id??'').split('+').map(s=>s.trim()).filter(Boolean);
/* Средние по оружию и комплекту появились в V1.12 и лежат в каждой опубликованной
   игре. У игр, выложенных раньше, их нет, поэтому после входа ведущего один раз
   переотправляем все игры. Время правки не трогаем: для других устройств игра
   не меняется, на сервере просто появляются средние.
   V1.15.5: так же один раз — чтобы в каждой игре лежали её четыре интересных факта. */
async function refreshNormsOnce(){
  if(store.get('gk_norms_v')==='5'||!fbUser)return;
  const list=archive.games.filter(g=>g.sync==='synced');
  if(list.length){
    list.forEach(g=>{ g.sync='pending'; });arcSave();arcRender();
    toast('Обновляю игры на сервере: средние и интересные факты · игр: '+list.length);
    await fbPush(true);
  }
  if(!archive.games.some(g=>g.sync!=='synced'))store.set('gk_norms_v','5');
}
function normsFor(kind,only){
  const blank=()=>({n:0,games:0,rating:0,shots:0,hits:0,kills:0,deaths:0,dmg:0,taken:0,hours:0});
  const acc=blank(),weapon={},kit={},place={};
  const wantW=new Set((only?.players||[]).map(p=>GKCore.weaponKey(p.weapon)).filter(Boolean));
  const wantK=new Set((only?.players||[]).flatMap(kitIds));
  /* Локация игры — фильтр сравнения: те же средние (все, оружие, автомат), но только
     по играм на этой площадке. Лежат в place[локация] со своими weapon и kit. */
  const placeKey=x=>GKCore.norm(x||''),wantP=placeKey(only?.place);
  const add=(a,g,s)=>{
    a.n++;
    a.rating+=nz(s.rating); a.shots+=nz(s.shots);
    a.hits+=nz(s.acc)/100*nz(s.shots);
    a.kills+=nz(s.kills); a.deaths+=nz(s.deaths);
    a.dmg+=nz(s.dmg); a.taken+=nz(s.taken);
    a.hours+=nz(g.hours)||2;
  };
  /* одна выборка: общие средние, по оружию и по автомату — в ней игра считается один раз */
  const tally=(box,g)=>{
    box.all.games++;
    const seenW=new Set(),seenK=new Set();
    (g.players||[]).forEach(p=>{
      const s=p.stats||{};
      add(box.all,g,s);
      if(p.exclude)return;                 // у босса и инструктора оружие особое
      const w=GKCore.weaponKey(p.weapon);
      if(w&&wantW.has(w)){const a=box.weapon[w]||(box.weapon[w]=blank());add(a,g,s);if(!seenW.has(w)){seenW.add(w);a.games++;}}
      kitIds(p).filter(id=>wantK.has(id)).forEach(id=>{const a=box.kit[id]||(box.kit[id]=blank());add(a,g,s);if(!seenK.has(id)){seenK.add(id);a.games++;}});
    });
  };
  const here=wantP?Object.assign(blank(),{weapon:{},kit:{}}):null;
  archive.games.filter(g=>(g.kind||'open')===kind).forEach(g=>{
    tally({all:acc,weapon,kit},g);
    if(here&&placeKey(g.place)===wantP)tally({all:here,weapon:here.weapon,kit:here.kit},g);
  });
  if(here&&here.games)place[wantP]=here;
  if(only)Object.assign(acc,{weapon,kit,place});
  return acc;
}

/* выгружаем одну игру — вызывается сразу после сохранения в архив */


/* фото игроков — отдельной коллекцией, чтобы страница по ссылке их показала */




$('btnFbPush').onclick=()=>fbPush(false);
$('btnFbPull').onclick=()=>fbPull(false);

/* ---------- сворачиваемые блоки ---------- */
function accordion(root, openFirst){
  if(!root) return;
  [...root.querySelectorAll('h3')].forEach((hd,i)=>{
    if(hd.classList.contains('acc')) return;
    const items=[];
    let n=hd.nextElementSibling;
    while(n && n.tagName!=='H3'){ items.push(n); n=n.nextElementSibling; }
    hd.classList.add('acc');
    const apply=closed=>items.forEach(el=>el.style.display=closed?'none':'');
    hd.onclick=()=>apply(hd.classList.toggle('closed'));
    if(openFirst && i>0){ hd.classList.add('closed'); apply(true); }
  });
}
function setupAccordions(){
  accordion($('edCard'),true); accordion($('edSummary'),true); accordion($('edSheet'),true);
  accordion(document.querySelector('.sec[data-s="game"] .col.left'),true);
  accordion(document.querySelector('.sec[data-s="arc"] .col.one'),false);
}

/* ---------- сохранена ли игра в архив ---------- */
let editingGid=null;
function archiveState(){
 const bar=$('saveBar');if(!bar)return;if(period!=='live'||!cards.length){bar.style.display='none';if(typeof gameHead==='function')gameHead();return;}bar.style.display='flex';
 const saved=archive.games.find(g=>g.uid===currentUid),dirty=draftDirty();$('saveDot').classList.toggle('ok',!!saved&&!dirty);$('saveText').textContent=!saved?'Игра не сохранена в архив':dirty?'Есть изменения — обновите архив':saved.sync==='synced'?'В архиве и на сервере':'В архиве · '+(saved.sync==='error'?'ошибка отправки':'ожидает синхронизации');$('btnQuickSave').textContent=saved?'Обновить':'Сохранить';
 if(typeof gameHead==='function') gameHead();
}
$('btnQuickSave').onclick=()=>$('btnArcAdd').click();
$('fabPng').onclick=()=>$('btnPng').click();

/* ============================================================
   ПРОФИЛЬ ИГРОКА: его результаты за выбранный отрезок времени
   ============================================================ */
let profileName=null, profileKey=null, backMode=null;
const SEASONS=[['winter','Зима',[11,0,1]],['spring','Весна',[2,3,4]],
               ['summer','Лето',[5,6,7]],['autumn','Осень',[8,9,10]]];

function monthName(i){ return ['январь','февраль','март','апрель','май','июнь',
  'июль','август','сентябрь','октябрь','ноябрь','декабрь'][i]; }

/* Список строится заново, когда сменился месяц: значения пунктов — «этот месяц»,
   «месяц назад» и т. д., и старые подписи после смены месяца врали бы. */
function buildPeriodOptions(){
  const sel=$('profPeriod'); if(!sel) return false;
  const now=GKCore.calendarRange('month')[0], y=now.getFullYear(), m=now.getMonth(), stamp=y+'-'+m;
  if(sel.dataset.ready===stamp) return false;
  const keep=sel.value; sel.innerHTML='';
  const add=(v,t)=>{ const o=document.createElement('option'); o.value=v; o.textContent=t; sel.appendChild(o); };
  add('all','За всё время');
  add('m:0',`Этот месяц · ${monthName(m)}`);
  for(let k=1;k<=3;k++){
    const d=new Date(y,m-k,1);
    add(`m:${k}`,`${k===1?'Прошлый месяц · ':''}${monthName(d.getMonth())} ${d.getFullYear()}`);
  }
  add('3m','Текущий сезон');
  /* четыре последних сезона */
  for(let k=0;k<4;k++){
    const d=new Date(y,m-k*3,1);
    const s=SEASONS.find(x=>x[2].includes(d.getMonth()));
    const yy = (s[0]==='winter' && d.getMonth()===11) ? d.getFullYear()+1 : d.getFullYear();
    const v=`s:${s[0]}:${yy}`;
    if(![...sel.options].some(o=>o.value===v)) add(v,`${s[1]} ${yy}`);
  }
  add('custom','Свой период');
  if(keep&&[...sel.options].some(o=>o.value===keep)) sel.value=keep;
  const was=sel.dataset.ready; sel.dataset.ready=stamp;
  return !!was;
}

function profRange(){
  const v=$('profPeriod').value||'all';
  const now=GKCore.calendarRange('month')[0], y=now.getFullYear(), m=now.getMonth();
  if(v==='all') return [null,null];
  if(v==='3m')return GKCore.calendarRange('3m');
  if(v.startsWith('m:')){
    const k=+v.slice(2);
    return [new Date(y,m-k,1), new Date(y,m-k+1,1)];
  }
  if(v.startsWith('s:')){
    const [,name,yy]=v.split(':');
    const s=SEASONS.find(x=>x[0]===name);
    if(name==='winter') return [new Date(+yy-1,11,1), new Date(+yy,2,1)];
    return [new Date(+yy,s[2][0],1), new Date(+yy,s[2][2]+1,1)];
  }
  if(v==='custom'){
    const pd=s=>{ const d=parseDate(s); return d||null; };
    const t=pd($('profTo').value);
    if(t) t.setDate(t.getDate()+1);
    return [pd($('profFrom').value), t];
  }
  return [null,null];
}

function profAllGames(){
  const [from,to]=profRange();
  const kind=$('profKind').value;
  return archive.games.filter(g=>{
    if(kind!=='any' && (g.kind||'open')!==kind) return false;
    const d=parseDate(g.date);
    if(from && d && d<from) return false;
    if(to && d && d>=to) return false;
    return true;
  });
}
/* место игрока в общем рейтинге за тот же отрезок; вне общих результатов — не в счёт */
function profRank(){
  const by={};
  profAllGames().forEach(g=>g.players.filter(p=>!p.exclude).forEach(p=>{
    const k=keyOf(p);
    by[k]=(by[k]||0)+nz((p.stats||{}).rating);
  }));
  const list=Object.entries(by).sort((a,b)=>b[1]-a[1]);
  const i=list.findIndex(x=>x[0]===profileKey);
  return {place: i<0?0:i+1, total:list.length};
}

/* победы в играх и раундах */
function profWins(games){
  const key=profileKey;
  let win=0, lose=0, draw=0, rw=0, rt=0;
  games.forEach(g=>{
    const me=g.players.find(x=>keyOf(x)===key&&!x.exclude); if(!me) return;
    /* те же правила, что у достижений на странице игроков: команда — та, за
       которую играл больше раундов; выключенные раунды и ничьи раундов не в счёт */
    const L=GKCore.life,team=L.teamsOf(g,me).main,res=L.gameResult(g,team);
    const sc=g.scores||{},filled=(g.teams||Object.keys(sc)).some(t=>nz(sc[t])>0);
    if(res===true) win++; else if(res===false) lose++; else if(filled) draw++;
    const rr=L.roundResults(g,me); rw+=rr.w; rt+=rr.w+rr.l;
  });
  return {win,lose,draw,played:win+lose+draw,rw,rt};
}

function profGamesList(){
  const [from,to]=profRange();
  const kind=$('profKind').value;
  const key=profileKey;
  return archive.games.filter(g=>{
    if(kind!=='any' && (g.kind||'open')!==kind) return false;
    const d=parseDate(g.date);
    if(from && d && d<from) return false;
    if(to && d && d>=to) return false;
    return g.players.some(p=>keyOf(p)===key&&!p.exclude);
  }).sort((a,b)=>cmpDate(a.date,b.date));
}

/* складываем игры игрока в одну карточку */
function buildProfileCard(games){
  const key=profileKey;
  const a={shots:0,hits:0,kills:0,deaths:0,dmg:0,taken:0,rating:0,dps:0,
           hitsBy:{},woundsBy:{},medals:{},team:'green',name:profileName,best:0,bestDate:''};
  games.forEach(g=>{
    const p=g.players.find(x=>keyOf(x)===key); if(!p) return;
    const s=p.stats||{};
    const r=nz(s.rating);
    a.rating+=r; if(r>a.best){ a.best=r; a.bestDate=g.date; }
    a.shots+=nz(s.shots); a.hits+=nz(s.acc)/100*nz(s.shots);
    a.kills+=nz(s.kills); a.deaths+=nz(s.deaths);
    a.dmg+=nz(s.dmg); a.taken+=nz(s.taken);
    a.dps=Math.max(a.dps,p.dps||0); a.team=p.team||a.team; a.name=plName(p.pid,p.name);
    Object.entries(p.hitsBy||{}).forEach(([k,v])=>a.hitsBy[k]=(a.hitsBy[k]||0)+v);
    Object.entries(p.woundsBy||{}).forEach(([k,v])=>a.woundsBy[k]=(a.woundsBy[k]||0)+v);
    GKCore.earnedFor(g,p).forEach(w=>GKCore.tallyMedal(a.medals,w));
  });
  const awards=Object.entries(a.medals).sort((x,y)=>y[1]-x[1])
    .map(([nm,c])=>({name:nm, count:c,
      icon: MEDAL_ICON[nm.toLowerCase()]||'medal'}));
  const rank=profRank();
  return blankCard({
    name:a.name, pid:profileKey, showNote:false, team:a.team, place:rank.place||1, id:'', date:'',
    gamesCount:games.length, best:a.best, bestDate:a.bestDate, rankTotal:rank.total,
    manual:{rating:true,kd:true},
    stats:{
      rating:a.rating.toFixed(1).replace('.',','),
      acc: a.shots ? (a.hits/a.shots*100).toFixed(2).replace('.',',') : '0',
      shots:String(Math.round(a.shots)), kills:String(Math.round(a.kills)),
      deaths:String(Math.round(a.deaths)),
      kd:(a.deaths?a.kills/a.deaths:a.kills).toFixed(2).replace('.',','),
      dmg:String(Math.round(a.dmg)), taken:String(Math.round(a.taken))
    },
    exchanges:GKCore.exchangeHistory(games,profileKey,players),
    dps:a.dps, hitsBy:a.hitsBy, woundsBy:a.woundsBy, awards
  });
}

/* показатели за игру и за час — для сравнения со средним */
function perGameStats(p, hours){
  const s=p.stats||{};
  return {
    rating:nz(s.rating), shots:nz(s.shots), kills:nz(s.kills), deaths:nz(s.deaths),
    dmg:nz(s.dmg), taken:nz(s.taken),
    hits:nz(s.acc)/100*nz(s.shots), hours: nz(hours)||2
  };
}
function profCompareData(games){
  const key=profileKey;
  const mine={n:0}, others={n:0};
  const add=(acc,v)=>{
    ['rating','shots','kills','deaths','dmg','taken','hits','hours'].forEach(k=>
      acc[k]=(acc[k]||0)+v[k]);
    acc.n++;
  };
  games.forEach(g=>g.players.filter(p=>!p.exclude).forEach(p=>{
    const v=perGameStats(p,g.hours);
    if(keyOf(p)===key) add(mine,v); else add(others,v);
  }));
  return {mine,others};
}
/* средний процент побед у остальных участников тех же игр */
function othersWins(games){
  const key=profileKey;
  const by={};
  games.forEach(g=>{
    const teams=(g.teams&&g.teams.length)?g.teams:['red','green'];
    const sc=g.scores||{};
    const vals=teams.map(t=>nz(sc[t]));
    if(!vals.some(v=>v>0)) return;
    const best=Math.max(...vals), lead=vals.filter(v=>v===best).length;
    g.players.forEach(p=>{
      if(keyOf(p)===key) return;
      const k=keyOf(p);
      const a=by[k]||(by[k]={w:0,n:0});
      a.n++;
      if(nz(sc[p.team])===best && lead===1) a.w++;
    });
  });
  const list=Object.values(by).filter(a=>a.n);
  if(!list.length) return 0;
  return list.reduce((s,a)=>s+a.w/a.n*100,0)/list.length;
}

function renderProfStats(games){
  const box=$('profStats'); if(!box) return;
  const {mine,others}=profCompareData(games);
  if(!mine.n){ box.innerHTML=''; $('profCompare').textContent=''; return; }

  const kind=$('profKind').value;
  const wn=profWins(games);
  const rank=profRank();
  $('profCompare').innerHTML =
    `${rank.place?`<b>${rank.place} место</b> из ${rank.total} по сумме рейтинга · `:''}` +
    (wn.played?`побед ${wn.win} из ${wn.played}${wn.draw?` (ничьих ${wn.draw})`:''}` +
      (wn.rt?` · раундов ${wn.rw} из ${wn.rt}`:'')+' · ':'') +
    `${kind==='private'?'приватные':kind==='open'?'открытые':'все'} игры · ` +
    `сравнение со средним по тем же играм, соперников: ${others.n}`;

  const per=(a,k)=>a.n? a[k]/a.n : 0;
  const acc=a=>a.shots? a.hits/a.shots*100 : 0;
  const kd=a=>a.deaths? a.kills/a.deaths : nz(a.kills);
  const perHour=(a,k)=>a.hours? a[k]/a.hours : 0;

  const w=profWins(games);
  const othW=othersWins(games);
  const rows=[
    ['Рейтинг / игра',   per(mine,'rating'), per(others,'rating'), 'more', 1],
    ['Точность, %',      acc(mine),          acc(others),          'more', 2],
    ['K/D',              kd(mine),           kd(others),           'more', 2],
    ['Побед, %',         w.played? w.win/w.played*100:0, othW, 'more', 0],
    ['Раундов, %',       w.rt? w.rw/w.rt*100:0, 0,        'none', 0],
    ['Выстрелы / игра',  per(mine,'shots'),  per(others,'shots'),  'none', 0],
    ['Попадания / игра', per(mine,'hits'),   per(others,'hits'),   'more', 0],
    ['Убийства / игра',  per(mine,'kills'),  per(others,'kills'),  'more', 0],
    ['Смерти / игра',    per(mine,'deaths'), per(others,'deaths'), 'less', 0],
    ['Урон нанёс / игра',per(mine,'dmg'),    per(others,'dmg'),    'more', 0],
    ['Урон получил / игра',per(mine,'taken'),per(others,'taken'),  'less', 0],
    ['Выстрелы / час',   perHour(mine,'shots'), perHour(others,'shots'), 'none', 0],
    ['Убийства / час',   perHour(mine,'kills'), perHour(others,'kills'), 'more', 0],
    ['Урон / час',       perHour(mine,'dmg'),   perHour(others,'dmg'),   'more', 0]
  ];
  const fmt=(v,d)=>d? v.toFixed(d).replace('.',',') : String(Math.round(v));

  box.innerHTML =
    `<div class="sthead"><span class="lb">ПОКАЗАТЕЛЬ</span><span class="me">ОН</span>
      <span class="av">Среднее</span><span class="df">РАЗНИЦА</span></div>` +
    rows.map(r=>{
      const [label,me,avg,better,dec]=r;
      const diff = avg ? (me-avg)/avg*100 : 0;
      const cls = better==='none' ? '' :
        (better==='more' ? (diff>=0?'up':'dn') : (diff<=0?'up':'dn'));
      const sign = diff>0?'+':'';
      return `<div class="strow">
        <span class="lb">${label}</span>
        <span class="me">${fmt(me,dec)}</span>
        <span class="av">${fmt(avg,dec)}</span>
        <span class="df ${cls}">${avg?sign+Math.round(diff)+'%':'—'}</span>
      </div>`;
    }).join('');
}

function refreshProfile(){
  const games=profGamesList();
  $('profCustom').classList.toggle('hidden',$('profPeriod').value!=='custom');
  if(!games.length){
    cards=[]; cur=-1;
    $('profInfo').textContent='За этот отрезок игр нет';
    $('profGames').innerHTML=''; $('profStats').innerHTML=''; $('profCompare').textContent='';
    render(); return;
  }
  dpsMap={};
  games.forEach(g=>g.players.forEach(p=>{
    if(p.dps) dpsMap[photoKey(p.name)]=Math.max(dpsMap[photoKey(p.name)]||0,p.dps);
  }));
  cards=[buildProfileCard(games)]; cur=0;
  photoApply(()=>render());
  renderProfStats(games);
  const c=cards[0];
  $('profInfo').textContent=
    `Игр: ${games.length} · рейтинг ${esc(c.stats.rating)} · лучшая игра ${c.best.toFixed(1).replace('.',',')}`+
    (c.bestDate?` (${c.bestDate})`:'');
  const box=$('profGames'); box.innerHTML='';
  [...games].reverse().forEach(g=>{
    const p=g.players.find(x=>keyOf(x)===profileKey);
    const el=document.createElement('div'); el.className='pitem';
    el.innerHTML=`<span class="dot" style="background:${(TEAMS[p.team]||TEAMS.green).color}"></span>
      <span class="nm">${esc(g.date)}
        <span class="psub">${esc(g.place||'')}${g.place?' · ':''}${g.kind==='private'?'приватная':'открытая'} · ${esc(p.place||'—')} место · рейтинг ${esc((p.stats||{}).rating||0)}</span>
      </span><span class="pl">→</span>`;
    el.onclick=()=>{
      const k=profileKey;
      closeProfile(true);
      arcOpen(g.uid||g.gid);
      const i=cards.findIndex(c2=>keyOf(c2)===k);
      if(i>=0){ cur=i; syncUI(); renderList(); render(); }
    };
    if(players[profileKey]){
      const sp=document.createElement('button'); sp.className='del'; sp.textContent='⨂';
      sp.title='Это другой человек — отделить игру в новый профиль';
      sp.onclick=ev=>{
        ev.stopPropagation();
        const npid=plSplit(profileKey, g.uid||g.gid);
        if(npid){ renderArcPlayers(); refreshProfile();
          toast('Игра отделена в новый профиль'); }
      };
      el.appendChild(sp);
    }
    box.appendChild(el);
  });
  render();updateProfileExtras();
}

function openProfile(name, pid){
  buildPeriodOptions();
  profileKey = pid || photoKey(name);
  backMode = period==='live' ? 'live' : 'period';
  slots[backMode]=snapState();
  profileName=name;
  period='player';
  $('apName').textContent=name;
  $('apBrowse').classList.add('hidden');
  $('apProfile').classList.remove('hidden');
  moveStage('players');
  $('gameLine').style.display='none';
  $('saveBar').style.display='none';
  $('playerLine').innerHTML='';
  view='card';
  document.querySelectorAll('.tab').forEach(x=>{
    x.classList.toggle('on',x.dataset.v==='card');
    x.style.display = x.dataset.v==='card' ? 'none' : 'none';   // в профиле вкладки не нужны
  });
  renderProfileBox();
  refreshProfile();
  whatIsThis(); syncNav();
}
function showPlayerList(){
  document.querySelectorAll('.tab').forEach(x=>x.style.display='');
  $('apProfile').classList.add('hidden');
  $('apBrowse').classList.remove('hidden');
}
function closeProfile(silent){
  if(period!=='player'){ showPlayerList(); return; }
  period = backMode||'live';
  const s=slots[period==='live'?'live':'period'];
  if(s){cards=s.cards;cur=s.cur;currentUid=s.currentUid;editingGid=s.editingGid;savedFingerprint=s.savedFingerprint||'';Object.assign(game,s.game);sheet=s.sheet;}
  profileName=null;
  document.querySelectorAll('.tab').forEach(x=>x.style.display='');
  $('apProfile').classList.add('hidden');
  $('apBrowse').classList.remove('hidden');
  if(!silent){ renderList(); if(cur>=0) syncUI(); syncGameUI(); renderSheetList(); render(); }
}
$('apBack').onclick=()=>{ closeProfile(); moveStage('game'); };
$('profPeriod').onchange=refreshProfile;
$('profKind').onchange=refreshProfile;
['profFrom','profTo'].forEach(id=>$(id).addEventListener('input',()=>{
  if($('profPeriod').value==='custom') refreshProfile();
}));

/* ---------- карточка профиля: имя, прежние ники, комплект ---------- */
function renderProfileBox(){
 const box=$('profBox');box.replaceChildren();renderProfilePhotos(box);const pr=players[profileKey];if(!pr)return;
 box.append(labeledInput('Имя игрока',pr.name,v=>{plRename(profileKey,v);profileName=pr.name;$('apName').textContent=profileName;renderArcPlayers();refreshProfile();whatIsThis();}));
 if((pr.aliases||[]).length){const aliases=document.createElement('p');aliases.className='hint';aliases.textContent='Прежние ники: '+pr.aliases.join(', ');box.append(aliases);}
 box.append(labeledInput('Любимый комплект',pr.gear||'',v=>{pr.gear=v.trim();plSave();},'например 15'));
 /* ведущий играет почти каждую игру — без этого он у всех станет «главной угрозой» */
 const nf=document.createElement('label');nf.className='check';const nfBox=document.createElement('input');nfBox.type='checkbox';nfBox.checked=!!pr.noFoes;
 nf.append(nfBox,document.createTextNode(' Не показывать в личных счетах других игроков'));
 nfBox.onchange=()=>{if(nfBox.checked)pr.noFoes=true;else delete pr.noFoes;plSave();render();refreshProfile();
   toast(nfBox.checked?pr.name+' больше не попадает в чужие личные счёты и «Соперников»':pr.name+' снова в чужих личных счетах');};
 const nfHint=document.createElement('p');nfHint.className='hint';nfHint.textContent='Для того, кто играет почти каждую игру (например, ведущего): иначе он у всех станет главной угрозой. Его собственные личные счёты остаются.';
 box.append(nf,nfHint);
 box.append(actionButton('Объединить несколько профилей',mergeProfilesDialog),actionButton('Разделить / перенести игры',splitProfilesDialog),actionButton('Добавить прежний ник',()=>{const a=prompt('Прежний ник');if(!a?.trim())return;pr.aliases=[...new Set([...(pr.aliases||[]),a.trim()])];plSave();plSync();renderProfileBox();refreshProfile();}));
 const send=actionButton('Отправить игрока на сервер',async()=>{send.disabled=true;send.textContent='Отправляю…';try{await fbPushPlayer(pr.pid);}finally{send.disabled=false;send.textContent='Отправить игрока на сервер';}});send.id='btnPushPlayer';box.append(send);
 const info=document.createElement('p');info.className='hint';info.textContent='Отправляет профиль, фото и изменённые связанные игры. Остальные игры архива не отправляются.';box.append(info);
}

/* ---------- справочник: все игроки из архива ---------- */
function arcPlayers(){
  const by={};
  /* в справочник идут только открытые игры: там одни и те же люди,
     а приватные — разовые гости, их сравнивать не с кем */
  archive.games.filter(g=>(g.kind||'open')!=='private').forEach(g=>g.players.filter(p=>!p.exclude).forEach(p=>{
    const k=keyOf(p);
    const a=by[k] || (by[k]={pid:p.pid||'', name:plName(p.pid,p.name), games:0, rating:0, last:'', lastGid:'', open:0});
    a.games++; a.rating+=nz((p.stats||{}).rating);
    if(!a.last || cmpDate(g.date,a.last)>0){ a.last=g.date; a.lastGid=g.gid; }
    a.open++;
  }));
  return Object.values(by).sort((x,y)=>y.rating-x.rating);
}
function cmpDate(a,b){
  const k=s=>String(s||'').split('.').reverse().join('');
  return k(a).localeCompare(k(b));
}
function renderArcPlayers(){
  const box=$('apList'); if(!box) return;
  const list=arcPlayers();
  const q=(($('aSearch')||{}).value||'').trim().toLowerCase();
  $('apInfo').textContent = list.length
    ? `Всего игроков: ${list.length} · игр в архиве: ${archive.games.length}`
    : 'Архив пуст — сохраните первую игру';
  box.innerHTML='';
  list.filter(p=>!q || p.name.toLowerCase().includes(q)).forEach(p=>{
    const el=document.createElement('div');
    el.className='pitem';
    /* фото есть на устройстве или известно на сервере; «без фото» — только если сервер
       подтвердил, что его нет: сами фото здесь не скачиваем */
    const hasPhoto=!!photoOf(p.name,p.pid)||photoKnown(p.pid)||photoKnown(photoKey(p.name));
    const noPhoto=!hasPhoto&&photoMissing(p.pid||photoKey(p.name));
    el.innerHTML=`<span class="dot" style="background:${hasPhoto?'#3dff57':noPhoto?'#39414f':'#232a36'}"
        title="${hasPhoto?'фото есть':noPhoto?'фото нет':'фото не загружено'}"></span>
      <span class="nm">${esc(p.name)}
        <span class="psub">${p.games} ${plural(p.games,'игра','игры','игр')} · рейтинг ${p.rating.toFixed(1).replace('.',',')} · последняя ${esc(p.last)}${noPhoto?' · без фото':''}</span>
      </span>
      <span class="pl">→</span>`;
    el.onclick=()=>openProfile(p.name,p.pid);
    box.appendChild(el);
  });
}

/* ---------- два рабочих места: игра и период ---------- */
let slots={live:null, period:null};

function moveStage(sec){
  const host = sec==='period' ? $('hostPeriod') : sec==='players' ? $('hostPlayer') : $('hostGame');
  const block = $('stageBlock');
  if(block && host && block.parentElement!==host) host.appendChild(block);
  document.querySelectorAll('.sec[data-s="game"] .col.right')
    .forEach(el=>el.style.display = sec==='game' ? '' : 'none');
}

function enterMode(want){
  if(want===period_mode()) return;
  slots[period_mode()] = snapState();
  if(want==='live'){
    period='live';
    const s=slots.live;
    if(s){cards=s.cards;cur=s.cur;currentUid=s.currentUid;editingGid=s.editingGid;savedFingerprint=s.savedFingerprint||'';Object.assign(game,s.game);sheet=s.sheet;}
    renderList(); if(cur>=0) syncUI(); syncGameUI(); renderSheetList(); render();
  }else{
    period=$('period').value==='live' ? 'month' : $('period').value;
    $('period').value=period;
    applyPeriod();
  }
}
function period_mode(){ return period==='live' ? 'live' : 'period'; }

/* что именно сейчас на экране */
function whatIsThis(){
  const el=$('whatis'); if(!el) return;
  if(period==='player'){
    el.classList.add('period');
    const n=cards.length?cards[0].gamesCount:0;
    el.innerHTML=`${esc(profileName||'')}<small>${$('profPeriod').selectedOptions[0]?$('profPeriod').selectedOptions[0].textContent:''} · ${n} ${plural(n,'игра','игры','игр')}</small>`;
    return;
  }
  if(period==='live'){
    el.classList.remove('period');
    const kind=game.kind==='private'?'приватная':'открытая';
    el.innerHTML = cards.length
      ? `Игра ${esc(game.date||'без даты')}<small>${esc(game.place||'')} · ${kind} · ${cards.length} игроков</small>`
      : 'Игра не загружена<small>Загрузите отчёт слева</small>';
  }else{
    el.classList.add('period');
    const g=periodGames();
    const people=new Set();
    g.forEach(x=>x.players.forEach(p=>people.add(keyOf(p))));
    const kind=periodKind==='private'?'приватные':periodKind==='any'?'все':'открытые';
    el.innerHTML = `Сводка · ${periodLabel()}<small>${kind} игры · ${g.length} игр · ${people.size} человек</small>`;
  }
}

/* лента игр: быстро прыгать между играми архива */
/* быстрый выбор игрока прямо под карточкой — для телефона */
function renderPlayerLine(){
  const box=$('playerLine'); if(!box) return;
  box.innerHTML='';
  if(period!=='live' || cards.length<2 || view!=='card'){ box.style.display=''; return; }
  cards.forEach((c,i)=>{
    const b=document.createElement('button');
    if(i===cur) b.className='on';
    b.textContent=c.name;
    b.onclick=()=>{ cur=i; syncUI(); renderList(); render(); };
    box.appendChild(b);
  });
}

function renderGameLine(){
  const box=$('gameLine'); if(!box) return;
  if(period!=='live'){ box.style.display='none'; return; }
  if(mergeMode){ box.style.display='none'; return; }
  box.style.display='flex';
  box.innerHTML='';
  const inArc = currentUid && archive.games.some(g=>g.uid===currentUid);
  if(cards.length && !inArc){
    const b=document.createElement('button');
    b.className='on'; b.innerHTML='Текущая <i>не в архиве</i>';
    box.appendChild(b);
  }
  [...archive.games].reverse().forEach(g=>{
    const b=document.createElement('button');
    const act = (g.uid&&g.uid===currentUid) || g.gid===editingGid;
    if(act) b.className='on';
    b.innerHTML=`${esc(g.date)}<i>${g.kind==='private'?'прив.':''}${g.players.length}</i>`;
    b.onclick=()=>{ arcOpen(g.uid||g.gid); };
    box.appendChild(b);
  });
}

/* ---------- главная ---------- */
function newGame(openPdf){
  if(openPdf){$('inPdf').click();return;}if(!canReplace())return;
  prepareImportMode();
  cards=[];cur=-1;currentUid=null;editingGid=null;period='live';slots={live:null,period:null};sheet.items=[];game.date=nowDate();game.scores={red:'0',green:'0',yellow:'0',blue:'0'};game.rounds=[];clearRounds();savedFingerprint='';renderList();syncGameUI();renderSheetList();render();goSec('game');save();
  if(window.innerWidth<=1100){$('gameGrid').dataset.m='data';gtabSync();}
}
/* Закончить работу с игрой. Раньше открытая игра оставалась «в редактировании»,
   пока не откроешь другую или не перезапустишь приложение. Закрытие ничего не
   сохраняет и не отправляет на сервер: несохранённые правки просто отбрасываются
   (с вопросом), а в архиве и на сервере игра остаётся такой, какой была. */
function closeGame(){
  if(period!=='live'||!cards.length) return;
  const inArc=archive.games.some(g=>g.uid===currentUid);
  if(draftDirty()&&!confirm(inArc
    ?'Изменения этой игры не сохранены. Закрыть её без них? В архиве и на сервере игра останется прежней.'
    :'Эта игра не сохранена в архив. Закрыть её и потерять?')) return;
  cards=[];cur=-1;currentUid=null;editingGid=null;slots.live=null;sheet.items=[];
  game.date=nowDate();game.scores={red:'0',green:'0',yellow:'0',blue:'0'};game.rounds=[];clearRounds();savedFingerprint='';
  renderList();syncGameUI();renderSheetList();render();save();lastSnap=snapState();
  goSec('home');toast('Игра закрыта, на сервер ничего не отправлено');
}
$('btnCloseGame').onclick=closeGame;
/* Конфликт версий и неудачная отправка раньше были видны только маленьким
   знаком «!» в архиве: игру правили на двух устройствах и не замечали, что
   одна версия так и не ушла на сервер. Теперь об этом говорит главная. */
function homeSyncNote(){
  const stuck=archive.games.filter(g=>g.sync==='error'),conflicts=stuck.filter(g=>g.syncError==='conflict');
  let note=$('homeSync');
  if(!stuck.length){if(note)note.remove();return;}
  if(!note){
    note=document.createElement('div');note.id='homeSync';note.className='warnline';
    /* перед заголовком списка игр, а не внутри него: это предупреждение обо всём архиве */
    const list=$('homeGames'),head=list.previousElementSibling;
    (head&&head.tagName==='H3'?head:list).before(note);
  }
  note.innerHTML='';
  const text=document.createElement('span');
  text.textContent=conflicts.length
    ?`Игра изменена на другом устройстве: ${conflicts.map(g=>g.date).join(', ')}. Выберите, какую версию оставить.`
    :`Не отправлено игр: ${stuck.length}. Проверьте вход ведущего и соединение в разделе «Архив и сервер».`;
  const go=document.createElement('button');go.className='btn ghost';
  go.textContent=conflicts.length===1?'Выбрать версию':'Открыть архив';
  go.onclick=()=>{if(conflicts.length===1)resolveConflict(conflicts[0]);else goSec('arc');};
  note.append(text,go);
}
function renderHome(){
  const names=new Set();
  archive.games.forEach(g=>g.players.forEach(p=>names.add(keyOf(p))));
  const open=archive.games.filter(g=>(g.kind||'open')!=='private').length;
  const last=[...archive.games].sort((a,b)=>cmpDate(b.date,a.date))[0];
  $('homeStats').innerHTML=`
    <div><b>${archive.games.length}</b><span>ИГР В АРХИВЕ</span></div>
    <div><b>${open}</b><span>ОТКРЫТЫХ</span></div>
    <div><b>${names.size}</b><span>ИГРОКОВ</span></div>
    <div><b>${esc(last?last.date:'—')}</b><span>ПОСЛЕДНЯЯ</span></div>`;

  homeSyncNote();
  /* открытая игра — вернуться к ней: «Игры» в нижнем меню больше нет */
  const live=period==='live'?{cards,date:game.date}:slots.live?{cards:slots.live.cards||[],date:(slots.live.game||{}).date}:{cards:[]};
  $('homeCurrent').innerHTML=live.cards.length?`<div class="homecur"><span><b>Открыта игра ${esc(live.date||'')}</b>${live.cards.length} ${plural(live.cards.length,'игрок','игрока','игроков')}</span><button class="btn primary" id="btnHomeCont">Продолжить</button></div>`:'';
  if(live.cards.length) $('btnHomeCont').onclick=()=>goSec('game');
  const box=$('homeGames'); box.innerHTML='';
  const list=[...archive.games].sort((a,b)=>cmpDate(b.date,a.date)).slice(0,6);
  if(!list.length){ box.innerHTML='<div class="empty">Архив пуст. Нажмите «Добавить игру».</div>'; return; }
  list.forEach(g=>{
    const el=document.createElement('div'); el.className='arcitem';
    el.innerHTML=`<span class="ad">${esc(g.date||'—')}</span>
      <span class="ac">${g.players.length} игроков · ${g.kind==='private'?'приватная':'открытая'}${g.sync==='error'?`<small class="ae">${esc(syncReason(g))}</small>`:''}</span>
      <span class="cloud${g.sync==='synced'?' ok':''}">${g.sync==='synced'?'☁':g.sync==='error'?'!':'•'}</span>`;
    el.onclick=()=>arcOpen(g.uid||g.gid);
    box.appendChild(el);
  });
}
$('btnNewGame').onclick=()=>newGame(true);
$('btnHomeEmpty').onclick=()=>newGame(false);
$('btnHomeJson').onclick=()=>$('inJson').click();
$('btnHomeXlsx').onclick=()=>$('inXlsx').click();
$('btnHomeShare').onclick=()=>$('btnShare').click();
document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>goSec(b.dataset.go));

/* ---------- разделы ---------- */
function goSec(s){
  if(s==='players' && period==='player'){ closeProfile(); moveStage('game'); renderArcPlayers(); return; }
  /* страховка: профиль на экране, а режим уже другой — показываем список всех игроков */
  if(s==='players' && period!=='player') showPlayerList();
  if(s!=='players' && period==='player') closeProfile(true);
  if(s==='game') enterMode('live');
  if(s==='period') enterMode('period');
  document.querySelectorAll('.sec').forEach(x=>x.classList.toggle('on',x.dataset.s===s));
  document.querySelectorAll('.bottomnav .nav').forEach(x=>x.classList.toggle('on',x.dataset.s===s));
  window.scrollTo(0,0);
  if(s==='game'||s==='period') moveStage(s);
  if(s==='players' && period==='player') moveStage('players');
  $('fabPng').classList.toggle('on', (s==='game'||s==='period') && window.innerWidth<=1100);
  if(s==='game'){ syncNav(); archiveState(); gameHead(); gtabSync(); }
  if(s==='players'){ renderArcPlayers(); photoInfo(); plInfo(); }
  if(s==='home') renderHome();
  if(s==='schedule') schedRender();
  if(s==='teams') tmRender();
  whatIsThis(); renderGameLine();
}
document.querySelectorAll('.bottomnav .nav').forEach(b=>b.onclick=()=>goSec(b.dataset.s));
/* Вкладки игры в шапке: «Данные» — колонка данных (на узком экране; на широком
   она видна всегда), остальные — что показывать: карточку, итоги, лист наград,
   раунды. Раньше были две строки вкладок, и «Итоги и награды» дублировала нижнюю. */
function gtabSync(){
  const m=$('gameGrid').dataset.m, wide=window.innerWidth>1100;
  document.querySelectorAll('.gtab').forEach(x=>x.classList.toggle('on',!wide&&m==='data'?x.dataset.g==='data':x.dataset.g===view));
}
document.querySelectorAll('.gtab').forEach(b=>b.onclick=()=>{
  const g=b.dataset.g;
  $('gameGrid').dataset.m=g==='data'?'data':g==='card'?'card':'sum';
  if(g!=='data'&&view!==g) setView(g);
  gtabSync(); window.scrollTo(0,0);
});
/* шапка игры: название, состояние сохранения, «Выйти» и «Сохранить» */
function gameHead(){
  const has=period==='live'&&cards.length>0;
  $('ghTitle').textContent=has?'Игра '+(game.date||''):'Новая игра';
  $('btnGameSave').disabled=!has;
  if(!has){ $('ghText').textContent='Загрузите отчёт или добавьте игроков'; $('ghDot').classList.remove('ok'); }
  else{ $('ghText').textContent=cards.length+' '+plural(cards.length,'игрок','игрока','игроков')+' · '+$('saveText').textContent; $('ghDot').classList.toggle('ok',$('saveDot').classList.contains('ok')); $('btnGameSave').textContent=$('btnQuickSave').textContent; }
  document.documentElement.style.setProperty('--ghh',($('gameHead').offsetHeight||100)+'px');
}
$('btnGameSave').onclick=()=>$('btnArcAdd').click();
$('btnGameExit').onclick=()=>{ if(period==='live'&&cards.length) closeGame(); else goSec('home'); };
window.addEventListener('resize',()=>{ if(document.querySelector('.sec.on[data-s="game"]')){ gameHead(); gtabSync(); } });
function setView(v){
  view=v;
  document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('on',x.dataset.v===v));
  $('edCard').classList.toggle('hidden',v!=='card');
  $('edSummary').classList.toggle('hidden',v!=='summary');
  $('edSheet').classList.toggle('hidden',v!=='sheet');
  /* раунды — отчёт, а не картинка: вместо холста показываем таблицы */
  const rounds=v==='rounds';
  $('roundReport').classList.toggle('hidden',!rounds);
  document.querySelector('.stage').classList.toggle('hidden',rounds);
  document.querySelector('.toolbar').classList.toggle('hidden',rounds);
  if(rounds) renderRoundReport();
  renderBinding();                 // профиль игрока — только у его карточки
  if(v==='sheet' && !sheet.items.length){ sheet.items=collectAwards(); renderSheetList(); }
  syncNav(); if(!rounds) render();
  if(typeof gtabSync==='function') gtabSync();
}

async function copyLink(url,label){
  try{
    if(navigator.share){ await navigator.share({title:'Горный Кот', url}); return; }
    await navigator.clipboard.writeText(url);
    toast((label||'Ссылка скопирована')+': '+url);
  }catch(e){ prompt(label||'Ссылка:', url); }
}
async function shareGame(g){
 /* игра уже на сервере, но что-то отправилось не полностью — ссылку всё равно даём */
 if(g.sync!=='synced'){if(!fbUser&&!g.docId){toast('Войдите и опубликуйте игру перед отправкой ссылки');return;}if(fbUser&&!await fbPushOne(g,true)&&!g.docId)return;}
 const url=new URL('stats.html',location.href);url.searchParams.set('g',g.docId);url.searchParams.set('t',COL(g));copyLink(url.href,'Ссылка на игру');
}
$('btnShare').onclick=()=>copyLink(new URL('stats.html',location.href).href,'Общая ссылка для игроков');

/* ---------- установка на телефон ---------- */
let installPrompt=null;
window.addEventListener('beforeinstallprompt',e=>{
  e.preventDefault(); installPrompt=e;
  $('btnInstall').classList.remove('hidden');
  $('btnInstall').textContent='Установить приложение';
});
window.addEventListener('appinstalled',()=>{
  installPrompt=null; $('btnInstall').classList.add('hidden'); toast('Приложение установлено');
});
$('btnInstall').onclick=async()=>{
  if(installPrompt){
    installPrompt.prompt();
    const r=await installPrompt.userChoice;
    installPrompt=null;
    if(r&&r.outcome==='accepted') $('btnInstall').classList.add('hidden');
    return;
  }
  toast('Меню браузера → «Установить приложение» или «На главный экран»');
};
/* если браузер не предложил сам — показываем подсказку, но не в установленном окне */
setTimeout(()=>{
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if(!installPrompt && !standalone && location.protocol.startsWith('http')){
    $('btnInstall').textContent='Как установить приложение';
    $('btnInstall').classList.remove('hidden');
  }
},3000);

/* ---------- офлайн-режим (работает после установки на телефон) ---------- */
GKRuntime.serviceWorker();

function persistDraft(){
  const state=period==='live'?snapState():slots.live;if(!state)return;
  try{const light=state.cards.map(c=>({...c,img:null,imgSrc:null}));const data=JSON.stringify({...state,cards:light});if(!store.set('gk_cards_v2',data))BIG.set('gk_cards_v2',data).then(ok=>{if(!ok)toast('Черновик не сохранён — скачайте полную копию');});}catch(e){toast('Не удалось сохранить черновик');}
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)persistDraft();});window.addEventListener('pagehide',persistDraft);
window.addEventListener('online',()=>{if(fbUser)fbPush(true);});
$('btnViewPlayers').onclick=()=>{
  persistDraft();const u=new URL('stats.html',location.href);
  if(period==='player'&&profileKey){u.searchParams.set('p',profileKey);u.searchParams.set('period','all');const list=profGamesList();if($('profKind').value!=='open'||!list.length||list.some(g=>g.sync!=='synced'||!g.docId)){u.searchParams.set('profilePreview','1');u.searchParams.set('kind',$('profKind').value);}}
  else if(period==='live'&&cards.length){const g=archive.games.find(g=>g.uid===currentUid);if(g?.sync==='synced'&&!draftDirty()){u.searchParams.set('g',g.docId);u.searchParams.set('t',COL(g));}else u.searchParams.set('preview','1');}
  location.assign(u.href);
};
$('arcSearch').oninput=arcRender;
/* Приложение на телефоне днями висит открытым. Подписи месяцев («Ноябрь 2026»)
   раньше ставились один раз при запуске, а период считается от сегодняшней даты:
   после смены месяца пункт «Ноябрь» на деле показывал декабрь. Теперь подписи
   обновляются при каждом открытии списка и при возврате в приложение, а открытые
   итоги месяца (и профиль) пересчитываются, если месяц сменился. */
let periodMonthSeen=GKCore.periodDates('month');
function periodLabels(){
  for(const value of ['month','previous-month']){const option=$('period').querySelector('option[value="'+value+'"]');if(option)option.textContent=GKCore.periodName(value);}
  const profChanged=buildPeriodOptions(), now=GKCore.periodDates('month');
  if(now===periodMonthSeen) return;
  periodMonthSeen=now;
  if(period==='month'||period==='previous-month'||period==='3m') applyPeriod();
  else if(period==='player'&&profChanged) refreshProfile();
}
['pointerdown','focus'].forEach(ev=>{ $('period').addEventListener(ev,periodLabels); $('profPeriod').addEventListener(ev,periodLabels); });
document.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='visible') periodLabels(); });
/* ---------- старт ---------- */
(async function init(){
  periodLabels();

  await GKRenderer.ready([]);
  buildTeams();
  const dl=$('medalNames');
  MEDAL_NAMES.forEach(n=>{ const o=document.createElement('option'); o.value=n; dl.appendChild(o); });
  const dm=$('modeNames');
  MODE_NAMES.forEach(n=>{ const o=document.createElement('option'); o.value=n; dm.appendChild(o); });
  $('brandLogo').src=LOGO_DATA;
  await arcLoad(); await plLoad(); await photoLoad();
  applyLifeAwards();
  const linked=plSync();
  photoInfo(); arcRender(); fbInit(); setupAccordions();
  if(linked) console.log('привязано строк к профилям:',linked);
  const ok=await restore();
  migrateGame();
  /* страховка: игра восстановилась, а привязки к архиву нет —
     ищем её по дате и составу, чтобы не плодить копии */
  if(ok && !currentUid && cards.length){
    const fp=(game.date||'')+'|'+cards.length+'|'+cards.map(c=>c.name).sort().join(',');
    const same=archive.games.find(g=>g.gid===fp);
    if(same) currentUid=same.uid||same.gid;
  }
  if(!ok){cards=[];cur=-1;game.date=nowDate();game.rounds=[];clearRounds();}
  lastSnap=snapState();
  renderList();if(cur>=0)syncUI();syncGameUI();render();refreshAnalysis();
  moveStage('game'); whatIsThis(); renderGameLine();
  $('homeLogo').src=LOGO_DATA;
  $('verHome').textContent='ЛАЗЕРТАГ · БАТУМИ · '+APP_VERSION;
  $('verLeft').textContent='ГЕНЕРАТОР КАРТОЧЕК · '+APP_VERSION;
  if(window.innerWidth<=1100){ $('editBody').classList.add('closed'); }
  else { $('btnEdit').style.display='none'; }
  renderHome(); goSec('home');
  /* подставляем сохранённые фото вместе с их кадрированием */
  photoApply(n=>{ if(n){ renderList(); render(); } });
  editorReady=true;openLinkedProfile();
  /* Снимки прежних версий обрезаем один раз — но только когда архив и черновик
     уже восстановлены: иначе кадр сбросится не везде и фото «уедет» дважды. */
  setTimeout(bakeBackfill,1500);
  document.fonts?.addEventListener('loadingdone',()=>render());
  GKRenderer.ready().then(()=>render());
})();
