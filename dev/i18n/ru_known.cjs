const fs=require('fs'),vm=require('vm');const R=__dirname+'/../../';
let src=fs.readFileSync(R+'i18n.js','utf8');
// capture dict by injecting
src=src.replace("window.CardLang=","window.__dict=dict;window.__phr=phrases;window.CardLang=");
const ctx={window:{},localStorage:{getItem:()=>null},document:{documentElement:{},title:'',querySelectorAll:()=>[],querySelector:()=>null,readyState:'loading',getElementById:()=>null,body:{},addEventListener(){}},CardLocales:{get:()=>'en',t:s=>s},MutationObserver:function(){this.observe=()=>{}},CustomEvent:function(){},addEventListener(){},dispatchEvent(){},setTimeout,requestAnimationFrame:f=>0,console};ctx.window=ctx;
try{vm.runInNewContext(src,ctx)}catch(e){console.log('err',e.message)}
const dict=ctx.__dict||{};console.log('dict',Object.keys(dict).length,'phr',(ctx.__phr||[]).length);
const known=new Map(Object.entries(dict));for(const [a,b] of require('./pairs.json'))if(!known.has(a.trim()))known.set(a.trim(),b);
fs.writeFileSync('ru_known.json',JSON.stringify(Object.fromEntries(known)));
const cat=require('./cat.json');let miss=cat.filter(e=>!known.has(e.k));console.log('ru known',known.size,'cat',cat.length,'ru missing',miss.length,'chars',miss.reduce((a,b)=>a+b.k.length,0));
