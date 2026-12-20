var scripts=[];const fs=require('fs'),path=require('path');const ROOT=require('path').resolve(__dirname,'../..');
const skip=new Set(['cosmetic-assets.js','sw.js','account-config.js','invite-qr.js','i18n.js','locales.js']);
const files=fs.readdirSync(ROOT).filter(f=>/\.(js|html)$/.test(f)&&!skip.has(f));
const out=new Map();
function add(s,f){s=s.replace(/\s+/g,' ').trim();if(!s||s.length<2)return;if(!/[A-Za-z]{2}/.test(s))return;if(/[А-Яа-яЁё]/.test(s))return;
 if(/^[\w.$-]+$/.test(s)&&!/^[A-Z][a-z]+$/.test(s)&&!/^[A-Z]{2,}$/.test(s))return; // identifiers
 if(/^(https?:|\.\/|#|\.|data:|[a-z-]+:[a-z])/.test(s))return; if(/[{};=<>]|=>|\(\)/.test(s)&&!/^[^<>{}]*$/.test(s))return;
 if(/^[a-z0-9_-]+( [a-z0-9_-]+)*$/.test(s)&&!/ /.test(s))return; // class lists single
 if(/^[a-z][a-z0-9-]*( [a-z][a-z0-9-]*)+$/.test(s)&&/-/.test(s))return; // class lists
 if(!out.has(s))out.set(s,new Set());out.get(s).add(f)}
for(const f of files){let src=fs.readFileSync(path.join(ROOT,f),'utf8');
 // html text nodes & attrs
 let html=src.replace(/<script[\s\S]*?<\/script>/g,m=>{scripts.push(m);return ''}).replace(/<style[\s\S]*?<\/style>/g,'');
 for(const m of html.matchAll(/>([^<>]+)</g))add(m[1],f);
 for(const m of src.matchAll(/(?:placeholder|title|aria-label|alt|data-en|content)="([^"]+)"/g))add(m[1],f);
 // string literals
 for(const m of src.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)){let s=m[1]??m[2]??m[3];if(m[3]!==undefined){for(const part of s.split(/\$\{[^}]*\}/)){for(const t of part.split(/<[^>]*>/))add(t,f)}}else{if(/<[a-z]/i.test(s)){for(const t of s.split(/<[^>]*>/))add(t,f)}else add(s,f)}}
}

const arr=[...out].map(([s,fs])=>({s,f:[...fs]}));fs.writeFileSync(__dirname+'/strings.json',JSON.stringify(arr,null,0));
console.log(arr.length,arr.reduce((a,b)=>a+b.s.length,0));
