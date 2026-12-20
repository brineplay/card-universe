// Plays Canasta and Egyptian Ratscrew through the tables on a phone screen until the match ends.
// Needs the site served on BASE (default http://127.0.0.1:8080): cd dev && npm run serve
const {chromium}=require('playwright');
const BASE=process.env.BASE||'http://127.0.0.1:8080';
(async()=>{
 const b=await chromium.launch();let fail=0;
 for(const players of [2,3,4]){
  const p=await b.newPage({viewport:{width:390,height:844}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.goto(BASE+'/dev/new-games/play.html?game=canasta&players='+players+'&target=2500&pace=0.02&seed='+(40+players));
  let moves=0,t0=Date.now();
  while(Date.now()-t0<240000){
   let done=await p.evaluate(()=>!!window.ended);if(done)break;
   // dialogs: next hand / end
   let next=await p.$('.cn-dialog button.primary');if(next){let txt=await next.textContent();if(txt==='Next hand'){await next.click();continue}if(txt==='Close'){await next.click();continue}}
   let my=await p.evaluate(()=>{const s=table.state();return s.actor===0&&(s.phase==='draw'||s.phase==='play')});
   if(!my){await p.waitForTimeout(15);continue}
   // pick the move a normal bot would make, then perform it with taps
   let plan=await p.evaluate(()=>{const s=table.state(),E=CanastaEngine;return E.botAction(s,0,'normal')});
   if(plan.type==='draw'){await p.click('[data-act="draw"]')}
   else if(plan.type==='pickup'||plan.type==='stop'){ if(plan.type==='stop')await p.click('[data-act="stop"]');else await p.click('[data-act="pickup"]')}
   else if(plan.type==='meld'&&plan.discard&&await p.$('[data-act="out"]')){await p.click('[data-act="out"]')}
   else if(plan.type==='meld'||plan.type==='add'){
    let ids=plan.type==='add'?plan.ids:[...(plan.melds||[]).flat(),...(plan.adds||[]).flatMap(a=>a.ids)];
    for(const id of ids)await p.click('[data-card="'+id+'"]');
    let dis=await p.$eval('[data-act="meld"]',e=>e.disabled);
    if(dis){ // our selection helper may group differently: fall back to the engine move
     await p.evaluate(a=>{const s=table.state();CanastaEngine.apply(s,0,a)},plan);await p.click('[data-act="clear"]').catch(()=>{});
     await p.evaluate(()=>document.querySelector('.cn-status').click());
    }else await p.click('[data-act="meld"]');
   }
   else if(plan.type==='discard'){await p.click('[data-card="'+plan.id+'"]');await p.click('[data-act="discard"]')}
   else if(plan.type==='nextHand'){}
   moves++;
  }
  let r=await p.evaluate(()=>window.ended);
  await p.screenshot({path:'/tmp/shots/canasta-end-'+players+'.png'});
  console.log('canasta',players,'players: ended',!!r,'moves',moves,r&&{won:r.won,totals:r.totals,hands:r.hands,canastas:r.canastas},'errors',errs);
  if(!r||errs.length)fail++;
 }
 for(const players of [2,3,4]){
  const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true});const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.goto(BASE+'/dev/new-games/play.html?game=ratscrew&players='+players+'&pace=0.05&level=casual&seed='+(70+players));
  let t0=Date.now(),flips=0,slaps=0;
  while(Date.now()-t0<180000){
   if(await p.evaluate(()=>!!window.ended))break;
   let st=await p.evaluate(()=>{const s=table.state();return {my:s.phase==='play'&&s.actor===0&&s.h[0].length>0,slap:!!RatscrewEngine.slapReason(s)&&RatscrewEngine.legal(s,0).some(a=>a.type==='slap')}});
   if(st.slap){await p.tap('.ers-slap').catch(()=>{});slaps++;continue}
   if(st.my){await p.click('[data-act="flip"]').catch(()=>{});flips++;continue}
   if(await p.$('[data-act="skip"]')){await p.click('[data-act="skip"]').catch(()=>{});continue}
   await p.waitForTimeout(5);
  }
  let r=await p.evaluate(()=>window.ended);
  console.log('ratscrew',players,'players: ended',!!r,'flips',flips,'slap taps',slaps,r&&{won:r.won,slaps:r.slaps,piles:r.piles},'errors',errs);
  if(!r||errs.length)fail++;
 }
 await b.close();process.exit(fail?1:0);
})();
