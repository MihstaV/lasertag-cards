(function(root){
  'use strict';
  const num=v=>{const n=parseFloat(String(v??'').replace(',','.').replace('%','').replace(/\s/g,''));return Number.isFinite(n)?n:0;};
  const norm=v=>String(v||'').trim().toLowerCase();
  const key=p=>p.pid||norm(p.name);
  const html=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const kd=s=>num(s.deaths)>0?num(s.kills)/num(s.deaths):num(s.kills);
  /* значение показателя: K/D и производные вроде «недонесённых флагов» считаются */
  function statOf(stats,key){
    if(key==='kd')return kd(stats||{});
    const d=root.GKCore.derived||{};
    return d[key]?d[key](stats||{}):num((stats||{})[key]);
  }
  /* порядок претендентов на награду: лучший первым, не прошедшие порог выброшены.
     tie — показатель, который решает при равенстве: 'flags:min' значит «у кого меньше». */
  function ruleOrder(rule,statsOf,pool){
    const val=i=>statOf(statsOf(i),rule.key);
    const tie=rule.tie?String(rule.tie).split(':'):null;
    const tieVal=i=>tie?statOf(statsOf(i),tie[0]):0;
    const fits=i=>rule.min===undefined||(rule.dir==='min'?val(i)<=rule.min:val(i)>=rule.min);
    return pool.filter(fits).sort((a,b)=>
      (rule.dir==='min'?val(a)-val(b):val(b)-val(a))||
      (tie?(tie[1]==='min'?tieVal(a)-tieVal(b):tieVal(b)-tieVal(a)):0));
  }
  /* правило награды: в старых архивах у медали хранится её номер, но имя надёжнее */
  function ruleOf(award){
    const rules=root.GKCore.rules||[];
    const byIndex=rules[award&&award.rule];
    if(byIndex&&norm(byIndex.name)===norm(award.name)&&(award.crit===undefined||byIndex.crit===award.crit||award.rank>0))return byIndex;
    return rules.find(r=>norm(r.name)===norm(award.name));
  }
  /* Клубный рейтинг. Флаги: взял +0,2, донёс +0,8 — взял и донёс вместе
     дают 1 очко, как 5 убийств. Контрольные точки: перехват +0,6, участие
     в перехвате без самого перехвата +0,2. Читалка пишет участие (ptsNear)
     всем, кто получил сигнал точки, и перехватившему тоже, — поэтому за
     участие идут только смены владельца, где игрок точку не перехватывал.
     Меньше нуля рейтинг не бывает. */
  /* точность выше 100% бывает только от потерянных выстрелов — в рейтинг идёт не больше 100 */
  const rating=(s,coef=1)=>num(s.taken)>0?Math.max(0,(num(s.dmg)/num(s.taken)*(100+Math.min(100,num(s.acc))*2)/3+num(s.dmg)/500+num(s.kills)/5
    +num(s.flags)*0.2+num(s.flagsIn)*0.8+num(s.pts)*0.6+Math.max(0,num(s.ptsNear)-num(s.pts))*0.2)*num(coef)):0;
  /* Огонь по своим — настройки игры (ff):
     noTaken — смерти и полученный урон от своих убрать из статистики;
     noDealt — убийства и нанесённый урон по своим убрать из статистики;
     minus   — убийства и урон по своим вычитать в рейтинге.
     raw — цифры как в файле (свои внутри), fKills/fDmg — по своим, fDeaths/fTaken — от своих. */
  function friendly(raw,ff={}){
    const f=k=>num(raw[k]),out={};
    out.kills=ff.noDealt?Math.max(0,f('kills')-f('fKills')):f('kills');
    out.dmg=ff.noDealt?Math.max(0,f('dmg')-f('fDmg')):f('dmg');
    /* пульт, граната или босс во время боя (читалка 0.16): смерть и остаток здоровья
       как полученный урон уже в цифрах файла; галочками их можно убрать по отдельности */
    out.deaths=Math.max(0,f('deaths')-(ff.noTaken?f('fDeaths'):0)-(ff.noAdmDeaths?f('bDeaths'):0));
    out.taken=Math.max(0,f('taken')-(ff.noTaken?f('fTaken'):0)-(ff.noAdmTaken?f('bTaken'):0));
    Object.keys(out).forEach(k=>out[k]=String(Math.round(out[k])));
    return out;
  }
  /* цифры, по которым считается рейтинг: при «минусовать» свои идут со знаком минус.
     shown — в stats.kills/dmg своих уже нет (включено noDealt) */
  /* цифры, по которым считается рейтинг. Карточка их не показывает — на ней всё как было.
     minus    — свои со знаком минус; shown: в stats.kills/dmg своих уже нет (noDealt);
     flagFree — правила флагоносца: урон, полученный с флагом, снижает рейтинг вдвое
                слабее; урон по чужому флагоносцу и его убийство стоят вдвое больше.
     pointFree — урон, полученный перехватившим точку за 1,5 с до перехвата и 1 с
                после (ptTaken), рейтинг не снижает. Попадание, которое под оба
                правила (с флагом у точки), — целиком под правило точки (ptFgTaken).
                Урон по перехватывающему в том же окне (ptDealt) стоит вдвое больше,
                как урон по флагоносцу; общая часть с ним (ptFgDealt) — один раз.
                shownTaken: в stats.taken урона от своих уже нет (noTaken),
                поэтому из «прощённого» урона его часть от своих (…Fr) вычитаем. */
  function ratingStats(s,ff={},shown=!!ff.noDealt,shownTaken=!!ff.noTaken){
    let out=s;
    if(ff.minus){
      const enemy=k=>num(s[k])-(shown?0:num(s[k==='kills'?'fKills':'fDmg']));
      out={...s,kills:enemy('kills')-num(s.fKills),dmg:enemy('dmg')-num(s.fDmg)};
    }
    const part=k=>num(s[k])-(shownTaken?num(s[k+'Fr']):0);
    let cut=0;
    if(ff.pointFree)cut+=part('ptTaken');
    if(ff.flagFree)cut+=(part('fgTaken')-(ff.pointFree?part('ptFgTaken'):0))/2;
    /* весь полученный урон «прощён» — оставляем как есть: без полученного
       урона формула рейтинга не считается (деление на ноль) */
    if(cut>0){ const t=num(out.taken)-cut; if(t>0)out={...out,taken:t}; }
    /* второй раз — то же самое: урон и убийство флагоносца, урон по перехватывающему
       точку засчитываются вдвойне */
    const extra=(ff.flagFree?num(s.fgDealt)-(ff.pointFree?num(s.ptFgDealt):0):0)+(ff.pointFree?num(s.ptDealt):0);
    const extraKills=ff.flagFree?num(s.fgKills):0;
    if(extra>0||extraKills>0)out={...out,dmg:num(out.dmg)+extra,kills:num(out.kills)+extraKills};
    return out;
  }
  const uid=()=>root.crypto?.randomUUID?.()||'g-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
  const safeId=s=>encodeURIComponent(String(s)).replace(/\./g,'%2E');
  function date(s){const m=String(s||'').match(/^(\d{2})\.(\d{2})\.(\d{4})$/);if(!m)return null;const d=new Date(+m[3],+m[2]-1,+m[1]);return d.getDate()===+m[1]&&d.getMonth()===+m[2]-1?d:null;}
  const scoreShares=(teams,scores)=>{const values=teams.map(t=>Math.max(0,num(scores?.[t])));const sum=values.reduce((a,b)=>a+b,0);return values.map(v=>sum?v/sum:1/teams.length);};
  function scoreStops(teams,scores,colors){
    const shares=scoreShares(teams,scores), stops=[];let end=0;
    shares.forEach((s,i)=>{const start=end;end+=s;const color=colors[teams[i]].color;const blur=Math.min(.045,s/2);stops.push([i===0?0:start+blur,color],[i===teams.length-1?1:end-blur,color]);});
    return stops.sort((a,b)=>a[0]-b[0]);
  }
  function earnedFor(g,p){
    const pool=(g.players||[]).filter(x=>!(g.noAwards||[]).map(norm).includes(norm(x.name)));
    const out=[];
    (p.awards||[]).forEach(a=>{
      /* награды за всё время — не награды этой игры: у них свой блок в профиле */
      if(!a.name||a.life||(!a.manual&&a.earned===false))return;
      const r=ruleOf(a);let earned=!!a.manual||a.earned===true||a.deserved===true;
      if(!earned&&r&&pool.includes(p)){
        const order=ruleOrder(r,i=>pool[i].stats||{},pool.map((_,i)=>i));
        const mine=pool.indexOf(p);
        earned=r.all?order.includes(mine):(order[0]===mine&&(a.rank===undefined||a.rank===0));
      }
      if(!r&&a.manual&&a.earned!==false)earned=true;
      /* парная награда (Импостер за урон и за убийства своих) — одна награда игры:
         в зачёте медалей она идёт один раз, а не «×2» */
      const pair=!!(r&&r.pair);
      if(earned&&!out.some(x=>norm(x.name)===norm(a.name)&&(pair||(x.crit||'')===(a.crit||''))))
        out.push({...a,earned:true,icon:a.icon||root.GKCore.medalIcons?.[norm(a.name)]||'medal'});
    });
    return out;
  }
  /* Плитки наград на карточке: одинаковые награды — одной плиткой.
     Импостер за урон и за убийства своих — один Импостер с общей заслугой;
     «Не разлей вода» / «Заклятые враги» с несколькими игроками — одна награда,
     ники партнёров в столбик (partners). Награда за всё время и награда игры
     с одним названием — разные, их не склеиваем. */
  function awardTiles(list){
    const out=[];
    (list||[]).forEach(a=>{
      if(!a||!String(a.name||'').trim())return;
      const k=(a.life?'life:':'')+norm(a.name);
      const who=a.life&&(a.lid==='pal'||a.lid==='rival')&&a.val?String(a.val):'';
      /* подпись — уже в том виде, как её видят игроки (без служебных «2-й по …») */
      const note=a.note?String(root.GKCore.awardNote?root.GKCore.awardNote(a):a.note):'';
      const t=out.find(x=>x.tile===k);
      if(!t){out.push({...a,tile:k,partners:who?[who]:[],notes:note?[note]:[]});return;}
      if(who&&!t.partners.includes(who))t.partners.push(who);
      if(note&&!t.notes.includes(note))t.notes.push(note);
      if(num(a.count)>num(t.count))t.count=a.count;
      const rule=ruleOf(a);
      if(rule&&rule.pair){t.crit=rule.pair;t.val='';}
    });
    /* у склеенной плитки подпись — все заслуги через точку с запятой */
    out.forEach(t=>{if(t.notes.length>1)t.note=t.notes.join('; ');});
    return out;
  }
  function sheetAwards(g){
    const icon=a=>a.icon||root.GKCore.medalIcons?.[norm(a.name)]||'medal';
    /* Награды «каждому» (мультикилл): на лист идёт лучший результат игры.
       Раньше на лист попадал первый получатель по списку — в сохранённых листах
       он мог остаться; пересобираем такие строки по карточкам игроков. */
    const bestOf=(r,list)=>{const mine=list.filter(a=>norm(a.name)===norm(r.name));if(!mine.length)return [];
      const best=Math.max(...mine.map(a=>num(a.val)));return mine.filter(a=>num(a.val)===best);};
    if(Array.isArray(g.sheet?.items)){
      let items=g.sheet.items.filter(a=>a?.name);
      const cards=[];(g.players||[]).forEach(p=>(p.awards||[]).forEach(a=>{if(a.name&&!a.life&&!a.manual)cards.push({...a,player:p.name,pid:p.pid||'',team:p.team});}));
      (root.GKCore.rules||[]).filter(r=>r.all).forEach(r=>{
        const at=items.findIndex(a=>!a.manual&&norm(a.name)===norm(r.name)),best=bestOf(r,cards);
        if(at<0||!best.length)return;
        items=items.filter(a=>a.manual||norm(a.name)!==norm(r.name));items.splice(at,0,...best);
      });
      return items.map(a=>({...a,icon:icon(a)}));
    }
    const all=[];
    (g.players||[]).forEach(p=>(p.awards||[]).forEach(a=>{if(a.name&&!a.life&&(a.manual||!a.deserved))all.push({...a,player:p.name,pid:p.pid||'',team:p.team,icon:icon(a)});}));
    /* Одна медаль — одна строка. Но у «Импостера» две разные заслуги, и обе
       попадают на лист; у наград «каждому» (мультикилл) на листе остаётся
       только лучший результат.
       Старые архивы потеряли deserved: при двух получателях оставляем
       распределённую награду. */
    const by=new Map();
    all.filter(a=>!a.manual).forEach(a=>{
      const rule=ruleOf(a), split=!!(rule&&(rule.pair||rule.all));
      /* у награды «каждому» — строка на каждого получателя, ниже из них остаётся лучший */
      const k=norm(a.name)+(split?'|'+norm(a.crit):'')+(rule&&rule.all?'|'+(a.pid||norm(a.player)):'');
      const old=by.get(k);
      if(!old||(rule&&old.crit===rule.crit&&a.crit!==rule.crit))by.set(k,a);
    });
    let rows=[...by.values()];
    (root.GKCore.rules||[]).filter(r=>r.all).forEach(r=>{
      const mine=rows.filter(a=>norm(a.name)===norm(r.name));
      if(mine.length<2)return;
      const best=Math.max(...mine.map(a=>num(a.val)));
      rows=rows.filter(a=>norm(a.name)!==norm(r.name)||num(a.val)===best);
    });
    const manual=all.filter(a=>a.manual);
    rows=rows.filter(a=>!manual.some(m=>norm(m.name)===norm(a.name)&&(m.pid||norm(m.player))===(a.pid||norm(a.player))));
    const pos=a=>(root.GKCore.rules||[]).findIndex(r=>norm(r.name)===norm(a.name));
    return [...rows,...manual].sort((a,b)=>pos(a)-pos(b));
  }
  function calendarRange(period,now=new Date()){
    if(!['month','previous-month','3m','season'].includes(period))return [null,null];
    const parts=new Intl.DateTimeFormat('en',{timeZone:'Asia/Tbilisi',year:'numeric',month:'numeric'}).formatToParts(now);
    const y=+parts.find(p=>p.type==='year').value,m=+parts.find(p=>p.type==='month').value-1;
    const monthly=period==='month'||period==='previous-month';
    const start=monthly?m-(period==='previous-month'?1:0):m<2?-1:2+Math.floor((m-2)/3)*3;
    return [new Date(y,start,1),new Date(y,start+(monthly?1:3),1)];
  }
  const weaponKey=v=>norm(v).replace(/\s+/g,' ');
  function periodName(period,now=new Date()){
    const [from]=calendarRange(period,now);if(!from)return period==='all'?'За всё время':'Сезон';
    if(period==='3m'||period==='season')return 'Сезон';
    const text=from.toLocaleDateString('ru-RU',{month:'long',year:'numeric'}).replace(/\s*г\.$/,'');return text[0].toUpperCase()+text.slice(1);
  }
  function periodDates(period,now=new Date()){const [from,to]=calendarRange(period,now);if(!from)return '';const last=new Date(to);last.setDate(last.getDate()-1);const format=d=>`${String(d.getDate()).padStart(2,'0')}.${String(d.getMonth()+1).padStart(2,'0')}.${d.getFullYear()}`;return `${format(from)} — ${format(last)}`;}
  function ratingColor(score,low,high){const t=high>low?Math.max(0,Math.min(1,(high-num(score))/(high-low))):0;return `rgb(${Math.round(255+(61-255)*t)}, ${Math.round(90+(255-90)*t)}, ${Math.round(90+(87-90)*t)})`;}
  function otherGames(list,current,p){
    const seen=new Set(),id=current.uid||current.docId;
    return list.filter(g=>{
      const gid=g.uid||g.docId;
      if(g._deleted||(g.kind||'open')!==(current.kind||'open')||!gid||gid===id||g.docId&&g.docId===current.docId||seen.has(gid))return false;
      seen.add(gid);return true;
    }).flatMap(g=>(g.players||[]).filter(x=>p.pid?x.pid===p.pid:!x.pid&&norm(x.name)===norm(p.name)).slice(0,1).map(x=>({g,p:x})));
  }
  function averageStats(rows){
    if(!rows.length)return null;
    const avg={rating:0,acc:0,kd:0,shots:0,kills:0,deaths:0,dmg:0,taken:0};
    rows.forEach(p=>{const s=p.stats||{};Object.keys(avg).forEach(k=>avg[k]+=(k==='kd'?(p.manual?.kd?num(s.kd):kd(s)):num(s[k]))/rows.length);});
    return avg;
  }
  function exchangeHistory(games,pid,profiles={}){
    const incoming=new Map(),outgoing=new Map();let gamesWithData=0;
    const add=(map,g,me,name,hits,rate,exact)=>{
      hits=num(hits);if(hits<=0)return;
      const matches=(g.players||[]).filter(p=>norm(p.name)===norm(name));
      const enemy=matches.length===1?matches[0]:null;
      const alias=matches.length===0?Object.values(profiles).filter(p=>!p._deleted&&[p.name,...p.aliases||[]].some(n=>norm(n)===norm(name))):[];
      const id=enemy?.pid||(alias.length===1?alias[0].pid:'')||'',k=id||'name:'+norm(name);
      if(k===me.pid)return;
      /* игрок, который просил не показывать его в чужих личных счетах (ведущий, что играет
         почти каждую игру, — иначе он у всех «главная угроза»); его собственные размены остаются */
      if(id&&root.GKCore.isNoFoes&&root.GKCore.isNoFoes(id))return;
      let row=map.get(k);if(!row){row={key:k,pid:id,name:profiles[id]?.name||enemy?.name||name,hits:0,damage:0,unknownHits:0};map.set(k,row);}
      /* команда цели — для цвета на карточке; за несколько игр — последняя известная */
      if(enemy&&enemy.team)row.team=enemy.team;
      /* урон из событий — точный; без событий — попадания × урон автомата за выстрел */
      row.hits+=hits;if(exact!==undefined)row.damage+=num(exact);else if(rate>0)row.damage+=hits*rate;else row.unknownHits+=hits;
    };
    const seen=new Set();games.forEach(g=>{
      if(g._deleted)return;const gid=g.uid||g.docId;if(gid&&seen.has(gid))return;if(gid)seen.add(gid);
      const me=(g.players||[]).find(p=>key(p)===pid);if(!me)return;
      if(Object.keys(me.hitsBy||{}).length||Object.keys(me.woundsBy||{}).length)gamesWithData++;
      const dTo=me.dmgTo||null,dFrom=me.dmgFrom||null;
      Object.entries(me.hitsBy||{}).forEach(([name,hits])=>add(outgoing,g,me,name,hits,num(me.dps),dTo&&name in dTo?num(dTo[name]):undefined));
      Object.entries(me.woundsBy||{}).forEach(([name,hits])=>{const others=(g.players||[]).filter(p=>norm(p.name)===norm(name));add(incoming,g,me,name,hits,others.length===1?num(others[0].dps):0,dFrom&&name in dFrom?num(dFrom[name]):undefined);});
    });
    const sorted=map=>[...map.values()].sort((a,b)=>b.hits-a.hits||b.damage-a.damage||a.name.localeCompare(b.name));
    return {incoming:sorted(incoming),outgoing:sorted(outgoing),gamesWithData};
  }
  function exchangeLeaders(history){
    const best=rows=>{const known=rows.filter(r=>r.damage>0),pool=known.length?known:rows;const r=pool.slice().sort((a,b)=>known.length?b.damage-a.damage:b.hits-a.hits)[0];return r?{...r,dmg:known.length?r.damage:r.hits,unit:known.length?'damage':'hits'}:null;};
    const threat=best(history.incoming||[]),target=best(history.outgoing||[]);
    return {threat,target,same:!!(threat&&target&&threat.key===target.key)};
  }
  function exchangeHtml(history){
    const section=(title,rows)=>'<h3>'+title+'</h3>'+(rows.length?rows.slice(0,5).map((r,i)=>'<div class="exchange-row"><span class="exchange-name">'+(i+1)+'. '+html(r.name)+'</span><span><b>'+Math.round(r.hits)+'</b><small>попаданий</small></span><span><b>'+(r.unknownHits?(r.damage?Math.round(r.damage)+'+':'—'):Math.round(r.damage))+'</b><small>урон'+(r.unknownHits?' неполный':'')+'</small></span></div>').join(''):'<p class="who">Нет данных по попаданиям.</p>');
    return '<h2>История разменов</h2><p class="who">Топ‑5 по попаданиям за выбранный период. Данные есть за '+history.gamesWithData+' игр. Урон рассчитан отдельно для каждой игры.</p>'+section('Кто попадал в вас',history.incoming)+section('В кого попадали вы',history.outgoing);
  }
  /* ---------- отчёт по раундам ----------
     Одна и та же разметка нужна и ведущему в приложении, и игроку на сайте,
     поэтому живёт здесь. Числа уже посчитаны при загрузке статистики —
     здесь только показ. Столбцы, которых в раунде не было, не выводим. */
  /* Команды раунда: убийства рядом со счётом, который вписал ведущий. Строки
     счёта идут параллельно боевым раундам; разошлись по числу — счёта не знаем.
     Пометка — когда бой и результат расходятся: убили больше, а проиграли;
     или почти поровну, но победа с разрывом. */
  function roundTeams(g,ri){
    const rs=(g.roundStats||[])[ri];if(!rs)return null;
    const teams=root.GKCore.teams||{},name=t=>(teams[t]||{}).name||t,kills={};
    (rs.players||[]).filter(p=>!p.out&&p.team).forEach(p=>{kills[p.team]=(kills[p.team]||0)+num((p.stats||{}).kills);});
    const fight=(g.roundStats||[]).filter(r=>!r.warmup),rows=g.rounds||[];
    let score=null;
    if(!rs.warmup&&fight.length===rows.length){const s=(rows[fight.indexOf(rs)]||{}).s||{};if(Object.keys(kills).some(t=>num(s[t])>0))score=s;}
    const list=Object.keys(kills);let note='';
    if(score&&!rs.ffa&&list.length>=2){
      const best=Math.max(...list.map(t=>num(score[t]))),win=list.filter(t=>num(score[t])===best);
      if(win.length===1){
        const w=win[0],rest=list.filter(t=>t!==w),top=rest.sort((a,b)=>kills[b]-kills[a])[0],wk=kills[w],lk=kills[top];
        const gap=best-Math.max(...rest.map(t=>num(score[t])));
        if(lk>=wk*1.3&&lk-wk>=5)note=name(top)+' убили на '+Math.round((lk/Math.max(1,wk)-1)*100)+'% больше, но проиграли раунд';
        else if(Math.abs(wk-lk)<=Math.max(3,wk*.1)&&gap>=2)note='при почти равных убийствах '+name(w)+' выиграли с разрывом '+gap;
      }
    }
    return {kills,score,note,line:list.length>=2?list.map(t=>name(t)+' '+kills[t]+(score?' · счёт '+num(score[t]):'')).join(' — '):''};
  }
  function roundReportHtml(g,foes,edit,an){
    const A=root.GKAnalysis;
    const rounds=(g&&g.roundStats)||[];
    if(!rounds.length)return '<p class="who">У этой игры статистики по раундам нет.</p>';
    const teams=root.GKCore.teams||{};
    const art=root.ART||(typeof ART!=='undefined'?ART:{});
    const dot=t=>'<i class="rr-dot" style="background:'+((teams[t]||{}).color||'#888')+'"></i>';
    const cell=v=>'<td>'+html(v===undefined||v===''?'—':v)+'</td>';
    const has=(rows,k)=>rows.some(p=>num((p.stats||{})[k])>0);
    return rounds.map((r,ri)=>{
      const rows=(r.players||[]).slice().sort((a,b)=>num((b.stats||{}).rating)-num((a.stats||{}).rating));
      const cols=[['rating','Рейтинг'],['kills','Убийств'],['deaths','Смертей'],['dmg','Урон'],['taken','Получил'],['acc','Точность'],['shots','Выстрелов']];
      if(has(rows,'streak'))cols.push(['streak','Серия']);
      if(has(rows,'flags')||has(rows,'flagsIn'))cols.push(['flags','Взял флагов'],['flagsIn','Донёс']);
      /* флагоносцы: урон по чужим флагоносцам, сколько их убил, сколько урона получил сам с флагом */
      if(has(rows,'fgDealt'))cols.push(['fgDealt','Урон по флагоносцам']);
      if(has(rows,'fgKills'))cols.push(['fgKills','Убил флагоносцев']);
      if(has(rows,'fgTaken'))cols.push(['fgTaken','Получил с флагом']);
      /* контрольные точки: перехваты, поддержка (рядом, но перехватил не он), урон по перехватывающим */
      if(has(rows,'pts')||has(rows,'ptsNear'))cols.push(['pts','Перехватил точек'],['ptsHelp','Поддержка на точке']);
      if(has(rows,'ptDealt'))cols.push(['ptDealt','Урон по перехватывающим']);
      if(has(rows,'fDmg'))cols.push(['fDmg','По своим']);
      if(has(rows,'bDeaths'))cols.push(['bDeaths','Смерти от пульта и гранат']);
      if(has(rows,'bTaken'))cols.push(['bTaken','Урон от пульта и гранат']);
      if(has(rows,'aDeaths'))cols.push(['aDeaths','Убит админом, не в счёт']);
      const head='<tr><th>Игрок</th>'+cols.map(c=>'<th>'+c[1]+'</th>').join('')+'</tr>';
      const derived=root.GKCore.derived||{};
      const show=(p,k)=>{if(derived[k])return Math.round(derived[k](p.stats||{}));const v=(p.stats||{})[k];const n=v===undefined?0:v;return k==='acc'?n+'%':n;};
      const body=rows.map(p=>'<tr'+(p.out?' class="rr-out"':'')+'><td class="rr-name">'+dot(p.team)+html(p.name)+
        (p.out?' <small>вне зачёта</small>':'')+'</td>'+
        cols.map(c=>cell(show(p,c[0]))).join('')+'</tr>').join('');
      const feats=(r.feats||[]).map(f=>'<div class="rr-feat">'+
        (art[f.icon]?'<img src="'+html(art[f.icon])+'" alt="">':'')+
        '<div><b>'+html(f.label)+'</b><span>'+html(f.who)+
        (f.val?' · '+html(f.val):'')+'</span></div></div>').join('');
      const mark=[r.minutes?r.minutes+' мин':'',
        r.warmup&&!/пристрел/i.test(r.title||'')?'пристрелка':'',
        r.ffa&&!/сам за себя/i.test(r.title||'')?'каждый сам за себя':'',
        r.off?'не в итогах игры':'',A?A.roundMark(an,ri):''].filter(Boolean).join(' · ');
      /* Ведущему к каждому раунду даём управление: назвать, учитывать или нет,
         отметить пристрелку и «каждый сам за себя» (автоматы ставят эти отметки
         не всегда верно) и слить с предыдущим. Игрокам на сайте — только просмотр. */
      const box=(cls,on,label)=>'<label class="rr-use"><input type="checkbox" class="'+cls+'" data-r="'+ri+'"'+
        (on?' checked':'')+'> '+label+'</label>';
      const tools=edit?'<div class="rr-tools">'+
        '<input class="rr-name" data-r="'+ri+'" value="'+html(r.title||'')+'" placeholder="Название раунда">'+
        box('rr-on',!r.off,'в итогах')+box('rr-warm',r.warmup,'пристрелка')+box('rr-ffa',r.ffa,'каждый сам за себя')+
        (ri?'<button class="rr-merge" data-r="'+ri+'">⬆ слить с предыдущим</button>':'')+
        '</div>':'';
      const tm=roundTeams(g,ri);
      const teamLine=tm&&tm.line?'<p class="rr-team">Убийства: '+html(tm.line)+(tm.note?'<br><b>'+html(tm.note)+'</b>':'')+'</p>':'';
      return '<section class="rr'+(r.off?' rr-skip':'')+'"><h3>'+html(r.title||('Раунд '+(ri+1)))+
        '<small>'+html(mark)+'</small></h3>'+tools+teamLine+
        (feats?'<div class="rr-feats">'+feats+'</div>':'')+
        '<div class="rr-wrap"><table class="rr-table">'+head+body+'</table></div>'+
        (A?A.roundHtml(an,ri,rows):'')+
        (foes&&foes[ri]?foeHtml(foes[ri]):'')+'</section>';
    }).join('');
  }
  /* Личные счёты раунда: по три самых частых цели в каждую сторону. */
  function foeHtml(map){
    const names=Object.keys(map||{});if(!names.length)return '';
    const top=obj=>Object.entries(obj||{}).sort((a,b)=>b[1]-a[1]).slice(0,3)
      .map(([n,v])=>html(n)+' ×'+Math.round(v)).join(', ')||'—';
    const rows=names.sort().map(n=>'<tr><td class="rr-name">'+html(n)+'</td><td>'+top(map[n].hitsBy)+
      '</td><td>'+top(map[n].woundsBy)+'</td></tr>').join('');
    return '<details class="rr-foes"><summary>Личные счёты раунда</summary><div class="rr-wrap">'+
      '<table class="rr-table"><tr><th>Игрок</th><th>Попадал в</th><th>Получал от</th></tr>'+rows+'</table></div></details>';
  }
  function validateGame(g){
    if(!g||typeof g!=='object'||!Array.isArray(g.players)||!g.players.length||g.players.length>1000)throw Error('Некорректный состав игры');
    if(!date(g.date))throw Error('Дата игры должна иметь вид ДД.ММ.ГГГГ');
    if(g.kind&&!['open','private'].includes(g.kind))throw Error('Неизвестный тип игры');
    if(g.teams!==undefined&&(!Array.isArray(g.teams)||!g.teams.length||g.teams.length>4||g.teams.some(t=>!['red','green','blue','yellow'].includes(t))))throw Error('Некорректный список команд');
    if(g.rounds!==undefined&&(!Array.isArray(g.rounds)||g.rounds.some(r=>!r||typeof r.mode!=='string'||!r.s||typeof r.s!=='object')))throw Error('Некорректные раунды');
    if(g.scores!==undefined&&(!g.scores||typeof g.scores!=='object'||Object.values(g.scores).some(v=>!Number.isFinite(Number(String(v).replace(',','.')))||num(v)<0)))throw Error('Некорректный счёт');
    g.players.forEach(p=>{if(!p||typeof p.name!=='string'||!p.name.trim()||p.name.length>150||!p.stats||typeof p.stats!=='object')throw Error('Некорректный игрок');if(p.team&&!['red','green','blue','yellow'].includes(p.team))throw Error('Неизвестная команда');if(p.awards!==undefined&&(!Array.isArray(p.awards)||p.awards.some(a=>!a||typeof a.name!=='string'||(a.crit!==undefined&&typeof a.crit!=='string'))))throw Error('Некорректные награды');for(const k of ['shots','kills','deaths','dmg','taken','acc','rating','flags','flagsIn','pts','ptsNear','ptDealt','streak','fDmg','fKills','lastHero','aDeaths','bDeaths','bTaken']){const v=p.stats[k];if(v!==undefined&&(!Number.isFinite(Number(String(v).replace(',','.').replace('%','').replace(/\s/g,'')))||num(v)<0))throw Error('Некорректный показатель '+k);}if(num(p.stats.acc)>100)throw Error('Точность больше 100%');});
    return g;
  }
  function validateBackup(d){
    const json=JSON.stringify(d);if(/"(?:__proto__|constructor|prototype)"\s*:/.test(json))throw Error('Недопустимые ключи в копии');
    if(!d||!Array.isArray(d.games)||d.games.length>10000)throw Error('Это не файл архива');d.games.forEach(validateGame);
    for(const part of ['profiles','photos'])if(d[part]!==undefined&&(!d[part]||typeof d[part]!=='object'||Array.isArray(d[part])))throw Error('Некорректный раздел '+part);
    if(d.deleted!==undefined&&(!Array.isArray(d.deleted)||d.deleted.some(x=>typeof x?.uid!=='string'||!date(x.date))))throw Error('Некорректная история удалений');
    if(d.draft){const draft=typeof d.draft==='string'?JSON.parse(d.draft):d.draft;if(!Array.isArray(draft.cards)||!draft.game||!draft.sheet)throw Error('Некорректный черновик');if(draft.cards.length)validateGame({players:draft.cards,date:draft.game.date,kind:draft.game.kind});}
    Object.values(d.profiles||{}).forEach(p=>{if(typeof p?.pid!=='string'||typeof p.name!=='string'||!Array.isArray(p.aliases)||p.aliases.some(a=>typeof a!=='string'))throw Error('Некорректный профиль');});
    Object.values(d.photos||{}).forEach(p=>{if(typeof p?.src!=='string'||!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p.src))throw Error('Некорректная фотография');});return d;
  }
  /* Силуэт бойца с автоматом — вместо фото, когда его нет. Одни и те же контуры
     рисуют и карточку (Path2D), и кружки на сайте (SVG). Поле 200×240.
     Автомат описан прямоугольниками «как лежит» и повёрнут поперёк груди. */
  const silhouette=(()=>{
    const ang=-0.38,ox=104,oy=172,c=Math.cos(ang),s=Math.sin(ang);
    const poly=pts=>'M'+pts.map(([x,y])=>(ox+x*c-y*s).toFixed(1)+' '+(oy+x*s+y*c).toFixed(1)).join(' L')+' Z';
    const gun=[
      [[-40,-8],[70,-8],[70,8],[-40,8]],          // ствольная коробка
      [[-40,-6],[-78,-1],[-80,14],[-40,10]],      // приклад
      [[70,-3],[122,-3],[122,2],[70,2]],          // ствол
      [[10,8],[24,8],[31,34],[18,36]],            // магазин
      [[-16,8],[-5,8],[-9,27],[-19,25]],          // рукоять
      [[-8,-15],[22,-15],[22,-8],[-8,-8]]         // прицел
    ].map(poly).join(' ');
    const body='M100 26 C120 26 132 40 132 58 L134 63 L66 63 L68 58 C68 40 80 26 100 26 Z'+   // шлем
      ' M77 66 L123 66 C121 82 112 92 100 92 C88 92 79 82 77 66 Z'+                          // лицо
      ' M89 90 L111 90 L112 104 L88 104 Z'+                                                  // шея
      ' M30 240 L32 152 C34 120 60 104 100 102 C140 104 166 120 168 152 L170 240 Z';         // плечи
    const svg=(fill,gunFill,edge)=>'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 240" aria-hidden="true">'+
      '<path d="'+body+'" fill="'+fill+'"/><path d="'+gun+'" fill="'+gunFill+'" stroke="'+edge+'" stroke-width="5" stroke-linejoin="round"/></svg>';
    return {body,gun,svg};
  })();
  /* медали за период: обычно — сколько раз получена; у «Мультикилла» — лучшая
     серия за период (как «×5» на карточке игры), а не сколько раз его давали */
  function tallyMedal(t,w){
    if(!w||!w.name)return t;
    if(norm(w.name)==='мультикилл')t[w.name]=Math.max(t[w.name]||0,num(w.count)||num(w.val)||1);
    else t[w.name]=(t[w.name]||0)+1;
    return t;
  }
  /* Расписание открытых игр (коллекция events). Те же правила, что у сайта клуба:
     игры с сегодняшнего дня (по Батуми), без отменённых, по дате и времени, не больше 4. */
  const EVENT_PLACES={legendary:'Арена Legendary','crystal-trout':'Crystal Trout','lego-city':'Lego City'};
  const eventToday=(now=new Date())=>{const p=new Intl.DateTimeFormat('en',{timeZone:'Asia/Tbilisi',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now),v=t=>p.find(x=>x.type===t).value;return v('year')+'-'+v('month')+'-'+v('day');};
  const eventKey=e=>String(e&&e.date||'')+' '+String(e&&e.time||'');
  const eventSort=(a,b)=>eventKey(a).localeCompare(eventKey(b));
  function upcomingEvents(list,today=eventToday(),limit=4){
    return (list||[]).filter(e=>e&&e.date&&e.date>=today&&e.status!=='cancelled').sort(eventSort).slice(0,limit);
  }
  const eventPlace=p=>EVENT_PLACES[p]||String(p||'');
  const eventNum=v=>{const n=Math.round(Number(v));return Number.isFinite(n)&&n>0?n:0;};
  /* заполненность: записались — плотная часть полоски, думают — полупрозрачная */
  function eventFill(e){
    const cap=eventNum(e.capacity),going=eventNum(e.going),maybe=eventNum(e.maybe);
    const pct=cap?Math.min(100,Math.round(going/cap*100)):0;
    return {cap,going,maybe,left:cap?Math.max(cap-going,0):null,pct,pctMaybe:cap?Math.min(100-pct,Math.round(maybe/cap*100)):0};
  }
  const eventDate=(date,opt)=>{try{return new Intl.DateTimeFormat('ru-RU',{timeZone:'UTC',...opt}).format(new Date(date+'T12:00:00Z'));}catch(e){return String(date||'');}};
  function eventShift(date,days){const d=new Date(date+'T12:00:00Z');if(isNaN(d))return date;d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);}
  function eventEnd(time,hours=2){const m=/^(\d{1,2}):(\d{2})$/.exec(time||'');if(!m)return '';const t=((+m[1]+hours)%24+24)%24;return String(t).padStart(2,'0')+':'+m[2];}
  /* ---------- деление на команды ----------
     Сила игрока — средний рейтинг за игру по последним BAL_LAST играм, подтянутый
     к рейтингу новичка: одна удачная игра не делает из человека лидера. Рейтинг
     новичка — средний рейтинг людей в их первой игре. Первый месяц архива не
     берём: тогда «впервые» попадали в архив и давние игроки. */
  const BAL_LAST=10,BAL_PULL=1;
  function newbieRating(games){
    const list=(games||[]).filter(g=>g&&date(g.date)&&Array.isArray(g.players)).sort((a,b)=>date(a.date)-date(b.date));
    if(!list.length)return 40;
    const cut=new Date(date(list[0].date));cut.setDate(cut.getDate()+30);
    const seen=new Set(),all=[],late=[];
    list.forEach(g=>g.players.forEach(p=>{if(!p||p.exclude)return;const k=key(p);if(seen.has(k))return;seen.add(k);
      const r=num(p.stats&&p.stats.rating);all.push(r);if(date(g.date)>=cut)late.push(r);}));
    const use=late.length>=5?late:all,avg=use.reduce((s,x)=>s+x,0)/(use.length||1);
    return use.length?Math.round(avg*10)/10:40;
  }
  /* Поправка на выигранные раунды. Рейтинг почти не говорит, как часто человек
     выигрывает (по архиву 2026 года связи нет), а вместе они предсказывают исход
     игры заметно лучше. Множитель = выиграно / ожидалось (при двух командах
     ожидается половина раундов): 55% побед → ×1,1. К реальным раундам добавляем
     BAL_WIN_PRIOR «ожидаемых» побед — на паре игр процент ничего не значит;
     множитель держим в пределах BAL_WIN_MIN…BAL_WIN_MAX. */
  const BAL_WIN_PRIOR=10,BAL_WIN_MIN=.8,BAL_WIN_MAX=1.2;
  /* Кто сыграл от BAL_VET игр, тот не слабее новичка: опыт игры (точки, прикрытие,
     знание карты) рейтинг видит не весь, а у новичка сила — лишь средняя по первым играм. */
  const BAL_VET=5;
  /* сколько делений перебирать целиком; больше — быстрый поиск с обменами */
  const BAL_FULL=250000;
  /* вес пожелания «сильных и слабых поровну»: очков силы за лишнего человека уровня */
  const BAL_TIER=3;
  /* раунды игры по командам: из списка раундов, иначе — из общего счёта */
  function roundWins(g){
    const tw={};let tot=0;
    const add=sc=>Object.entries(sc||{}).forEach(([t,v])=>{const x=num(v);if(x>0){tw[t]=(tw[t]||0)+x;tot+=x;}});
    (g.rounds||[]).forEach(r=>add(r&&r.s));
    if(!tot)add(g.scores);
    return {tw,tot};
  }
  /* key → {games, rating (среднее по последним играм), wins, rounds, winRate, winMult, power} */
  function playerPowers(games,newbie=newbieRating(games)){
    const by=new Map();
    (games||[]).filter(g=>g&&date(g.date)&&Array.isArray(g.players)).sort((a,b)=>date(b.date)-date(a.date))
      .forEach(g=>{
        const ps=g.players.filter(p=>p&&!p.exclude),{tw,tot}=roundWins(g);
        const k=new Set(ps.map(p=>p.team).filter(Boolean)).size;
        ps.forEach(p=>{const id=key(p);let x=by.get(id);if(!x)by.set(id,x={n:0,list:[],w:0,t:0,e:0});
          x.n++;if(x.list.length>=BAL_LAST)return;
          x.list.push(num(p.stats&&p.stats.rating));
          if(tot&&k>=2&&p.team){x.w+=tw[p.team]||0;x.t+=tot;x.e+=tot/k;}});
      });
    const out=new Map(),r1=v=>Math.round(v*10)/10;
    by.forEach((x,k)=>{const s=x.list.reduce((a,v)=>a+v,0),base=(s+BAL_PULL*newbie)/(x.list.length+BAL_PULL);
      const mult=Math.min(BAL_WIN_MAX,Math.max(BAL_WIN_MIN,(x.w+BAL_WIN_PRIOR)/(x.e+BAL_WIN_PRIOR)));
      const raw=base*mult,floor=x.n>=BAL_VET&&raw<newbie;
      out.set(k,{games:x.n,rating:r1(s/x.list.length),wins:x.w,rounds:x.t,winRate:x.t?x.w/x.t:null,
        winMult:Math.round(mult*1000)/1000,base:r1(base),power:r1(floor?newbie:raw),floor});});
    return out;
  }
  /* Делим людей на k команд. Размеры — поровну (или с разницей в одного), либо свои
     (sizes: [7, 9]). «Вместе» склеивает людей в одну группу, «порознь» — штраф.
     items: [{id, power}]; together / apart: [[id, id]]; smallFor — при неравных
     размерах этот игрок в самой маленькой команде. variant — номер варианта среди
     почти одинаково хороших: «Другой вариант» листает их.

     Обычно перебираются все возможные деления (см. exhaustive), так что результат
     не зависит от прошлых нажатий и начальной расстановки.

     Сила команды — средняя сила с поправкой на численность: (средняя + сумма /
     средний размер) / 2. При равных размерах это просто средняя; при 6 против 7
     шестёрка должна быть в среднем немного сильнее — людей у неё меньше. */
  function balanceTeams(items,opts={}){
    let {teams:k=2,sizes=null,together=[],apart=[],smallFor=null,variant=0,tries}=opts;
    const n=items.length;
    if(Array.isArray(sizes)&&sizes.length>=2&&sizes.length<=4&&sizes.every(v=>Number.isInteger(v)&&v>=1)&&sizes.reduce((a,v)=>a+v,0)===n)k=sizes.length;
    else sizes=null;
    k=Math.max(2,Math.min(4,k|0||2));
    if(n<k)return null;
    /* у каждой команды своё место: cap[t] — сколько в ней людей */
    const cap=sizes?sizes.slice():[...Array(k).keys()].map(t=>Math.floor(n/k)+(t<n%k?1:0));
    const capMax=Math.max(...cap),capMin=Math.min(...cap),m=n/k;
    /* попыток меньше, когда людей много: каждая дольше, а хороших делений и так много */
    if(!tries)tries=n<=16?300:n<=24?150:80;
    const idx=new Map(items.map((it,i)=>[it.id,i])),par=items.map((_,i)=>i);
    const find=i=>par[i]===i?i:(par[i]=find(par[i]));
    const broken=[];
    together.forEach(([a,b])=>{const x=idx.get(a),y=idx.get(b);if(x===undefined||y===undefined||x===y)return;
      const rx=find(x),ry=find(y);if(rx===ry)return;
      const size=r=>par.filter((_,i)=>find(i)===r).length;
      if(size(rx)+size(ry)>capMax){broken.push({type:'together',a,b});return;}   // группа больше команды
      par[rx]=ry;});
    const groups=[];const gi=new Map();
    items.forEach((it,i)=>{const r=find(i);if(!gi.has(r)){gi.set(r,groups.length);groups.push({m:[],sum:0});}const g=groups[gi.get(r)];g.m.push(i);g.sum+=it.power;});
    const G=groups.length,len=groups.map(g=>g.m.length);
    const groupOf=items.map((_,i)=>gi.get(find(i)));
    const apartG=apart.map(([a,b])=>[idx.get(a),idx.get(b)]).filter(([x,y])=>x!==undefined&&y!==undefined&&x!==y)
      .map(([x,y])=>[groupOf[x],groupOf[y],items[x].id,items[y].id]);
    apartG.forEach(([g1,g2,a,b])=>{if(g1===g2)broken.push({type:'apart',a,b});});
    const gSmall=capMax>capMin&&smallFor!=null&&idx.has(smallFor)?groupOf[idx.get(smallFor)]:-1;
    /* случайности — от номера попытки, чтобы один и тот же вариант повторялся */
    let seed=2166136261;
    const rnd=()=>{seed=(seed+0x6D2B79F5)>>>0;let t=seed;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};
    /* Главное — сила команд. Вторым делом — сильнейшие: при равной силе все лидеры
       в одной команде, а в другой одни середнячки — так играть неинтересно. Поэтому
       сравниваем ещё среднюю силу трети лучших в каждой команде, с весом 0,5. */
    const top=Math.max(1,Math.round(capMin/3));
    const spread=a=>Math.max(...a)-Math.min(...a);
    /* Уровни: всех играющих делим по силе на трети — сильные, средние, слабые.
       Пожелание, не правило: чтобы в каждой команде их было примерно поровну, а не
       «двое суперсильных и все остальные слабые». Счёт приводим к размеру команды;
       лишний сильный (или слабый) в одной команде стоит tierW очков силы. */
    const tierW=opts.tierWeight??BAL_TIER;
    const rank=items.map((_,i)=>i).sort((x,y)=>items[y].power-items[x].power);
    const tierOf=new Array(n);rank.forEach((i,r)=>{tierOf[i]=Math.min(2,Math.floor(r*3/n));});
    const tc=new Array(k*3);
    const tierPen=(as,sz)=>{tc.fill(0);for(let i=0;i<n;i++)tc[as[groupOf[i]]*3+tierOf[i]]++;
      let p=0;for(let l=0;l<3;l++){let mx=-Infinity,mn=Infinity;for(let t=0;t<k;t++){const v=tc[t*3+l]*m/sz[t];if(v>mx)mx=v;if(v<mn)mn=v;}p+=mx-mn;}
      return p;};
    const score=as=>{const sum=new Array(k).fill(0),sz=new Array(k).fill(0),pw=[...Array(k)].map(()=>[]);
      for(let j=0;j<G;j++){const t=as[j];sum[t]+=groups[j].sum;sz[t]+=len[j];for(const i of groups[j].m)pw[t].push(items[i].power);}
      const avg=sum.map((s,t)=>s/(sz[t]||1)),str=avg.map((a,t)=>a*(1+sz[t]/m)/2);let bad=0;
      const lead=pw.map(l=>{const t=l.sort((x,y)=>y-x).slice(0,top);return t.reduce((a,v)=>a+v,0)/(t.length||1);});
      for(const [g1,g2] of apartG)if(g1!==g2&&as[g1]===as[g2])bad++;
      if(gSmall>=0&&cap[as[gSmall]]!==capMin)bad++;
      return {v:spread(str)+.5*spread(lead)+tierW*tierPen(as,sz)+bad*1000,avg,sum,sz,bad};};
    /* Улучшаем деление обменами между двумя командами: до двух групп с каждой
       стороны, лишь бы людей переходило поровну (иначе поедут размеры). Обмен
       «пара ↔ двое одиночек» простым обменом по одному не найти. */
    const improve=(as,deep)=>{let cur=score(as);
      for(let pass=0;pass<50;pass++){let best=null;
        const byT=[...Array(k)].map(()=>[]);for(let j=0;j<G;j++)byT[as[j]].push(j);
        const sets=t=>{const l=byT[t],out=l.map(j=>[j]);if(deep)for(let a=0;a<l.length;a++)for(let b=a+1;b<l.length;b++)out.push([l[a],l[b]]);return out;};
        const S=byT.map((_,t)=>sets(t).map(x=>({x,n:x.reduce((s,j)=>s+len[j],0)})));
        for(let A=0;A<k;A++)for(let B=A+1;B<k;B++)for(const p of S[A])for(const q of S[B]){
          if(p.n!==q.n)continue;
          for(const j of p.x)as[j]=B;for(const j of q.x)as[j]=A;
          const s=score(as);if(s.v<(best?best.s.v:cur.v)-1e-9)best={s,p:p.x,q:q.x,A,B};
          for(const j of p.x)as[j]=A;for(const j of q.x)as[j]=B;}
        if(!best)break;
        for(const j of best.p)as[j]=best.B;for(const j of best.q)as[j]=best.A;cur=best.s;}
      return cur;};
    const found=new Map();
    /* Полный перебор: каждое деление с нуля, все возможные расстановки групп по
       командам. Пока их не больше BAL_FULL, это быстро (до 24 человек на двоих);
       иначе — поиск ниже: случайные начальные деления, улучшенные обменами. */
    const exhaustive=()=>{
      const order=items.map((_,i)=>i).sort((x,y)=>items[y].power-items[x].power);
      const gOrd=groups.map((_,j)=>j).sort((x,y)=>len[y]-len[x]);
      const as=new Array(G),sum=new Array(k).fill(0),sz=new Array(k).fill(0);
      const cnt=new Array(k),ls=new Array(k),str=new Array(k);
      let leaves=0,best=Infinity;const res=[];
      const leaf=()=>{
        if(++leaves>BAL_FULL)throw BAL_FULL;
        for(let t=0;t<k;t++){cnt[t]=0;ls[t]=0;str[t]=sum[t]/sz[t]*(1+sz[t]/m)/2;}
        for(const i of order){const t=as[groupOf[i]];if(cnt[t]<top){ls[t]+=items[i].power;cnt[t]++;}}
        let bad=0;for(const [g1,g2] of apartG)if(g1!==g2&&as[g1]===as[g2])bad++;
        if(gSmall>=0&&cap[as[gSmall]]!==capMin)bad++;
        let smx=-Infinity,smn=Infinity,lmx=-Infinity,lmn=Infinity;
        for(let t=0;t<k;t++){const l=ls[t]/(cnt[t]||1);if(str[t]>smx)smx=str[t];if(str[t]<smn)smn=str[t];if(l>lmx)lmx=l;if(l<lmn)lmn=l;}
        const v=smx-smn+.5*(lmx-lmn)+tierW*tierPen(as,sz)+bad*1000;
        if(v<=best+3){if(v<best)best=v;res.push({as:as.slice(),v});
          /* хранить все почти равные не нужно — хватит 300 лучших */
          if(res.length>3000){res.sort((x,y)=>x.v-y.v);res.length=300;}}
      };
      const go=d=>{
        if(d===G){leaf();return;}
        const j=gOrd[d];
        for(let t=0;t<k;t++){
          if(sz[t]+len[j]>cap[t])continue;
          /* пустые команды одного размера одинаковы — кладём только в первую из них */
          if(sz[t]===0){let dup=false;for(let u=0;u<t;u++)if(sz[u]===0&&cap[u]===cap[t]){dup=true;break;}if(dup)continue;}
          as[j]=t;sum[t]+=groups[j].sum;sz[t]+=len[j];go(d+1);sum[t]-=groups[j].sum;sz[t]-=len[j];}
      };
      try{go(0);}catch(e){if(e===BAL_FULL)return false;throw e;}
      res.filter(r=>r.v<=best+3).sort((x,y)=>x.v-y.v).slice(0,300).forEach(r=>keep(r.as,score(r.as)));
      return true;
    };
    const keep=(as,cur)=>{
      const teamsOf=[...Array(k).keys()].map(x=>items.filter((_,i)=>as[groupOf[i]]===x).map(it=>it.id));
      /* при равных размерах одинаковые деления с переставленными командами — один вариант */
      const sig=sizes?teamsOf.map(l=>l.slice().sort().join('\u0001')).join('\u0002'):teamsOf.map(l=>l.slice().sort().join('\u0001')).sort().join('\u0002');
      if(!found.has(sig))found.set(sig,{teams:teamsOf,as:as.slice(),avg:cur.avg,sum:cur.sum,v:cur.v,bad:cur.bad});};
    const full=exhaustive();
    for(let t=0;!full&&t<tries;t++){
      const order=groups.map((g,j)=>j).sort((a,b)=>len[b]-len[a]||groups[b].sum*(0.85+rnd()*0.3)-groups[a].sum*(0.85+rnd()*0.3));
      const as=new Array(G),sum=new Array(k).fill(0),sz=new Array(k).fill(0);let ok=true;
      for(const j of order){
        const cand=[...Array(k).keys()].filter(x=>sz[x]+len[j]<=cap[x]).sort((a,b)=>sum[a]/(sz[a]||1)-sum[b]/(sz[b]||1)+(rnd()-.5)*0.2);
        if(!cand.length){ok=false;break;}
        const x=cand[0];as[j]=x;sum[x]+=groups[j].sum;sz[x]+=len[j];}
      if(!ok||sz.some((v,x)=>v!==cap[x]))continue;
      keep(as,improve(as,false));
    }
    if(!found.size)return null;
    /* лучшие — дополнительно обменами по две группы */
    if(!full&&len.some(l=>l>1))[...found.values()].sort((a,b)=>a.v-b.v).slice(0,3).forEach(f=>{const as=f.as.slice();keep(as,improve(as,true));});
    const list=[...found.values()].sort((a,b)=>a.v-b.v);
    /* «почти одинаково хорошие»: не хуже лучшего больше чем на 3 очка */
    const good=list.filter(x=>x.bad===list[0].bad&&x.v<=list[0].v+3);
    const pick=good[((variant%good.length)+good.length)%good.length];
    pick.bad&&apartG.forEach(([g1,g2,a,b])=>{if(g1!==g2&&pick.teams.some(l=>l.includes(a)&&l.includes(b)))broken.push({type:'apart',a,b});});
    if(pick.bad&&gSmall>=0&&!pick.teams.some(l=>l.includes(smallFor)&&l.length===capMin))broken.push({type:'small',a:smallFor,b:smallFor});
    const r1=v=>Math.round(v*10)/10;
    const tiersOf=l=>[0,1,2].map(t=>l.filter(id=>tierOf[idx.get(id)]===t).length);
    return {teams:pick.teams,tiers:pick.teams.map(tiersOf),avg:pick.avg.map(r1),sum:pick.sum.map(v=>Math.round(v)),diff:r1(spread(pick.avg)),sumDiff:Math.round(spread(pick.sum)),
      equal:capMax===capMin,variants:good.length,broken};
  }
  /* ---------- Уже поделённые команды: доделить и усилить ----------
     Здесь команды уже есть (cur: id → номер команды, 0…k−1), и важно не
     перетасовать всех заново. Оценка та же, что у balanceTeams: сила команд с
     поправкой на численность, треть лучших, уровни (если tierWeight не 0),
     пожелания. Размеры: свои (sizes) — ровно такие; иначе разница не больше одного. */
  function teamCtx(items,opts){
    let {teams:k=2,sizes=null,together=[],apart=[],smallFor=null}=opts||{};
    const n=items.length;
    if(Array.isArray(sizes)&&sizes.length>=2&&sizes.length<=4&&sizes.every(v=>Number.isInteger(v)&&v>=1)&&sizes.reduce((a,v)=>a+v,0)===n)k=sizes.length;
    else sizes=null;
    k=Math.max(2,Math.min(4,k|0||2));
    if(n<k)return null;
    const m=n/k,idx=new Map(items.map((it,i)=>[it.id,i]));
    const tierW=opts&&opts.tierWeight!=null?opts.tierWeight:BAL_TIER;
    const rank=items.map((_,i)=>i).sort((x,y)=>items[y].power-items[x].power);
    const tierOf=new Array(n);rank.forEach((i,r)=>{tierOf[i]=Math.min(2,Math.floor(r*3/n));});
    const pairs=l=>l.map(([a,b])=>[idx.get(a),idx.get(b)]).filter(([x,y])=>x!==undefined&&y!==undefined&&x!==y);
    const tog=pairs(together),apt=pairs(apart),sIdx=smallFor!=null&&idx.has(smallFor)?idx.get(smallFor):-1;
    const spread=a=>Math.max(...a)-Math.min(...a);
    const sizeOk=sz=>sizes?sz.every((v,t)=>v===sizes[t]):spread(sz)<=1&&sz.every(v=>v>0);
    const score=as=>{
      const sum=new Array(k).fill(0),sz=new Array(k).fill(0),pw=[...Array(k)].map(()=>[]),tc=new Array(k*3).fill(0);
      for(let i=0;i<n;i++){const t=as[i];sum[t]+=items[i].power;sz[t]++;pw[t].push(items[i].power);tc[t*3+tierOf[i]]++;}
      if(sz.some(v=>!v))return null;
      const avg=sum.map((s,t)=>s/sz[t]),str=avg.map((a,t)=>a*(1+sz[t]/m)/2),szMin=Math.min(...sz);
      const top=Math.max(1,Math.round(szMin/3));
      const lead=pw.map(l=>{const t=l.sort((x,y)=>y-x).slice(0,top);return t.reduce((a,v)=>a+v,0)/t.length;});
      let tier=0;for(let l=0;l<3;l++){let mx=-Infinity,mn=Infinity;for(let t=0;t<k;t++){const v=tc[t*3+l]*m/sz[t];if(v>mx)mx=v;if(v<mn)mn=v;}tier+=mx-mn;}
      let bad=0;for(const [x,y] of tog)if(as[x]!==as[y])bad++;
      for(const [x,y] of apt)if(as[x]===as[y])bad++;
      if(sIdx>=0&&Math.max(...sz)>szMin&&sz[as[sIdx]]!==szMin)bad++;
      return {v:spread(str)+.5*spread(lead)+tierW*tier+bad*1000,avg,sum,sz,str,bad};
    };
    const r1=v=>Math.round(v*10)/10;
    const pack=(as,s,changes)=>({teams:[...Array(k).keys()].map(t=>items.filter((_,i)=>as[i]===t).map(it=>it.id)),
      avg:s.avg.map(r1),sum:s.sum.map(v=>Math.round(v)),diff:r1(spread(s.avg)),sumDiff:Math.round(spread(s.sum)),
      equal:spread(s.sz)===0,bad:s.bad,changes});
    return {k,n,m,sizes,idx,score,sizeOk,spread,pack};
  }
  /* Доделить, сохранив команды: пришли новые люди (в cur их нет), кто-то ушёл, или
     команды составлены вручную. Новых раскладываем как угодно, а из тех, у кого
     команда уже есть, перемещаем как можно меньше. Перебираются все расстановки с
     0, 1, 2 и 3 перемещениями (меньше, если вариантов слишком много); для каждого
     числа — лучшая. Вариант с бо́льшим числом перемещений показываем, только если
     он заметно ровнее (хотя бы на очко силы).
     Ответ: {options: [{moves, teams, avg, sum, diff, sumDiff, equal, bad, changes}]},
     changes — [{id, from, to}] (from −1 — новый); {tooMany: true} — новых так много,
     что проще поделить всех заново. */
  function keepTeams(items,cur,opts={}){
    const c=teamCtx(items,opts);if(!c)return null;
    const {k,n}=c;
    const home=items.map(it=>{const t=cur&&cur[it.id];return Number.isInteger(t)&&t>=0&&t<k?t:-1;});
    const E=home.filter(t=>t>=0).length,N=n-E;
    if(Math.pow(k,N)>BAL_FULL)return {tooMany:true,options:[]};
    const C=(a,b)=>{let r=1;for(let i=0;i<b;i++)r=r*(a-i)/(i+1);return r;};
    const est=M=>{let s=0;for(let x=0;x<=M;x++)s+=C(E,x)*Math.pow(k-1,x);return s*Math.pow(k,N);};
    let M=3;while(M>0&&est(M)>BAL_FULL)M--;
    const capHi=c.sizes?c.sizes:new Array(k).fill(Math.ceil(n/k));
    /* сначала те, у кого команда есть: так раньше отсекаются переполненные команды */
    const order=items.map((_,i)=>i).sort((x,y)=>(home[y]>=0)-(home[x]>=0));
    const as=new Array(n),sz=new Array(k).fill(0),best=[];
    const go=(d,mv)=>{
      if(d===n){if(!c.sizeOk(sz))return;const s=c.score(as);if(!s)return;
        /* по 20 лучших на каждое число перемещений — ниже выбираем с оглядкой на разницу силы */
        const b=best[mv]||(best[mv]=[]);if(b.length<20||s.v<b[b.length-1].s.v){b.push({s,as:as.slice()});b.sort((x,y)=>x.s.v-y.s.v);if(b.length>20)b.pop();}
        return;}
      const i=order[d],h=home[i];
      const tryT=(t,cost)=>{if(sz[t]>=capHi[t])return;as[i]=t;sz[t]++;go(d+1,mv+cost);sz[t]--;};
      if(h>=0){tryT(h,0);if(mv<M)for(let t=0;t<k;t++)if(t!==h)tryT(t,1);}
      else for(let t=0;t<k;t++)tryT(t,0);
    };
    go(0,0);
    /* ведущий смотрит на разницу силы: вариант с бо́льшим числом перемещений должен
       быть лучше в целом и при этом не хуже по силе команд */
    const options=[];let prev=null;
    for(let mv=0;mv<=M;mv++){const l=best[mv];if(!l)continue;
      const b=prev?l.find(x=>x.s.v<prev.s.v-1&&c.spread(x.s.str)<=c.spread(prev.s.str)+.5):l[0];
      if(!b)continue;
      const changes=items.map((it,i)=>({id:it.id,from:home[i],to:b.as[i]})).filter(x=>x.from!==x.to);
      options.push({moves:mv,...c.pack(b.as,b.s,changes)});prev=b;}
    return {options};
  }
  /* Усилить команду team: команды уже играют, а одна проигрывает, хоть по цифрам
     силы равны. Предлагаем одну-две перестановки: обмен двух людей между командами
     или переход в эту команду (если размеры это позволяют). Варианты — от «чуть
     сильнее» до «намного сильнее», чтобы ведущий выбрал сам. Учитываются только
     люди с командой. Ответ: [{teams, avg, sum, diff, …, changes, gain, lead}] —
     gain — насколько выросла сила команды, lead — насколько она теперь сильнее
     самой сильной из остальных (меньше нуля — всё ещё слабее). */
  function strengthenTeam(items,cur,team,opts={}){
    const k0=Math.max(2,Math.min(4,(opts.sizes&&opts.sizes.length)||opts.teams|0||2));
    const list=items.filter(it=>{const t=cur&&cur[it.id];return Number.isInteger(t)&&t>=0&&t<k0;});
    const c=teamCtx(list,{...opts,sizes:null,teams:k0});if(!c)return [];
    const {k,n}=c,T=team;
    const as0=list.map(it=>cur[it.id]),base=c.score(as0);if(!base)return [];
    const sz0=base.sz,spr0=c.spread(sz0);
    /* переход меняет размеры: можно, пока разница в людях не растёт сверх одного
       (или сверх той, что уже есть); при своих размерах — только обмены */
    const sizeFine=sz=>sz.every(v=>v>0)&&(opts.sizes?sz.every((v,t)=>v===sz0[t]):c.spread(sz)<=Math.max(1,spr0));
    const singles=[];
    for(let j=0;j<n;j++){if(as0[j]===T)continue;
      singles.push({p:[j],f:as=>{as[j]=T;}});
      for(let i=0;i<n;i++)if(as0[i]===T)singles.push({p:[i,j],f:as=>{as[i]=as0[j];as[j]=T;}});}
    const cands=[];const tryC=(parts)=>{
      const as=as0.slice();parts.forEach(x=>x.f(as));
      const sz=new Array(k).fill(0);as.forEach(t=>sz[t]++);if(!sizeFine(sz))return;
      const s=c.score(as);if(!s||s.bad>base.bad)return;
      const gain=s.str[T]-base.str[T];if(gain<=.05)return;
      cands.push({as,s,gain,n:parts.length});};
    singles.forEach(x=>tryC([x]));
    for(let a=0;a<singles.length;a++)for(let b=a+1;b<singles.length;b++){
      const A=singles[a],B=singles[b];if(A.p.some(x=>B.p.includes(x)))continue;tryC([A,B]);}
    if(!cands.length)return [];
    /* цели — прибавка 2,5, 5, 9 и 14 % средней силы игрока (при двух командах разрыв
       меняется примерно вдвое: что одной прибавилось, у другой убыло); к каждой — ближайший
       вариант, одна перестановка лучше двух, а при прочих равных — ровнее по лидерам и уровням */
    const mean=list.reduce((a,it)=>a+it.power,0)/n,seen=new Set(),out=[];
    for(const f of [.025,.05,.09,.14]){const goal=f*mean;
      let pick=null,pv=Infinity;
      for(const x of cands){const rest=x.s.v-c.spread(x.s.str);
        const v=Math.abs(x.gain-goal)/goal+(x.n-1)*.3+rest*.002;if(v<pv){pv=v;pick=x;}}
      const sig=pick.as.join(',');if(seen.has(sig)||out.some(o=>Math.abs(o.gain-pick.gain)<1))continue;seen.add(sig);
      const changes=list.map((it,i)=>({id:it.id,from:as0[i],to:pick.as[i]})).filter(x=>x.from!==x.to);
      const others=pick.s.str.filter((_,t)=>t!==T);
      out.push({...c.pack(pick.as,pick.s,changes),gain:Math.round(pick.gain*10)/10,lead:Math.round((pick.s.str[T]-Math.max(...others))*10)/10});}
    return out.sort((a,b)=>a.gain-b.gain);
  }
  /* ---------- Урон по сильным соперникам дороже (с V1.16.8, только новые игры) ----------
     Чтобы рейтинг не набирали на новичках, нанесённый урон по каждому сопернику
     умножается на его «вес»: √(его средний рейтинг за последние 10 игр / общий
     средний), не меньше 0,5 и не больше 1,5. Общий средний — по всем появлениям
     игроков в играх (игрок с пятью играми весит как пятеро новичков). Без игр —
     рейтинг новичка. Считаем только по играм раньше этой.
     Вдвое слабее среднего — ×0,71, вдвое сильнее — ×1,41; рейтинг 20 и ниже — ×0,5. */
  const FOE_LO=.5,FOE_HI=1.5,FOE_LAST=10;
  function foeWeights(games,before,skipUid){
    const d=before instanceof Date?before:date(before);if(!d)return null;
    const list=(games||[]).filter(g=>g&&!g._deleted&&(g.kind||'open')==='open'&&Array.isArray(g.players)&&date(g.date)&&date(g.date)<d&&!(skipUid&&(g.uid||g.gid)===skipUid))
      .sort((a,b)=>date(b.date)-date(a.date));
    let s=0,n=0;const by=new Map();
    list.forEach(g=>g.players.forEach(p=>{if(!p||p.exclude)return;const r=num(p.stats&&p.stats.rating);s+=r;n++;
      const k=key(p);let l=by.get(k);if(!l)by.set(k,l=[]);if(l.length<FOE_LAST)l.push(r);}));
    if(!n)return null;
    const mean=s/n,newbie=newbieRating(list);
    const weight=r=>Math.max(FOE_LO,Math.min(FOE_HI,Math.sqrt(Math.max(0,r)/mean)));
    const avgOf=p=>{const l=by.get(key(p));return l&&l.length?l.reduce((a,v)=>a+v,0)/l.length:newbie;};
    return {mean,newbie,avgOf,of:p=>weight(avgOf(p))};
  }
  /* Множитель нанесённого урона для каждого игрока игры: средний вес его соперников,
     взвешенный уроном по ним. Потом всё делим на тот же средний по всей игре — так
     рейтинг только перераспределяется: кто бил сильных, получает, кто бил слабых,
     теряет, а в среднем по игре не меняется. Свои и исключённые не считаются.
     rows: [{name, pid, team, exclude, dmgTo: {имя: урон}}]; ответ: Map имя → множитель */
  function foeFactors(rows,w){
    const map=new Map();if(!w)return map;
    const foes=new Map(rows.filter(r=>!r.exclude).map(r=>[r.name,r]));
    const wt=new Map([...foes.values()].map(r=>[r.name,w.of(r)]));
    let RAW=0,W=0;
    const part=rows.map(r=>{let raw=0,x=0;Object.entries(r.dmgTo||{}).forEach(([v,dm])=>{const f=foes.get(v);if(!f||f.team===r.team)return;dm=num(dm);raw+=dm;x+=dm*wt.get(v);});RAW+=raw;W+=x;return [r.name,raw,x];});
    const avg=RAW&&W?W/RAW:1;
    part.forEach(([nm,raw,x])=>{if(raw)map.set(nm,x/raw/avg);});
    return map;
  }
  const api={newbieRating,playerPowers,balanceTeams,keepTeams,strengthenTeam,foeWeights,foeFactors,eventToday,upcomingEvents,eventSort,eventPlace,eventFill,eventDate,eventShift,eventEnd,friendly,ratingStats,tallyMedal,awardTiles,num,norm,key,html,kd,rating,statOf,ruleOrder,ruleOf,roundReportHtml,roundTeams,silhouette,uid,safeId,date,scoreShares,scoreStops,earnedFor,sheetAwards,calendarRange,periodName,periodDates,ratingColor,weaponKey,otherGames,averageStats,exchangeHistory,exchangeLeaders,exchangeHtml,validateGame,validateBackup};
  root.GKCore=api;if(typeof module!=='undefined')module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:window);

/* ============================================================
   НАГРАДЫ ЗА ВСЁ ВРЕМЯ
   Не «топ-1 в игре», а путь игрока: оружие клуба, посещаемость, напарники,
   винрейт. Считаются по играм в порядке дат, поэтому видно, в какой игре
   награда получена впервые, — там она и появляется на карточке игры.
   Раздаёт приложение ведущего: «хозяин пушки», «Железный» и «Турист»
   требуют игр всего клуба. Страница игрока по своим играм считает прогресс.
   ============================================================ */
(function(root){
  'use strict';
  const C=root.GKCore,num=C.num,key=C.key;
  /* Уникальные пушки клуба узнаём по ID комплекта: тип в файле у них общий
     («Штурмовая винтовка» у P90). Пистолеты — два комплекта, одна пушка. */
  const GUNS={'34':'P90','31':'M4A1','33':'UMP 45','32':'МР-514','24':'Пулемёт','101':'Пистолеты','102':'Пистолеты','111':'Катана'};
  const UNIQUE=['P90','M4A1','UMP 45','МР-514','Пулемёт','Пистолеты'];
  const OWNED=['P90','M4A1','UMP 45','МР-514'];
  const RUN=5;   // общих игр подряд для «Не разлей вода» и «Заклятых врагов»
  const MONO_RUN=5;   // игр подряд с одним автоматом для «Однолюба»
  const LUCK_RUN=5;   // игр подряд для «Талисмана» и «Чёрной кошки»
  const TIERS={common:'обычная',rare:'редкая',epic:'эпическая',legendary:'легендарная'};
  const gunsOf=p=>[...new Set(String(p.id??'').split('+').map(s=>GUNS[s.trim()]).filter(Boolean))];
  const share=(a,b)=>b?a/b:0;
  const gamesWord=n=>n+' '+(n%10===1&&n%100!==11?'игра':n%10>=2&&n%10<=4&&(n%100<12||n%100>14)?'игры':'игр');
  const avg=list=>list.reduce((a,b)=>a+b,0)/(list.length||1);
  const cv=list=>{const m=avg(list);if(!m)return 0;return Math.sqrt(avg(list.map(v=>(v-m)**2)))/m;};
  /* goal и prog — для прогресса в профиле; club — нужны игры всего клуба */
  const AWARDS=[
    {id:'g10',name:'Свой человек',tier:'common',icon:'laurel_star',crit:'Сыграл 10 игр',goal:10,prog:s=>s.n},
    {id:'g25',name:'Завсегдатай',tier:'rare',icon:'laurel_star',crit:'Сыграл 25 игр',goal:25,prog:s=>s.n},
    {id:'g50',name:'Старожил',tier:'epic',icon:'laurel_star',crit:'Сыграл 50 игр',goal:50,prog:s=>s.n},
    {id:'g100',name:'Легенда клуба',tier:'legendary',icon:'crown',crit:'Сыграл 100 игр',goal:100,prog:s=>s.n},
    {id:'back',name:'Возвращение',tier:'common',icon:'banner',crit:'Вернулся после долгого перерыва — больше четырёх месяцев'},
    {id:'iron',name:'Железный',tier:'rare',icon:'dumbbell',crit:'Не пропустил ни одной игры клуба за месяц',club:true},
    {id:'tour',name:'Турист',tier:'rare',icon:'torn_flag',crit:'Играл на всех площадках клуба',club:true},
    {id:'rise',name:'На подъёме',tier:'rare',icon:'laurel_star',crit:'Рейтинг в последних играх заметно выше, чем в первых'},
    {id:'stable',name:'Стабильный',tier:'rare',icon:'shield',crit:'Рейтинг от игры к игре почти не скачет'},
    {id:'coaster',name:'Американские горки',tier:'common',icon:'multikill',crit:'Рейтинг то взлетает, то падает'},
    {id:'ars3',name:'Арсенал',tier:'rare',icon:'magazine',crit:'Сыграл с 3 уникальными пушками клуба',goal:3,prog:s=>s.uniq.size},
    {id:'ars6',name:'Весь арсенал',tier:'legendary',icon:'crown',crit:'Сыграл со всеми уникальными пушками: P90, M4A1, UMP 45, МР-514, пулемётом и пистолетами',goal:6,prog:s=>s.uniq.size},
    {id:'mg3',name:'Пулемётчик',tier:'rare',icon:'ammo_belt',crit:'3 игры с пулемётом',goal:3,prog:s=>s.guns['Пулемёт']||0},
    {id:'mg10',name:'Терминатор',tier:'epic',icon:'ammo_belt',crit:'10 игр с пулемётом',goal:10,prog:s=>s.guns['Пулемёт']||0},
    {id:'cowboy',name:'Ковбой',tier:'common',icon:'magazine',crit:'Сыграл с пистолетами',goal:1,prog:s=>s.guns['Пистолеты']?1:0},
    {id:'katana',name:'Самурай',tier:'legendary',icon:'headband',crit:'Вышел в бой с катаной',secret:true},
    {id:'serial',name:'Рядовой',tier:'common',icon:'shield',crit:'Играет только с серийным оружием',goal:10,prog:s=>s.uniq.size||s.guns['Катана']?null:s.n},
    {id:'mono',name:'Однолюб',tier:'rare',icon:'head_target',crit:'Много игр подряд с одним и тем же автоматом',goal:MONO_RUN,prog:s=>s.bestRun},
    ...OWNED.map(g=>({id:'own_'+g,name:'Хозяин '+g,tier:'epic',icon:'crown',crit:'Больше всех в клубе играл с '+g,club:true})),
    {id:'pal',name:'Не разлей вода',tier:'rare',icon:'dove',crit:'Много игр подряд в одной команде с одним и тем же игроком',multi:true},
    {id:'rival',name:'Заклятые враги',tier:'rare',icon:'impostor',crit:'Много игр подряд в разных командах с одним и тем же игроком',multi:true},
    {id:'turn',name:'Перебежчик',tier:'common',icon:'white_flag',crit:'Не раз переходил из команды в команду по ходу игры',goal:3,prog:s=>s.switches},
    {id:'luck',name:'Талисман',tier:'epic',icon:'laurel_star',crit:'Его команда выигрывает большинство раундов игру за игрой'},
    {id:'cat',name:'Чёрная кошка',tier:'rare',icon:'gravestone',crit:'Его команда проигрывает большинство раундов игру за игрой'},
    {id:'win',name:'Победитель',tier:'epic',icon:'crown',crit:'Выигрывает большинство игр'}
  ];
  /* у каждой награды своя иконка: assets/life_<id>.png */
  const ICON_ID={'own_P90':'own_p90','own_M4A1':'own_m4a1','own_UMP 45':'own_ump45','own_МР-514':'own_mr514'};
  AWARDS.forEach(a=>{a.icon='life_'+(ICON_ID[a.id]||a.id);});
  const byId=Object.fromEntries(AWARDS.map(a=>[a.id,a]));

  /* Команда игрока в игре — та, где он провёл больше раундов: состав за игру
     почти не меняется, а переход из команды в команду бывает редко. */
  function teamsOf(g,p){
    const list=(g.roundStats||[]).filter(r=>!r.warmup).map(r=>((r.players||[]).find(x=>x.name===p.name)||{}).team).filter(Boolean);
    const count={};list.forEach(t=>count[t]=(count[t]||0)+1);
    const main=Object.keys(count).sort((a,b)=>count[b]-count[a])[0]||p.team;
    return {main,switched:Object.keys(count).length>1};
  }
  /* Кто выиграл раунд, знает только счёт, вписанный ведущим. Строки счёта идут
     параллельно боевым раундам; разошлись по числу — раунды не сопоставить. */
  function roundResults(g,p){
    const rows=g.rounds||[],out={w:0,l:0};
    /* у игр из PDF и таблицы раундов нет — команда игрока одна на всю игру */
    const fight=(g.roundStats||[]).length?(g.roundStats||[]).filter(r=>!r.warmup):rows.map(()=>({players:[{name:p.name,team:p.team}]}));
    if(!fight.length||fight.length!==rows.length)return out;
    fight.forEach((r,i)=>{
      if(r.off)return;
      const me=(r.players||[]).find(x=>x.name===p.name);if(!me)return;
      const s=rows[i].s||{},vals=Object.values(s).map(num),best=Math.max(0,...vals);
      if(!(best>0))return;
      const top=Object.keys(s).filter(t=>num(s[t])===best);
      if(top.length!==1)return;
      if(top[0]===me.team)out.w++;else out.l++;
    });
    return out;
  }
  function gameResult(g,team){
    const s=g.scores||{},ts=g.teams||Object.keys(s),best=Math.max(0,...ts.map(t=>num(s[t])));
    if(!(best>0))return null;
    const top=ts.filter(t=>num(s[t])===best);
    return top.length!==1?null:top[0]===team;
  }
  const blank=()=>({n:0,last:null,ratings:[],guns:{},uniq:new Set(),run:0,runW:'',bestRun:0,places:new Set(),
    pairs:new Map(),switches:0,rw:0,rl:0,rGames:0,rShare:[],gw:0,gl:0,given:new Set()});

  /* games — открытые игры; возвращает выданное по играм и итог по игрокам */
  function timeline(games,now=new Date()){
    const list=games.filter(g=>g&&!g._deleted&&C.date(g.date)).slice()
      .sort((a,b)=>C.date(a.date)-C.date(b.date)||String(a.uid||a.docId).localeCompare(String(b.uid||b.docId)));
    const st=new Map(),events=new Map(),gunCount={},owner={},placeGames={};
    const monthOf=g=>g.date.slice(3),monthGames={};
    list.forEach(g=>(monthGames[monthOf(g)]||(monthGames[monthOf(g)]=[])).push(g));
    list.forEach(g=>{
      const id=g.uid||g.docId,d=C.date(g.date),out=[];
      const give=(k,s,a,val,who)=>{const gid=a.id+(who?'|'+who:'');if(s.given.has(gid))return;s.given.add(gid);
        out.push({key:k,award:{name:a.name,crit:a.crit,val:val||'',icon:a.icon,tier:a.tier,life:true,lid:a.id}});};
      if(g.place)placeGames[g.place]=(placeGames[g.place]||0)+1;
      const here=(g.players||[]).filter(p=>!p.exclude&&p.name).map(p=>{const k=key(p);if(!st.has(k))st.set(k,blank());return {p,k,s:st.get(k),t:teamsOf(g,p)};});
      here.forEach(({p,k,s,t})=>{
        if(s.last){const back=new Date(s.last);back.setMonth(back.getMonth()+4);
          if(d>back)give(k,s,byId.back,'перерыв '+Math.round((d-s.last)/864e5)+' дней');}
        s.n++;s.last=d;s.ratings.push(num(p.stats&&p.stats.rating));if(g.place)s.places.add(g.place);
        const guns=gunsOf(p);guns.forEach(x=>{s.guns[x]=(s.guns[x]||0)+1;if(UNIQUE.includes(x))s.uniq.add(x);
          const c=gunCount[x]||(gunCount[x]=new Map());c.set(k,(c.get(k)||0)+1);});
        /* «Однолюб» — один и тот же автомат: серия идёт по ID комплекта, а не по виду
           оружия. Без ID (старые игры из PDF и таблиц) — как раньше, по оружию */
        const kit=String(p.id??'').trim(),w=kit?'ID '+kit:(guns[0]||C.weaponKey(p.weapon)).replace(/ё/g,'е');
        if(w&&w===s.runW)s.run++;else{s.runW=w;s.run=w?1:0;}
        s.bestRun=Math.max(s.bestRun,s.run);
        if(t.switched)s.switches++;
        const rr=roundResults(g,p);if(rr.w+rr.l){s.rw+=rr.w;s.rl+=rr.l;s.rGames++;s.rShare.push(rr.w/(rr.w+rr.l));}
        const gr=gameResult(g,t.main);if(gr===true)s.gw++;else if(gr===false)s.gl++;
      });
      /* напарники и соперники: пара считается по играм, где были оба */
      for(let i=0;i<here.length;i++)for(let j=i+1;j<here.length;j++){
        const a=here[i],b=here[j],same=a.t.main===b.t.main;
        [[a,b],[b,a]].forEach(([x,y])=>{const r=x.s.pairs.get(y.k)||{n:0,same:0,runSame:0,runOpp:0,name:y.p.name};
          r.n++;if(same){r.same++;r.runSame++;r.runOpp=0;}else{r.runOpp++;r.runSame=0;}r.name=y.p.name;x.s.pairs.set(y.k,r);});
      }
      here.forEach(({k,s})=>{
        [10,25,50,100].forEach(n=>{if(s.n>=n)give(k,s,byId['g'+n],'');});
        if(s.uniq.size>=3)give(k,s,byId.ars3,[...s.uniq].join(', '));
        if(s.uniq.size>=6)give(k,s,byId.ars6,'');
        if((s.guns['Пулемёт']||0)>=3)give(k,s,byId.mg3,'');
        if((s.guns['Пулемёт']||0)>=10)give(k,s,byId.mg10,'');
        if(s.guns['Пистолеты'])give(k,s,byId.cowboy,'');
        if(s.guns['Катана'])give(k,s,byId.katana,'');
        if(s.n>=10&&!s.uniq.size&&!s.guns['Катана'])give(k,s,byId.serial,'');
        if(s.run>=MONO_RUN)give(k,s,byId.mono,s.runW);
        if(s.switches>=3)give(k,s,byId.turn,'');
        if(s.n>=10){
          if(avg(s.ratings.slice(-5))>=avg(s.ratings.slice(0,5))*4/3)give(k,s,byId.rise,'');
          const v=cv(s.ratings);if(v<=.25)give(k,s,byId.stable,'');if(v>=.7)give(k,s,byId.coaster,'');
        }
        /* общие игры подряд — в одной команде или друг против друга; напарников и
           соперников может быть несколько, награда приходит с каждым новым */
        for(const [pk,r] of s.pairs){
          if(r.runSame===RUN)give(k,s,byId.pal,r.name,pk);
          if(r.runOpp===RUN)give(k,s,byId.rival,r.name,pk);}
        /* Талисман и Чёрная кошка — по пяти последним играм подряд (игры без счёта раундов
           не в счёт и серию не рвут). Каждая игра весит одинаково: одна игра из двадцати
           коротких раундов больше не решает за все остальные. */
        if(s.rShare.length>=LUCK_RUN){const w=s.rShare.slice(-LUCK_RUN).reduce((a,b)=>a+b,0)/LUCK_RUN;
          if(w>=.65)give(k,s,byId.luck,Math.round(w*100)+'% раундов за '+LUCK_RUN+' игр подряд');
          if(w<=.35)give(k,s,byId.cat,Math.round(w*100)+'% раундов за '+LUCK_RUN+' игр подряд');}
        if(s.gw+s.gl>=5&&share(s.gw,s.gw+s.gl)>=.65)give(k,s,byId.win,Math.round(share(s.gw,s.gw+s.gl)*100)+'% игр');
      });
      /* хозяин пушки: у кого больше всех игр с ней; при равенстве титул остаётся */
      OWNED.forEach(x=>{const c=gunCount[x];if(!c)return;
        let best=owner[x]&&c.get(owner[x])>=3?owner[x]:null;
        c.forEach((n,k)=>{if(n>=3&&(!best||n>c.get(best)))best=k;});
        if(best&&best!==owner[x]){owner[x]=best;const h=here.find(z=>z.k===best);if(h)give(best,h.s,byId['own_'+x],x+' · '+gamesWord(c.get(best)));}});
      /* «Железный» — на последней игре месяца, если игрок был на всех, от 4 игр */
      const month=monthGames[monthOf(g)];
      /* только за закончившийся месяц: иначе игрок, пропустивший игру в конце
         месяца, потерял бы уже выданную награду */
      const done=d.getFullYear()*12+d.getMonth()<now.getFullYear()*12+now.getMonth();
      if(done&&month.length>=4&&month[month.length-1]===g)here.forEach(({k,s})=>{
        if(month.every(m=>(m.players||[]).some(x=>!x.exclude&&key(x)===k)))give(k,s,byId.iron,g.date.slice(3));});
      /* «Турист» — все площадки, где клуб сыграл хотя бы 3 игры, если их от двух */
      const real=Object.keys(placeGames).filter(x=>placeGames[x]>=3);
      if(real.length>=2)here.forEach(({k,s})=>{if(real.every(x=>s.places.has(x)))give(k,s,byId.tour,real.join(', '));});
      if(out.length)events.set(id,out);
    });
    return {events,state:st,owner};
  }
  /* Профиль: что получено и сколько осталось. Личные награды считаем по играм
     игрока; клубные (хозяин пушки, «Железный», «Турист») берём с карточек игр. */
  function profile(rows,k){
    const games=rows.map(r=>r.g),{events,state}=timeline(games),s=state.get(k)||blank();
    const got=new Map();
    const note=(lid,date,val)=>{const was=got.get(lid);
      if(byId[lid].multi){if(!was){got.set(lid,{date,val});return;}const names=was.val.split(', ');if(val&&!names.includes(val))was.val=names.concat(val).join(', ');if(C.date(date)<C.date(was.date))was.date=date;return;}
      if(!was||C.date(date)<C.date(was.date))got.set(lid,{date,val});};
    events.forEach((list,gid)=>list.forEach(e=>{if(e.key!==k||byId[e.award.lid].club)return;
      const g=games.find(x=>(x.uid||x.docId)===gid);note(e.award.lid,g?g.date:'',e.award.val);}));
    rows.forEach(({g,p})=>(p.awards||[]).filter(a=>a.life&&byId[a.lid]).forEach(a=>note(a.lid,g.date,a.val)));
    const list=AWARDS.filter(a=>!(a.secret&&!got.has(a.id))).map(a=>{const p=a.prog?a.prog(s):null;
      return {...a,got:got.get(a.id)||null,cur:p===null||p===undefined?null:Math.min(p,a.goal||p)};});
    const pairs=[...s.pairs.values()].filter(r=>r.n>=3);
    const pal=pairs.slice().sort((a,b)=>share(b.same,b.n)-share(a.same,a.n)||b.n-a.n)[0]||null;
    const foe=pairs.slice().sort((a,b)=>share(b.n-b.same,b.n)-share(a.n-a.same,a.n)||b.n-a.n)[0]||null;
    return {list,stats:{rw:s.rw,rl:s.rl,rGames:s.rGames,gw:s.gw,gl:s.gl,pal,foe,guns:s.guns},
      secret:AWARDS.filter(a=>a.secret&&!got.has(a.id)).length};
  }
  C.life={AWARDS,TIERS,GUNS,timeline,profile,teamsOf,roundResults,gameResult};
})(typeof globalThis!=='undefined'?globalThis:window);
