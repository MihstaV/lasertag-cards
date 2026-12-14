(function(root){
  'use strict';
  const pending=new Map(),base='https://www.gstatic.com/firebasejs/10.12.2/';
  const libs={xlsx:['XLSX','https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'],pdf:['pdfjsLib','https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js'],zip:['JSZip','https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js']};
  function script(src){
    if(pending.has(src))return pending.get(src);
    const promise=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=src;s.async=false;
      const timer=setTimeout(()=>{pending.delete(src);s.remove();reject(Error('Не удалось загрузить библиотеку. Проверьте соединение.'));},10000);
      s.onload=()=>{clearTimeout(timer);resolve();};s.onerror=()=>{clearTimeout(timer);pending.delete(src);s.remove();reject(Error('Не удалось загрузить библиотеку'));};document.head.append(s);
    });pending.set(src,promise);return promise;
  }
  async function firebase(auth=false){if(root.firebase?.firestore&&(!auth||root.firebase?.auth))return;await Promise.all(['app',...(auth?['auth']:[]),'firestore'].map(x=>script(base+'firebase-'+x+'-compat.js')));}
  async function library(name){const [symbol,src]=libs[name];if(root[symbol])return;await script(src);if(!root[symbol])throw Error('Библиотека не загрузилась');}
  /* Офлайн-режим и уведомление о новой сборке.
     Воркер отдаёт страницу из кэша, а новую версию находит в фоне; onUpdate
     вызывается один раз, когда новая сборка уже лежит в кэше, — страница
     решает сама, как об этом сказать. Перезагружать без спроса нельзя:
     можно потерять несохранённую игру. */
  function updateBar(){
    const bar=document.createElement('div');
    bar.style.cssText='position:fixed;left:50%;transform:translateX(-50%);bottom:76px;z-index:120;display:flex;gap:10px;align-items:center;'
      +'background:#000;border:1px solid #3dff57;border-radius:12px;padding:9px 12px;color:#fff;font:600 13px/1.2 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.5)';
    const text=document.createElement('span');text.textContent='Новая версия приложения';
    const go=document.createElement('button');go.textContent='Обновить';
    go.style.cssText='background:#3dff57;color:#06100a;border:0;border-radius:8px;padding:7px 12px;font:700 13px/1 system-ui,sans-serif;cursor:pointer';
    go.onclick=()=>{bar.remove();location.reload();};
    const later=document.createElement('button');later.textContent='Позже';
    later.style.cssText='background:transparent;color:#9aa4ad;border:0;font:600 13px/1 system-ui,sans-serif;cursor:pointer';
    later.onclick=()=>bar.remove();
    bar.append(text,go,later);document.body.append(bar);
  }
  function serviceWorker(onUpdate){
    const sw=navigator.serviceWorker;
    if(!sw||!location.protocol.startsWith('http'))return;
    let told=false;
    sw.addEventListener('message',e=>{
      if(e.data?.type!=='app-updated'||told)return;
      told=true;(typeof onUpdate==='function'?onUpdate:updateBar)();
    });
    sw.register('sw.js').then(reg=>{
      /* первая установка сама скачала всё свежее — проверять нечего */
      if(reg.active&&!reg.installing)sw.ready.then(r=>r.active?.postMessage({type:'check-update'}));
    }).catch(()=>{});
  }
  root.GKRuntime={firebase,library,serviceWorker};
})(globalThis);
