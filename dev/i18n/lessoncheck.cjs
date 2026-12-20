const LANG=process.argv[2]||'de';process.chdir(require('path').resolve(__dirname,'../..'));
global.window=globalThis;global.document={readyState:'complete',addEventListener(){},querySelector(){return null},getElementById(){return null}};global.navigator={language:'en'};global.localStorage={getItem(){return null},setItem(){}};
require(__dirname+'/../../party-engine.js');require(__dirname+'/../../coach-lessons.js');require(__dirname+'/../../coach-beginner.js');global.CardLocales={get:()=>'xx'};window.CardLocales=global.CardLocales;
const L=window.CUCoachLessons,B=window.CUCoachBeginner;require(__dirname+'/../../lang/'+LANG+'.js');const s=window.CU_LANG_PACK.s;
const miss=new Set();let tot=0;const chk=x=>{if(!x)return;tot++;if(!(x in s))miss.add(x)};
for(const id in L.entries){const e=L.entries[id];chk(e.name);for(const t of (e.topics||[]))chk(B.simple(t))}
for(const id in (L.exercises||{}))for(const x of L.exercises[id]){for(const f of [x.title,x.ask,x.explain,...(x.options||[]).map(o=>typeof o==='string'?o:o&&o.label)])if(typeof f==='string')chk(B.simple(f))}
for(const g of Object.values(B.goals||{}))chk(g);
console.log(LANG,'checked',tot,'missing',miss.size);if(process.argv[3])console.log([...miss].join('\n'));
