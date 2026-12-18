// B17: host survives a signalling-server restart and can still accept new guests.
const { chromium, newPage, sleep, waitFor, BASE } = require('./lib');
const { execSync, spawn } = require('child_process');
(async()=>{const b=await chromium.launch({args:['--disable-features=WebRtcHideLocalIpsWithMdns','--allow-loopback-in-peer-connection']});
const h=await newPage(b,'h'),g=await newPage(b,'g');
await h.goto(BASE+'/party.html');await h.fill('#name','H');await h.click('#create');
const code=await waitFor(async()=>{const c=await h.$eval('#roomCode',e=>e.textContent.trim());return /^\d{8}$/.test(c)&&c});
process.kill(Number(process.env.PEERPID),'SIGTERM'); await sleep(2500);
const srv=spawn('node',['peer-server.cjs'],{cwd:__dirname,detached:true,stdio:['ignore',require('fs').openSync('peer.log','a'),require('fs').openSync('peer.log','a')]});srv.unref();
console.log('NEWPID',srv.pid);
await sleep(8000);
await g.goto(BASE+'/party.html?join='+code);await g.fill('#name','G');await g.click('#connect');
const joined=await waitFor(async()=>(await h.$eval('#roomNote',e=>e.textContent)).startsWith('2/6'),25000).catch(()=>false);
console.log(joined?'PASS':'FAIL','new guest can join after the signalling server restarts', h.errors.concat(g.errors));
await b.close()})();
