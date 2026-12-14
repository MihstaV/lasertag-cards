/* Запуск браузера для тестов.
   Playwright и сам Chrome лежат в разных местах на разных машинах, поэтому
   ищем их по списку, а не прописываем один путь: иначе тесты запускаются
   только на той машине, где их писали.
   Переопределить можно переменными PLAYWRIGHT_PATH и CHROME_PATH. */
const fs=require('fs'),os=require('os'),path=require('path');

function loadPlaywright(){
  const tried=[];
  const candidates=[process.env.PLAYWRIGHT_PATH,'playwright','@playwright/test',
    path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')].filter(Boolean);
  for(const c of candidates){try{return require(c);}catch(e){tried.push(c);}}
  throw Error('Playwright не найден. Установите «npm i -D playwright» или укажите PLAYWRIGHT_PATH.\nИскали: '+tried.join(', '));
}

/* Пустой executablePath значит «браузер, который скачал сам Playwright». */
function chromePath(){
  if(process.env.CHROME_PATH)return process.env.CHROME_PATH;
  const guesses={
    win32:['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'],
    darwin:['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/Applications/Chromium.app/Contents/MacOS/Chromium'],
    linux:['/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser']
  }[process.platform]||[];
  const dir=process.env.PLAYWRIGHT_BROWSERS_PATH;
  if(dir&&fs.existsSync(dir))for(const sub of fs.readdirSync(dir)){
    for(const rel of ['chrome-linux/chrome','chrome-mac/Chromium.app/Contents/MacOS/Chromium','chrome-win/chrome.exe',''])
      guesses.push(path.join(dir,sub,rel));
  }
  return guesses.find(p=>{try{return fs.statSync(p).isFile();}catch(e){return false;}});
}

const playwright=loadPlaywright();
const launchOptions={headless:true};
const exe=chromePath();
if(exe)launchOptions.executablePath=exe;
module.exports={playwright,launchOptions};
