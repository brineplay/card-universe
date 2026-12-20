const cat=require('./cat.json');const LS=['ru','uk','es','pt','fr','de','it','pl','cs'];const P={};
for(const l of LS){global.window={};delete require.cache[require.resolve(__dirname+'/../../lang/'+l+'.js')];require(__dirname+'/../../lang/'+l+'.js');P[l]=window.CU_LANG_PACK.s}
cat.forEach((e,i)=>{const have=LS.filter(l=>e.k in P[l]);if(have.length&&have.length<9){const miss=LS.filter(l=>!(e.k in P[l]));console.log(i+'\t['+miss.join(',')+']\t'+e.k.slice(0,80))}});
