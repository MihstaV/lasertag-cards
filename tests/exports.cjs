const fs=require('fs'),path=require('path'),http=require('http'),assert=require('assert/strict');
const root=path.resolve(__dirname,'..'),tmp=path.join(root,'.test-tmp');fs.mkdirSync(tmp,{recursive:true});process.env.TEMP=tmp;process.env.TMP=tmp;
const {playwright,launchOptions}=require('./launch.cjs');
async function library(name,url){const file=path.join(tmp,name+'.js');if(!fs.existsSync(file)){const r=await fetch(url);assert.equal(r.status,200);fs.writeFileSync(file,await r.text());}return fs.readFileSync(file,'utf8');}
function samplePdf(){
  const headers=['ID','COLOR','TYPE','PLAYER','RATING','ACCURACY','SHOTS','KILLS','GAME OVER'],values=['7','RED','AK 12','Alex','120','25','100','12','3'];
  let content='BT /F1 10 Tf 1 0 0 1 20 760 Tm (STATISTICS FROM 08.10.2026) Tj ET\n';
  for(const [row,y] of [[headers,700],[values,670]])row.forEach((text,i)=>content+=`BT /F1 10 Tf 1 0 0 1 ${20+i*100} ${y} Tm (${text}) Tj ET\n`);
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 1000 800] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',`<< /Length ${content.length} >>\nstream\n${content}endstream`];
  let pdf='%PDF-1.4\n',offsets=[0];objects.forEach((o,i)=>{offsets.push(pdf.length);pdf+=`${i+1} 0 obj\n${o}\nendobj\n`;});const xref=pdf.length;pdf+=`xref\n0 6\n0000000000 65535 f \n`+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;return [...Buffer.from(pdf)];
}
const server=http.createServer((req,res)=>{const file=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(!file.startsWith(root+path.sep)&&file!==root){res.writeHead(403);return res.end();}try{const actual=file===root?path.join(root,'index.html'):file;res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css','.png':'image/png'})[path.extname(actual)]||'application/octet-stream');res.end(fs.readFileSync(actual));}catch{res.writeHead(404);res.end();}});
(async()=>{
  const libs=await Promise.all([library('xlsx','https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'),library('zip','https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js'),library('pdf','https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js')]);await library('pdf-worker','https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js');
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/';
  const browser=await playwright.chromium.launch(launchOptions);
  try{
    const context=await browser.newContext({serviceWorkers:'block'});await context.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.fulfill({contentType:r.request().url().includes('fonts.googleapis.com')?'text/css':'text/javascript',body:''}));
    const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(url);await page.waitForFunction(()=>document.querySelector('#verHome')?.textContent.includes(APP_VERSION));
    for(const content of libs)await page.addScriptTag({content});
    const parsed=await page.evaluate(async({bytes,worker})=>{pdfjsLib.GlobalWorkerOptions.workerSrc=worker;const pdf=await parsePdf(new Uint8Array(bytes));const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([['№ игры',null,null,null,'08.10.2026'],[1,null,'7-3'],[],[null,120,7,'Красный','Alex',25,100,12,3,1200,300,4]]),'Игры');const raw=XLSX.write(wb,{type:'array',bookType:'xlsx'});const games=parseWorkbook(XLSX.read(raw,{type:'array'}));return {pdf,games};},{bytes:samplePdf(),worker:url+'.test-tmp/pdf-worker.js'});assert.equal(parsed.pdf.date,'08.10.2026');assert.equal(parsed.pdf.players[0].name,'Alex');assert.equal(parsed.pdf.players[0].weapon,'AK 12');assert.equal(parsed.pdf.players[0].kills,12);assert.equal(parsed.pdf.players[0].deaths,3);assert.equal(parsed.games[0].players[0].name,'Alex');assert.equal(parsed.games[0].players[0].rating,120);assert.equal(parsed.games[0].date,'08.10.2026');console.log('PASS real PDF text extraction and real XLSX game import preserve player, weapon, date and statistics');
    const result=await page.evaluate(async()=>{
      cards=[blankCard({name:'Same',id:'1',place:1,team:'red',date:'08.10.2026',stats:{rating:'321',acc:'25',shots:'120',kills:'12',deaths:'3',dmg:'1200',taken:'300',kd:'4'}}),blankCard({name:'Same',id:'2',place:1,team:'green',date:'08.10.2026',stats:{rating:'50',kills:'5',deaths:'0',kd:'5'}})];
      period='live';cur=0;game.date='08.10.2026';game.teams=['red','green'];game.scores={red:'7',green:'3'};sheet.items=[{crit:'Manual',val:'custom',player:'Same',name:'Custom Award',icon:'medal'}];
      pdfData={players:[{name:'Same',rating:1,kills:1,deaths:1}],awards:[]};
      let workbook;XLSX.writeFile=wb=>{workbook=wb;};await $('btnExport').onclick();const binary=XLSX.write(workbook,{type:'array',bookType:'xlsx'}),loaded=XLSX.read(binary,{type:'array'});
      const table=XLSX.utils.sheet_to_json(loaded.Sheets['Для таблицы'],{header:1}),medals=XLSX.utils.sheet_to_json(loaded.Sheets['Медали'],{header:1});
      const downloads=[];download=(blob,name)=>downloads.push({blob,name});view='card';await $('btnPng').onclick();view='summary';await $('btnPng').onclick();view='sheet';await $('btnPng').onclick();await $('btnAll').onclick();
      const pngs=await Promise.all(downloads.filter(x=>x.name.endsWith('.png')).map(async x=>{const data=new Uint8Array(await x.blob.arrayBuffer()),v=new DataView(data.buffer);return {size:data.length,magic:Array.from(data.slice(0,8)),width:v.getUint32(16),height:v.getUint32(20)};}));
      const zip=await JSZip.loadAsync(await downloads.find(x=>x.name.endsWith('.zip')).blob.arrayBuffer()),entries=[];for(const entry of Object.values(zip.files)){const bytes=await entry.async('uint8array');entries.push({name:entry.name,size:bytes.length,magic:Array.from(bytes.slice(0,8))});}
      return {table,medals,pngs,entries,workbookMagic:Array.from(new Uint8Array(binary).slice(0,2))};
    });
    assert.deepEqual(result.workbookMagic,[80,75]);assert.equal(result.table[1][1],321);assert.equal(result.table[1][7],12);assert.equal(result.table[1][11],4);assert.equal(result.medals[1][1],'custom');assert.equal(result.medals[1][3],'Custom Award');console.log('PASS real XLSX keeps edited statistics and manual awards after PDF import');
    const signature=[137,80,78,71,13,10,26,10];assert.equal(result.pngs.length,3);for(const p of result.pngs){assert.deepEqual(p.magic,signature);assert.equal(p.width,1080);assert.equal(p.height,1920);assert.ok(p.size>1000);}console.log('PASS player, game and awards downloads are valid 1080x1920 PNG files');
    assert.equal(result.entries.length,4);assert.equal(new Set(result.entries.map(x=>x.name)).size,4);for(const e of result.entries)assert.deepEqual(e.magic,signature);console.log('PASS real ZIP keeps both same-name, same-place player cards plus results and awards');assert.deepEqual(errors,[]);console.log('PASS no export browser errors');
  }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
