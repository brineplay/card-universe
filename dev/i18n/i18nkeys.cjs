const fs=require('fs');const src=fs.readFileSync(__dirname+'/../../i18n.js','utf8');const out={};
function grab(i){let d=0,q=null,j=i;for(;j<src.length;j++){const c=src[j];if(q){if(c==='\\'){j++;continue}if(c===q)q=null;continue}if(c==='"'||c==="'"||c==='`'){q=c;continue}if(c==='{')d++;else if(c==='}'){d--;if(!d)return src.slice(i,j+1)}}}
const re=/(?:Object\.assign\(dict,|(?:const|let|var)\s+dict\s*=)\s*\{/g;let m;
while(m=re.exec(src)){const s=grab(m.index+m[0].length-1);try{Object.assign(out,eval('('+s+')'))}catch(e){console.error('fail at',m.index,e.message)}}
fs.writeFileSync(__dirname+'/i18n_all.json',JSON.stringify(out));
global.window={};const cat=require(__dirname+'/cat.json');const ck=new Set(cat.map(x=>x.k));
const miss=Object.keys(out).filter(k=>!ck.has(k));console.log('i18n keys',Object.keys(out).length,'not in catalog',miss.length);
for(const l of ['de','fr','cs']){delete require.cache[require.resolve(__dirname+'/../../lang/'+l+'.js')];require(__dirname+'/../../lang/'+l+'.js');const s=window.CU_LANG_PACK.s;console.log(l,'missing',Object.keys(out).filter(k=>!(k in s)&&/[a-z]{2}/i.test(k)).length)}
console.log(miss.slice(0,40).join('\n'));
