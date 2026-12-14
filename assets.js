const LOGO_DATA = "assets/club-logo.png";

const ART = {"interceptor": "assets/interceptor.png", "point_capture": "assets/point_capture.png", "point_support": "assets/point_support.png", "point_defender": "assets/point_defender.png", "last_hero": "assets/last_hero.png", "sniper": "assets/sniper.png", "broken_scope": "assets/broken_scope.png", "ammo_belt": "assets/ammo_belt.png", "magazine": "assets/magazine.png", "tomb": "assets/tomb.png", "shield": "assets/shield.png", "headband": "assets/headband.png", "broken_shield": "assets/broken_shield.png", "dove": "assets/dove.png", "head_target": "assets/head_target.png", "laurel_star": "assets/laurel_star.png", "dumbbell": "assets/dumbbell.png", "banner": "assets/banner.png", "impostor": "assets/impostor.png", "white_flag": "assets/white_flag.png", "crown": "assets/crown.png", "gravestone": "assets/gravestone.png", "neo": "assets/neo.png", "torn_flag": "assets/torn_flag.png", "multikill": "assets/multikill.png", "first_blood": "assets/first_blood.png"};
/* иконки наград за всё время (core.js, GKCore.life) */
Object.assign(ART,{"life_ars3":"assets/life_ars3.png","life_ars6":"assets/life_ars6.png","life_back":"assets/life_back.png","life_cat":"assets/life_cat.png","life_coaster":"assets/life_coaster.png","life_cowboy":"assets/life_cowboy.png","life_g10":"assets/life_g10.png","life_g100":"assets/life_g100.png","life_g25":"assets/life_g25.png","life_g50":"assets/life_g50.png","life_iron":"assets/life_iron.png","life_katana":"assets/life_katana.png","life_luck":"assets/life_luck.png","life_mg10":"assets/life_mg10.png","life_mg3":"assets/life_mg3.png","life_mono":"assets/life_mono.png","life_own_m4a1":"assets/life_own_m4a1.png","life_own_mr514":"assets/life_own_mr514.png","life_own_p90":"assets/life_own_p90.png","life_own_ump45":"assets/life_own_ump45.png","life_pal":"assets/life_pal.png","life_rise":"assets/life_rise.png","life_rival":"assets/life_rival.png","life_serial":"assets/life_serial.png","life_stable":"assets/life_stable.png","life_tour":"assets/life_tour.png","life_turn":"assets/life_turn.png","life_win":"assets/life_win.png"});
GKCore.teams = {
  red:    {name:'Красные', color:'#ff2f2f'},
  green:  {name:'Зелёные', color:'#3dff57'},
  yellow: {name:'Жёлтые',  color:'#ffd21f'},
  blue:   {name:'Синие',   color:'#38b6ff'}
};
GKCore.medalIcons = {
  'снайпер':'sniper','одноглазый':'broken_scope','рэмбо':'ammo_belt','экономный':'magazine',
  'гробовщик':'tomb','заговоренный':'shield','заговорённый':'shield','неуязвимый':'neo',
  'камикадзе':'headband','разрушитель':'broken_shield','миротворец':'dove','меченый':'head_target',
  'воин':'laurel_star','проклятый':'gravestone','доминатор':'crown','знаменосец':'banner','перехватчик':'interceptor',
  'захватчик':'point_capture','рашер':'point_support','почти защитник':'point_defender',
  'импостер':'impostor','импостор':'impostor','пацифист':'white_flag',
  'почти курьер':'torn_flag','мультикилл':'multikill',
  'бро, тебе надо тренироваться':'dumbbell','бро тебе надо тренироваться':'dumbbell',
  'последний герой':'last_hero'
};
/* Правила наград. Поля:
   crit  — за что выдана, строка на листе и в подписи
   name  — название медали
   key   — показатель из stats; value — если показатель считается из нескольких
   dir   — max или min
   fmt   — как печатать значение: int, acc, rat, kd
   label — тот же показатель в дательном падеже: «2-й по точности»
   fixed — выдаётся только первому, без перераспределения
   min   — ниже этого значения награда не выдаётся вовсе
   tie   — второй показатель при равенстве: 'flags:min' — у кого меньше
   all   — получают все, кто прошёл порог, а не один лидер
   count — на карточке к медали рисуется цифра показателя
   needs — награда появляется только если в игре есть эти данные */
GKCore.rules = [
  {crit:'Топ-1 по рейтингу',              name:'Воин',                         key:'rating', dir:'max', fmt:'rat', label:'рейтингу',             fixed:true},
  {crit:'Первый с конца',                 name:'Проклятый',                    key:'rating', dir:'min', fmt:'rat', label:'рейтингу',             fixed:true},
  {crit:'Топ-1 по убийствам',             name:'Гробовщик',                    key:'kills',  dir:'max', fmt:'int', label:'убийствам'},
  {crit:'Меньше всего убийств',           name:'Пацифист',                     key:'kills',  dir:'min', fmt:'int', label:'убийствам'},
  {crit:'Топ-1 по смертям',               name:'Камикадзе',                    key:'deaths', dir:'max', fmt:'int', label:'смертям'},
  {crit:'Меньше всего смертей',           name:'Заговорённый',                 key:'deaths', dir:'min', fmt:'int', label:'смертям'},
  {crit:'Топ-1 по нанесенному урону',     name:'Разрушитель',                  key:'dmg',    dir:'max', fmt:'int', label:'нанесённому урону'},
  {crit:'Меньше всего нанесенного урона', name:'Миротворец',                   key:'dmg',    dir:'min', fmt:'int', label:'нанесённому урону'},
  {crit:'Топ-1 по полученному урону',     name:'Меченый',                      key:'taken',  dir:'max', fmt:'int', label:'полученному урону'},
  {crit:'Меньше всего полученного урона', name:'Неуязвимый',                   key:'taken',  dir:'min', fmt:'int', label:'полученному урону'},
  {crit:'Топ-1 по точности',              name:'Снайпер',                      key:'acc',    dir:'max', fmt:'acc', label:'точности'},
  {crit:'Последний по точности',          name:'Одноглазый',                   key:'acc',    dir:'min', fmt:'acc', label:'точности'},
  {crit:'Топ-1 по кол-ву выстрелов',      name:'Рэмбо',                        key:'shots',  dir:'max', fmt:'int', label:'кол-ву выстрелов'},
  {crit:'Меньше всего выстрелов',         name:'Экономный',                    key:'shots',  dir:'min', fmt:'int', label:'кол-ву выстрелов'},
  {crit:'Топ-1 по K/D',                   name:'Доминатор',                    key:'kd',     dir:'max', fmt:'kd',  label:'K/D'},
  {crit:'Low skill',                      name:'Бро, тебе надо тренироваться', key:'kd',     dir:'min', fmt:'kd',  label:'K/D'},
  {crit:'Больше всех донёс флагов',       name:'Знаменосец',                   key:'flagsIn',dir:'max', fmt:'int', label:'донесённым флагам',    min:3, tie:'flags:min', needs:'flags', gameOnly:true},
  {crit:'Больше всех убил флагоносцев',   name:'Перехватчик',                  key:'fgKills',dir:'max', fmt:'int', label:'убитым флагоносцам',   min:2, needs:'flags', gameOnly:true},
  {crit:'Больше всех не донёс флагов',    name:'Почти курьер',                 key:'lost',   dir:'max', fmt:'int', label:'недонесённым флагам',  min:5, needs:'flags', gameOnly:true},
  {crit:'Больше всех урона по своим',     name:'Импостер',                     key:'fDmg',   dir:'max', fmt:'int', label:'урону по своим',       min:1, pair:'Урон и убийства по своим', needs:'friendly', gameOnly:true},
  {crit:'Больше всех убийств своих',      name:'Импостер',                     key:'fKills', dir:'max', fmt:'int', label:'убийствам своих',      min:1, pair:'Урон и убийства по своим', needs:'friendly', gameOnly:true},
  {crit:'Остался последним живым',          name:'Последний герой',              key:'lastHero',dir:'max',fmt:'int', label:'выжившим раундам',     min:1, all:true, count:true, needs:'lastHero', gameOnly:true},
  {crit:'Мультикилл за одну жизнь',       name:'Мультикилл',                   key:'streak', dir:'max', fmt:'int', label:'серии убийств',        min:3, all:true, count:true, needs:'streak', gameOnly:true},
  /* Контрольные точки (читалка 0.15+). Участие — смены владельца, при которых
     игрок был у точки, но перехватил её не он (ptsNear − pts), как в рейтинге.
     Урон по перехватывающим — за 1,5 с до перехвата и 1 с после.
     В конце списка: награды архива помнят номер своего правила. */
  {crit:'Больше всех перехватил точек',   name:'Захватчик',                    key:'pts',    dir:'max', fmt:'int', label:'перехваченным точкам', min:1, tie:'ptsHelp:max', needs:'points', gameOnly:true},
  {crit:'Больше всех участвовал в перехвате точек', name:'Рашер',            key:'ptsHelp',dir:'max', fmt:'int', label:'участию в перехвате точек', min:1, needs:'points', gameOnly:true},
  {crit:'Больше всех урона по перехватывающим точку', name:'Почти защитник', key:'ptDealt',dir:'max', fmt:'int', label:'урону по перехватывающим точку', min:1, needs:'points', gameOnly:true}
];
/* Производные показатели: не хранятся, а считаются из других. */
GKCore.derived = { lost: s => Math.max(0, GKCore.num(s.flags) - GKCore.num(s.flagsIn)),
  ptsHelp: s => Math.max(0, GKCore.num(s.ptsNear) - GKCore.num(s.pts)) };
/* Как заслугу видят игроки. В данных у медали остаётся служебный текст
   («Топ-1 по убийствам», «3-й с конца по K/D») — по нему старые архивы
   отличают выданную награду от заслуженной. На картинках и в тексте итогов
   место не пишем: «самый высокий», «самая низкая», «больше всех». */
GKCore.awardTexts = {
  'воин':'Самый высокий рейтинг', 'проклятый':'Самый низкий рейтинг',
  'гробовщик':'Больше всех убийств', 'пацифист':'Меньше всех убийств',
  'камикадзе':'Больше всех смертей', 'заговорённый':'Меньше всех смертей',
  'разрушитель':'Больше всех нанёс урона', 'миротворец':'Меньше всех нанёс урона',
  'меченый':'Больше всех получил урона', 'неуязвимый':'Меньше всех получил урона',
  'снайпер':'Самая высокая точность', 'одноглазый':'Самая низкая точность',
  'рэмбо':'Больше всех выстрелов', 'экономный':'Меньше всех выстрелов',
  'доминатор':'Самый высокий K/D', 'бро, тебе надо тренироваться':'Самый низкий K/D',
  'знаменосец':'Больше всех донёс флагов', 'перехватчик':'Больше всех убил флагоносцев',
  'захватчик':'Больше всех перехватил точек', 'рашер':'Больше всех участвовал в перехвате точек',
  'почти защитник':'Больше всех нанёс урона тем, кто перехватывал точку'
};
GKCore.awardText = a => {
  const crit = String(a&&a.crit||'');
  const nice = GKCore.awardTexts[String(a&&a.name||'').trim().toLowerCase()];
  if(!nice) return crit;
  /* «меньше всех» в итогах периода считается в среднем за игру — так и пишем */
  if(/в среднем за игру/i.test(crit)) return crit;
  const tail = a.avg ? ' в среднем за игру' : '';
  const rule = GKCore.ruleOf ? GKCore.ruleOf(a) : null;
  /* свой текст, вписанный вручную, не трогаем — только служебный и «места» */
  const service = !crit || (rule&&crit===rule.crit) ||
    /топ[ -]?\d|\d+\s*[-–]?\s*(?:й|я|е)(?:\s|$)|с конца|low skill|^(?:лучший|последний|ниже всех|меньше всех|больше всех|низкий)(?:\s|$)/i.test(crit);
  return service ? nice+tail : crit;
};
/* подпись «за что — сколько» на карточке игрока */
GKCore.awardNote = a => {
  const note = String(a&&a.note||''), crit = String(a&&a.crit||'');
  return crit && note.startsWith(crit) ? GKCore.awardText(a)+note.slice(crit.length) : note;
};
