const cat=require('./cat.json'),ru=require('./ru_known.json');const fs=require('fs');
let chunks=[],cur=[],len=0;cat.forEach((e,i)=>{cur.push(i);len+=e.k.length+8;if(len>8500){chunks.push(cur);cur=[];len=0}});if(cur.length)chunks.push(cur);
fs.writeFileSync('chunks.json',JSON.stringify(chunks));
const n=+process.argv[2];if(isNaN(n)){console.log('chunks',chunks.length);process.exit()}
let lastF='';for(const i of chunks[n]){const e=cat[i];const f=e.f.split(',')[0];if(f!==lastF){console.log('## '+e.f.slice(0,60));lastF=f}console.log(i+(ru[e.k]!==undefined?'r':'')+'\t'+e.k)}
