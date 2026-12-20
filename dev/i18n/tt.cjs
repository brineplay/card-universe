const {chromium}=require('playwright');const fs=require('fs');(async()=>{const b=await chromium.launch();const p=await (await b.newContext({serviceWorkers:'block'})).newPage();
await p.route('**/account-config.js*',r=>r.fulfill({body:'window.CARD_UNIVERSE_API={}',contentType:'text/javascript'}));const lines=fs.readFileSync(0,'utf8').split('\n').filter(Boolean);
for(const l of (process.argv[2]||'de').split(',')){await p.goto('http://127.0.0.1:8080/index.html');await p.evaluate(l=>{localStorage.setItem('card-universe-app-language',l);localStorage.setItem('cu-app-tour-v1','1')},l);await p.goto('http://127.0.0.1:8080/index.html');await p.waitForTimeout(800);
console.log('==',l);for(const s of lines)console.log(JSON.stringify(s),'=>',JSON.stringify(await p.evaluate(s=>CardLocales.t(s),s)))}
await b.close()})();
