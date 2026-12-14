(function(root){
  'use strict';
  const BIG={db:null,pending:null,
    open(){if(this.db)return Promise.resolve(true);if(this.pending)return this.pending;this.pending=new Promise(resolve=>{try{const r=indexedDB.open('gornyy-kot',1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('kv'))r.result.createObjectStore('kv');};r.onsuccess=()=>{this.db=r.result;this.db.onversionchange=()=>{this.db.close();this.db=null;this.pending=null;};resolve(true);};r.onerror=r.onblocked=()=>{this.pending=null;resolve(false);};}catch(e){this.pending=null;resolve(false);}});return this.pending;},
    async get(k){if(!await this.open())return null;return new Promise(resolve=>{try{const t=this.db.transaction('kv','readonly').objectStore('kv').get(k);t.onsuccess=()=>resolve(t.result??null);t.onerror=()=>resolve(null);}catch(e){resolve(null);}});},
    async set(k,v){if(!await this.open())return false;return new Promise(resolve=>{try{const tx=this.db.transaction('kv','readwrite');tx.objectStore('kv').put(v,k);tx.oncomplete=()=>resolve(true);tx.onerror=tx.onabort=()=>resolve(false);}catch(e){resolve(false);}});},
    async del(k){if(!await this.open())return false;return new Promise(resolve=>{try{const tx=this.db.transaction('kv','readwrite');tx.objectStore('kv').delete(k);tx.oncomplete=()=>resolve(true);tx.onerror=tx.onabort=()=>resolve(false);}catch(e){resolve(false);}});},
    /* Набор записей под общей приставкой — так лежат фото, каждое отдельной записью.
       Одним значением альбом не сохранить: браузер не пишет больше ~127 МБ за раз. */
    async getPrefix(pre){if(!await this.open())return {};return new Promise(resolve=>{const out={};try{const r=this.db.transaction('kv','readonly').objectStore('kv').openCursor(IDBKeyRange.bound(pre,pre+'\uffff'));r.onsuccess=()=>{const c=r.result;if(!c)return resolve(out);out[String(c.key).slice(pre.length)]=c.value;c.continue();};r.onerror=()=>resolve(out);}catch(e){resolve(out);}});},
    /* puts: [[ключ, значение]], dels: [ключ] — пишем пачками по 20: одна большая
       транзакция на телефоне держит в памяти всё сразу */
    async putPrefix(pre,puts,dels){if(!await this.open())return false;let ok=true;const all=[...(puts||[]).map(([k,v])=>[k,v]),...(dels||[]).map(k=>[k,undefined])];
      for(let i=0;i<all.length;i+=20){ok=await new Promise(resolve=>{try{const tx=this.db.transaction('kv','readwrite'),st=tx.objectStore('kv');all.slice(i,i+20).forEach(([k,v])=>v===undefined?st.delete(pre+k):st.put(v,pre+k));tx.oncomplete=()=>resolve(true);tx.onerror=tx.onabort=()=>resolve(false);}catch(e){resolve(false);}})&&ok;}
      return ok;}
  };
  const store={get(k){try{return localStorage.getItem(k);}catch(e){return null;}},set(k,v){try{localStorage.setItem(k,v);return true;}catch(e){return false;}},del(k){try{localStorage.removeItem(k);}catch(e){}}};
  root.GKStorage={BIG,store};
})(globalThis);
