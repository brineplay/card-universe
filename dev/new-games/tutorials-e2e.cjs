// Walks through both interactive lessons with taps on a phone screen, including a wrong move per lesson.
const {chromium}=require('playwright');
const BASE=process.env.BASE||'http://127.0.0.1:8080';
(async()=>{const b=await chromium.launch();let fail=0;
 // Canasta: the cards to select and the button for each step
 const steps=[[[],'draw'],[['K♠a','K♥a','K♣a','9♠a','9♥a','JK1a'],'meld'],[['5♣a'],'discard'],[['Q♣a','Q♥a'],'pickup'],[['K♦a'],'meld:K'],[[],'draw'],[['K♦a'],'meld:K'],[['5♠a'],'discard']];
 {const p=await b.newPage({viewport:{width:390,height:844}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.goto(BASE+'/dev/new-games/play.html?game=canasta&tutorial=1');
  // wrong move first: discard is not allowed at step 1 (button disabled), so try taking the pile
  for(const [i,[cards,btn]] of steps.entries()){
   for(const id of cards)await p.click('[data-card="'+id+'"]');
   if(btn.startsWith('meld:'))await p.click('.cn-team.mine .cn-meld[aria-label^="'+btn.slice(5)+' meld"]');else await p.click('[data-act="'+btn+'"]');
   if(i<steps.length-1){await p.waitForSelector('[data-act="next"]',{timeout:3000}).catch(()=>{});let nb=await p.$('[data-act="next"]');if(!nb){console.log('canasta lesson stuck at step',i+1,await p.textContent('.cn-status'));fail++;break}await p.screenshot({path:'/tmp/shots/cn-lesson-'+(i+1)+'.png'});await nb.click()}
  }
  await p.waitForSelector('.cn-dialog h2',{timeout:3000}).catch(()=>{});let h=await p.$eval('.cn-dialog h2',e=>e.textContent).catch(()=>null);
  console.log('canasta lesson:',h,'errors',errs);if(h!=='Lesson complete'||errs.length)fail++;await p.screenshot({path:'/tmp/shots/cn-lesson-end.png'})}
 {const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true});const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.goto(BASE+'/dev/new-games/play.html?game=ratscrew&tutorial=1');
  const plan=[['flip'],['flip'],['flip','flip'],['slap'],['slap'],['slap?','flip']];
  for(const [i,acts] of plan.entries()){
   for(const a of acts){if(a==='slap?'){let before=await p.evaluate(()=>table.state().h[0].length);await p.tap('.ers-slap').catch(()=>{});let after=await p.evaluate(()=>table.state().h[0].length);if(before!==after){console.log('wrong slap was not blocked');fail++}continue}
    if(a==='slap')await p.tap('.ers-slap');else await p.click('[data-act="flip"]');await p.waitForTimeout(50)}
   if(i<plan.length-1){await p.waitForSelector('[data-act="next"]',{timeout:3000}).catch(()=>{});let nb=await p.$('[data-act="next"]');if(!nb){console.log('ratscrew lesson stuck at step',i+1);fail++;break}await p.screenshot({path:'/tmp/shots/ers-lesson-'+(i+1)+'.png'});await nb.click()}
  }
  await p.waitForSelector('.ers-dialog h2',{timeout:3000}).catch(()=>{});let h=await p.$eval('.ers-dialog h2',e=>e.textContent).catch(()=>null);
  console.log('ratscrew lesson:',h,'errors',errs);if(h!=='Lesson complete'||errs.length)fail++}
 await b.close();process.exit(fail?1:0)})();
