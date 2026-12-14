/* Офлайн-режим.
   Приложение открывается из кэша — так оно работает на арене без сети и
   не ждёт медленный мобильный интернет. Но кэш не вечный: после открытия
   мы проверяем файлы условными запросами (сервер отвечает «не изменилось»
   за пару сотен байт) и, если сборка новая, забираем её и сообщаем
   странице — она предложит обновиться. Поэтому новая версия доезжает до
   телефона сама, даже если забыли сменить имя кэша. */
const CACHE = 'gornyy-kot-v1.16.9';

const LOCAL = [
  './',
  './index.html',
  './stats.html',
  './firebase-config.js',
  './core.js',
  './analysis.js',
  './runtime.js',
  './storage.js',
  './assets.js',
  './renderer.js',
  './editor.js',
  './editor-ui.js',
  './sync.js',
  './schedule.js',
  './teams.js',
  './stats.js',
  './editor.css',
  './stats.css',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable.png',
  "./assets/ammo_belt.png",
  "./assets/banner.png",
  "./assets/broken_scope.png",
  "./assets/broken_shield.png",
  "./assets/club-logo.png",
  "./assets/crown.png",
  "./assets/dove.png",
  "./assets/dumbbell.png",
  "./assets/first_blood.png",
  "./assets/gravestone.png",
  "./assets/headband.png",
  "./assets/head_target.png",
  "./assets/impostor.png",
  "./assets/last_hero.png",
  "./assets/laurel_star.png",
  "./assets/magazine.png",
  "./assets/multikill.png",
  "./assets/neo.png",
  "./assets/shield.png",
  "./assets/sniper.png",
  "./assets/tomb.png",
  "./assets/torn_flag.png",
  "./assets/interceptor.png",
  "./assets/point_capture.png",
  "./assets/point_support.png",
  "./assets/point_defender.png",
  "./assets/white_flag.png",
  "./assets/life_ars3.png",
  "./assets/life_ars6.png",
  "./assets/life_back.png",
  "./assets/life_cat.png",
  "./assets/life_coaster.png",
  "./assets/life_cowboy.png",
  "./assets/life_g10.png",
  "./assets/life_g100.png",
  "./assets/life_g25.png",
  "./assets/life_g50.png",
  "./assets/life_iron.png",
  "./assets/life_katana.png",
  "./assets/life_luck.png",
  "./assets/life_mg10.png",
  "./assets/life_mg3.png",
  "./assets/life_mono.png",
  "./assets/life_own_m4a1.png",
  "./assets/life_own_mr514.png",
  "./assets/life_own_p90.png",
  "./assets/life_own_ump45.png",
  "./assets/life_pal.png",
  "./assets/life_rise.png",
  "./assets/life_rival.png",
  "./assets/life_serial.png",
  "./assets/life_stable.png",
  "./assets/life_tour.png",
  "./assets/life_turn.png",
  "./assets/life_win.png"
];

const EXTERNAL = [
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js'
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(LOCAL);
    await Promise.all(EXTERNAL.map(u =>
      c.add(new Request(u, { mode: 'cors' })).catch(() => {})
    ));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('gornyy-kot-') && k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

/* ---------- проверка обновлений ---------- */
let checking = null;
const isText = p => /\.(html|js|css|json)$/.test(p) || p === './';

async function sameBody(a, b) {
  const tagA = a.headers.get('etag'), tagB = b.headers.get('etag');
  if (tagA && tagB) return tagA === tagB;
  const [x, y] = await Promise.all([a.text(), b.text()]);
  return x === y;
}

async function notifyClients() {
  const list = await self.clients.matchAll({ includeUncontrolled: true });
  list.forEach(c => c.postMessage({ type: 'app-updated', cache: CACHE }));
}

/* Один проход за время жизни воркера: текстовые файлы складываем в память
   и записываем все сразу, иначе страница, открытая в середине проверки,
   соберётся из файлов разных сборок. */
async function checkForUpdate() {
  /* Пока проверка идёт, повторные запросы присоединяются к ней. После
     завершения забываем результат: без сети проверка просто не удалась,
     и следующее открытие должно попробовать снова. */
  if (checking) return checking;
  checking = (async () => {
    const c = await caches.open(CACHE);
    const fresh = [];
    let changed = false;
    for (const path of LOCAL) {
      try {
        const res = await fetch(new Request(path, { cache: 'no-cache' }));
        if (!res || res.status !== 200) continue;
        const old = await c.match(path, { ignoreSearch: true });
        if (old && await sameBody(old.clone(), res.clone())) continue;
        if (isText(path)) { fresh.push([path, res]); if (old) changed = true; }
        else await c.put(path, res);
      } catch (err) { return; }
    }
    await Promise.all(fresh.map(([path, res]) => c.put(path, res).catch(() => {})));
    if (changed) await notifyClients();
  })().catch(() => {}).finally(() => { checking = null; });
  return checking;
}

self.addEventListener('message', e => {
  if (e.data?.type === 'check-update') e.waitUntil(checkForUpdate());
});

function isApp(req) {
  if (req.mode === 'navigate') return true;
  const u = new URL(req.url);
  return u.origin === self.location.origin &&
         (u.pathname.endsWith('/') || /\.(html|js|css)$/.test(u.pathname));
}

/* запросы к базе и авторизации трогать нельзя — они идут мимо кэша */
function isApi(url) {
  return /googleapis\.com|identitytoolkit|firebaseio|firebaseapp\.com|gstatic\.com\/firebasejs.*channel/.test(url);
}

// Cached HTML may come from an .html -> clean-URL redirect. A navigation
// request uses redirect:"manual" and Chrome rejects a redirected Response.
function navigationResponse(res){
  if(!res?.redirected)return res;
  const headers=new Headers(res.headers);headers.delete('content-encoding');headers.delete('content-length');headers.delete('location');
  return new Response(res.body,{status:res.status,statusText:res.statusText,headers});
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  if (isApi(e.request.url)) return;

  /* приложение: сначала кэш, обновление ищем в фоне */
  if (isApp(e.request)) {
    if (e.request.mode === 'navigate') e.waitUntil(checkForUpdate());
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      let hit = await c.match(e.request, { ignoreSearch: true });
      const url=new URL(e.request.url);
      if(!hit&&/\/(stats|index)$/.test(url.pathname)){url.pathname+='.html';hit=await c.match(url.href,{ignoreSearch:true});}
      if(hit) return e.request.mode==='navigate'?navigationResponse(hit):hit;
      try {
        const res = await fetch(e.request);
        if (res && res.status === 200) {
          const c = await caches.open(CACHE);
          /* кладём страницу под её собственным адресом, иначе stats.html
             затирает приложение и офлайн открывается не то */
          c.put(e.request, res.clone()).catch(() => {});
        }
        return res;
      } catch (err) {
        const own = await caches.match(e.request, { ignoreSearch: true });
        if (own) return e.request.mode==='navigate'?navigationResponse(own):own;
        const url = new URL(e.request.url);
        const fallback = /\/stats(?:\.html)?\/?$/.test(url.pathname) ? './stats.html' : './index.html';
        return navigationResponse(await c.match(fallback)) || Response.error();
      }
    })());
    return;
  }

  /* всё остальное: сначала кэш */
  e.respondWith((async () => {
    const hit = await caches.match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const res = await fetch(e.request);
      if (res && res.status === 200) {
        const c = await caches.open(CACHE);
        c.put(e.request, res.clone()).catch(() => {});
      }
      return res;
    } catch (err) {
      return Response.error();
    }
  })());
});
