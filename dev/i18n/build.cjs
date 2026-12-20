const fs=require('fs'),path=require('path');const T=__dirname;
const cat=require(T+'/cat.json'),ruKnown=require(T+'/ru_known.json'),old=require(T+'/oldtable.json');
const LANGS=['ru','uk','es','pt','fr','de','it','pl','cs'],OLD=["es","uk","cs","de","fr","pt","pl","it"];
const tr={};for(const l of LANGS)tr[l]={};let problems=[];
for(const f of fs.readdirSync(T+'/out').filter(f=>/^c\d+[a-z]?\.txt$/.test(f)).sort()){let lang=null;for(const line of fs.readFileSync(T+'/out/'+f,'utf8').split('\n')){if(!line.trim())continue;if(line.startsWith('@')){lang=line.slice(1).trim();continue}const m=/^(\d+)\t(.*)$/.exec(line);if(!m){problems.push(f+': bad line '+line.slice(0,60));continue}const e=cat[+m[1]];if(!e){problems.push(f+': no id '+m[1]);continue}
 const ph=s=>(s.match(/\{\d+/g)||[]).sort().join();if(ph(e.k)!==ph(m[2]))problems.push(`${f} ${lang} ${m[1]} placeholders: ${e.k} => ${m[2]}`);tr[lang][e.k]=m[2]}}
for(const f of fs.readdirSync(T+'/out').filter(f=>/^x\d+\.txt$/.test(f)).sort()){let key=null;for(const line of fs.readFileSync(T+'/out/'+f,'utf8').split('\n')){if(!line.trim())continue;if(line.startsWith('#')){key=line.slice(1).replace(/\\n/g,'\n');continue}const m=/^([a-z]{2})\t(.*)$/.exec(line);if(!m||!key){problems.push(f+': bad line '+line.slice(0,60));continue}if(!LANGS.includes(m[1])){problems.push(f+': bad lang '+m[1]);continue}
 const ph=s=>(s.match(/\{\d+/g)||[]).sort().join();if(ph(key)!==ph(m[2]))problems.push(`${f} ${m[1]} placeholders: ${key} => ${m[2]}`);tr[m[1]][key]=m[2]}}
const stats={};
for(const l of LANGS){const s={};
 if(l==='ru'){Object.assign(s,ruKnown)}else{const i=OLD.indexOf(l);for(const [k,v] of Object.entries(old))s[k]=v[i]}
 Object.assign(s,tr[l]);for(const k of Object.keys(s))if(s[k]===k||s[k]==null)delete s[k];
 stats[l]=Object.keys(s).length;
 fs.writeFileSync(`${__dirname}/../../lang/${l}.js`,'/* Card Universe — '+l+' translation. English text → '+l+'. Generated from dev/i18n; edit there. */\nwindow.CU_LANG_PACK='+JSON.stringify({lang:l,s})+';window.CU_LANG_LOADED&&CU_LANG_LOADED(window.CU_LANG_PACK);\n')}
console.log(stats);if(problems.length)console.log(problems.slice(0,40).join('\n'),'\n',problems.length,'problems');
