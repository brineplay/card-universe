const LS=['ru','uk','es','pt','fr','de','it','pl','cs'];const P={};
for(const l of LS){global.window={};require(__dirname+'/../../lang/'+l+'.js');P[l]=window.CU_LANG_PACK.s;delete require.cache[require.resolve(__dirname+'/../../lang/'+l+'.js')]}
const base=Object.keys(P.de).find(k=>k.endsWith('Ends in {0}{1} · {2}.'));
const D={ru:'{0|one:# день|few:# дня|many:# дней|other:# дня}',uk:'{0|one:# день|few:# дні|many:# днів|other:# дня}',es:'{0|one:# día|other:# días}',pt:'{0|one:# dia|other:# dias}',fr:'{0|one:# jour|other:# jours}',de:'{0|one:# Tag|other:# Tagen}',it:'{0|one:# giorno|other:# giorni}',pl:'{0|one:# dzień|few:# dni|many:# dni|other:# dnia}',cs:'{0|one:# den|few:# dny|many:# dne|other:# dní}'};
const AND={ru:' и {2}',uk:' і {2}',es:' y {2}',pt:' e {2}',fr:' et {2}',de:' und {2}',it:' e {2}',pl:' i {2}',cs:' a {2}'};
const tro='🏆 {0} reward on its way: {1} coins{2}. Equip new tables in Club › Inventory.';
let out='';
for(const [en,mk] of [[base.replace('{0}{1} · {2}.','{0} days · {1}.'),l=>P[l][base].replace('{0}{1} · {2}.',D[l]+' · {1}.')],[base.replace('{0}{1} · {2}.','{0} day · {1}.'),l=>P[l][base].replace('{0}{1} · {2}.',D[l]+' · {1}.')],
 [tro.replace('{2}',''),l=>P[l][tro].replace('{2}','')],[tro.replace('{2}',' and {2}'),l=>P[l][tro].replace('{2}',AND[l])]]){out+='#'+en+'\n';for(const l of LS)out+=l+'\t'+mk(l)+'\n'}
require('fs').writeFileSync(__dirname+'/out/x03.txt',out);console.log(out.slice(0,900));
