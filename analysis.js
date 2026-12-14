'use strict';
/* Разбор игры по событиям: сколько игрок был живым и выбитым, как погибал,
   с кем и как размениваться. Нужен файл «Лазертаг Статистики» с событиями.

   Считает приложение ведущего — при загрузке JSON и после каждой правки
   раундов и ников. Игрокам на сайт уходят готовые цифры (несколько десятков
   килобайт), а не сами события: страница игры открывается быстро и ничего
   не пересчитывает. События сжатыми хранятся у ведущего и отдельным
   документом на сервере — чтобы разбор можно было пересчитать с другого
   устройства. */
(function(root){
  const html=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  /* Перехват точки, взятие и донесение флага — в конце списка: номер типа хранится
     в упаковке, у игр, упакованных раньше, старые номера должны остаться прежними. */
  const TYPES=['hit','kill','respawn','adminKill','heal','ammo','pointCapture','flagCapture','flagDeliver'];
  const OWN=6;   // с этого номера — события точек и флагов: в бой и жизни они не входят

  /* ---------- упаковка ----------
     В файле событие — объект с названиями полей, 15 тысяч событий и 70 тысяч
     выстрелов весят 2 МБ. Раскладываем по столбцам, время пишем разницей
     с предыдущим, и gzip сжимает это примерно до сотни килобайт. */
  function pack(j){
    const ev=Array.isArray(j.events)?j.events:[];
    if(!ev.length)return null;
    const keys=(j.players||[]).slice(),idx=new Map(keys.map((k,i)=>[k,i]));
    const start=Number(j.start)||0,colorOf=new Map((j.teams||[]).map(t=>[t.id,t.color]));
    const rounds=(j.rounds||[]).map((r,i)=>{
      const hp={},tm={};
      (r.players||[]).forEach(p=>{const k=idx.get(p.key);if(k===undefined)return;
        if(p.startHp)hp[k]=Number(p.startHp);tm[k]=p.color||colorOf.get(p.team)||'';});
      const out={n:r.number??i,hp,tm};
      if(start&&r.start)out.from=Number(r.start)-start;
      if(start&&r.end)out.to=Number(r.end)-start;
      if(r.fightFrom!==undefined&&r.fightTo!==undefined){out.ff=Number(r.fightFrom);out.ft=Number(r.fightTo);}
      return out;
    });
    const e={t:[],k:[],r:[],a:[],b:[],d:[],f:[]},pc=[];let last=0;
    ev.forEach(x=>{const k=TYPES.indexOf(x.type);if(k<0)return;const t=Math.round(Number(x.t)||0);
      e.t.push(t-last);last=t;e.k.push(k);e.r.push(x.round??-1);
      e.a.push(x.by??-1);e.b.push(x.to??-1);e.d.push(Math.round(Number(x.type==='heal'?x.amount:x.eff??x.damage)||0));
      e.f.push(x.friendly?1:0);
      /* кто перехватил точку — список, в столбцы by / to он не ложится */
      if(x.type==='pointCapture')pc.push([e.t.length-1,(Array.isArray(x.capturedBy)?x.capturedBy:[]).filter(Number.isInteger)]);});
    if(pc.length)e.pc=pc;
    /* огонь по своим: в старых упаковках столбца нет — там все попадания считались по соперникам */
    if(!e.f.some(Boolean))delete e.f;
    const s=(j.shots||[]).map(x=>{let lt=0,la=0;
      return [x.p,(x.t||[]).map(t=>{const d=Math.round(t)-lt;lt=Math.round(t);return d;}),
        (x.ammoLeft||[]).map(a=>{const d=a-la;la=a;return d;})];});
    return {v:1,keys,rounds,e,s};
  }
  function unpack(pk){
    let t=0,a=0;const e=pk.e,n=e.t.length,T=new Array(n);
    for(let i=0;i<n;i++){t+=e.t[i];T[i]=t;}
    const shots=new Map();
    (pk.s||[]).forEach(([p,dt,da])=>{t=0;a=0;
      shots.set(p,{t:dt.map(d=>t+=d),a:(da||[]).map(d=>a+=d)});});
    return {T,K:e.k,R:e.r,A:e.a,B:e.b,D:e.d,F:e.f||[],PC:new Map(e.pc||[]),shots};
  }
  const b64=buf=>{const u=new Uint8Array(buf);let s='';for(let i=0;i<u.length;i+=0x8000)s+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));return btoa(s);};
  async function zip(obj){
    const s=JSON.stringify(obj);
    if(typeof CompressionStream==='undefined')return 'j:'+s;
    const buf=await new Response(new Blob([s]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
    return 'g:'+b64(buf);
  }
  async function unzip(str){
    if(!str||typeof str!=='string')return null;
    if(str.startsWith('j:'))return JSON.parse(str.slice(2));
    const bin=atob(str.slice(2)),u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);
    return JSON.parse(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
  }

  /* ---------- разбор ----------
     Правила договорены с ведущим:
     · время живым и выбитым — только внутри окна боя раунда (от первого до
       последнего взаимного попадания), без перерывов и проверки автоматов;
     · ожидание возрождения — от смерти до возвращения; последняя смерть
       перед концом боя не считается, её никто не ждал;
     · возвращение — событие возрождения или первый выстрел/попадание после
       смерти: часть способов вернуться автоматы не записывают;
     · серия — попадания по игроку подряд с паузами не больше 1 с, от любых
       стрелков; быстрая смерть — серия началась при здоровье больше 60%
       стартового, и смерть наступила не позже 3 с от её начала. */
  const GAP=1000,QUICK=3000,TRADE=3000,REPLY=5000,AIM=2000,DRY=1500,CROSS=5000,AFTER=10000;
  /* «вскоре после выхода» и «после успешного выхода» — граница в секундах */
  const SHORT=20;
  const CODES={tr:'размен',nm:'без ответного огня · стрелял мимо',nn:'без ответного огня · не стрелял',
    o3:'перестреляли · подключился третий',oa:'перестреляли · патроны',om:'перестреляли · промахи',
    oo:'перестреляли · без явной причины',lg:'затяжной бой'};
  const lower=(arr,t)=>{let lo=0,hi=arr.length;while(lo<hi){const m=(lo+hi)>>1;if(arr[m]<t)lo=m+1;else hi=m;}return lo;};
  const between=(arr,a,b)=>lower(arr,b+1)-lower(arr,a);
  const median=a=>{if(!a.length)return 0;const s=a.slice().sort((x,y)=>x-y),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2;};

  function analyze(pk,roundStats,kitNames,names){
    if(!pk||!pk.e)return null;
    const U=unpack(pk),keep=new Set(names||[]);
    const nameOf=i=>{const n=i>=0?(kitNames||{})[pk.keys[i]]:null;return n&&keep.has(n)?n:null;};
    const byRound=new Map();
    U.R.forEach((r,i)=>{if(!byRound.has(r))byRound.set(r,[]);byRound.get(r).push(i);});
    return {v:1,rounds:(roundStats||[]).map(rs=>{
      const spans=(rs.nums||[]).map(n=>pk.rounds.find(r=>r.n===n)).filter(Boolean);
      if(!spans.length)return null;
      const out={min:0,p:{},x:{}},waves={returns:0,inWaves:0,gaps:[]};
      spans.forEach(sp=>span(sp,byRound.get(sp.n)||[],U,nameOf,out,waves));
      out.min=Math.round(out.min/6000)/10;
      out.resp=!waves.returns?{type:'none'}:waves.inWaves/waves.returns>=.7?
        {type:'waves',period:Math.round(median(waves.gaps)/1000)}:{type:'single'};
      return out;
    })};
  }

  function span(sp,I,U,nameOf,out,waves){
    if(!I.length)return;
    const {T,K,A,B,D,F,PC}=U,fightI=I.filter(i=>K[i]<OWN);if(!fightI.length)return;
    const from=sp.from??T[fightI[0]],to=sp.to??T[fightI[fightI.length-1]];
    let ff=sp.ff,ft=sp.ft;
    /* старые выгрузки окна боя не знают — берём от первого до последнего попадания */
    if(ff===undefined){const hits=I.filter(i=>K[i]===0);if(!hits.length)return;ff=T[hits[0]];ft=T[hits[hits.length-1]];}
    out.min+=Math.max(0,ft-ff);
    const kits=new Map(),kit=k=>{let x=kits.get(k);if(!x)kits.set(k,x={on:[],by:[],kills:[],deaths:[],resp:[],heals:[],fl:[]});return x;};
    const caps=[];   // перехваты точек раунда: {t, by:[комплекты]}
    const pair=(a,b)=>{const na=nameOf(a),nb=nameOf(b);if(!na||!nb||na===nb)return null;const k=na+'\t'+nb;return out.x[k]||(out.x[k]=[0,0,0]);};
    I.forEach(i=>{const t=T[i],a=A[i],b=B[i],fr=!!F[i];
      switch(K[i]){
        /* попадание своего: здоровье отнимает, но это не размен с соперником
           и не нанесённый урон — стрелку оно идёт только как действие (жив) */
        case 0:{kit(b).on.push({t,by:a,eff:D[i],fr});kit(a).by.push({t,to:b,eff:fr?0:D[i],fr});
          if(!fr){const p=pair(a,b);if(p){p[0]++;p[1]+=D[i];}}break;}
        /* убил своего: тот погиб, а убийцу в серию и в счёт с соперником не пишем */
        /* без убийцы и с уроном — пульт, граната или босс в бою (читалка 0.16): урон — оставшееся здоровье */
        case 1:{kit(b).deaths.push({t,by:a,fr,...(a<0&&D[i]>0?{ad:D[i]}:{})});if(a>=0&&!fr){kit(a).kills.push({t,to:b});const p=pair(a,b);if(p)p[2]++;}break;}
        case 2:kit(b).resp.push(t);break;
        case 3:kit(b).deaths.push({t,by:-1,admin:true});break;
        case 4:kit(b).heals.push({t,amt:D[i]});break;
        case 6:caps.push({t,by:PC.get(i)||[]});break;
        case 7:case 8:if(b>=0)kit(b).fl.push({t,del:K[i]===8});break;
      }});
    Object.keys(sp.hp||{}).concat(Object.keys(sp.tm||{})).forEach(k=>kit(+k));
    const clip=(a,b)=>Math.max(0,Math.min(b,ft)-Math.max(a,ff));
    const res=new Map(),teamReturns=new Map();
    kits.forEach((x,k)=>{
      if(k<0)return;
      const sh=U.shots.get(k)||{t:[],a:[]},s0=lower(sh.t,from),s1=lower(sh.t,to+1);
      const st=sh.t.slice(s0,s1),sa=sh.a.slice(s0,s1);
      /* по живому стреляют и он стреляет сам: любое из этого после смерти — он вернулся */
      const acts=st.concat(x.by.map(h=>h.t),x.on.map(h=>h.t)).sort((p,q)=>p-q);
      /* жив/выбит: смерть выбивает, возвращает возрождение или первое действие */
      let alive=true,since=from,deadAt=0,al=0,dd=0,lifeStart=from;const waits=[],returns=[],spans=[];
      const close=t=>{const v=clip(since,t);if(alive)al+=v;else dd+=v;since=t;};
      const back=t=>{close(t);alive=true;returns.push(t);lifeStart=t;if(deadAt>=ff&&t<=ft)waits.push(t-deadAt);};
      const marks=x.deaths.map(d=>({t:d.t,die:1,admin:!!d.admin,ad:d.ad||0})).concat(x.resp.map(t=>({t,die:0}))).sort((p,q)=>p.t-q.t||q.die-p.die);
      const actAfter=(t,lim)=>{const i=lower(acts,t+1);return i<acts.length&&acts[i]<lim?acts[i]:null;};
      marks.forEach(m=>{
        if(!alive){const a=actAfter(deadAt,m.t);if(a!==null)back(a);}
        if(m.die){if(alive){close(m.t);alive=false;deadAt=m.t;spans.push({s:lifeStart,e:m.t,admin:m.admin,ad:m.ad});}}
        else if(!alive)back(m.t);
      });
      if(!alive){const a=actAfter(deadAt,to+1);if(a!==null)back(a);}
      close(to);
      if(alive)spans.push({s:lifeStart,e:to,end:true});
      /* здоровье перед каждым попаданием: с каждым возвращением — стартовое */
      const hp0=(sp.hp||{})[k]||100,resets=[from].concat(returns);
      const flow=x.on.map(h=>({t:h.t,h})).concat(x.heals.map(h=>({t:h.t,heal:h.amt}))).sort((p,q)=>p.t-q.t);
      let hp=hp0,ri=1;
      flow.forEach(f=>{while(ri<resets.length&&resets[ri]<=f.t){hp=hp0;ri++;}
        if(f.h){f.h.hp=hp;hp=Math.max(0,hp-f.h.eff);}else hp+=f.heal;});
      const lastReset=t=>{const i=lower(resets,t+1)-1;return i>=0?resets[i]:from;};
      /* Ёмкость магазина узнаём по выстрелам: между сменами магазина (патронов вне
         магазина стало меньше) чаще всего проходит одно и то же число выстрелов.
         Смерть до 4 с после выстрела, которым магазин закончился, — вероятно, на
         перезарядке: события «начал перезаряжаться» автоматы не пишут. */
      const reloads=[];for(let i=1;i<sa.length;i++)if(sa[i]<sa[i-1])reloads.push(i);
      const mag=(()=>{const cnt={};reloads.forEach((r,n)=>{const len=r-(n?reloads[n-1]:0);cnt[len]=(cnt[len]||0)+1;});
        let best=0,bn=0;Object.keys(cnt).forEach(l=>{if(cnt[l]>bn){bn=cnt[l];best=+l;}});return bn>=2&&best>=3?best:0;})();
      const onEmpty=t=>{if(!mag)return false;const j=lower(st,t+1)-1;if(j<0||t-st[j]>4000)return false;
        let r=0;for(const i of reloads){if(i<=j)r=i;else break;}return j-r+1>=mag;};
      const deaths=x.deaths.filter(d=>!d.admin&&d.by>=0).map(d=>{
        const r=classify(d,x,st,sa,hp0,lastReset(d.t),nameOf,ff);
        /* сколько разных стрелков попадали за 5 с до смерти; сколько прошло после своего убийства */
        r.m=new Set(x.on.filter(h=>h.t>=d.t-CROSS&&h.t<=d.t).map(h=>h.by)).size||1;
        let own=null;for(const q of x.kills){if(q.t<=d.t)own=q;else break;}
        if(own&&d.t-own.t<=AFTER)r.ak=Math.round((d.t-own.t)/100);
        if(onEmpty(d.t))r.rl=1;
        return r;});
      /* Жизни внутри окна боя: [начало от начала боя, длительность, убийств,
         урон нанесён, урон получен, погиб, от первого попадания до конца жизни,
         до первого контакта] — время в десятых секунды, −1 — не было. */
      const sum=(list,s,e)=>list.reduce((a,h)=>h.t>s&&h.t<=e?a+(h.eff||0):a,0);
      const lives=spans.map(L=>{const s=Math.max(L.s,ff),e=Math.min(L.e,ft);if(e<=s)return null;
        const kills=x.kills.filter(q=>q.t>L.s&&q.t<=L.e).length;
        const firstOn=x.on.find(h=>h.t>L.s&&h.t<=e),firstBy=x.by.find(h=>!h.fr&&h.t>L.s&&h.t<=e);
        const contact=Math.min(firstOn?firstOn.t:Infinity,firstBy?firstBy.t:Infinity);
        return [Math.round((s-ff)/100),Math.round((e-s)/100),kills,sum(x.by,L.s,L.e),sum(x.on,L.s,L.e)+(L.ad||0),
          !L.end&&!L.admin&&L.e<=ft?1:0,firstOn?Math.round((e-firstOn.t)/100):-1,isFinite(contact)?Math.round((contact-s)/100):-1];
      }).filter(Boolean);
      res.set(k,{al,dd,waits,deaths,lives,shots:st.length,spans});
      const tm=(sp.tm||{})[k]||'';
      if(!teamReturns.has(tm))teamReturns.set(tm,{kits:0,t:[]});
      const tr=teamReturns.get(tm);tr.kits++;tr.t.push(...returns.filter(t=>t>ff&&t<=ft));
    });
    /* Возрождение в раунде: волнами — если 70% возвращений приходят группами
       (за 2 с вернулись хотя бы треть команды, но не меньше двух). Команде
       из одного человека волну не набрать — у неё возвращения по одному. */
    teamReturns.forEach(tr=>{
      const t=tr.t.sort((p,q)=>p-q),need=Math.max(2,Math.ceil(tr.kits/3));
      waves.returns+=t.length;let prev=null;
      for(let i=0;i<t.length;){let j=i;while(j+1<t.length&&t[j+1]-t[i]<=2000)j++;
        if(tr.kits>=2&&j-i+1>=need){waves.inWaves+=j-i+1;if(prev!==null)waves.gaps.push(t[i]-prev);prev=t[i];}
        i=j+1;}
    });
    pointsAndFlags(sp,caps,kits,res,nameOf,ff,out);
    /* у одного человека два автомата — время и смерти берём по тому,
       из которого он стрелял больше; размены складываем по обоим */
    const best=new Map();
    res.forEach((r,k)=>{const n=nameOf(k);if(!n)return;const b=best.get(n);if(!b||r.shots>b.shots)best.set(n,r);});
    best.forEach((r,n)=>{
      const p=out.p[n]||(out.p[n]={al:0,dd:0,wn:0,ws:0,d:[],l:[]});
      p.al+=Math.round(r.al/1000);p.dd+=Math.round(r.dd/1000);
      p.wn+=r.waits.length;p.ws+=Math.round(r.waits.reduce((s,v)=>s+v,0)/1000);
      p.d.push(...r.deaths);p.l.push(...r.lives);
    });
  }

  /* Точки и флаги раунда — для интересных фактов.
     pc: перехваты [время от начала боя в десятых секунды, [[кто, урон в окне перехвата,
         кто убил его сразу после перехвата, номер жизни]]]. Окно — как в рейтинге:
         1,5 с до сигнала точки и 1 с после; «сразу после» — до 5 с.
     fl: по цвету команды — флагов взято и донесено.
     fd: донесённые флаги — [кто, урон от соперников с флагом, сколько нёс в десятых секунды].
     Флаг у игрока — от взятия до донесения, смерти, лечения, возвращения или нового взятия. */
  const CAP_BEFORE=1500,CAP_AFTER=1000,CAP_PUNISH=5000;
  function pointsAndFlags(sp,caps,kits,res,nameOf,ff,out){
    const sum=(list,s,e)=>list.reduce((a,h)=>!h.fr&&h.t>s&&h.t<=e?a+(h.eff||0):a,0);
    caps.forEach(c=>{
      const who=c.by.map(k=>{const n=nameOf(k);if(!n)return null;const x=kits.get(k),r=res.get(k);
        const dmg=x?x.on.reduce((a,h)=>h.t>=c.t-CAP_BEFORE&&h.t<=c.t+CAP_AFTER?a+(h.eff||0):a,0):0;
        const d=x&&x.deaths.find(q=>!q.admin&&!q.fr&&q.by>=0&&q.t>c.t-CAP_BEFORE&&q.t<=c.t+CAP_PUNISH);
        const life=r?r.spans.findIndex(L=>c.t>L.s&&c.t<=L.e):-1;
        return [n,dmg,d?nameOf(d.by)||'':'',life];}).filter(Boolean);
      (out.pc||(out.pc=[])).push([Math.round((c.t-ff)/100),who]);
    });
    kits.forEach((x,k)=>{
      if(!x.fl.length)return;
      const n=nameOf(k),tm=(sp.tm||{})[k]||'';
      const stops=x.deaths.map(d=>d.t).concat(x.resp,x.heals.map(h=>h.t)).sort((p,q)=>p-q);
      const fl=out.fl||(out.fl={}),team=fl[tm]||(fl[tm]={took:0,del:0});
      let start=null;
      x.fl.slice().sort((p,q)=>p.t-q.t).forEach(f=>{
        if(!f.del){team.took++;start=f.t;return;}
        team.del++;   // донесение засчитываем, как читалка; ниже — только для факта «под огнём»
        if(start===null)return;
        /* урон с флагом считаем, если между взятием и донесением не погиб, не лечился и не возвращался */
        if(stops.some(t=>t>start&&t<f.t)){start=null;return;}
        if(n)(out.fd||(out.fd=[])).push([n,sum(x.on,start,f.t),Math.round((f.t-start)/100)]);
        start=null;
      });
    });
  }

  /* Как погиб. Порядок важен: сначала размен (ты тоже успел убить), потом
     затяжной бой, а быструю смерть делим на «без ответного огня» и
     «перестреляли» — во втором случае ты попадал по тем, кто тебя убил. */
  function classify(d,x,st,sa,hp0,reset,nameOf,ff){
    const H=x.on;let j=-1;
    for(let i=H.length-1;i>=0;i--)if(H[i].t<=d.t){j=i;break;}
    /* смерть — объект, а не массив: Firestore не принимает массив внутри массива */
    const who=nameOf(d.by),rec=(c,n,ms)=>({c,t:Math.round((d.t-ff)/1000),k:who?(d.fr?who+' (свой)':who):'автомат вне состава',n,s:Math.round(ms/100)});
    if(j<0||d.t-H[j].t>QUICK||H[j].t<reset)return rec('lg',0,0);
    let s=j;while(s>0&&H[s].t-H[s-1].t<=GAP&&H[s-1].t>=reset)s--;
    const s0=H[s].t,n=j-s+1,shooters=new Set(H.slice(s,j+1).map(h=>h.by));shooters.add(d.by);
    if(x.kills.some(k=>Math.abs(k.t-d.t)<=TRADE&&shooters.has(k.to)))return rec('tr',n,d.t-s0);
    if(!(H[s].hp>hp0*.6&&d.t-s0<=QUICK))return rec('lg',n,d.t-s0);
    const mine=x.by.filter(h=>h.t>=s0-REPLY&&h.t<=d.t&&shooters.has(h.to));
    if(!mine.length)return rec(between(st,s0-AIM,d.t)>=2?'nm':'nn',n,d.t-s0);
    const hitThem=new Set(mine.map(h=>h.to));
    if([...shooters].some(sh=>!hitThem.has(sh)))return rec('o3',n,d.t-s0);
    /* патроны: между первым своим попаданием и смертью была перезарядка
       (патронов вне магазина стало меньше), или перед серией он молчал */
    const a0=lower(st,mine[0].t),a1=lower(st,d.t+1);
    let reload=false;for(let i=a0+1;i<a1;i++)if(sa[i]<sa[i-1]){reload=true;break;}
    if(reload||!between(st,s0-DRY,s0))return rec('oa',n,d.t-s0);
    const lastHit=x.by.filter(h=>h.t<=d.t).reduce((m,h)=>Math.max(m,h.t),-Infinity);
    if(between(st,lastHit+1,d.t)>=3)return rec('om',n,d.t-s0);
    return rec('oo',n,d.t-s0);
  }

  /* ---------- показ ---------- */
  const mmss=s=>{s=Math.max(0,Math.round(s));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');};
  const hitsWord=n=>n+' '+(n%10===1&&n%100!==11?'попадание':n%10>=2&&n%10<=4&&(n%100<12||n%100>14)?'попадания':'попаданий');
  const pct=(a,b)=>b?Math.round(a/b*100)+'%':'—';
  function respText(r){
    if(!r||!r.resp)return '';
    return r.resp.type==='waves'?'возрождение волнами'+(r.resp.period?', раз в ~'+r.resp.period+' с':''):
      r.resp.type==='single'?'возрождение по одному':'без возрождений';
  }
  function roundTitle(g,i){return ((g.roundStats||[])[i]||{}).title||('Раунд '+(i+1));}
  /* какие раунды входят в выбор: вся игра — те, что в итогах */
  function picked(an,g,sel){
    const list=(an&&an.rounds)||[];
    if(sel==='game')return list.map((r,i)=>i).filter(i=>list[i]&&!((g.roundStats||[])[i]||{}).off);
    return list[sel]?[sel]:[];
  }
  /* Команды между раундами меняются, поэтому «свой» решается по каждому
     раунду: свой — если во всех выбранных раундах, где вы встречались,
     вы были в одной команде. В «каждый сам за себя» своих нет. */
  function rivals(an,g,idx,name){
    const by=new Map(),row=n=>by.get(n)||(by.set(n,{n,ht:0,dt:0,kt:0,hf:0,df:0,kf:0,met:0,same:0}),by.get(n));
    idx.forEach(i=>{
      const rs=(g.roundStats||[])[i]||{},team=n=>((rs.players||[]).find(p=>p.name===n)||{}).team,mine=team(name),seen=new Set();
      Object.entries(an.rounds[i].x||{}).forEach(([k,v])=>{const [a,b]=k.split('\t');
        const other=a===name?b:b===name?a:null;if(!other)return;const r=row(other);
        if(a===name){r.ht+=v[0];r.dt+=v[1];r.kt+=v[2];}else{r.hf+=v[0];r.df+=v[1];r.kf+=v[2];}
        if(!seen.has(other)){seen.add(other);r.met++;if(!rs.ffa&&mine&&team(other)===mine)r.same++;}});
    });
    /* кто просил не показывать его в чужих личных счетах — не показываем и в «Соперниках» */
    const C=root.GKCore,hidden=n=>{const p=(g.players||[]).find(x=>x.name===n);return !!(p&&p.pid&&C&&C.isNoFoes&&C.isNoFoes(p.pid));};
    return [...by.values()].filter(r=>!hidden(r.n)).map(r=>({...r,bal:r.kt-r.kf,own:r.met>0&&r.same===r.met}));
  }
  const GROUPS=[
    ['nr','Без ответного огня',['nm','nn'],'Убили с одной очереди, а ты по убийце не попал. Стоит смотреть, откуда пришёл огонь и успеваешь ли ты увидеть противника первым.'],
    ['out','Перестреляли',['o3','oa','om','oo'],'Ты попадал по противнику, но он снёс тебя одной очередью — без перерывов дольше секунды. Ниже — что, судя по событиям, помешало.'],
    ['tr','Размены',['tr'],'Погиб, но в пределах 3 секунд и сам убил того, кто стрелял по тебе.'],
    ['lg','Затяжной бой',['lg'],'Не с одной очереди: урон шёл дольше 3 секунд с перерывами или ты начинал с малым здоровьем.']];
  const SUB={nm:'стрелял мимо',nn:'не стрелял',o3:'подключился третий',oa:'патроны или перезарядка',om:'начал промахиваться',oo:'без явной причины'};

  function timeTable(an,g,idx,name){
    let al=0,dd=0,dn=0;
    const rows=idx.map(i=>{const r=an.rounds[i],p=r.p[name];if(!p)return '';
      al+=p.al;dd+=p.dd;dn+=p.d.length;
      return '<tr><td>'+html(roundTitle(g,i))+'<small class="an-dim"> '+html(respText(r))+'</small></td><td>'+mmss(r.min*60)+
        '</td><td>'+mmss(p.al)+'</td><td>'+mmss(p.dd)+'</td><td>'+p.d.length+'</td><td>'+(p.wn?Math.round(p.ws/p.wn)+' с':'—')+'</td></tr>';}).join('');
    if(!rows)return '';
    const total=idx.length>1?'<tr class="an-total"><td>Всего</td><td></td><td>'+mmss(al)+'</td><td>'+mmss(dd)+'</td><td>'+dn+'</td><td></td></tr>':'';
    return '<h3>Время в бою</h3><p class="who">Считается только время, когда в раунде шёл бой: перерывы и проверка автоматов не входят. '+
      'Ожидание — в среднем от смерти до возвращения в игру; его стоит сравнивать в пределах раунда, '+
      'потому что способ возрождения в раундах разный. Живым '+pct(al,al+dd)+' времени боя.</p>'+
      '<div class="rr-wrap"><table class="rr-table"><tr><th>Раунд</th><th>Бой</th><th>Живым</th><th>Выбит</th><th>Смертей</th><th>Ждал</th></tr>'+rows+total+'</table></div>';
  }
  function deathBlock(an,g,idx,name){
    const all=[];idx.forEach(i=>{const p=an.rounds[i].p[name];if(p)p.d.forEach(d=>all.push({i,d}));});
    if(!all.length)return '<h3>Как погибал</h3><p class="who">Смертей не было.</p>';
    const quick=all.filter(x=>['nm','nn','o3','oa','om','oo'].includes(x.d.c)).length;
    const line=x=>'<li>'+(idx.length>1?html(roundTitle(g,x.i))+' · ':'')+mmss(x.d.t)+' · '+html(x.d.k)+
      (x.d.n?' · '+hitsWord(x.d.n)+' за '+(x.d.s/10).toFixed(1).replace('.',',')+' с':'')+
      (SUB[x.d.c]?' · <i>'+SUB[x.d.c]+'</i>':'')+'</li>';
    const groups=GROUPS.map(([id,title,codes,hint])=>{
      const list=all.filter(x=>codes.includes(x.d.c));if(!list.length)return '';
      const subs=codes.length>1?'<div class="an-subs">'+codes.map(c=>{const n=list.filter(x=>x.d.c===c).length;
        return n?'<span class="badge">'+SUB[c]+' <small>'+n+'</small></span>':'';}).join('')+'</div>':'';
      return '<details class="an-group"><summary><b>'+title+'</b><span>'+list.length+' · '+pct(list.length,all.length)+'</span></summary>'+
        '<p class="who">'+hint+'</p>'+subs+'<ul class="an-list">'+list.map(line).join('')+'</ul></details>';}).join('');
    return '<h3>Как погибал</h3><p class="who">Смертей: '+all.length+'. Снесли одной очередью — '+quick+' ('+pct(quick,all.length)+
      '): за 3 секунды или быстрее, когда здоровья было больше 60%. Время — от начала боя в раунде.</p>'+groups;
  }
  /* ---------- жизни и контакт ----------
     Жизнь — от выхода в игру (начало раунда или возвращение после смерти) до
     смерти или конца боя. Ниже — то, чего не видно в K/D: погибал ли сразу после
     выхода, что делал, когда выход удавался, сколько держался под огнём. */
  const num=v=>{const n=parseFloat(String(v??'').replace(',','.'));return isFinite(n)?n:0;};
  const fmtS=s=>s<60?String(Math.round(s*10)/10).replace('.',',')+' с':mmss(s);
  const word=(n,a,b,c)=>n%10===1&&n%100!==11?a:n%10>=2&&n%10<=4&&(n%100<12||n%100>14)?b:c;
  const killsWord=n=>n+' '+word(n,'убийство','убийства','убийств');
  const cell=(v,l)=>'<div class="cell"><b>'+v+'</b><span>'+l+'</span></div>';
  const BUCKETS=[[10,'до 10 с'],[20,'10–20 с'],[30,'20–30 с'],[60,'30–60 с'],[120,'1–2 мин'],[Infinity,'дольше 2 мин']];
  function livesOf(an,idx,name){
    const L=[];idx.forEach(i=>{const p=an.rounds[i]&&an.rounds[i].p[name];if(p&&p.l)p.l.forEach(l=>L.push(
      {i,s:l[0]/10,dur:l[1]/10,k:l[2],dmg:l[3],tk:l[4],died:!!l[5],fh:l[6]<0?null:l[6]/10,tc:l[7]<0?null:l[7]/10}));});
    return L;
  }
  function livesBlock(an,g,idx,name){
    const L=livesOf(an,idx,name);if(!L.length)return '';
    const died=L.filter(l=>l.died),durs=L.map(l=>l.dur),kOf=list=>list.reduce((a,l)=>a+l.k,0);
    const short=L.filter(l=>l.dur<=SHORT),long=L.filter(l=>l.dur>SHORT),per=list=>list.length?(kOf(list)/list.length).toFixed(2).replace('.',','):'—';
    const where=l=>(idx.length>1?html(roundTitle(g,l.i))+' · ':'')+mmss(l.s);
    const inB=(l,i)=>l.dur<=BUCKETS[i][0]&&(!i||l.dur>BUCKETS[i-1][0]);
    const maxK=Math.max(1,...BUCKETS.map((b,i)=>kOf(L.filter(l=>inB(l,i)))));
    const rows=BUCKETS.map(([,label],i)=>{const list=L.filter(l=>inB(l,i));if(!list.length)return '';const k=kOf(list);
      return '<tr><td>'+label+'</td><td>'+list.length+'</td><td>'+list.filter(l=>l.died).length+'</td><td><span class="an-barcell"><i style="width:'+Math.round(k/maxK*100)+'%"></i>'+k+'</span></td></tr>';}).join('');
    const best=L.filter(l=>l.k>0).sort((a,b)=>b.k-a.k||b.dmg-a.dmg||a.dur-b.dur).slice(0,3);
    const worst=died.filter(l=>!l.k).sort((a,b)=>a.dur-b.dur).slice(0,3);
    const fast=n=>died.filter(l=>l.dur<=n).length;
    return '<h3>Жизни</h3><p class="who">Жизнь — от выхода в игру (начало раунда или возвращение после смерти) до смерти или конца боя. Медиана честнее среднего: одна очень длинная жизнь среднее сильно завышает.</p>'+
      '<div class="grid">'+cell(L.length,'жизней')+cell(fmtS(median(durs)),'медиана жизни')+cell(fmtS(durs.reduce((a,b)=>a+b,0)/L.length),'в среднем')+
        cell(fmtS(Math.max(...durs)),'самая длинная')+cell(per(L),'убийств за жизнь')+cell(pct(L.filter(l=>!l.k).length,L.length),'жизней без убийств')+'</div>'+
      (died.length?'<h4>Погиб вскоре после выхода</h4><p class="who">Доля смертей в первые секунды жизни. Высокая доля может указывать на зажим у базы или неудачные повторные выходы — по событиям одно от другого не отличить.</p>'+
        '<div class="grid">'+[10,20,30].map(n=>cell(fast(n)+' · '+pct(fast(n),died.length),'за '+n+' с')).join('')+'</div>':'')+
      '<h4>Короткие жизни и после успешного выхода</h4><div class="rr-wrap"><table class="rr-table"><tr><th></th><th>Жизней</th><th>Убийств</th><th>За жизнь</th></tr>'+
        '<tr><td>до '+SHORT+' с</td><td>'+short.length+'</td><td>'+kOf(short)+'</td><td>'+per(short)+'</td></tr>'+
        '<tr><td>дольше '+SHORT+' с</td><td>'+long.length+'</td><td>'+kOf(long)+'</td><td>'+per(long)+'</td></tr></table></div>'+
      '<h4>Сколько жил и что успел</h4><div class="rr-wrap"><table class="rr-table"><tr><th>Жил</th><th>Жизней</th><th>Погиб</th><th>Убийств</th></tr>'+rows+'</table></div>'+
      (best.length?'<h4>Лучшие жизни</h4><ul class="an-list">'+best.map(l=>'<li>'+where(l)+' · '+fmtS(l.dur)+' — '+killsWord(l.k)+', урон '+l.dmg+'</li>').join('')+'</ul>':'')+
      (worst.length?'<h4>Самые короткие</h4><ul class="an-list">'+worst.map(l=>'<li>'+where(l)+' · '+fmtS(l.dur)+' — без убийств</li>').join('')+'</ul>':'')+
      seriesHtml(an,g,idx,name);
  }
  /* три и больше короткие жизни подряд в одном раунде — и кто чаще всего убивал */
  function seriesHtml(an,g,idx,name){
    const out=[];
    idx.forEach(i=>{const p=an.rounds[i].p[name];if(!p||!p.l)return;
      const L=p.l.map(l=>({s:l[0]/10,dur:l[1]/10,died:!!l[5]})).sort((a,b)=>a.s-b.s);let run=[];
      const flush=()=>{if(run.length>=3){const end=run[run.length-1],killers={};
          run.forEach(l=>{const d=p.d.find(x=>Math.abs(x.t-(l.s+l.dur))<=1);if(d)killers[d.k]=(killers[d.k]||0)+1;});
          const top=Object.entries(killers).sort((a,b)=>b[1]-a[1])[0];
          out.push((idx.length>1?html(roundTitle(g,i))+' · ':'')+mmss(run[0].s)+' — '+run.length+' '+word(run.length,'раз','раза','раз')+' подряд за '+mmss(end.s+end.dur-run[0].s)+(top&&top[1]>=2?', от '+html(top[0])+' ×'+top[1]:''));}
        run=[];};
      L.forEach(l=>{if(l.died&&l.dur<=SHORT)run.push(l);else flush();});flush();});
    return out.length?'<h4>Серии коротких жизней</h4><p class="who">Три и больше жизней подряд короче '+SHORT+' с. Часто это простреливаемый выход или один и тот же неудачный маршрут.</p><ul class="an-list">'+out.map(s=>'<li>'+s+'</li>').join('')+'</ul>':'';
  }
  function contactBlock(an,g,idx,name){
    const L=livesOf(an,idx,name),D=[];idx.forEach(i=>{const p=an.rounds[i].p[name];if(p)D.push(...p.d);});
    if(!D.length)return '';
    const hit=L.filter(l=>l.died&&l.fh!==null),le=n=>hit.filter(l=>l.fh<=n).length;
    const m1=D.filter(d=>(d.m||1)===1).length,m2=D.filter(d=>d.m===2).length,m3=D.filter(d=>d.m>=3).length;
    const ak=n=>D.filter(d=>d.ak!==undefined&&d.ak<=n*10).length,rl=D.filter(d=>d.rl).length;
    return '<h3>В контакте</h3>'+
      (hit.length?'<h4>Устойчивость после первого попадания</h4><p class="who">Сколько прожил после того, как в эту жизнь по нему впервые попали. Медиана — '+fmtS(median(hit.map(l=>l.fh)))+'.</p><div class="grid">'+
        cell(pct(le(3),hit.length),'погиб за 3 с')+cell(pct(le(5),hit.length),'за 5 с')+cell(pct(le(15),hit.length),'за 15 с')+cell(pct(hit.filter(l=>l.fh>30).length,hit.length),'держался дольше 30 с')+'</div>':'')+
      '<h4>Сколько стреляли по нему</h4><p class="who">Разных стрелков, попавших за 5 секунд до смерти.</p><div class="grid">'+
        cell(m1+' · '+pct(m1,D.length),'один')+cell(m2+' · '+pct(m2,D.length),'двое')+cell(m3+' · '+pct(m3,D.length),'трое и больше')+'</div>'+
      '<h4>После своего убийства</h4><p class="who">Убил — и сам погиб вскоре после этого.</p><div class="grid">'+
        cell(ak(3),'в течение 3 с')+cell(ak(5),'5 с')+cell(ak(10),'10 с')+'</div>'+
      (rl?'<p class="who">Вероятно, на перезарядке или с пустым магазином: '+rl+' из '+D.length+'. Это оценка: магазин закончился, и до смерти, не дольше 4 секунд, нового выстрела не было. Событие «начал перезарядку» автоматы не пишут.</p>':'');
  }
  function roundsBlock(an,g,idx,name){
    if(idx.length<2)return '';
    const rows=idx.map(i=>{const row=(((g.roundStats||[])[i]||{}).players||[]).find(p=>p.name===name),p=an.rounds[i].p[name];if(!row&&!p)return '';
      const s=row?row.stats||{}:{},k=num(s.kills),d=num(s.deaths),L=p&&p.l?p.l:[];
      return '<tr><td>'+html(roundTitle(g,i))+'</td><td>'+(d?(k/d).toFixed(2).replace('.',','):k)+'</td><td>'+(s.dmg||'—')+'</td><td>'+(s.acc!==undefined?html(s.acc)+'%':'—')+
        '</td><td>'+L.filter(l=>l[5]&&l[1]<=SHORT*10).length+'</td><td>'+(s.streak||'—')+'</td></tr>';}).join('');
    return '<h3>По раундам</h3><div class="rr-wrap"><table class="rr-table"><tr><th>Раунд</th><th>K/D</th><th>Урон</th><th>Точность</th><th>Погиб до '+SHORT+' с</th><th>Лучшая серия</th></tr>'+rows+'</table></div>';
  }
  const RCOLS=[['n','Соперник'],['ht','Я попал'],['dt','Мой урон'],['kt','Я убил'],['hf','Он попал'],['df','Его урон'],['kf','Он убил'],['bal','Баланс']];
  function rivalBlock(an,g,idx,name,st){
    let rows=rivals(an,g,idx,name);
    if(st.foesOnly)rows=rows.filter(r=>!r.own);
    const k=st.sort;
    rows.sort((a,b)=>k==='n'?String(a.n).localeCompare(b.n,'ru'):(b[k]-a[k])||(b.kt-a.kt));
    if(st.desc===false)rows.reverse();
    const td=(r,c)=>c==='n'?'<td class="rr-name">'+html(r.n)+(r.own?' <small>свой</small>':r.same?' <small>свой в '+r.same+' из '+r.met+'</small>':'')+'</td>':
      c==='bal'?'<td class="'+(r.bal>0?'an-pos':r.bal<0?'an-neg':'')+'">'+(r.bal>0?'+':r.bal<0?'−':'')+Math.abs(r.bal)+'</td>':'<td>'+r[c]+'</td>';
    /* лучший и худший соперник по балансу; кто стал причиной большой доли смертей */
    const foes=rows.filter(r=>!r.own),top=Math.max(0,...foes.map(r=>r.bal)),low=Math.min(0,...foes.map(r=>r.bal));
    const mark=r=>!r.own&&top>0&&r.bal===top?' class="an-best"':!r.own&&low<0&&r.bal===low?' class="an-worst"':'';
    const dead=rows.reduce((a,r)=>a+r.kf,0),nem=rows.slice().sort((a,b)=>b.kf-a.kf)[0];
    const nemHtml=nem&&dead>=5&&nem.kf/dead>=.3?'<p class="who"><b>'+html(nem.n)+'</b> — причина '+pct(nem.kf,dead)+' смертей ('+nem.kf+' из '+dead+').</p>':'';
    return '<h3>Соперники</h3><p class="who">Кто кого сколько раз задел и убил. Баланс — «я убил» минус «он убил»; зелёным — лучший соперник, красным — худший. Нажмите на заголовок, чтобы отсортировать.</p>'+nemHtml+
      '<label class="an-check"><input type="checkbox" data-an="foes"'+(st.foesOnly?' checked':'')+'> только противники</label>'+
      '<div class="rr-wrap"><table class="rr-table an-rivals"><tr>'+RCOLS.map(([c,l])=>'<th data-sort="'+c+'"'+(c===k?' class="on"':'')+'>'+l+(c===k?(st.desc===false?' ▴':' ▾'):'')+'</th>').join('')+'</tr>'+
      rows.map(r=>'<tr'+mark(r)+'>'+RCOLS.map(([c])=>td(r,c)).join('')+'</tr>').join('')+'</table></div>';
  }
  /* Разбор одного игрока с выбором «вся игра / раунд». */
  /* разбор, посчитанный V1.11 до исправления, хранил смерть массивом */
  function fix(an){(an&&an.rounds||[]).forEach(r=>r&&Object.values(r.p||{}).forEach(p=>{p.d=(p.d||[]).map(d=>Array.isArray(d)?{c:d[0],t:d[1],k:d[2],n:d[3],s:d[4]}:d);}));return an;}
  function mount(host,an,g,name){
    fix(an);
    const st={sel:'game',sort:'kt',desc:true,foesOnly:false};
    const has=(an&&an.rounds||[]).some(r=>r&&r.p[name]);
    if(!has){host.innerHTML='<h2>Разбор игры</h2><p class="who">Для этой игры разбора нет. Он появляется у игр, загруженных из JSON «с событиями».</p>';return;}
    const draw=()=>{
      const idx=picked(an,g,st.sel);
      const tabs='<div class="an-tabs"><button class="tab'+(st.sel==='game'?' on':'')+'" data-sel="game">Вся игра</button>'+
        an.rounds.map((r,i)=>r&&r.p[name]?'<button class="tab'+(st.sel===i?' on':'')+'" data-sel="'+i+'">'+html(roundTitle(g,i))+'</button>':'').join('')+'</div>';
      host.innerHTML='<h2>Разбор игры</h2><p class="who">Посчитано по событиям с автоматов. «Вся игра» — раунды, которые входят в итоги.</p>'+tabs+
        (idx.length?timeTable(an,g,idx,name)+livesBlock(an,g,idx,name)+contactBlock(an,g,idx,name)+deathBlock(an,g,idx,name)+
          rivalBlock(an,g,idx,name,st)+roundsBlock(an,g,idx,name):'<p class="who">В выбранных раундах игрока нет.</p>');
      host.querySelectorAll('[data-sel]').forEach(b=>b.onclick=()=>{st.sel=b.dataset.sel==='game'?'game':+b.dataset.sel;draw();});
      host.querySelectorAll('th[data-sort]').forEach(th=>th.onclick=()=>{const k=th.dataset.sort;st.desc=st.sort===k?!st.desc:true;st.sort=k;draw();});
      const f=host.querySelector('[data-an="foes"]');if(f)f.onchange=()=>{st.foesOnly=f.checked;draw();};
    };
    draw();
  }
  /* Строка и таблица для отчёта по раундам: бой, возрождение, время и смерти всех игроков. */
  function roundMark(an,i){const r=an&&an.rounds&&an.rounds[i];return r?['из них бой '+Math.max(1,Math.round(r.min))+' мин',respText(r)].filter(Boolean).join(' · '):'';}
  function roundHtml(an,i,rows){
    fix(an);
    const r=an&&an.rounds&&an.rounds[i];if(!r)return '';
    const body=rows.filter(p=>r.p[p.name]).map(p=>{const x=r.p[p.name],c=k=>x.d.filter(d=>k.includes(d.c)).length,L=x.l||[];
      return '<tr><td class="rr-name">'+html(p.name)+'</td><td>'+mmss(x.al)+'</td><td>'+mmss(x.dd)+'</td><td>'+(x.wn?Math.round(x.ws/x.wn)+' с':'—')+
        '</td><td>'+(L.length?fmtS(median(L.map(l=>l[1]/10))):'—')+'</td><td>'+x.d.length+'</td><td>'+L.filter(l=>l[5]&&l[1]<=SHORT*10).length+
        '</td><td>'+c(['nm','nn'])+'</td><td>'+c(['o3','oa','om','oo'])+'</td><td>'+c(['tr'])+'</td></tr>';}).join('');
    if(!body)return '';
    return '<details class="rr-foes"><summary>Время в бою и смерти</summary><div class="rr-wrap"><table class="rr-table">'+
      '<tr><th>Игрок</th><th>Живым</th><th>Выбит</th><th>Ждал</th><th>Медиана жизни</th><th>Смертей</th><th>Погиб до '+SHORT+' с</th><th>Без ответа</th><th>Перестреляли</th><th>Размены</th></tr>'+body+'</table></div></details>';
  }
  /* ---------- сводка для сравнения игроков ----------
     Те же числа, что в разборе, но одной строкой на игрока, чтобы их можно было
     сложить по нескольким играм. Ожидание копим отдельно по способу
     возрождения: по одному и волнами — разные вещи, складывать их нельзя. */
  function summary(an,g,idx,name){
    fix(an);
    const s=blankSummary();
    idx.forEach(i=>{const r=an.rounds[i],p=r&&r.p[name];if(!p)return;
      s.al+=p.al;s.dd+=p.dd;s.deaths+=p.d.length;
      p.d.forEach(d=>{if(d.c==='tr')s.tr++;else if(d.c==='lg')s.lg++;else{s.quick++;if(d.c==='nm'||d.c==='nn')s.nr++;else s.out++;}
        if(d.m>=2)s.m2++;if(d.ak!==undefined&&d.ak<=50)s.ak5++;if(d.rl)s.rl++;});
      s.lives.push(...(p.l||[]));
      const t=r.resp&&r.resp.type;if(t==='single'||t==='waves'){s.wait[t].n+=p.wn;s.wait[t].s+=p.ws;}});
    return s;
  }
  function blankSummary(){return {al:0,dd:0,deaths:0,quick:0,nr:0,out:0,tr:0,lg:0,m2:0,ak5:0,rl:0,lives:[],wait:{single:{n:0,s:0},waves:{n:0,s:0}}};}
  function addSummary(a,b){
    ['al','dd','deaths','quick','nr','out','tr','lg','m2','ak5','rl'].forEach(k=>a[k]+=b[k]);
    a.lives.push(...b.lives);
    ['single','waves'].forEach(t=>{a.wait[t].n+=b.wait[t].n;a.wait[t].s+=b.wait[t].s;});
    return a;
  }
  /* показатели жизней для сравнения игроков */
  function lifeStats(s){
    const L=s.lives||[],died=L.filter(l=>l[5]),hit=died.filter(l=>l[6]>=0);
    return {n:L.length,median:L.length?median(L.map(l=>l[1]/10)):null,perLife:L.length?L.reduce((a,l)=>a+l[2],0)/L.length:null,
      fastShare:died.length?died.filter(l=>l[1]<=SHORT*10).length/died.length*100:null,
      afterHit:hit.length?median(hit.map(l=>l[6]/10)):null,best:L.length?Math.max(...L.map(l=>l[2])):null};
  }
  /* ---------- интересные факты игры ----------
     Простые правила по раундам «в итогах»; формулировки осторожные: координат
     в событиях нет, и «зажим у базы» — только возможное объяснение. */
  function facts(an,g){
    fix(an);const idx=picked(an,g,'game'),out=[],C=root.GKCore;
    idx.forEach(i=>{const t=C.roundTeams&&C.roundTeams(g,i);if(t&&t.note)out.push(html(roundTitle(g,i))+': '+t.note+'.');});
    let longest=null,best=null;const per={};
    idx.forEach(i=>Object.entries(an.rounds[i].p).forEach(([n,p])=>{
      const a=per[n]||(per[n]={died:0,fast:0,by:{},fh:[]});
      (p.l||[]).forEach(l=>{const x={n,i,dur:l[1]/10,k:l[2]};
        if(!longest||x.dur>longest.dur)longest=x;if(!best||x.k>best.k||x.k===best.k&&x.dur<best.dur)best=x;
        if(l[5]){a.died++;if(l[1]<=100)a.fast++;if(l[6]>=0)a.fh.push(l[6]/10);}});
      p.d.forEach(d=>{a.by[d.k]=(a.by[d.k]||0)+1;});}));
    if(longest)out.push('Самая длинная жизнь — '+html(longest.n)+': '+fmtS(longest.dur)+', '+killsWord(longest.k)+' ('+html(roundTitle(g,longest.i))+').');
    if(best&&best.k>=3)out.push('Самая результативная жизнь — '+html(best.n)+': '+killsWord(best.k)+' за '+fmtS(best.dur)+' ('+html(roundTitle(g,best.i))+').');
    const fast=Object.entries(per).filter(([,a])=>a.died>=5&&a.fast>=3).sort((x,y)=>y[1].fast/y[1].died-x[1].fast/x[1].died)[0];
    if(fast)out.push('Чаще всех погибал в первые 10 секунд после выхода — '+html(fast[0])+': '+fast[1].fast+' из '+fast[1].died+' смертей. Возможен зажим у базы или неудачные выходы.');
    let nem=null;Object.entries(per).forEach(([n,a])=>{if(a.died<5)return;Object.entries(a.by).forEach(([k,c])=>{const sh=c/a.died;if(sh>=.35&&(!nem||sh>nem.sh))nem={n,k,c,d:a.died,sh};});});
    if(nem)out.push(html(nem.k.charAt(0).toUpperCase()+nem.k.slice(1))+' — причина '+Math.round(nem.sh*100)+'% смертей игрока '+html(nem.n)+' ('+nem.c+' из '+nem.d+').');
    const hold=Object.entries(per).filter(([,a])=>a.fh.length>=5).map(([n,a])=>[n,median(a.fh)]).sort((x,y)=>y[1]-x[1])[0];
    if(hold&&hold[1]>=10)out.push('Дольше всех держался после первого попадания — '+html(hold[0])+': медиана '+fmtS(hold[1])+'.');
    pointFacts(an,g,idx,out);flagFacts(an,g,idx,out);
    return out;
  }
  /* Факты, которые видят игроки: несколько из всех, но для одной игры всегда
     одни и те же — выбор зависит только от номера игры, а не от случая.
     Без разбора (старые игры) — только заметки по счёту раундов. */
  function shownFacts(an,g,n=4){
    const C=root.GKCore,list=an?facts(an,g):((g&&g.roundStats)||[]).map((r,i)=>{const t=!r.off&&C&&C.roundTeams&&C.roundTeams(g,i);
      return t&&t.note?html(r.title||('Раунд '+(i+1)))+': '+html(t.note)+'.':'';}).filter(Boolean);
    if(list.length<=n)return list;
    let h=2166136261;for(const ch of String((g&&(g.uid||g.docId))||''))h=Math.imul(h^ch.charCodeAt(0),16777619)>>>0;
    const rnd=()=>{h=(h+0x6D2B79F5)>>>0;let t=h;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};
    const idx=list.map((_,i)=>i);
    for(let i=idx.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[idx[i],idx[j]]=[idx[j],idx[i]];}
    const pick=new Set(idx.slice(0,n));
    return list.filter((_,i)=>pick.has(i));
  }
  /* обратно в обычный текст — так факты лежат в документе игры */
  const plain=s=>String(s??'').replace(/&(amp|lt|gt|quot|#39);/g,(_,c)=>({amp:'&',lt:'<',gt:'>',quot:'"','#39':"'"})[c]);
  /* лидеры с одинаковым результатом — все через запятую и «и» */
  const names=list=>{const n=list.map(html);return n.length>1?n.slice(0,-1).join(', ')+' и '+n[n.length-1]:n[0]||'';};
  const leaders=(map,min)=>{const best=Math.max(0,...Object.values(map));return best>=min?{best,who:Object.keys(map).filter(k=>map[k]===best)}:null;};
  const timesWord=n=>n+' '+word(n,'раз','раза','раз');
  /* Факты о контрольных точках — только в играх, загруженных из JSON с перехватами
     (читалка 0.15 и новее) после версии 1.15.4: в разборах старых игр перехватов нет. */
  function pointFacts(an,g,idx,out){
    let hot=null,fire=null;const punish={},life={};
    idx.forEach(i=>{const pc=an.rounds[i].pc||[];
      /* самая жаркая минута: больше всего смен владельца точек за 60 с */
      const ts=pc.map(c=>c[0]).sort((p,q)=>p-q);
      ts.forEach((t,a)=>{const n=lower(ts,t+600)-a;if(!hot||n>hot.n)hot={n,i};});
      pc.forEach(c=>c[1].forEach(([n,dmg,killer,L])=>{
        if(!fire||dmg>fire.dmg)fire={dmg,who:[n],i};else if(dmg===fire.dmg&&!fire.who.includes(n))fire.who.push(n);
        if(killer&&killer!==n)punish[killer]=(punish[killer]||0)+1;
        if(L>=0){const k=i+'	'+n+'	'+L;life[k]=(life[k]||0)+1;}
      }));});
    if(hot&&hot.n>=4)out.push('Самая жаркая минута у точек — '+hot.n+' '+word(hot.n,'перехват','перехвата','перехватов')+' за минуту ('+html(roundTitle(g,hot.i))+').');
    const p=leaders(punish,2);
    if(p)out.push('Чаще всех отбивал точку — '+names(p.who)+': '+(p.who.length>1?'по ':'')+timesWord(p.best)+' убил перехватившего сразу после перехвата.');
    if(fire&&fire.dmg>=30)out.push('Перехват под огнём — '+names(fire.who)+': '+(fire.who.length>1?'взяли':'взял')+' точку, получив '+fire.dmg+' урона'+
      (fire.who.length>1?'':' ('+html(roundTitle(g,fire.i))+')')+'.');
    const per={};Object.entries(life).forEach(([k,c])=>{const n=k.split('	')[1];per[n]=Math.max(per[n]||0,c);});
    const l=leaders(per,2);
    if(l)out.push('Больше всех перехватов за одну жизнь — '+names(l.who)+': '+(l.who.length>1?'по ':'')+l.best+'.');
  }
  function flagFacts(an,g,idx,out){
    const team={},fd=[];
    idx.forEach(i=>{const r=an.rounds[i];
      Object.entries(r.fl||{}).forEach(([c,x])=>{const t=team[c]||(team[c]={took:0,del:0});t.took+=x.took;t.del+=x.del;});
      (r.fd||[]).forEach(f=>fd.push({n:f[0],dmg:f[1],i}));});
    const T=root.GKCore&&root.GKCore.teams||{},list=Object.entries(team).filter(([,x])=>x.took>0).sort((p,q)=>q[1].del-p[1].del);
    if(list.reduce((a,[,x])=>a+x.took,0)>=3&&list.length)
      out.push('Флаги: '+list.map(([c,x],k)=>{const nm=(T[c]&&T[c].name)||c||'без команды';
        return (k?nm.toLowerCase():nm)+' '+(k?'— ':'донесли ')+x.del+' из '+x.took+(k?'':' взятых');}).join(', ')+'.');
    const best=fd.reduce((a,f)=>f.dmg>a?f.dmg:a,0);
    if(best>=30){const who=[...new Set(fd.filter(f=>f.dmg===best).map(f=>f.n))],one=fd.find(f=>f.dmg===best);
      out.push('Донёс флаг под огнём — '+names(who)+': '+(who.length>1?'по ':'')+best+' урона от соперников с флагом в руках'+
        (who.length>1?'':' ('+html(roundTitle(g,one.i))+')')+'.');}
  }
  /* друг против друга: попадания, урон и убийства a по b */
  function versus(an,idx,a,b){
    const v=[0,0,0];idx.forEach(i=>{const x=an.rounds[i]&&an.rounds[i].x[a+'\t'+b];if(x){v[0]+=x[0];v[1]+=x[1];v[2]+=x[2];}});
    return v;
  }
  root.GKAnalysis={pack,zip,unzip,analyze,mount,roundMark,roundHtml,picked,summary,blankSummary,addSummary,lifeStats,facts,shownFacts,plain,versus,roundTitle,CODES};
})(typeof window!=='undefined'?window:globalThis);
