const cat=require('./cat.json');const LS=['ru','uk','es','pt','fr','de','it','pl','cs'];const P={};
for(const l of LS){global.window={};require(__dirname+'/../../lang/'+l+'.js');P[l]=window.CU_LANG_PACK.s;delete require.cache[require.resolve(__dirname+'/../../lang/'+l+'.js')]}
cat.forEach((e,i)=>{if(LS.every(l=>!(e.k in P[l])) && /[a-z]{3,}/.test(e.k) && !/^[\[\(]|rgba|px|data-|^[a-z-]+$|:\/\/|\.(js|css|html)/.test(e.k))console.log(i+'\t'+e.k.slice(0,110))});
