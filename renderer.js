(function(root){
'use strict';
const TEAMS=GKCore.teams, MEDAL_ICON=GKCore.medalIcons;
const W=1080,H=1920,ART_IMG={};
const nz=GKCore.num, calcKD=GKCore.kd;
let cards=[],game={},sheet={items:[]},logoImg=null,period='live',publicView=false;
const DETAILED = new Set(['broken_scope','ammo_belt','magazine','tomb','headband','broken_shield',
  'dove','head_target','laurel_star','dumbbell','banner','impostor','clover','jolly','white_flag',
  'point_capture','point_support','point_defender']);

function drawIcon(c, name, cx, cy, size, color, glow, useArt){
  const art = useArt!==false ? ART_IMG[name] : null;
  if(art){
    /* длинное оружие («Хозяин МР-514») в квадрате вышло бы тонкой полоской —
       такой картинке даём ширину до 1,7 размера */
    const wide=art.width/art.height>1.5?Math.min(1.7,art.width/art.height):1;
    const k=Math.min(size*wide/art.width, size/art.height);
    const w=art.width*k, h=art.height*k;
    c.save();
    if(glow){ c.shadowColor=color; c.shadowBlur=size*0.42; c.drawImage(art,cx-w/2,cy-h/2,w,h); }
    c.shadowBlur=0;
    c.drawImage(art,cx-w/2,cy-h/2,w,h);
    c.restore();
    return;
  }
  const s = size/2;
  c.save();
  c.translate(cx,cy);
  c.strokeStyle=color; c.fillStyle=color;
  c.lineWidth=Math.max(1.5, size*(DETAILED.has(name)?0.055:0.085));
  c.lineJoin='round'; c.lineCap='round';
  if(glow){ c.shadowColor=color; c.shadowBlur=size*0.4; }

  const M=(x,y)=>c.moveTo(x*s,y*s);
  const L=(x,y)=>c.lineTo(x*s,y*s);
  const Q=(x1,y1,x2,y2)=>c.quadraticCurveTo(x1*s,y1*s,x2*s,y2*s);
  const B=(a,b,d,e,f,g)=>c.bezierCurveTo(a*s,b*s,d*s,e*s,f*s,g*s);
  const line=(x1,y1,x2,y2)=>{c.beginPath();M(x1,y1);L(x2,y2);c.stroke();};
  const circle=(x,y,r,fill)=>{c.beginPath();c.arc(x*s,y*s,r*s,0,7);fill?c.fill():c.stroke();};
  const poly=(pts,fill)=>{c.beginPath();pts.forEach((p,i)=>i?L(p[0],p[1]):M(p[0],p[1]));c.closePath();fill?c.fill():c.stroke();};
  const bullet=(x,y,rot,k)=>{
    c.save(); c.translate(x*s,y*s); c.rotate(rot); c.scale(k,k);
    c.beginPath(); M(-.17,.52); L(-.17,-.08); L(0,-.55); L(.17,-.08); L(.17,.52); c.closePath(); c.stroke();
    c.beginPath(); M(-.17,.06); L(.17,.06); c.stroke();
    c.restore();
  };

  switch(name){

  case 'broken_scope':
    circle(0,0,.8);
    line(0,-1,0,-.8); line(0,.8,0,1); line(-1,0,-.8,0); line(.8,0,1,0);
    line(-.52,0,-.16,0); line(.16,0,.52,0); line(0,-.52,0,-.16);
    c.beginPath(); M(-.66,-.5); L(-.26,-.24); L(-.4,.06); L(.08,.32); L(-.04,.58); L(.3,.76); c.stroke();
    c.beginPath(); M(-.26,-.24); L(.14,-.56); c.stroke();
    c.beginPath(); M(.08,.32); L(.58,.2); c.stroke();
    c.beginPath(); M(-.4,.06); L(-.78,.3); c.stroke();
    break;

  case 'ammo_belt':
    for(let i=-2;i<=2;i++) bullet(i*.4,-.22,0,.9);
    c.beginPath(); M(-1,.26); L(1,.26); c.stroke();
    c.beginPath(); M(-1,.66); L(1,.66); c.stroke();
    for(let i=-2;i<=3;i++) line(i*.4-.2,.26,i*.4-.2,.66);
    break;

  case 'magazine':
    bullet(-.04,-.76,0,.78);
    c.beginPath(); M(-.42,-.44); L(.42,-.44); L(.54,.7); Q(0,.92,-.54,.7); c.closePath(); c.stroke();
    c.beginPath(); M(-.45,-.08); L(.45,-.08); c.stroke();
    c.beginPath(); M(-.5,.24); L(.5,.24); c.stroke();
    break;

  case 'tomb':
    c.beginPath(); M(-.88,.66); L(-.88,-.2); Q(-.88,-.8,-.4,-.8); Q(.06,-.8,.06,-.2); L(.06,.66); c.stroke();
    line(-.42,-.5,-.42,.16); line(-.66,-.26,-.18,-.26);
    c.beginPath(); M(-1,.74); Q(-.4,.62,.35,.74); Q(.75,.8,1,.74); c.stroke();
    line(.82,-.86,.52,.3);
    line(.66,-.92,.96,-.8);
    c.beginPath(); M(.36,.24); L(.7,.36); L(.62,.78); Q(.48,.9,.34,.76); c.closePath(); c.stroke();
    break;

  case 'headband':
    c.beginPath(); M(-.98,-.28); Q(-.3,-.52,.36,-.34); L(.44,.16);
      Q(-.3,.0,-.98,.24); c.closePath(); c.stroke();
    circle(-.28,-.06,.2,true);
    c.beginPath(); M(.42,-.3); Q(.94,.1,.8,.72); c.stroke();
    c.beginPath(); M(.44,.1); Q(.76,.3,.62,.78); c.stroke();
    line(.8,.72,.62,.78);
    break;

  case 'broken_shield':
    c.beginPath(); M(-.12,-.9); L(-.86,-.56); L(-.86,.12); Q(-.86,.66,-.16,.94);
      L(-.28,.5); L(-.1,.2); L(-.3,-.16); L(-.06,-.5); c.closePath(); c.stroke();
    c.beginPath(); M(.2,-.84); L(.88,-.52); L(.88,.16); Q(.88,.68,.26,.94);
      L(.18,.5); L(.34,.2); L(.14,-.14); L(.32,-.48); c.closePath(); c.stroke();
    break;

  case 'dove':
    c.beginPath(); M(.32,-.2); Q(-.06,.06,-.46,.1); L(-.96,.4);
      Q(-.5,.4,-.34,.56); Q(.02,.54,.3,.2); Q(.52,0,.44,-.24); c.closePath(); c.stroke();
    circle(.44,-.44,.2);
    poly([[.62,-.5],[.94,-.42],[.62,-.3]]);
    circle(.48,-.48,.05,true);
    c.beginPath(); M(-.06,-.04); Q(.06,-.6,-.36,-.76); Q(-.38,-.28,-.54,-.06); c.stroke();
    c.beginPath(); M(.96,-.16); Q(.82,.22,.42,.46); c.stroke();
    poly([[.66,.02],[.94,.1],[.64,.24]]);
    poly([[.44,.3],[.72,.38],[.42,.52]]);
    break;

  case 'head_target':
    circle(0,0,.86);
    line(0,-1,0,-.86); line(0,.86,0,1); line(-1,0,-.86,0); line(.86,0,1,0);
    line(-.7,0,-.44,0); line(.44,0,.7,0); line(0,-.7,0,-.5);
    circle(-.02,-.22,.27);
    c.beginPath(); M(-.5,.6); Q(-.44,.1,-.02,.1); Q(.4,.1,.46,.6); c.stroke();
    break;

  case 'laurel_star':
    c.beginPath();
    for(let i=0;i<10;i++){ const a=-Math.PI/2+i*Math.PI/5, r=(i%2?.19:.46)*s;
      const x=Math.cos(a)*r, y=Math.sin(a)*r-.04*s; i?c.lineTo(x,y):c.moveTo(x,y); }
    c.closePath(); c.fill();
    c.beginPath(); c.arc(0,0,.82*s,Math.PI*0.5,Math.PI*1.3); c.stroke();
    c.beginPath(); c.arc(0,0,.82*s,Math.PI*1.7,Math.PI*0.5); c.stroke();
    [[0.56,1.24],[1.76,2.44]].forEach(rg=>{
      for(let k=0;k<5;k++){
        const a=Math.PI*(rg[0]+(rg[1]-rg[0])*k/4);
        c.save(); c.translate(Math.cos(a)*.82*s,Math.sin(a)*.82*s); c.rotate(a+Math.PI/2);
        c.beginPath(); c.ellipse(0,-.13*s,.055*s,.14*s,0,0,7); c.stroke(); c.restore();
      }
    });
    break;

  case 'dumbbell':
    line(-.42,0,.42,0);
    c.strokeRect(-.62*s,-.4*s,.2*s,.8*s);
    c.strokeRect(.42*s,-.4*s,.2*s,.8*s);
    c.strokeRect(-.92*s,-.62*s,.26*s,1.24*s);
    c.strokeRect(.66*s,-.62*s,.26*s,1.24*s);
    break;

  case 'banner':
    line(-.56,-.98,-.56,.96);
    line(-.86,.96,-.26,.96);
    c.beginPath(); M(-.5,-.88); Q(-.08,-.6,.28,-.86); Q(.68,-1.06,.92,-.82);
      L(.92,-.06); Q(.68,-.28,.28,-.08); Q(-.08,.16,-.5,-.14); c.closePath(); c.stroke();
    c.beginPath(); M(.06,-.72); Q(.12,-.44,.06,-.18); c.stroke();
    break;

  case 'white_flag':
    line(-.6,-.98,-.6,.98);
    line(-.88,.98,-.32,.98);
    c.beginPath(); M(-.54,-.9); Q(-.1,-.66,.3,-.88); Q(.66,-1.04,.9,-.86);
      L(.9,-.14); Q(.66,-.32,.3,-.16); Q(-.1,.06,-.54,-.18); c.closePath(); c.stroke();
    break;

  case 'impostor':
    c.beginPath(); M(-.34,-.06); Q(-.34,-.82,.1,-.82); Q(.54,-.82,.54,-.06);
      Q(.54,.62,.1,.74); Q(-.34,.62,-.34,-.06); c.closePath(); c.stroke();
    c.beginPath(); M(-.22,-.26); Q(.1,-.48,.42,-.26); Q(.1,-.04,-.22,-.26); c.closePath(); c.fill();
    c.beginPath(); M(-.1,.4); Q(.1,.3,.3,.4); c.stroke();
    c.beginPath(); M(-.98,.2); L(-.78,.08); L(-.48,.62); L(-.68,.74); c.closePath(); c.stroke();
    line(-.62,.56,-.42,.92);
    break;

  case 'peace':
    circle(0,0,.84);
    line(0,-.84,0,.84); line(0,.06,-.58,.62); line(0,.06,.58,.62);
    break;

  case 'clover':
    for(let i=0;i<4;i++){
      c.save(); c.rotate(i*Math.PI/2+Math.PI/4);
      c.beginPath(); c.moveTo(0,-.14*s);
      c.bezierCurveTo(.4*s,-.24*s,.56*s,-.74*s,0,-.84*s);
      c.bezierCurveTo(-.56*s,-.74*s,-.4*s,-.24*s,0,-.14*s);
      c.closePath(); c.stroke(); c.restore();
    }
    c.beginPath(); M(.06,.12); Q(.4,.58,.24,.96); c.stroke();
    break;

  case 'jolly':
    c.save(); c.translate(0,.52*s);
    [-0.3,0.3].forEach(a=>{
      c.save(); c.rotate(a);
      c.beginPath(); c.moveTo(-.82*s,0); c.lineTo(.82*s,0); c.stroke();
      [[-.86,-.11],[-.86,.11],[.86,-.11],[.86,.11]].forEach(pt=>{
        c.beginPath(); c.arc(pt[0]*s,pt[1]*s,.09*s,0,7); c.stroke(); });
      c.restore();
    });
    c.restore();
    c.save(); c.translate(0,-.34*s); c.scale(.72,.72);
    c.beginPath(); c.arc(0,-.15*s,.72*s,Math.PI,0); c.lineTo(.72*s,.25*s);
    c.lineTo(.4*s,.25*s); c.lineTo(.4*s,.75*s); c.lineTo(-.4*s,.75*s);
    c.lineTo(-.4*s,.25*s); c.lineTo(-.72*s,.25*s); c.closePath(); c.stroke();
    c.beginPath(); c.arc(-.3*s,-.15*s,.19*s,0,7); c.fill();
    c.beginPath(); c.arc(.3*s,-.15*s,.19*s,0,7); c.fill();
    c.restore();
    break;

  case 'sniper':
    circle(0,0,.72); circle(0,0,.26);
    line(0,-1,0,-.72); line(0,.72,0,1); line(-1,0,-.72,0); line(.72,0,1,0); break;
  case 'target':
    circle(0,0,.85); circle(0,0,.45); circle(0,0,.12,true); break;
  case 'eye':
    c.beginPath(); M(-.95,0); Q(0,-.95,.95,0); Q(0,.95,-.95,0); c.closePath(); c.stroke();
    circle(0,0,.3,true); break;
  case 'ammo':
    for(let i=-1;i<=1;i++) bullet(i*.55,.05,0,1.5); break;
  case 'coin':
    circle(0,0,.82); line(0,-.45,0,.45); line(-.3,-.2,.3,-.2); line(-.3,.15,.3,.15); break;
  case 'skull':
    c.beginPath(); c.arc(0,-.15*s,.72*s,Math.PI,0); L(.72,.25);
    L(.4,.25); L(.4,.75); L(-.4,.75); L(-.4,.25); L(-.72,.25); c.closePath(); c.stroke();
    circle(-.3,-.15,.19,true); circle(.3,-.15,.19,true); break;
  case 'grave':
    line(0,-.9,0,.9); line(-.55,-.35,.55,-.35); break;
  case 'heart':
    c.beginPath(); M(0,.85); B(-1.25,.05,-.6,-.95,0,-.35); B(.6,-.95,1.25,.05,0,.85); c.stroke(); break;
  case 'shield':
    c.beginPath(); M(0,-.9); L(.78,-.55); L(.78,.15); Q(.78,.72,0,.95);
    Q(-.78,.72,-.78,.15); L(-.78,-.55); c.closePath(); c.stroke(); break;
  case 'boom':
    c.beginPath();
    for(let i=0;i<12;i++){ const a=i*Math.PI/6, r=(i%2?.42:.98);
      const x=Math.cos(a)*r*s, y=Math.sin(a)*r*s; i?c.lineTo(x,y):c.moveTo(x,y); }
    c.closePath(); c.stroke(); break;
  case 'flag':
    line(-.55,-.95,-.55,.95);
    poly([[-.55,-.9],[.8,-.5],[-.55,-.05]]); break;
  case 'torn_flag':
    line(-.55,-.95,-.55,.95);
    c.beginPath();M(-.55,-.9);L(.8,-.5);L(.45,-.3);L(.75,-.12);L(.3,.05);L(.6,.2);L(-.55,-.05);c.closePath();c.stroke();
    line(.12,-.42,.3,-.18); break;
  case 'multikill':
    bullet(-.58,0,0,1.15); bullet(0,0,0,1.15); bullet(.58,0,0,1.15); break;
  case 'sword':
    line(-.6,.85,.7,-.75); line(.7,-.75,.9,-.95);
    line(-.15,.15,.2,.55); line(-.7,.5,-.3,.9); break;
  case 'swords':
    line(-.85,.85,.75,-.8); line(.85,.85,-.75,-.8);
    line(-.95,.6,-.6,.95); line(.95,.6,.6,.95); break;
  case 'crown':
    poly([[-.9,.6],[-.75,-.6],[-.25,0],[0,-.85],[.25,0],[.75,-.6],[.9,.6]]); break;
  case 'calendar':
    c.beginPath(); M(-.85,-.6); L(.85,-.6); L(.85,.85); L(-.85,.85); c.closePath(); c.stroke();
    line(-.85,-.15,.85,-.15); line(-.4,-.95,-.4,-.4); line(.4,-.95,.4,-.4); break;
  case 'chart':
    line(-.75,.8,-.75,-.1); line(-.1,.8,-.1,-.85); line(.6,.8,.6,.3);
    line(-.95,.85,.95,.85); break;
  default:
    circle(0,.28,.62);
    c.beginPath(); M(-.55,-.9); L(-.2,-.25); c.stroke();
    c.beginPath(); M(.55,-.9); L(.2,-.25); c.stroke();
  }
  c.restore();
}

/* ============================================================
   ОБЩИЕ ПОМОЩНИКИ ОТРИСОВКИ
   ============================================================ */
function rrect(c,x,y,w,h,r){
  r=Math.min(r,w/2,h/2);
  c.beginPath();
  c.moveTo(x+r,y); c.lineTo(x+w-r,y); c.quadraticCurveTo(x+w,y,x+w,y+r);
  c.lineTo(x+w,y+h-r); c.quadraticCurveTo(x+w,y+h,x+w-r,y+h);
  c.lineTo(x+r,y+h); c.quadraticCurveTo(x,y+h,x,y+h-r);
  c.lineTo(x,y+r); c.quadraticCurveTo(x,y,x+r,y); c.closePath();
}
function fitFont(c,text,maxW,maxSize,weight){
  let size=maxSize;
  do{ c.font=`${weight} ${size}px Montserrat, 'Arial Black', Arial, sans-serif`; size-=2; }
  while(c.measureText(text).width>maxW && size>16);
  return size+2;
}
/* текст с чёрной обводкой — читается на любом фоне */
function txt(c,text,x,y,stroke){
  if(stroke){
    c.save();
    c.lineJoin='round'; c.miterLimit=2;
    c.strokeStyle='rgba(0,0,0,.9)'; c.lineWidth=stroke;
    c.strokeText(text,x,y);
    c.restore();
  }
  c.fillText(text,x,y);
}
function tracked(c,text,x,y,spacing,align,stroke){
  const chars=[...text];
  let total=0; chars.forEach(ch=>total+=c.measureText(ch).width+spacing);
  total-=spacing;
  let cx = align==='center' ? x-total/2 : align==='right' ? x-total : x;
  const prev=c.textAlign; c.textAlign='left';
  chars.forEach(ch=>{ txt(c,ch,cx,y,stroke); cx+=c.measureText(ch).width+spacing; });
  c.textAlign=prev;
}
function wrapText(c,text,x,y,maxW,lh,stroke){
  const words=String(text).split(' ');
  let line='', yy=y;
  words.forEach(w=>{
    const t=line?line+' '+w:w;
    if(c.measureText(t).width>maxW && line){ txt(c,line,x,yy,stroke); line=w; yy+=lh; }
    else line=t;
  });
  if(line) txt(c,line,x,yy,stroke);
  return yy;
}
function clampText(c,text,maxW){
  let t=String(text);
  if(c.measureText(t).width<=maxW) return t;
  while(t.length>1 && c.measureText(t+'…').width>maxW) t=t.slice(0,-1);
  return t+'…';
}

/* ============================================================
   ЛИЧНЫЕ СЧЁТЫ: попадания переводим в урон
   hitsBy[X]   — мои попадания по X, урон = попадания * мой урон за выстрел
   woundsBy[X] — попадания X по мне,  урон = попадания * урон за выстрел X
   ============================================================ */
function foesOf(card){
  if(!card)return {};
  return GKCore.exchangeLeaders(card.exchanges||GKCore.exchangeHistory([{players:cards}],GKCore.key(card)));
}
function exchangeValue(row){return Math.round(row.dmg)+(row.unit==='hits'?' попаданий':row.unknownHits?'+':'');}
function hasFoes(card){
  const f=foesOf(card); return !!(f.threat||f.target);
}

/* ============================================================
   КАРТОЧКА ИГРОКА
   ============================================================ */
function drawCard(c, card){
  const T = TEAMS[card.team] || TEAMS.green;
  const pad = 20, r = 46;
  const panelH = 452, panelY = H - panelH - 96;
  const foes = card.showFoes ? foesOf(card) : {};
  const foeShow = !!(foes.threat||foes.target);
  const foeH = 124, foeY = panelY - foeH - 22;

  c.clearRect(0,0,W,H);
  c.fillStyle='#000'; c.fillRect(0,0,W,H);

  /* --- фон и фото --- */
  c.save();
  rrect(c,pad,pad,W-pad*2,H-pad*2,r); c.clip();

  if(card.bg==='gradient' || !card.img){
    const g=c.createRadialGradient(W/2,H*0.42,60,W/2,H*0.42,H*0.7);
    g.addColorStop(0, T.color+'44'); g.addColorStop(.55,'#0d1014'); g.addColorStop(1,'#050607');
    c.fillStyle=g; c.fillRect(0,0,W,H);
  }else{ c.fillStyle='#07080a'; c.fillRect(0,0,W,H); }

  if(card.img){
    const im=card.img;
    const cover=Math.max((W-pad*2)/im.width,(H-pad*2)/im.height);

    if(card.bg==='blur'){
      const bs=cover*1.25, bw=im.width*bs, bh=im.height*bs;
      c.save();
      try{ c.filter='blur(34px)'; }catch(e){}
      c.drawImage(im,(W-bw)/2,(H-bh)/2,bw,bh);
      c.restore();
      c.fillStyle='rgba(0,0,0,.45)'; c.fillRect(0,0,W,H);
    }

    const sc=cover*card.zoom, dw=im.width*sc, dh=im.height*sc;
    c.drawImage(im,(W-dw)/2+card.ox,(H-dh)/2+card.oy,dw,dh);
  }else{
    /* фото нет — силуэт бойца с автоматом цветом команды */
    /* по высоте — между наградами и личными счётами, чтобы автомат был виден */
    const S=GKCore.silhouette,k=800/240;
    c.save(); c.translate(W/2-100*k, 460); c.scale(k,k);
    c.fillStyle=T.color+'38'; c.fill(new Path2D(S.body));
    c.lineJoin='round'; c.lineWidth=5; c.strokeStyle='#07090c';
    const gun=new Path2D(S.gun); c.stroke(gun); c.fillStyle=T.color+'66'; c.fill(gun);
    c.restore();
    if(!publicView){
      c.fillStyle='rgba(255,255,255,.4)'; c.textAlign='center';
      c.font='600 30px Montserrat, Arial, sans-serif';
      c.fillText('Перетащите фото игрока сюда', W/2, H*0.27);
    }
  }

  let g=c.createLinearGradient(0,0,0,760);
  g.addColorStop(0,'rgba(0,0,0,.92)'); g.addColorStop(.55,'rgba(0,0,0,.5)'); g.addColorStop(1,'rgba(0,0,0,0)');
  c.fillStyle=g; c.fillRect(0,0,W,760);
  g=c.createLinearGradient(0,1130,0,H);
  g.addColorStop(0,'rgba(0,0,0,0)'); g.addColorStop(.45,'rgba(0,0,0,.72)'); g.addColorStop(1,'rgba(0,0,0,.96)');
  c.fillStyle=g; c.fillRect(0,1130,W,H-1130);
  c.restore();

  /* --- рамка --- */
  c.save();
  c.shadowColor=T.color; c.shadowBlur=42;
  c.strokeStyle=T.color; c.lineWidth=9;
  rrect(c,pad,pad,W-pad*2,H-pad*2,r); c.stroke();
  c.shadowBlur=16; c.stroke();
  c.restore();

  /* --- шапка --- */
  let topY = 70;
  if(card.showLogo){
    if(logoImg){
      const lh=96, lw=logoImg.width/logoImg.height*lh;
      c.save(); c.shadowColor='rgba(255,255,255,.35)'; c.shadowBlur=18;
      c.drawImage(logoImg,72,64,lw,lh); c.restore();
      c.textAlign='left'; c.fillStyle='#fff';
      c.font='900 27px Montserrat, Arial, sans-serif';
      tracked(c,'ГОРНЫЙ КОТ',72+lw+18,110,2.5,'left',5);
      c.fillStyle='rgba(255,255,255,.62)'; c.font='600 17px Montserrat, Arial, sans-serif';
      tracked(c,'ЛАЗЕРТАГ · БАТУМИ',72+lw+18,142,3,'left',4);
    }
    if(card.date){
      c.textAlign='right'; c.fillStyle=T.color;
      c.font='800 26px Montserrat, Arial, sans-serif';
      c.save(); c.shadowColor=T.color; c.shadowBlur=16;
      txt(c,card.date,W-72,112,5); c.restore();
    }
    topY = 186;
  }

  /* --- имя --- */
  const nm=(card.name||'').toUpperCase();
  const nSize=fitFont(c,nm,880,168,900);
  c.textAlign='center'; c.fillStyle='#fff';
  c.font=`900 ${nSize}px Montserrat, 'Arial Black', Arial, sans-serif`;
  txt(c,nm,W/2,topY+nSize*0.78, Math.max(8,nSize*0.09));
  let y = topY+nSize*0.78;

  /* --- место --- */
  /* у игрока вне общих результатов места нет — он не в зачёте игры */
  const pl=card.exclude?'ВНЕ ЗАЧЁТА':`${card.place} МЕСТО`;
  const pSize=fitFont(c,pl,560,84,800);
  c.font=`800 ${pSize}px Montserrat, Arial, sans-serif`;
  c.fillStyle=T.color;
  c.save(); c.shadowColor=T.color; c.shadowBlur=26;
  tracked(c,pl,W/2,y+pSize+18,3,'center',Math.max(6,pSize*0.1)); c.restore();
  y = y+pSize+18;

  /* в итогах периода сыгранные игры — строкой в панели статистики */
  if(card.gamesCount&&!inPanelGames(card)){
    c.font='700 26px Montserrat, Arial, sans-serif';
    c.fillStyle='rgba(255,255,255,.8)';
    c.save(); c.shadowColor='rgba(0,0,0,.85)'; c.shadowBlur=12;
    const gw=card.gamesCount;
    const word = gw%10===1&&gw%100!==11 ? 'ИГРА' : (gw%10>=2&&gw%10<=4&&(gw%100<10||gw%100>=20) ? 'ИГРЫ' : 'ИГР');
    tracked(c,`${gw} ${word}`,W/2,y+50,4,'center',5); c.restore();
  } else if(card.id){
    c.font='700 24px Montserrat, Arial, sans-serif';
    c.fillStyle='rgba(255,255,255,.8)';
    tracked(c,'ID '+card.id,W/2,y+50,4,'center',5);
  }

  /* --- награды --- */
  /* одинаковые награды — одной плиткой (GKCore.awardTiles) */
  const aw=card.showAwards===false ? [] : GKCore.awardTiles(card.awards);
  if(aw.length){
    const top = y+96, bottom = (foeShow?foeY:panelY)-30;
    const avail = bottom-top;
    const cols = aw.length>3 ? 2 : 1;
    const perCol = Math.ceil(aw.length/cols);
    /* «Не разлей вода» и «Заклятые враги» — с кем получены: ники под названием
       награды, каждый своей строкой. Подпись заслуги (showNote) их заменяет. */
    const partnersOf=a=>card.showNote&&a.note?[]:a.partners||[];
    const lines=Math.max(0,...aw.map(a=>partnersOf(a).length));
    const wantStep = Math.max(card.showNote?226:196, 196+30*lines);
    const step = Math.min(wantStep, avail/perCol);
    const k = Math.min(1, step/wantStep);
    const iconSize = 104*Math.max(.62,k);
    const nameSize = Math.round(30*Math.max(.72,k));
    const noteSize = Math.round(20*Math.max(.75,k));
    const colX = cols===1 ? [176] : [176, W-176];

    aw.forEach((a,i)=>{
      const col = Math.floor(i/perCol);
      const idx = i%perCol;
      const n = Math.min(perCol, aw.length-col*perCol);
      const ay = top + Math.max(0,(avail-n*step)/2) + idx*step + iconSize*0.5;
      const ax = colX[col];

      drawIcon(c,awardIcon(a),ax,ay,iconSize,T.color,true);
      if(Number(a.count)>1){
        c.save();c.font=`800 ${Math.round(24*Math.max(.72,k))}px Montserrat, Arial, sans-serif`;
        const label='×'+Math.floor(Number(a.count)),bw=c.measureText(label).width+18,bh=32;
        const bx=ax+iconSize*.18,by=ay-iconSize*.46;
        c.fillStyle='#171b21';rrect(c,bx,by,bw,bh,12);c.fill();
        c.strokeStyle=T.color;c.lineWidth=2;c.stroke();c.fillStyle='#fff';c.textAlign='center';
        c.fillText(label,bx+bw/2,by+23);c.restore();
      }
      c.textAlign='center'; c.fillStyle='#fff';
      /* длинное название не режем: сначала уменьшаем, потом переносим */
      const maxW=300;
      let ns=nameSize;
      c.font=`800 ${ns}px Montserrat, Arial, sans-serif`;
      while(c.measureText(a.name).width>maxW && ns>Math.round(nameSize*0.62)){
        ns-=1; c.font=`800 ${ns}px Montserrat, Arial, sans-serif`;
      }
      let nameBottom=ay+iconSize*0.88;
      if(c.measureText(a.name).width>maxW){
        nameBottom=wrapText(c,a.name,ax,nameBottom,maxW,ns+3,Math.max(5,ns*0.24));
      }else{
        txt(c,a.name,ax,nameBottom,Math.max(5,ns*0.24));
      }
      /* ники целиком: уменьшаем шрифт, а длинный переносим на следующую строку */
      let lineY=nameBottom;
      partnersOf(a).forEach((who,wi)=>{
        let ws=noteSize;c.font=`700 ${ws}px Montserrat, Arial, sans-serif`;
        while(c.measureText(who).width>maxW&&ws>Math.round(noteSize*0.8)){ws--;c.font=`700 ${ws}px Montserrat, Arial, sans-serif`;}
        c.fillStyle='rgba(255,255,255,.88)';
        const at=lineY+ws+(wi?4:8);
        if(c.measureText(who).width>maxW)lineY=wrapText(c,who,ax,at,maxW,ws+4,4);
        else{ txt(c,who,ax,at,4); lineY=at; }
      });
      if(card.showNote && a.note){
        c.font=`600 ${noteSize}px Montserrat, Arial, sans-serif`;
        c.fillStyle='rgba(255,255,255,.8)';
        wrapText(c,GKCore.awardNote(a),ax,nameBottom+noteSize+10,286,noteSize+5,4);
      }
    });
  }

  /* --- личные счёты --- */
  if(foeShow){
    const px2=56, pw2=W-px2*2;
    c.save();
    c.fillStyle='rgba(8,9,11,.86)';
    rrect(c,px2,foeY,pw2,foeH,26); c.fill();
    c.strokeStyle=T.color+'55'; c.lineWidth=2; c.stroke();
    c.restore();

    const num=v=>String(Math.round(v));
    if(foes.same){
      c.textAlign='center'; c.fillStyle='rgba(255,255,255,.6)';
      c.font='800 20px Montserrat, Arial, sans-serif';
      tracked(c,'ЗЛЕЙШИЙ ВРАГ',W/2,foeY+36,4,'center',0);
      /* цель — цветом её команды: сразу видно, свой это или противник */
      const fc=(TEAMS[foes.threat.team]||T).color;
      c.fillStyle=fc; c.font='900 40px Montserrat, Arial, sans-serif';
      c.fillText(clampText(c,foes.threat.name.toUpperCase(),620),W/2,foeY+80);
      c.fillStyle=fc; c.font='700 22px Montserrat, Arial, sans-serif';
      c.fillText(`нанёс ${exchangeValue(foes.target)} · получил ${exchangeValue(foes.threat)}`,W/2,foeY+108);
    }else{
      const half=pw2/2;
      [[foes.threat,'ГЛАВНАЯ УГРОЗА','получил'],[foes.target,'ПОД ПРИЦЕЛОМ','нанёс']]
      .forEach((p2,i)=>{
        const f=p2[0]; if(!f) return;
        const cx=px2+half*(i+0.5);
        c.textAlign='center'; c.fillStyle='rgba(255,255,255,.55)';
        c.font='800 17px Montserrat, Arial, sans-serif';
        tracked(c,p2[1],cx,foeY+34,3,'center',0);
        const fc=(TEAMS[f.team]||T).color;
        c.fillStyle=fc; c.font='900 32px Montserrat, Arial, sans-serif';
        c.fillText(clampText(c,f.name.toUpperCase(),half-50),cx,foeY+76);
        c.fillStyle=fc; c.font='700 20px Montserrat, Arial, sans-serif';
        c.fillText(`${p2[2]} ${exchangeValue(f)}`,cx,foeY+106);
      });
      c.strokeStyle='rgba(255,255,255,.12)'; c.lineWidth=2;
      c.beginPath(); c.moveTo(W/2,foeY+24); c.lineTo(W/2,foeY+foeH-24); c.stroke();
    }
  }

  /* --- панель статистики --- */
  const px=56, pw=W-px*2;
  c.save();
  c.fillStyle='rgba(8,9,11,.88)';
  rrect(c,px,panelY,pw,panelH,34); c.fill();
  c.strokeStyle='rgba(255,255,255,.14)'; c.lineWidth=2; c.stroke();
  c.restore();

  const S=card.stats;
  const left =[{ic:'chart',l:'Рейтинг',v:S.rating},{ic:'sniper',l:'Точность',v:S.acc+'%'},
               {ic:'ammo',l:'Выстрелы',v:S.shots},{ic:'skull',l:'Убийства',v:S.kills}];
  const right=[{ic:'grave',l:'Смерти',v:S.deaths},{ic:'boom',l:'Урон Н/П',v:S.dmg+' / '+S.taken},
               {ic:'swords',l:'K/D',v:S.kd}];
  if(inPanelGames(card)) right.unshift({ic:'calendar',l:'Сыграно игр',v:card.gamesCount});
  /* Флаги показываем только тому, кто их брал или доносил. */
  if(nz(S.flags)>0||nz(S.flagsIn)>0)
    right.push({ic:'flag',l:'Флаги взял / донёс',v:Math.round(nz(S.flags))+' / '+Math.round(nz(S.flagsIn))});
  /* Точки — так же, только тем, кто перехватывал или был рядом. Поддержка —
     смены владельца рядом, где перехватил не он (как в рейтинге и награде). */
  if(nz(S.pts)>0||nz(S.ptsNear)>0)
    right.push({ic:'target',l:'Точки: захват / поддержка',v:Math.round(nz(S.pts))+' / '+Math.round(GKCore.statOf(S,'ptsHelp'))});
  /* правая колонка не длиннее левой больше чем на строку — иначе строки налезают */
  while(right.length-left.length>1) left.push(right.splice(right.length-2,1)[0]);
  const colW=pw/2;
  c.textAlign='left';
  function cell(it,cx0,cy0){
    drawIcon(c,it.ic,cx0+26,cy0,50,T.color,false,false);
    /* длинную подпись («Точки: захват / поддержка») уменьшаем, чтобы не вылезла за панель */
    let ls=27; c.fillStyle='rgba(255,255,255,.75)'; c.font=`600 ${ls}px Montserrat, Arial, sans-serif`;
    while(c.measureText(it.l).width>colW-110 && ls>20){ ls--; c.font=`600 ${ls}px Montserrat, Arial, sans-serif`; }
    c.fillText(it.l, cx0+66, cy0-6);
    c.fillStyle='#fff'; let sz=38;
    c.font=`800 ${sz}px Montserrat, Arial, sans-serif`;
    while(c.measureText(String(it.v)).width>colW-110 && sz>22){ sz-=2; c.font=`800 ${sz}px Montserrat, Arial, sans-serif`; }
    c.fillText(String(it.v), cx0+66, cy0+34);
  }
  /* строк в колонке может быть разное число: флаги показываем не всем */
  const place=(list,x)=>list.forEach((it,i)=>cell(it, x, panelY+28+(i+0.5)*((panelH-56)/list.length)));
  place(left, px+40); place(right, px+colW+40);
  c.strokeStyle='rgba(255,255,255,.1)'; c.lineWidth=2;
  c.beginPath(); c.moveTo(px+colW,panelY+34); c.lineTo(px+colW,panelY+panelH-34); c.stroke();

  if(card.showFooter){
    c.textAlign='center'; c.fillStyle='rgba(255,255,255,.5)';
    c.font='700 20px Montserrat, Arial, sans-serif';
    tracked(c,'ТАКТИКА · КОМАНДА · ЭМОЦИИ · ГОРНЫЙ КОТ',W/2,H-46,5,'center',4);
  }
}

/* карточка за период (месяц, сезон, всё время): сколько игр сыграл */
function inPanelGames(card){return period!=='live'&&nz(card.gamesCount)>0;}

/* ============================================================
   ИТОГИ ИГРЫ
   ============================================================ */
/* командные суммы считаем без тех, кто вне общих результатов */
function teamSum(key){
  return cards.filter(c=>c.team===key&&!c.exclude)
    .reduce((s,c)=>s+(parseFloat(String(c.stats.rating).replace(',','.'))||0),0);
}
function fmtSum(n){ return n.toFixed(1).replace('.',','); }
/* «21 убийство», «23 убийства», «25 убийств»; дробное — «2,5 убийства» */
function countOf(v,one,few,many){
  if(nz(v)%1) return v+' '+few;
  const n=Math.abs(nz(v)),d=n%10,dd=n%100;
  return v+' '+(d===1&&dd!==11?one:d>=2&&d<=4&&(dd<12||dd>14)?few:many);
}

function teamAcc(key){
  const arr=cards.filter(c=>c.team===key&&!c.exclude)
    .map(c=>parseFloat(String(c.stats.acc).replace(',','.'))||0);
  if(!arr.length) return 0;
  return arr.reduce((a,b)=>a+b,0)/arr.length;
}

/* Итоги периода — таблицей, как итоги игры: место, игрок, сколько игр сыграл,
   сумма и средний рейтинг, точность, выстрелы, убийства, смерти, K/D. Подписи полные;
   ширину столбцов считаем по самой длинной подписи или цифре, имени — остаток. */
function drawPeriodSummary(c){
 c.clearRect(0,0,W,H);c.fillStyle='#0b1015';c.fillRect(0,0,W,H);
 if(logoImg){const h=74,w=logoImg.width/logoImg.height*h;c.drawImage(logoImg,(W-w)/2,30,w,h);}
 c.textAlign='center';c.fillStyle='#fff';c.font='900 42px Montserrat, Arial, sans-serif';c.fillText('ГОРНЫЙ КОТ',W/2,160);
 c.font='800 30px Montserrat, Arial, sans-serif';c.fillText(game.title||'Итоги периода',W/2,212,W-100);
 c.fillStyle='#9ba8b8';c.font='600 25px Montserrat, Arial, sans-serif';c.fillText(game.date||'',W/2,258,W-100);
 const rows=[...cards].sort((a,b)=>nz(b.stats.rating)-nz(a.stats.rating)).slice(0,nz(game.topN)||25);
 const total=nz(game.periodGames),word=n=>n%10===1&&n%100!==11?'игра':n%10>=2&&n%10<=4&&(n%100<12||n%100>14)?'игры':'игр';
 c.font='600 22px Montserrat, Arial, sans-serif';
 c.fillText((total?total+' '+word(total)+' · ':'')+'игроков: '+cards.length+(rows.length<cards.length?' · в таблице лучшие '+rows.length:''),W/2,300,W-100);
 if(!rows.length)return;
 const x0=40,tw=W-80,inner=tw-28,top=336,bottom=H-70;
 const rh=Math.max(34,Math.min(64,(bottom-top-50)/rows.length));
 const avg=p=>nz(p.gamesCount)?nz(p.stats.rating)/nz(p.gamesCount):0;
 const heads=['#','Игрок','Игр','Рейтинг','В среднем','Точность','Выстрелы','Убийства','Смерти','K/D'];
 const vals=rows.map((p,i)=>[String(p.place||i+1),p.name,String(p.gamesCount||'—'),String(p.stats.rating),
   avg(p).toFixed(1).replace('.',','),p.stats.acc+'%',String(p.stats.shots||0),String(p.stats.kills),String(p.stats.deaths),String(p.stats.kd)]);
 const headFont='700 15px Montserrat, Arial, sans-serif',gap=18,weight=[700,800,600,800,600,600,600,600,600,600];
 const layout=fs=>{const cw=heads.map((hd,i)=>{if(i===1)return 0;c.font=headFont;let w=c.measureText(hd).width;
   c.font=weight[i]+' '+fs+'px Montserrat, Arial, sans-serif';vals.forEach(v=>{w=Math.max(w,c.measureText(v[i]).width);});
   return Math.ceil(w)+(i===0?14:gap);});cw[1]=inner-cw.reduce((a,b)=>a+b,0);return cw;};
 let fs=Math.max(16,Math.min(28,Math.round(rh*0.46))),cw=layout(fs);
 /* имя пишем целиком: шрифт строк уменьшаем, пока самое длинное не влезет;
    одно очень длинное имя (больше 380 точек) всю таблицу мельчить не заставляет */
 const nameMin=fs=>{c.font='700 '+fs+'px Montserrat, Arial, sans-serif';return Math.min(380,Math.max(...rows.map(p=>c.measureText(p.name).width))+12);};
 while(cw[1]<nameMin(fs)&&fs>18){fs--;cw=layout(fs);}
 let cx=x0+14;const colX=cw.map(w=>{const v=cx;cx+=w;return v;});
 const left=i=>i<=1,edge=i=>i===1?colX[1]+6:left(i)?colX[i]:colX[i]+cw[i];
 c.fillStyle='rgba(255,255,255,.06)';rrect(c,x0,top,tw,44,12);c.fill();
 c.fillStyle='rgba(255,255,255,.62)';c.font=headFont;
 heads.forEach((hd,i)=>{c.textAlign=left(i)?'left':'right';c.fillText(hd,edge(i),top+29);});
 const scores=rows.map(p=>nz(p.stats.rating)),low=Math.min(...scores),high=Math.max(...scores);
 let y=top+50+rh*0.68;
 rows.forEach((p,i)=>{
   const color=GKCore.ratingColor(p.stats.rating,low,high);
   if(i%2===0){c.fillStyle='rgba(255,255,255,.04)';rrect(c,x0,y-rh*0.68,tw,rh,8);c.fill();}
   c.fillStyle=color;c.fillRect(x0,y-rh*0.68+6,4,rh-12);
   c.textAlign='left';c.fillStyle='rgba(255,255,255,.5)';c.font='700 '+fs+'px Montserrat, Arial, sans-serif';c.fillText(vals[i][0],edge(0),y);
   c.fillStyle='#fff';c.font='700 '+fs+'px Montserrat, Arial, sans-serif';c.fillText(clampText(c,p.name,colX[2]-edge(1)-8),edge(1),y);
   for(let k=2;k<heads.length;k++){c.textAlign='right';
     c.fillStyle=k===3?color:'rgba(255,255,255,.8)';c.font=(k===3?'800 ':'600 ')+fs+'px Montserrat, Arial, sans-serif';c.fillText(vals[i][k],edge(k),y);}
   y+=rh;
 });
 c.textAlign='center';c.fillStyle='#647487';c.font='700 18px Montserrat, Arial, sans-serif';c.fillText('ТАКТИКА · КОМАНДА · ГОРНЫЙ КОТ',W/2,H-30);
}
function drawSummary(c){
  if(period!=='live'){drawPeriodSummary(c);return;}
  const TS=game.teams.map(k=>({key:k, t:TEAMS[k]||TEAMS.green}));
  const n=TS.length;
  c.clearRect(0,0,W,H);

  const bgg=c.createLinearGradient(0,0,W,H);
  bgg.addColorStop(0,'#080a0c'); bgg.addColorStop(.5,'#0f1418'); bgg.addColorStop(1,'#080a0c');
  c.fillStyle=bgg; c.fillRect(0,0,W,H);
  TS.forEach((T,i)=>{
    const x = n===1 ? W/2 : 80 + i*((W-160)/(n-1));
    const sg=c.createRadialGradient(x,300,40,x,300,760);
    sg.addColorStop(0,T.t.color+'26'); sg.addColorStop(1,'rgba(0,0,0,0)');
    c.fillStyle=sg; c.fillRect(0,0,W,H);
  });

  /* шапка */
  if(logoImg){
    const lh=78, lw=logoImg.width/logoImg.height*lh;
    c.drawImage(logoImg,(W-lw)/2,36,lw,lh);
  }
  c.textAlign='center'; c.fillStyle='#fff';
  c.font='900 44px Montserrat, Arial, sans-serif';
  tracked(c,'ГОРНЫЙ КОТ',W/2,168,4,'center',0);
  c.fillStyle='rgba(255,255,255,.62)'; c.font='800 26px Montserrat, Arial, sans-serif';
  const head=[(game.title||'').toUpperCase(), game.date].filter(Boolean).join('  ·  ');
  tracked(c,head,W/2,210,3,'center',0);

  /* строка команд */
  c.font='800 24px Montserrat, Arial, sans-serif';
  const sep = n===2 ? ' vs ' : '  ·  ';
  let total=0;
  TS.forEach((T,i)=>{ total+=c.measureText(T.t.name.toUpperCase()).width;
    if(i<n-1) total+=c.measureText(sep).width; });
  let lx=W/2-total/2; c.textAlign='left';
  TS.forEach((T,i)=>{
    const s=T.t.name.toUpperCase();
    c.fillStyle=T.t.color; c.fillText(s,lx,250); lx+=c.measureText(s).width;
    if(i<n-1){ c.fillStyle='rgba(255,255,255,.45)'; c.fillText(sep,lx,250); lx+=c.measureText(sep).width; }
  });

  let y = 286;

  /* общий счёт */
  if(game.showScore){
    const scH = n<=2 ? 224 : 196, scX=60, scW=W-120;
    c.save();
    rrect(c,scX,y,scW,scH,28); c.clip();
    const scoreGradient=c.createLinearGradient(scX,0,scX+scW,0);
    GKCore.scoreStops(game.teams,game.scores,TEAMS).forEach(([pos,color])=>scoreGradient.addColorStop(pos,color+'38'));
    c.fillStyle=scoreGradient; c.fillRect(scX,y,scW,scH);
    c.restore();
    c.strokeStyle='rgba(255,255,255,.16)'; c.lineWidth=2;
    rrect(c,scX,y,scW,scH,28); c.stroke();

    c.textAlign='center'; c.fillStyle='rgba(255,255,255,.55)';
    c.font='800 20px Montserrat, Arial, sans-serif';
    tracked(c,'ОБЩИЙ СЧЁТ',W/2,y+46,5,'center',0);

    if(n===2){
      c.font='900 128px Montserrat, Arial, sans-serif';
      c.textAlign='right'; c.fillStyle=TS[0].t.color;
      c.save(); c.shadowColor=TS[0].t.color; c.shadowBlur=32;
      c.fillText(String(game.scores[TS[0].key]??'0'),W/2-74,y+178); c.restore();
      c.textAlign='left'; c.fillStyle=TS[1].t.color;
      c.save(); c.shadowColor=TS[1].t.color; c.shadowBlur=32;
      c.fillText(String(game.scores[TS[1].key]??'0'),W/2+74,y+178); c.restore();
      c.textAlign='center'; c.fillStyle='rgba(255,255,255,.7)';
      c.font='900 52px Montserrat, Arial, sans-serif';
      c.fillText('—',W/2,y+160);
    }else{
      const seg=scW/n;
      TS.forEach((T,i)=>{
        const cx=scX+seg*(i+0.5);
        c.textAlign='center'; c.fillStyle='rgba(255,255,255,.75)';
        c.font='800 22px Montserrat, Arial, sans-serif';
        c.fillText(T.t.name.toUpperCase(),cx,y+88);
        c.fillStyle=T.t.color; c.font='900 86px Montserrat, Arial, sans-serif';
        c.save(); c.shadowColor=T.t.color; c.shadowBlur=26;
        c.fillText(String(game.scores[T.key]??'0'),cx,y+164); c.restore();
        if(i){ c.strokeStyle='rgba(255,255,255,.12)'; c.lineWidth=2;
          c.beginPath(); c.moveTo(scX+seg*i,y+40); c.lineTo(scX+seg*i,y+scH-30); c.stroke(); }
      });
    }
    y += scH+34;
  }

  /* раунды */
  if(game.showRounds && game.rounds.length){
    const rn=game.rounds.length;
    const rowH=Math.min(66, Math.max(44, 300/rn));
    const bh=52+rowH*rn+16;
    c.fillStyle='rgba(255,255,255,.045)'; rrect(c,60,y,W-120,bh,22); c.fill();
    c.strokeStyle='rgba(255,255,255,.12)'; c.lineWidth=2; c.stroke();

    c.textAlign='center'; c.fillStyle='rgba(255,255,255,.55)';
    c.font='800 20px Montserrat, Arial, sans-serif';
    tracked(c,'РАУНДЫ',W/2,y+36,6,'center',0);

    const scoreW = Math.min(360, 92*n);
    game.rounds.forEach((r,i)=>{
      const ry=y+52+rowH*i+rowH*0.66;
      if(i){ c.strokeStyle='rgba(255,255,255,.08)'; c.lineWidth=1.5;
        c.beginPath(); c.moveTo(96,y+52+rowH*i); c.lineTo(W-96,y+52+rowH*i); c.stroke(); }
      const fs=Math.round(rowH*0.42);
      c.textAlign='left'; c.fillStyle='rgba(255,255,255,.9)';
      c.font=`700 ${fs}px Montserrat, Arial, sans-serif`;
      c.fillText(clampText(c, r.mode || ('Раунд '+(i+1)), W-220-scoreW), 100, ry);

      c.font=`900 ${Math.round(rowH*0.5)}px Montserrat, Arial, sans-serif`;
      const step=scoreW/n, right=W-100;
      TS.forEach((T,k)=>{
        const cx=right-scoreW+step*(k+0.5);
        c.textAlign='center'; c.fillStyle=T.t.color;
        c.fillText(String((r.s&&r.s[T.key])??'0'),cx,ry);
        if(k){ c.fillStyle='rgba(255,255,255,.35)';
          c.fillText('—',right-scoreW+step*k,ry); }
      });
    });
    y += bh+30;
  }

  /* итоги команд */
  if(game.showSum){
    const bh = n<=2 ? 124 : 116;
    const gap=14, bw=(W-120-gap*(n-1))/n;
    TS.forEach((T,i)=>{
      const x=60+i*(bw+gap);
      c.fillStyle=T.t.color+'16'; rrect(c,x,y,bw,bh,20); c.fill();
      c.strokeStyle=T.t.color+'77'; c.lineWidth=2.5; c.stroke();
      c.textAlign='center'; c.fillStyle=T.t.color;
      const nameSize = n<=2?32:24;
      c.font=`900 ${nameSize}px Montserrat, Arial, sans-serif`;
      tracked(c,T.t.name.toUpperCase(),x+bw/2,y+38,2,'center',0);
      const lab = n<=2 ? ['Сумма рейтингов','Средняя точность'] : ['Рейтинг','Точность'];
      const fs = n<=2?19:16, vs = n<=2?21:18, pad = n<=2?34:18;
      c.font=`700 ${fs}px Montserrat, Arial, sans-serif`;
      c.fillStyle='rgba(255,255,255,.6)'; c.textAlign='left';
      c.fillText(lab[0],x+pad,y+74); c.fillText(lab[1],x+pad,y+104);
      c.textAlign='right'; c.fillStyle='#fff';
      c.font=`800 ${vs}px Montserrat, Arial, sans-serif`;
      c.fillText(fmtSum(teamSum(T.key)),x+bw-pad,y+74);
      c.fillText(teamAcc(T.key).toFixed(2).replace('.',',')+'%',x+bw-pad,y+104);
    });
    y += bh+30;
  }

  /* таблица игроков */
  if(game.showTable && cards.length){
    const lim = period==='live' ? 99 : (nz(game.topN)||10);
    /* исключённые из общих результатов (босс, инструктор на подмене)
       в итогах игры не стоят, хотя урон по ним у всех засчитан */
    const rows=cards.filter(c=>!c.exclude).sort((a,b)=>(a.place||99)-(b.place||99)).slice(0,lim);
    const x0=60, tw=W-120;
    const avail=H-76-y;
    const rh=Math.max(26, Math.min(58,(avail-56)/rows.length));
    /* если сверху убрали счёт и раунды — не прижимаем таблицу к шапке */
    const tableH=46+rh*0.72+rh*rows.length;
    if(avail-tableH>80) y+=(avail-tableH)/2;

    /* подписи полные: карточку смотрят игроки, «Уб.» и «См.» им ничего не говорят.
       Ширину столбцов берём по самой длинной подписи или цифре, имени — остаток.
       Если имени остаётся мало, уменьшаем шрифт цифр, а не режем подписи. */
    const heads=['#','Рейтинг','Игрок','Точность','Выстрелы','Убийства','Смерти','K/D'];
    const vals=rows.map(p=>[String(p.place),String(p.stats.rating),'',p.stats.acc+'%',
      String(p.stats.shots),String(p.stats.kills),String(p.stats.deaths),String(p.stats.kd)]);
    const headFont='700 18px Montserrat, Arial, sans-serif', gap=22, inner=tw-32;
    /* имя — целиком: место под самое длинное (не больше 360 точек), иначе мельчим цифры */
    const nameMin=fs=>{c.font=`700 ${fs}px Montserrat, Arial, sans-serif`;return Math.min(360,Math.max(250,...rows.map(p=>c.measureText(p.name).width+52)));};
    const weight=[700,800,700,600,600,600,600,600];
    const layout=fs=>{
      const cw=heads.map((hd,i)=>{
        if(i===2) return 0;
        c.font=headFont; let w=c.measureText(hd).width;
        c.font=`${weight[i]} ${fs}px Montserrat, Arial, sans-serif`;
        vals.forEach(v=>{ w=Math.max(w,c.measureText(v[i]).width); });
        return Math.ceil(w)+(i===0?16:gap);
      });
      cw[2]=inner-cw.reduce((a,b)=>a+b,0);
      return cw;
    };
    let fs=Math.max(15, Math.round(rh*0.54)), cw=layout(fs);
    while(cw[2]<nameMin(fs) && fs>15){ fs--; cw=layout(fs); }
    let cx=x0+16; const colX=cw.map(w=>{const v=cx; cx+=w; return v;});
    /* цифры и их подписи — по правому краю столбца, номер и имя — по левому */
    const dot=colX[2]+gap+6, left=i=>i===0||i===2, edge=i=>i===2?dot+17:left(i)?colX[i]:colX[i]+cw[i];

    c.fillStyle='rgba(255,255,255,.06)'; rrect(c,x0,y,tw,42,12); c.fill();
    c.fillStyle='rgba(255,255,255,.6)'; c.font=headFont;
    heads.forEach((hd,i)=>{ c.textAlign=left(i)?'left':'right'; c.fillText(hd,edge(i),y+28); });
    y += 46+rh*0.72;

    rows.forEach((p,i)=>{
      const T=TEAMS[p.team]||TEAMS.green;
      if(i%2===0){ c.fillStyle='rgba(255,255,255,.035)'; rrect(c,x0,y-rh*0.72,tw,rh,8); c.fill(); }
      c.textAlign='left'; c.fillStyle='rgba(255,255,255,.45)';
      c.font=`700 ${fs}px Montserrat, Arial, sans-serif`;
      c.fillText(vals[i][0],edge(0),y);
      c.textAlign='right'; c.fillStyle=T.color;
      c.font=`800 ${fs}px Montserrat, Arial, sans-serif`;
      c.fillText(vals[i][1],edge(1),y);
      c.beginPath(); c.arc(dot,y-fs*0.32,6,0,7); c.fillStyle=T.color; c.fill();
      c.textAlign='left'; c.fillStyle='#fff'; c.font=`700 ${fs}px Montserrat, Arial, sans-serif`;
      c.fillText(clampText(c,p.name,colX[3]-edge(2)),edge(2),y);
      c.textAlign='right'; c.fillStyle='rgba(255,255,255,.78)';
      c.font=`600 ${fs}px Montserrat, Arial, sans-serif`;
      for(let k=3;k<heads.length;k++) c.fillText(vals[i][k],edge(k),y);
      y+=rh;
    });
  }

  c.textAlign='center'; c.fillStyle='rgba(255,255,255,.45)';
  c.font='800 20px Montserrat, Arial, sans-serif';
  tracked(c,'LEGENDS NEVER GIVE UP',W/2,H-38,6,'center',0);
}

/* ============================================================
   ЛИСТ НАГРАД
   ============================================================ */
/* значок награды: у наград за всё время — по их правилу (в старых играх там мог
   остаться «medal», подставленный по названию) */
function awardIcon(a){const L=GKCore.life,life=a&&a.life&&a.lid&&L?(L.AWARDS.find(x=>x.id===a.lid)||{}).icon:'';return life||a.icon||'medal';}
function collectAwards(){return GKCore.sheetAwards({players:cards});}

/* «Импостер» выдаётся дважды — за урон по своим и за убийства своих.
   На листе это одна награда с двумя именами. */
function sheetTiles(items){
  const out=[];
  (items||[]).forEach(it=>{
    const rule=GKCore.ruleOf(it);
    const twin=rule&&rule.pair?out.find(x=>x.pair&&GKCore.norm(x.name)===GKCore.norm(it.name)):null;
    if(twin){
      const names=twin.player.split(' · ');
      if(!names.some(n=>GKCore.norm(n)===GKCore.norm(it.player)))twin.player+=' · '+it.player;
      twin.crit=rule.pair; twin.val='';
      return;
    }
    out.push({...it,pair:!!(rule&&rule.pair)});
  });
  return out;
}
function drawSheet(c){
  c.clearRect(0,0,W,H);
  const g=c.createLinearGradient(0,0,0,H);
  g.addColorStop(0,'#0b0e12'); g.addColorStop(.5,'#11161b'); g.addColorStop(1,'#0b0e12');
  c.fillStyle=g; c.fillRect(0,0,W,H);

  if(logoImg){
    const lh=80, lw=logoImg.width/logoImg.height*lh;
    c.drawImage(logoImg,(W-lw)/2,40,lw,lh);
  }
  c.textAlign='center'; c.fillStyle='#fff';
  c.font='900 52px Montserrat, Arial, sans-serif';
  tracked(c,(sheet.title||'').toUpperCase(),W/2,190,4,'center',0);
  c.fillStyle='rgba(255,255,255,.55)'; c.font='700 21px Montserrat, Arial, sans-serif';
  tracked(c,(sheet.sub||'').toUpperCase(),W/2,226,4,'center',0);
  if(game.date){
    c.fillStyle='rgba(255,255,255,.4)'; c.font='600 20px Montserrat, Arial, sans-serif';
    c.fillText(game.date,W/2,262);
  }

  const items=sheetTiles(sheet.items);
  if(!items.length){
    c.fillStyle='rgba(255,255,255,.3)'; c.font='600 28px Montserrat, Arial, sans-serif';
    c.fillText('Награды пока не назначены',W/2,H/2);
    return;
  }

  const top=300, bottom=H-80;
  const cols=2, rowsN=Math.ceil(items.length/cols);
  const gap=18, cw=(W-80-gap)/cols;
  const ch=Math.min(230,(bottom-top-gap*(rowsN-1))/rowsN);

  items.forEach((it,i)=>{
    const col=i%cols, row=Math.floor(i/cols);
    const x=40+col*(cw+gap), y=top+row*(ch+gap);
    const T=TEAMS[it.team]||TEAMS.green;

    c.save();
    const bg=c.createLinearGradient(x,y,x+cw,y+ch);
    bg.addColorStop(0,'rgba(255,255,255,.07)'); bg.addColorStop(1, T.color+'14');
    c.fillStyle=bg; rrect(c,x,y,cw,ch,20); c.fill();
    c.strokeStyle=T.color+'55'; c.lineWidth=2; c.stroke();
    c.restore();

    /* значок вписываем в свою колонку целиком: длинные картинки (повязка,
       прицел, гантель) рисуются шире квадрата и раньше заезжали на текст */
    const isz=Math.min(96,ch*0.42), art=ART_IMG[it.icon];
    const asp=art?art.width/art.height:1, wide=asp>1.5?Math.min(1.7,asp):1;
    drawIcon(c,it.icon,x+24+isz/2,y+ch*0.36,isz/wide,T.color,true);

    const tx=x+24+isz+20, tw=x+cw-20-tx;
    const lines=(text,maxW)=>{const out=[];let line='';String(text).split(' ').forEach(w=>{const t=line?line+' '+w:w;
      if(c.measureText(t).width>maxW&&line){out.push(line);line=w;}else line=t;});if(line)out.push(line);return out;};
    c.textAlign='left';
    /* название награды: уменьшаем, а если и так не входит — в две строки */
    c.fillStyle='#fff';
    const nmText=(it.name||'').toUpperCase(), font=n=>`900 ${n}px Montserrat, Arial, sans-serif`;
    let nsz=Math.round(ch*0.145); c.font=font(nsz);
    while(c.measureText(nmText).width>tw && nsz>Math.round(ch*0.1)){ nsz--; c.font=font(nsz); }
    let nm=[nmText];
    if(c.measureText(nmText).width>tw){
      nsz=Math.round(ch*0.12); c.font=font(nsz);
      while((nm=lines(nmText,tw)).length>2 && nsz>Math.round(ch*0.08)){ nsz--; c.font=font(nsz); }
      nm=nm.slice(0,2);
    }
    let yy=y+18+nsz*0.82;
    nm.forEach((ln,k)=>{ c.fillText(clampText(c,ln,tw),tx,yy); if(k<nm.length-1) yy+=nsz*1.08; });

    const csz=Math.round(ch*0.085);
    c.fillStyle='rgba(255,255,255,.6)'; c.font=`600 ${csz}px Montserrat, Arial, sans-serif`;
    yy+=csz*1.45;
    /* не влезло в строку — делим на две строки поровну, без одинокого «игру» внизу */
    const crit=GKCore.awardText(it);let cl=lines(crit,tw);
    if(cl.length===2){const w=crit.split(' ');let best=null;
      for(let k=1;k<w.length;k++){const p=[w.slice(0,k).join(' '),w.slice(k).join(' ')],m=Math.max(...p.map(t=>c.measureText(t).width));
        if(m<=tw&&(!best||m<best.m))best={p,m};}
      if(best)cl=best.p;}
    cl.slice(0,2).forEach((ln,k)=>{ if(k) yy+=csz*1.2; c.fillText(clampText(c,ln,tw),tx,yy); });

    const vsz=Math.round(ch*0.165);
    c.fillStyle='#fff'; c.font=`900 ${vsz}px Montserrat, Arial, sans-serif`;
    c.fillText(clampText(c,String(it.val||''),tw), tx, Math.min(y+ch*0.62, yy+vsz*1.15));

    /* имя — во всю ширину плитки под значком: шрифт уменьшаем, пока не влезет */
    c.fillStyle=T.color; c.textAlign='right';
    const pl=(it.player||'').toUpperCase(), pw=cw-44;
    let psz=Math.round(ch*0.22);
    c.font=font(psz);
    while(c.measureText(pl).width>pw && psz>Math.round(ch*0.1)){ psz--; c.font=font(psz); }
    c.save(); c.shadowColor=T.color; c.shadowBlur=16;
    c.fillText(clampText(c,pl,pw), x+cw-22, y+ch-18); c.restore();
  });

  c.textAlign='center'; c.fillStyle='rgba(255,255,255,.4)';
  c.font='700 19px Montserrat, Arial, sans-serif';
  tracked(c,'ИГРАЙ · РАЗВИВАЙСЯ · БУДЬ ЛЕГЕНДОЙ',W/2,H-36,5,'center',0);
}
const imageCache=new Map(),assetLoads=new Map();
function imageOf(src){if(!src)return Promise.resolve(null);if(imageCache.has(src))return imageCache.get(src);
  const promise=new Promise(resolve=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>{imageCache.delete(src);resolve(null);};im.src=src;});
  imageCache.set(src,promise);if(imageCache.size>16)imageCache.delete(imageCache.keys().next().value);return promise;
}
let baseReady;
function ready(icons=Object.keys(ART)){
  if(!baseReady)baseReady=(async()=>{logoImg=await imageOf(LOGO_DATA);try{await Promise.race([document.fonts.load('900 40px Montserrat'),new Promise(r=>setTimeout(r,250))]);}catch(e){}})();
  const loads=[baseReady];[...new Set(icons)].filter(k=>ART[k]).forEach(k=>{if(!assetLoads.has(k))assetLoads.set(k,imageOf(ART[k]).then(im=>ART_IMG[k]=im));loads.push(assetLoads.get(k));});return Promise.all(loads);
}
function configure(state){cards=state.cards||[];game=Object.assign({teams:['red','green'],scores:{},rounds:[],showScore:true,showRounds:true,showSum:true,showTable:true,topN:50},state.game||{});sheet=state.sheet||{title:'Награды и отличия',sub:'Распределённые награды игры',items:collectAwards()};period=state.period||'live';publicView=!!state.publicView;}
function draw(c,type,state,card){configure(state);if(type==='card')drawCard(c,card);else if(type==='summary')drawSummary(c);else drawSheet(c);}
root.GKRenderer={ready,imageOf,draw,sheetTiles,awardIcon,width:W,height:H};
})(globalThis);
