const fs=require('fs'),path=require('path'),acorn=require('acorn'),walk=require('acorn-walk');
const ROOT=require('path').resolve(__dirname,'../..');
const skip=new Set(['cosmetic-assets.js','sw.js','account-config.js','invite-qr.js','i18n.js','locales.js','ui-style.js','motion.js']);
const files=fs.readdirSync(ROOT).filter(f=>/\.(js|html)$/.test(f)&&!skip.has(f));
const cat=new Map();const PAIRS=[];
const RU=/[А-Яа-яЁёІіЇїЄєҐґ]/;
function looksText(s){
 if(!/[A-Za-z]{2}/.test(s))return false; if(RU.test(s))return false;
 const letters=s.replace(/\{\d+\}/g,'');if(!/[A-Za-z]{2}/.test(letters))return false;
 if(/^(https?:|mailto:|\.\/|\/|#[\w-]|data:|blob:|javascript:)/.test(s))return false;
 if(/^[\w.-]+\.(js|css|html|png|webp|svg|json|ico|mp3|woff2)(\?.*)?$/.test(s))return false;
 if(/^[a-z][a-zA-Z0-9]*$/.test(s))return false;                 // identifiers / keys / camelCase
 if(/^[a-z0-9_:.\/-]+$/.test(s))return false;                   // keys like uno-red, a:b
 if(/^[a-z][a-z0-9-]*(\s+[a-z][a-z0-9-]*)*$/.test(s)&&/-/.test(s))return false; // class lists
 if(/^(\.|#)?[a-z][\w-]*([\s>.#:\[\]=,"'()*+~-][\w-]*)*$/i.test(s)&&/[.#\[\]>:]/.test(s)&&!/\s[a-z]+\s[a-z]+/.test(s))return false; // selectors
 if(/^[A-Z_][A-Z0-9_]+$/.test(s)&&s.includes('_'))return false; // CONSTS
 if(/(^|;)\s*[a-z-]+\s*:\s*[^;]+;/.test(s))return false; // css
 if(/^\s*(var|let|const|function|return|if)\b/.test(s))return false;
 if(/^[\d\s.,%:+\-x×]+[a-z]{1,3}$/.test(s))return false; // 12px
 if(/^(GET|POST|PUT|DELETE|PATCH|application\/json|text\/\w+|utf-8|Bearer)/.test(s))return false;
 if(/^(click|keydown|keyup|change|input|submit|load|resize|scroll|touchstart|touchend|pointerdown|pointerup|visibilitychange|storage|message|focus|blur)$/.test(s))return false;
 return true}
function add(s,file,kind){if(/[="<>]|^\W*\{0\}\W*$|\{\d\}(px|%|ms|s|deg|em|rem|vh|vw)\b|^[\w-]*\{\d\}[\w-]*$|^[a-z][\w-]*:\{/.test(s))return;s=s.replace(/\s+/g,' ').trim();s=s.replace(/^[\s·•|,:;—–-]+/,m=>m.includes('{')?m:'').trim();if(!s)return;if(!looksText(s))return;if(kind==='tpl'&&!/[A-Za-z]{2}/.test(s.replace(/\{\d+\}/g,'')))return;
 let e=cat.get(s);if(!e)cat.set(s,e={k:s,f:new Set(),t:kind});e.f.add(file)}
function decode(h){return h.replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&middot;/g,'·').replace(/&rarr;/g,'→').replace(/&larr;/g,'←').replace(/&hellip;/g,'…').replace(/&times;/g,'×').replace(/&mdash;/g,'—').replace(/&ndash;/g,'–')}
function fromHtmlish(s,file,kind){ // s may contain tags and {n} placeholders
 for(const m of s.matchAll(/\s(?:placeholder|title|aria-label|alt|data-en|data-label|data-title|label)=(["'])(.*?)\1/g))add(decode(m[2]),file,kind);
 const noTags=s.replace(/<(script|style)[\s\S]*?<\/\1>/gi,'');for(const part of noTags.split(/<[^>]*>/))add(decode(part),file,kind)}
function renum(str){let i=0;return str.replace(/\{\d+\}/g,()=>'{'+(i++)+'}')}
function flatten(n,out){if(n.type==='BinaryExpression'&&n.operator==='+'){flatten(n.left,out);flatten(n.right,out)}else out.push(n);return out}
function handleJs(code,file){let ast;try{ast=acorn.parse(code,{ecmaVersion:'latest',sourceType:'script',allowReturnOutsideFunction:true})}catch(e){try{ast=acorn.parse(code,{ecmaVersion:'latest',sourceType:'module'})}catch(e2){console.error('PARSE FAIL',file,e.message);return}}
 const inConcat=new Set();walk.full(ast,n=>{if(n.type==='CallExpression'&&n.arguments.length===2&&n.callee.type==='Identifier'&&/^(T|tr|t2|L)$/.test(n.callee.name)||n.type==='CallExpression'&&n.callee.type==='MemberExpression'&&n.callee.property.name==='T'&&n.arguments.length===2){const [a,b]=n.arguments;const lit=x=>x.type==='Literal'&&typeof x.value==='string'?x.value:x.type==='TemplateLiteral'&&!x.expressions.length?x.quasis[0].value.cooked:x.type==='TemplateLiteral'?x.quasis.map((q,i)=>q.value.cooked+(i<x.expressions.length?'{'+i+'}':'')).join(''):null;const A=lit(a),B=lit(b);if(A&&B)PAIRS.push([A,B,file])}});
 walk.full(ast,n=>{
  if(n.type==='BinaryExpression'&&n.operator==='+'&&!inConcat.has(n)){const parts=flatten(n,[]);walk.full(n,c=>{if(c!==n&&c.type==='BinaryExpression')inConcat.add(c)});
   if(parts.some(p=>p.type==='Literal'&&typeof p.value==='string'&&/[A-Za-z]{2}/.test(p.value))){let s='',k=0;for(const p of parts){if(p.type==='Literal'&&typeof p.value==='string')s+=p.value.replace(/\{/g,'(').replace(/\}/g,')');else if(p.type==='TemplateLiteral'&&p.expressions.length===0)s+=p.quasis[0].value.cooked;else s+='{'+(k++)+'}'}if(k>0)fromHtmlish(s,file,'tpl')}}
  if(n.type==='Literal'&&typeof n.value==='string'){const v=n.value;if(/<[a-z!\/]/i.test(v))fromHtmlish(v,file,'str');else add(v,file,'str')}
  if(n.type==='TemplateLiteral'){let s='',k=0;n.quasis.forEach((q,i)=>{s+=(q.value.cooked??q.value.raw).replace(/\{/g,'(').replace(/\}/g,')');if(i<n.expressions.length)s+='{'+(k++)+'}'});fromHtmlish(s,file,k?'tpl':'str')}
 })}
for(const f of files){const src=fs.readFileSync(path.join(ROOT,f),'utf8');
 if(f.endsWith('.html')){for(const m of src.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/gi))handleJs(m[1],f);
  const html=src.replace(/<script[\s\S]*?<\/script>/gi,'').replace(/<style[\s\S]*?<\/style>/gi,'');fromHtmlish(html,f,'str');
  for(const m of src.matchAll(/<title>([^<]*)<\/title>/g))add(decode(m[1]),f,'str');
  for(const m of src.matchAll(/data-ru=/g));}
 else handleJs(src,f)}

for(const dir of ['backend/src','backend/arena']){const D=path.join(ROOT,dir);for(const f of fs.readdirSync(D).filter(f=>f.endsWith('.js'))){const code=fs.readFileSync(path.join(D,f),'utf8');let ast;try{ast=acorn.parse(code,{ecmaVersion:'latest',sourceType:'script',allowReturnOutsideFunction:true,allowHashBang:true})}catch(e){try{ast=acorn.parse(code,{ecmaVersion:'latest',sourceType:'module',allowHashBang:true})}catch(e2){console.error('PARSE',f,e2.message);continue}}
 const val=x=>x&&(x.type==='Literal'&&typeof x.value==='string'?x.value:x.type==='TemplateLiteral'?x.quasis.map((q,i)=>q.value.cooked+(i<x.expressions.length?'{'+i+'}':'')).join(''):x.type==='BinaryExpression'?(()=>{let k=0;return flatten(x,[]).map(p=>p.type==='Literal'&&typeof p.value==='string'?p.value:'{'+(k++)+'}').join('')})():null);
 walk.full(ast,n=>{let v=null;if(n.type==='NewExpression'&&n.callee.name==='HttpError')v=val(n.arguments[2]);else if(n.type==='CallExpression'&&n.callee.type==='Identifier'&&/^(fail|bad|reject|deny|httpError|error)$/.test(n.callee.name))v=val(n.arguments[n.arguments.length>2?2:0]);else if(n.type==='Property'&&n.key&&/^(error|message)$/.test(n.key.name||n.key.value))v=val(n.value);
  if(v&&/^[A-Z][a-z]/.test(v)&&/ /.test(v)){add(v,'backend:'+f,v.includes('{0}')?'tpl':'str')}})}}
// renumber placeholders inside segments
const final=new Map();for(const e of cat.values()){const k=e.t==='tpl'?renum(e.k):e.k;if(e.t==='tpl'&&/^(\{\d+\}[\s\W]*)+$/.test(k))continue;const o=final.get(k);if(o){for(const x of e.f)o.f.add(x)}else final.set(k,{...e,k})}
const arr=[...final.values()].map(e=>({k:e.k,t:e.t,f:[...e.f].join(',')})).sort((a,b)=>a.f.localeCompare(b.f)||a.k.localeCompare(b.k));
fs.writeFileSync(__dirname+'/pairs.json',JSON.stringify(PAIRS));fs.writeFileSync(__dirname+'/cat.json',JSON.stringify(arr,null,1));
console.log('entries',arr.length,'chars',arr.reduce((a,b)=>a+b.k.length,0),'tpl',arr.filter(x=>x.t==='tpl').length);
