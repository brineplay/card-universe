// Usage: node dev/engine-check.js [repoRoot]
// Replays Coach Max guided routes, validates lesson answers and bot-plays every party mode.
const fs=require('fs'),vm=require('vm'),path=require('path');
const ROOT=process.argv[2]||path.join(__dirname,'..');
const ctx={console,Math,JSON,Date,crypto:require('crypto').webcrypto};ctx.window=ctx;ctx.globalThis=ctx;ctx.self=ctx;vm.createContext(ctx);
// 7.2 game modules: the registry's engine files (bots.js first) and the dev real-time toy load after party-engine.js.
const GAME_FILES=['games-meta.js',...require(path.join(ROOT,'games-meta.js')).files('engine'),'dev/toy-realtime.js'];
for(const f of ['poker-engine.js','party-engine.js',...GAME_FILES,'coach-paths.js','coach-lessons.js'])vm.runInContext(fs.readFileSync(path.join(ROOT,f),'utf8'),ctx,{filename:f});
const E=ctx.PartyEngine,P=ctx.CUCoachPaths,L=ctx.CUCoachLessons;
const eq=(a,b)=>!!a&&!!b&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>a[k]===b[k]);
let ok=0,bad=[];
for(const id of Object.keys(P)){const r=P[id];let s=E.trainingCreate(id,L.count(id),r.seed),gi=0,err=null,g=0;
 try{while(s.phase!=='end'&&g++<5000){if(s.actor===0){const v=E.view(s,0),n=r.steps[gi],a=n&&n.rev===v.rev?v.legal.find(x=>eq(x,n.action)):null;if(!a){err='stuck '+gi;break}if(!E.trainingApply(s,0,a)){err='apply';break}gi++}else{const a=E.trainingBot(s,s.actor)||E.legal(s,s.actor)[0];if(!E.trainingApply(s,s.actor,a)){err='bot';break}}}}catch(e){err='throw '+e.message}
 if(!err&&JSON.stringify(s.winners)===JSON.stringify(r.winners)&&gi===r.steps.length)ok++;else bad.push([id,err])}
console.log('guided routes ok',ok,'of',Object.keys(P).length,bad.length?JSON.stringify(bad):'');
let total=0,fails=[];for(const id in L.exercises)for(const x of L.exercises[id]){total++;if(x.solitaire)continue;try{const s=x.build();if(x.good>=0&&!L.checkLesson(id,x,x.good,s))fails.push(id)}catch(e){fails.push(id+' '+e.message)}}
console.log('exercises',total,'fails',fails.length);
// bot play every mode at every allowed count
let games=0,errs=[],limits=0;const cards=s=>JSON.stringify(s).length;
// Game modules may let any seat act (actor -1: a 'next hand' button, real-time play): a random seat with a move acts.
const seatOf=(s,n)=>{if(s.actor>=0)return s.actor;const q=[...Array(n).keys()].filter(p=>E.legal(s,p).length);return q[Math.floor(Math.random()*q.length)]};let modGames=0;
for(const [id] of E.catalog)for(let n=2;n<=6;n++){if(!E.compatible(id,n))continue;const mod=!!E.module(id);for(let t=0;t<(mod?24:6);t++){try{let s=E.create(id,n),g=0;if(mod&&ctx.CUBots)s.ai=ctx.CUBots.assign(Array(n).fill(true),ctx.CUBots.LEVELS[t%3],t);while(s.phase!=='end'&&g++<20000){const p=seatOf(s,n),a=p===undefined?null:E.botAction(s,p);if(!a||!E.apply(s,p,a)){errs.push(id+'/'+n+' stuck rev '+s.rev);break}}if(s.phase!=='end')errs.push(id+'/'+n+' did not finish');if(s.reason==='round limit')limits++;games++;if(mod)modGames++}catch(e){errs.push(id+'/'+n+' '+e.message)}}}
console.log('bot games',games,'(module games '+modGames+')','round-limit draws',limits,'errors',errs.length,errs.slice(0,5));if(errs.length)process.exitCode=1;
// Coach Max practice drills: every answer legal and best by exact search or seeded playouts (dev/coach-drills-verify.cjs).
{const V=require('./coach-drills-verify.cjs'),c=V.load(ROOT),r=V.verifyAll(c),bad=r.filter(x=>!x.ok),tags=Object.keys(c.CUMastery.TAGS).filter(t=>r.filter(x=>x.ok&&x.tag===t).length<2);console.log('practice drills',r.length,'verified',r.length-bad.length,'tags with <2 drills',tags.length,bad.length?JSON.stringify(bad.map(x=>[x.id,x.problems])):'');if(bad.length||tags.length)process.exitCode=1}
