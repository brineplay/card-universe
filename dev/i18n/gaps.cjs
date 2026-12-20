const cat=require('./cat.json');const L=process.argv[2]||'de';
global.window={};require(__dirname+'/../../lang/'+L+'.js');const s=window.CU_LANG_PACK.s;
const miss=[];cat.forEach((e,i)=>{if(!(e.k in s))miss.push(i+'\t'+e.k.slice(0,90))});
console.log(L,miss.length);if(process.argv[3])console.log(miss.join('\n'));
