/* Card Universe portrait renderer (7.1.2 lifelike pass).
   One SVG per avatar, drawn like a studio portrait: a soft key light from the upper left, warm shadows,
   blurred background, eyes with lids and irises, strand-by-strand hair and brows, and fabric shading.
   The catalog is unchanged: every part index keeps its meaning, so every avatar players own or bought still
   draws, only better. Season accessories (index 40 and up) are drawn by pass-core.js in the same 200×200
   space and sit on the same head (hairline about y 60, ears about y 100). */
(()=>{'use strict';
let serial=0;
const skins=['#efd0b8','#dfa884','#bd805e','#a77c55','#855135','#573623','#f1c8a4','#d8a068','#9b5d3a','#40291e'];
const hairColors=['#282322','#553625','#bd8950','#aeb0b9','#9a482d','#694779','#714630','#96734b','#713326','#dfd1b6','#202c3c','#a4656e','#6b5c50','#c4865f','#9ab8cf'];
const eyes=['#65442e','#47799e','#577b53','#8a8e94','#b27c31','#857442','#36251f','#8fbfce','#596b3d','#766392'];
const backgrounds=['#3d6451','#658da6','#a66e81','#73838c','#51447c','#bb8751','#377e89','#cb8262','#858c94','#283348','#3c9290','#998ab5','#8d9698','#bf9e7d'];
const outfits=['#435f70','#555c60','#873f50','#645345','#223f5b','#3b3459','#d9d5ca','#416688','#303a4c','#465b47','#755349','#6b6158','#35312f'];
const outfitColors=[null,'#30343b','#ded6c3','#2d456c','#843f52','#3e6952','#6d7a88','#c4a17b','#8475a2','#b37a88'];
const hex=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const mix=(h,k,t)=>'#'+hex(h).map((v,i)=>Math.round(v*(1-t)+hex(k)[i]*t).toString(16).padStart(2,'0')).join('');
const light=(c,t)=>mix(c,'#fff1dd',t),dark=(c,t)=>mix(c,'#191721',t),clamp=(v,n)=>Math.max(0,Math.min(n-1,Math.floor(Number(v)||0)));
const lum=c=>{const [r,g,b]=hex(c);return (.299*r+.587*g+.114*b)/255};
// Skin shadows go warm and a little red (light scattering under skin), never gray.
const shade=(c,t)=>mix(mix(c,'#4a1a12',t),'#0d0808',t*.3),glow=(c,t)=>mix(c,'#fff4ea',t);
const f=n=>Math.round(n*100)/100;
const hairShapes=[
 'M48 78C37 60 40 34 61 25C80 14 112 13 135 27C153 37 161 58 152 79C146 57 137 48 124 44C102 59 72 65 48 78Z',
 'M44 87C27 72 31 46 45 36C47 18 72 17 86 23C106 5 133 16 138 25C164 24 178 56 158 86C147 65 142 48 125 52C111 65 96 59 84 49C70 64 56 71 44 87Z',
 'M43 85C32 55 44 30 66 22C98 10 130 20 145 40C158 49 160 67 153 83C145 57 124 43 104 44C82 59 58 70 43 85Z',
 'M43 86C31 77 28 60 36 51C26 36 45 25 55 27C57 8 80 11 91 20C102 7 125 9 132 22C154 17 167 29 164 43C181 58 171 76 156 87C149 65 141 56 127 60C111 77 101 55 88 54C74 72 59 56 43 86Z',
 'M43 91C25 62 35 32 62 20C91 7 129 15 149 29C167 45 171 67 156 94C153 69 139 55 115 42C97 67 72 69 48 92Z',
 'M45 87C30 57 43 29 67 22C99 10 130 20 145 40C158 53 157 69 154 86C140 55 124 47 105 42C83 62 64 74 45 87Z',
 'M47 69C41 42 57 23 80 20C105 10 136 24 148 43L154 70C125 49 73 50 47 69Z',
 'M43 85L37 58L48 47L42 22L65 32L79 7L92 28L115 8L126 31L150 15L145 41L165 35L158 65L153 87C137 66 122 53 105 49C82 65 59 67 43 85Z',
 'M46 77L44 51C48 29 71 15 105 18C126 19 148 32 152 50L154 76C137 55 119 43 98 42C81 54 65 59 46 77Z',
 'M42 92C23 88 17 70 25 55C13 40 31 23 45 24C43 9 64 0 80 11C92 -2 118 1 126 12C150 2 165 17 165 31C183 34 184 56 176 66C185 82 169 95 156 91C148 61 128 52 101 51C76 49 54 63 42 92Z',
 'M44 78C36 42 57 18 98 17C136 17 161 38 156 78C138 55 121 44 100 42C79 44 59 56 44 78Z',
 'M41 105C25 76 29 35 56 21C82 7 128 10 150 31C171 51 168 83 160 108L147 91C144 65 122 53 100 43C88 58 70 76 44 97Z',
 'M42 92C27 58 42 28 66 19C85 11 98 18 100 25C110 17 132 12 148 31C165 49 165 78 155 91C145 74 118 62 100 34C84 58 58 70 42 92Z',
 'M44 84C36 62 43 33 67 21C100 9 134 23 149 44C159 62 158 73 154 86C145 59 128 42 104 42C89 57 66 71 44 84Z',
 'M42 84C29 61 48 37 63 27C89 9 125 12 145 31C158 44 166 67 154 85C143 58 119 44 97 43C83 59 61 67 42 84Z',
 null,
 // 7.7.2: textured fringe, French crop, quiff, man bun, pixie, long waves, locs, side-swept fringe
 'M45 82C38 54 50 28 78 19C104 11 138 18 152 42C160 58 157 72 154 84C151 74 148 68 143 65Q141 71 136 73Q134 67 129 62Q125 71 119 76Q117 68 111 64Q108 72 102 77Q99 69 94 63Q90 71 85 75Q83 67 77 63Q74 70 68 72Q66 66 61 62Q58 68 53 71C50 74 47 78 45 82Z',
 'M46 76C40 48 58 24 100 22C142 24 160 48 154 76C151 66 147 60 141 58L132 60L124 57L114 60L105 57L96 60L87 57L78 60L69 57L60 58C53 60 49 66 46 76Z',
 'M46 78C40 56 44 38 58 30C62 12 86 2 112 4C136 6 150 18 144 32C156 42 160 60 154 78C149 63 141 55 128 51C110 46 82 48 66 55C56 60 50 68 46 78Z',
 'M42 84C29 61 48 37 63 27C89 9 125 12 145 31C158 44 166 67 154 85C143 58 119 44 97 43C83 59 61 67 42 84Z',
 'M44 88C34 60 42 32 66 22C96 10 136 18 150 40C160 56 158 74 154 88C151 76 146 67 138 61C126 66 106 66 90 60C80 67 66 70 56 76C51 80 47 84 44 88Z',
 'M42 92C27 58 42 28 66 19C85 11 98 18 100 25C110 17 132 12 148 31C165 49 165 78 156 94C148 74 124 60 104 36C88 60 62 74 42 92Z',
 'M44 80C36 44 57 18 98 17C136 17 161 40 156 80C140 58 122 46 100 44C79 46 60 58 44 80Z',
 'M44 88C30 58 44 28 70 20C104 10 140 20 152 42C160 58 158 72 154 84C150 70 144 60 134 56C118 62 96 70 74 80C62 86 52 90 44 88Z'
];
const faceShapes=[
 [47,153,66,134,100,151],[43,157,63,137,100,151],[47,153,62,132,100,154],[45,155,65,136,100,150],
 [48,152,69,139,100,164],[44,156,73,132,100,154],[45,155,60,141,100,152],[49,151,73,133,100,153]
];
const TORSO='M0 200C4 174 26 161 66 152L82 145H118L134 152C174 161 196 174 200 200Z';
const EYE_L=76,EYE_R=124,EYE_Y=95;
// The head is drawn in the original 200×200 head space (so season accessories still fit) and then set a little
// smaller on the shoulders, which shows the neck and gives a natural head-to-shoulder proportion.
const HEAD='translate(10 3) scale(.9)',NECK='M81 104C81 126 79 141 71 152Q100 171 129 152C121 141 119 126 119 104Z';
function art(a={},compact=false){
 const id='av'+(++serial),p=(k,n)=>clamp(a[k],n);
 const fs=p('face',8),hstyle=p('hair',hairShapes.length),acc=p('accessory',Math.max(13,window.CUEconomy?.parts?.accessory?.length||13)),cl=p('clothes',13),bc=p('background',14),br=p('brows',6),no=p('nose',5),li=p('lips',5),fh=p('facialHair',8),de=p('details',6);
 const skinI=p('skin',10),s=skins[skinI],h=hairColors[p('hairColor',hairColors.length)],e=eyes[p('eyes',10)],b=backgrounds[bc],c=outfitColors[p('clothesColor',10)]||outfits[cl];
 // Same look, same picture: strands, freckles and curls come from a generator seeded by the avatar itself.
 let seed=1;for(const k of ['face','hair','hairColor','eyes','skin','clothes','background','brows','nose','lips','facialHair','details'])seed=(seed*31+p(k,64)+7)%2147483646;seed=seed||1;
 const rnd=()=>(seed=seed*16807%2147483647)/2147483647,rr=(lo,hi)=>lo+(hi-lo)*rnd();
 const [left,right,jaw,jawY,,chin]=faceShapes[fs],far=200-jaw;
 const faceD=`M${left} 64C${left} 38 72 27 100 27C128 27 ${right} 38 ${right} 64L${right-2} 104C${right-3} 117 ${far+8} 130 ${far} ${jawY}Q116 ${chin} 100 ${chin}Q84 ${chin} ${jaw} ${jawY}C${jaw-8} 130 ${left+3} 117 ${left+2} 104Z`;
 const darkSkin=lum(s)<.4;
 const skShadow=shade(s,darkSkin?.3:.42),skDeep=shade(s,darkSkin?.48:.62),skMid=shade(s,.2),skLight=glow(s,darkSkin?.45:.32),blushC=darkSkin?'#8a2f2c':'#c8505a';
 const hairDark=dark(h,.6),hairLight=light(h,lum(h)>.6?.35:.3),browC=lum(h)>.55?dark(mix(h,s,.25),.45):dark(h,.12);
 const lipBase=mix(s,darkSkin?'#7a3038':'#a84552',darkSkin?.38:.4),lipTop=shade(lipBase,.26),lipLow=glow(lipBase,.08);
 const url=k=>`url(#${id}${k})`;
 const grad=(k,stops,x1='0%',y1='0%',x2='100%',y2='100%')=>`<linearGradient id="${id}${k}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops.map(([o,col,al])=>`<stop offset="${o}" stop-color="${col}"${al===undefined?'':` stop-opacity="${al}"`}/>`).join('')}</linearGradient>`;
 const radial=(k,stops,cx='40%',cy='32%',r='75%')=>`<radialGradient id="${id}${k}" cx="${cx}" cy="${cy}" r="${r}">${stops.map(([o,col,al])=>`<stop offset="${o}" stop-color="${col}"${al===undefined?'':` stop-opacity="${al}"`}/>`).join('')}</radialGradient>`;
 const path=(d,fill,extra='')=>`<path d="${d}" fill="${fill}" ${extra}/>`;
 const stroke=(d,col,w=1,extra='')=>path(d,'none',`stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${extra}`);
 const ell=(cx,cy,rx,ry,fill,op=1,extra='')=>`<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(rx)}" ry="${f(ry)}" fill="${fill}" opacity="${op}" ${extra}/>`;
 const blur=(n,inner)=>`<g filter="${url('b'+n)}">${inner}</g>`;
 const clip=(k,inner)=>`<g clip-path="${url(k)}">${inner}</g>`;
 const mirror=inner=>`<g transform="translate(200 0) scale(-1 1)">${inner}</g>`;
 const defs=[];

 /* ---------- background: the old scenes, now out of focus behind the sitter ---------- */
 let backdrop='';
 if(bc===0||bc===3)backdrop=path('M0 144L29 99L49 122L83 67L113 121L155 62L200 137V200H0Z',light(b,.25),'opacity=".35"')+path('M0 158L43 116L75 153L120 100L166 137L200 105V200H0Z',dark(b,.3),'opacity=".6"');
 else if(bc===4||bc===9)backdrop=Array.from({length:28},(_,i)=>`<circle cx="${(i*71+9)%200}" cy="${(i*47+4)%180}" r="${i%5===0?2.6:1.2}" fill="#fff6d9" opacity="${.3+(i%4)*.15}"/>`).join('');
 else if(bc===6||bc===1)backdrop=path('M0 116Q70 90 130 115T200 118V200H0Z',light(b,.32),'opacity=".28"')+path('M0 141Q65 120 130 139T200 135V200H0Z',dark(b,.35),'opacity=".24"');
 else if(bc===7)backdrop=`<circle cx="161" cy="47" r="32" fill="#ffe0a6" opacity=".55"/>`+path('M0 139L58 108L100 139L163 88L200 111V200H0Z',dark(b,.45),'opacity=".45"');
 else if(bc===12)backdrop=Array.from({length:8},(_,i)=>stroke(`M${-60+i*34} 0Q${100+i*18} 55 ${10+i*35} 120T${100+i*17} 200`,light(b,.54),1.4+i%3,'opacity=".36"')).join('');
 else if(bc===5)backdrop=Array.from({length:6},(_,i)=>stroke(`M${i*45-60} 0L${i*45+100} 200`,'#ffe2a3',3,'opacity=".22"')).join('');
 else backdrop=`<circle cx="145" cy="55" r="43" fill="${light(b,.3)}" opacity=".18"/><circle cx="21" cy="142" r="31" fill="${light(b,.2)}" opacity=".2"/>`;
 const background=`<rect width="200" height="200" fill="${url('bg')}"/>${blur(3,backdrop)}${blur(12,ell(92,86,66,74,light(b,.45),.22))}`;

 /* ---------- hair (back layer for long styles) ---------- */
 const hairPath=hairShapes[hstyle];let backHair='';
 if([4,11,13].includes(hstyle)){
  const bd=hstyle===13?'M133 49C170 30 188 71 165 118Q145 139 168 176L138 173Q121 129 131 96Z':'M40 53C13 88 21 132 27 170Q53 187 72 162L128 162Q147 188 174 170C179 130 185 80 155 53Z';
  defs.push(`<clipPath id="${id}backHair"><path d="${bd}"/></clipPath>`);
  let strands='';for(let i=0;i<(compact?14:46);i++){const x=rr(18,182),side=x<100?-1:1;strands+=stroke(`M${f(x-side*rr(0,6))} ${f(rr(40,70))}Q${f(x+side*rr(2,10))} ${f(rr(100,130))} ${f(x+side*rr(-4,8))} ${f(rr(165,190))}`,i%3?hairDark:hairLight,f(rr(.4,1.1)),`opacity="${f(rr(.2,.45))}"`)}
  backHair=path(bd,url('hair'))+clip('backHair',strands+blur(4,stroke('M60 60Q100 120 140 60',hairDark,24,'opacity=".7"')));
 }
 if(hstyle===21){
  const bd='M38 52C16 80 26 104 18 128C12 148 22 166 32 178Q52 190 70 170L130 170Q148 190 168 178C178 166 188 148 182 128C174 104 184 80 162 52Z';
  defs.push(`<clipPath id="${id}backHair"><path d="${bd}"/></clipPath>`);
  let waves='';for(let i=0;i<(compact?12:70);i++){const side=i%2?1:-1,x0=100+side*rr(50,82),amp=rr(3,6),ph=rr(0,1)>.5?1:-1;let d=`M${f(x0)} 60`;for(let y=60;y<185;y+=18)d+=`Q${f(x0+side*amp*ph*((y/18)%2?1:-1)+side*(y-60)*.06)} ${y+9} ${f(x0+side*(y-60+18)*.06)} ${y+18}`;waves+=stroke(d,i%3?hairDark:glow(h,.35),f(rr(.5,1.8)),`opacity="${f(rr(.15,.35))}"`)}
  backHair=path(bd,url('hair'))+clip('backHair',blur(1.2,waves)+blur(4,stroke('M60 60Q100 120 140 60',hairDark,24,'opacity=".7"')));
 }
 if(hstyle===19)backHair+=`<ellipse cx="100" cy="15" rx="17" ry="13" fill="${url('hair')}"/>`+stroke('M86 13Q100 2 114 12M88 19Q100 9 113 18M92 7Q104 4 110 10',hairLight,1,'opacity=".5"')+blur(1.5,ell(104,20,10,5,hairDark,.5))+stroke('M85 24Q100 30 115 24',hairDark,2.2,'opacity=".8"');
 if(hstyle===22){let ropes='';for(let i=0;i<(compact?10:18);i++){const x=40+i*(120/17)+rr(-2,2),end=rr(150,178);ropes+=stroke(`M${f(x)} 40Q${f(x+(x<100?-8:8))} 110 ${f(x+(x<100?-4:4))} ${f(end)}`,hairDark,5.2)+stroke(`M${f(x)} 40Q${f(x+(x<100?-8:8))} 110 ${f(x+(x<100?-4:4))} ${f(end)}`,h,3.4,'stroke-dasharray="3.2 1.4" opacity=".85"')}backHair+=ropes}
 if(hstyle===5)backHair+=`<ellipse cx="141" cy="28" rx="25" ry="23" fill="${url('hair')}"/>`+stroke('M126 17Q154 13 159 33M130 9Q149 18 147 44M121 28Q141 20 158 41',hairLight,1.1,'opacity=".5"')+blur(2,ell(132,38,14,10,hairDark,.5));

 /* ---------- clothes ---------- */
 defs.push(`<clipPath id="${id}torso"><path d="${TORSO}"/></clipPath>`);
 let torso=path(TORSO,url('cloth'));
 // Light from the upper left: lit shoulder, shadowed far side, a few soft folds, and the head's shadow on the chest.
 torso+=clip('torso',blur(5,ell(38,172,42,22,light(c,.45),.35)+ell(174,188,46,30,dark(c,.55),.55)+stroke('M58 168Q70 184 64 200M142 166Q130 184 138 200M30 186Q44 190 52 200',dark(c,.5),3.2,'opacity=".45"'))+(compact?'':`<rect width="200" height="200" filter="${url('cloth-grain')}" opacity=".22"/>`)+blur(4,ell(100,153,30,9,dark(c,.7),.55)));
 let collar='';
 const neckline=path('M72 151Q100 177 128 151L135 155Q100 186 65 155Z',dark(c,.36))+stroke('M72 153Q100 175 128 153',light(c,.18),1.5)+blur(1,stroke('M70 156Q100 184 130 156',dark(c,.6),1.6,'opacity=".6"'));
 if(cl===0)collar+=neckline;
 if(cl===1)collar+=path('M45 160Q51 137 77 143L100 178L123 143Q149 137 155 160L138 178L100 190L62 178Z',dark(c,.22))+blur(2,stroke('M52 160Q60 147 78 147M148 160Q140 147 122 147',light(c,.3),2.5,'opacity=".5"')+stroke('M64 176L100 189L136 176',dark(c,.6),3,'opacity=".6"'))+stroke('M65 155L87 178L85 196M135 155L113 178L115 196',light(c,.55),1.3)+`<circle cx="85" cy="197" r="1.6" fill="#c9c3b6"/><circle cx="115" cy="197" r="1.6" fill="#c9c3b6"/>`;
 if(cl===2)collar+=neckline+Array.from({length:9},(_,i)=>stroke(`M${20+i*20} 177L${18+i*20} 200`,dark(c,.25),1.1,'opacity=".45"')+stroke(`M${22+i*20} 177L${20+i*20} 200`,light(c,.25),.6,'opacity=".35"')).join('');
 if([3,7,8,12].includes(cl)){
  const shirt=cl===8?'#e0dacd':light(c,.18);
  collar+=path('M68 151L47 170L77 200H123L153 170L132 151L100 179Z',dark(c,.28))+path('M82 149L100 181L118 149L125 161L113 189H87L75 161Z',shirt)+blur(1.5,path('M82 149L100 181L118 149L118 156L100 186L82 156Z',dark(shirt,.35),'opacity=".45"'))+stroke('M100 179V200M47 170L66 174M153 170L134 174',light(c,.40),1.2)+blur(2,stroke('M50 171L77 199M150 171L123 199',dark(c,.65),2.6,'opacity=".55"'));
  if(cl===7)collar+=stroke('M18 181L51 174M149 174L182 181',light(c,.55),1.2,'stroke-dasharray="2 2"')+`<circle cx="62" cy="188" r="1.8" fill="#c8a86a"/><circle cx="138" cy="188" r="1.8" fill="#c8a86a"/>`;
  if(cl===12)collar+=stroke('M85 171L112 198M110 191L118 192','#c4b5a0',1.4)+blur(2.5,ell(56,178,10,5,'#fff',.2)+ell(150,182,8,4,'#fff',.1));
 }
 if(cl===4)collar+=path('M68 151L53 167L82 200H118L147 167L132 151L100 174Z',dark(c,.24))+stroke('M54 167L81 197M146 167L119 197M100 175V200',url('gold'),2.2)+`<circle cx="100" cy="185" r="3" fill="${url('gold')}"/><circle cx="99" cy="184" r="1" fill="#fff6d8"/>`;
 if(cl===5)collar+=path('M67 153L48 174L72 200H128L152 174L133 153L100 176Z',dark(c,.25))+blur(1.5,stroke('M54 166L76 184L100 177L124 184L146 166','#68c4c8',3,'opacity=".7"'))+stroke('M54 166L76 184L100 177L124 184L146 166','#a9eef0',1.1);
 if([6,9,11].includes(cl))collar+=path('M73 148L100 166L127 148L143 161L118 180L100 171L82 180L57 161Z',dark(c,.18))+blur(1.5,path('M73 148L100 166L127 148L127 153L100 171L73 153Z',dark(c,.5),'opacity=".5"'))+stroke('M100 171V200',light(c,.4),1.1)+[178,188,198].map(y=>`<circle cx="100" cy="${y}" r="1.6" fill="${light(c,.65)}"/>`).join('');
 if(cl===10)collar+=path('M75 145H125V164Q100 176 75 164Z',dark(c,.18))+Array.from({length:9},(_,i)=>stroke(`M${78+i*5.5} 150V165`,light(c,.16),.8,'opacity=".7"')).join('')+blur(2,stroke('M76 166Q100 177 124 166',dark(c,.6),2.5,'opacity=".5"'));

 /* ---------- neck and ears ---------- */
 defs.push(`<clipPath id="${id}neck"><path d="${NECK}"/></clipPath>`);
 const neck=path(NECK,url('neck'))+clip('neck',path(NECK,url('neckTop'))+blur(2,stroke('M86 128Q92 146 97 158M114 128Q108 146 103 158',skShadow,1.8,'opacity=".3"')+ell(100,152,7,3,skShadow,.35)));
 const earX=left+3;
 const earShape=`M${earX+4} 86C${earX-5} 81 ${earX-11} 90 ${earX-10} 101C${earX-9} 110 ${earX-6} 118 ${earX+1} 119C${earX+4} 119 ${earX+6} 115 ${earX+6} 112Z`;
 const ear=(dim)=>path(earShape,url('skin'))+blur(1,stroke(`M${earX+2} 88C${earX-6} 87 ${earX-8} 98 ${earX-5} 107`,skDeep,1.5,'opacity=".55"')+ell(earX-1.5,100,2.6,5.5,skDeep,.45)+ell(earX-3,111,2.5,3,blushC,.22))+blur(.8,stroke(`M${earX-1} 91C${earX-5} 93 ${earX-6} 99 ${earX-4} 104`,skLight,.9,'opacity=".5"'))+(dim?path(earShape,skDeep,`opacity="${dim}"`):'');
 const ears=ear(0)+mirror(ear(.25));

 /* ---------- face: base skin, then soft painted light and shadow clipped to the face ---------- */
 defs.push(`<clipPath id="${id}face"><path d="${faceD}"/></clipPath>`);
 let modelling=
  ell(152,96,20,52,skShadow,.62)+ell(47,92,6,40,skShadow,.25)+
  ell(54,70,9,14,skShadow,.35)+ell(146,70,9,14,skShadow,.45)+
  ell(92,50,24,12,skLight,.45)+
  ell(EYE_L,92,15,8,skShadow,.3)+ell(EYE_R,92,15,8,skShadow,.38)+ell(89,93,5,8,skShadow,.35)+ell(111,93,5,8,skShadow,.45)+
  ell(70,109,13,6,skLight,darkSkin?.55:.38)+ell(132,109,11,5,skLight,darkSkin?.22:.14)+ell(100,132,6,3,skLight,darkSkin?.25:0)+
  stroke('M54 112Q60 126 72 134',skShadow,7,'opacity=".25"')+stroke('M146 112Q140 126 128 134',skShadow,8,'opacity=".4"')+
  ell(97,146,9,4,skLight,.14)+
  stroke(`M${left+2} 104C${left+3} 117 ${jaw-8} 130 ${jaw} ${jawY}Q84 ${chin} 100 ${chin}Q116 ${chin} ${far} ${jawY}C${far+8} 130 ${right-3} 117 ${right-2} 104`,skDeep,7,'opacity=".22"')+
  ell(70,116,13,8,blushC,de===3?.32:.12)+ell(130,116,13,8,blushC,de===3?.3:.1)+ell(100,111,6,6,blushC,.1)+ell(100,140,9,4,blushC,.06);
 if(hairPath)modelling+=`<path d="${hairPath}" transform="translate(1.5 5)" fill="${skDeep}" opacity=".55"/>`;
 if(acc===5||acc===9)modelling+=ell(100,66,62,10,skDeep,.5);
 const faceArt=path(faceD,url('skin'))+clip('face',blur(5,`<g opacity="${darkSkin?.8:1}">${modelling}</g>`)+(compact?'':`<rect width="200" height="200" filter="${url('grain')}" opacity="${darkSkin?.14:.1}"/>`));

 /* ---------- hair ---------- */
 let hairArt='';
 if(hairPath){
  defs.push(`<clipPath id="${id}hairClip"><path d="${hairPath}"/></clipPath>`);
  let inner='';
  if([3,9].includes(hstyle)){
   // Coils and curls: many small spirals, darker deep inside and lit on top.
   const n=compact?24:(hstyle===9?240:170);
   inner+=blur(3,Array.from({length:compact?8:26},()=>{const x=rr(25,175),y=rr(2,90);return ell(x,y,rr(6,12),rr(5,10),rnd()<.45&&y<50?hairLight:hairDark,f(rr(.25,.5)))}).join(''));
   if(!compact)inner+=`<rect width="200" height="200" fill="${light(h,.3)}" filter="${url('coil')}" opacity="${lum(h)>.5?.22:.28}"/>`;
   for(let i=0;i<n;i++){const x=rr(20,180),y=rr(0,95),r=hstyle===9?rr(1.8,4):rr(2.2,4.5),top=y<45&&x<125;
    inner+=stroke(`M${f(x-r)} ${f(y+r*.2)}A${f(r)} ${f(r*.9)} 0 1 1 ${f(x+r*.3)} ${f(y+r*.8)}`,top?light(h,.3):hairDark,f(rr(.45,.9)),`opacity="${f(top?rr(.3,.6):rr(.3,.6))}"`)}
  }else{
   // Broad clumps first (soft light and dark bands), then fine strands on top.
   const flow=(x,dx=0)=>`M${f(x)} ${f(rr(84,100))}Q${f(x-24+rr(0,30)+dx)} ${f(rr(38,52))} ${f(100+(x-100)*rr(.5,.7))} ${f(rr(6,22))}`;
   let clumps='';for(let i=0;i<(compact?6:16);i++)clumps+=stroke(flow(rr(22,178)),i%2?glow(h,.25):hairDark,f(rr(3,7)),`opacity="${f(rr(.18,.38))}"`);
   inner+=blur(1.6,clumps);
   const n=compact?16:110,short=hstyle===6||hstyle===8||hstyle===17;
   for(let i=0;i<n;i++)inner+=stroke(flow(20+i*(160/n)+rr(-2,2)),rnd()<.62?light(h,lum(h)>.6?.25:.32):hairDark,f(rr(.25,.75)),`opacity="${f(short?rr(.15,.35):rr(.2,.5))}"`);
  }
  // Sheen where the key light hits, occlusion where hair meets the face.
  inner+=blur(2.5,stroke('M50 52Q74 24 108 22',glow(h,.6),5,`opacity="${lum(h)>.5?.35:.42}"`)+stroke('M118 24Q140 30 150 48',glow(h,.5),3,'opacity=".18"'))+blur(4,`<path d="${faceD}" fill="none" stroke="${hairDark}" stroke-width="12" opacity=".6"/>`+ell(150,70,18,40,hairDark,.45));
  if(hstyle===16||hstyle===17||hstyle===20||hstyle===23){
   // Choppy pieces: short tapered locks from the crown to each point of the fringe, lit on top.
   const tips=hstyle===16?[[53,71],[61,64],[68,72],[77,65],[85,75],[94,66],[102,77],[111,66],[119,76],[129,64],[136,73],[143,66]]:hstyle===17?[[60,58],[69,57],[78,60],[87,57],[96,60],[105,57],[114,60],[124,57],[132,60],[141,58]]:hstyle===20?[[56,76],[66,70],[78,66],[90,60],[104,64],[118,64],[132,62],[144,66]]:[[48,88],[58,84],[68,81],[80,76],[94,70],[108,64],[122,60],[134,56]];
   let chunks='';for(const [x,y] of tips){const sx=100+(x-100)*.35+rr(-6,6),sy=hstyle===17?30:rr(18,30);chunks+=stroke(`M${f(sx)} ${f(sy)}Q${f((sx+x)/2+rr(-5,5))} ${f((sy+y)/2)} ${x} ${y}`,hairDark,f(rr(2.5,4)),'opacity=".45"')+stroke(`M${f(sx+1)} ${f(sy)}Q${f((sx+x)/2+rr(-4,4))} ${f((sy+y)/2-2)} ${x+1} ${y-3}`,glow(h,.35),f(rr(1,2)),'opacity=".4"')}
   inner+=blur(.7,chunks);
  }
  hairArt=blur(.45,path(hairPath,url('hair')))+clip('hairClip',inner);
  if(hstyle===22)for(const side of [-1,1])for(let i=0;i<3;i++){const x=100+side*(46+i*5);hairArt+=stroke(`M${x} 56Q${x+side*6} 105 ${x+side*4} ${150+i*6}`,hairDark,5.4)+stroke(`M${x} 56Q${x+side*6} 105 ${x+side*4} ${150+i*6}`,h,3.6,'stroke-dasharray="3.2 1.4" opacity=".85"')}
  if(!compact&&![6,8,17].includes(hstyle))hairArt+=Array.from({length:7},()=>{const x=rr(60,140),y=rr(14,26);return stroke(`M${f(x)} ${f(y+4)}q${f(rr(-6,6))} ${f(-rr(4,9))} ${f(rr(-8,8))} ${f(-rr(6,12))}`,hairLight,.35,'opacity=".45"')}).join('');
 }else{
  // Shaved head: a shadow of regrowth over the scalp.
  defs.push(`<clipPath id="${id}scalp"><path d="M30 0H170V64Q100 54 30 64Z"/></clipPath>`);
  hairArt=clip('face',clip('scalp',blur(2,ell(100,44,58,26,h,.45)))+(compact?'':clip('scalp',`<rect width="200" height="200" filter="${url('grain')}" opacity=".3"/>`)))+blur(3,ell(84,40,14,7,'#fff',.18));
 }
 if(hstyle===10){
  for(let i=0;i<5;i++){let x=53+i*12;hairArt+=stroke(`M${100+(x-100)*.5} 24Q${x} 44 ${x} 76`,hairDark,2.8)+stroke(`M${100+(x-100)*.5} 24Q${x} 44 ${x} 76`,hairLight,.8,'opacity=".7"')}
  for(let side of [-1,1])for(let i=0;i<3;i++){let x=100+side*(47+i*4);hairArt+=stroke(`M${x} 52Q${x+side*5} 105 ${x+side*3} 151`,hairDark,6)+Array.from({length:12},(_,j)=>stroke(`M${x-2.4} ${64+j*7.4}q2.5 1 4.8 3.6`,hairLight,.7,'opacity=".6"')).join('')}
 }

 /* ---------- eyebrows: a soft base and individual hairs ---------- */
 // [arch, thickness, angled]
 const browSpec=[[3.2,3.4,0],[.6,3,0],[6,3.2,0],[3,5.2,0],[3,1.8,0],[5,3.4,1]][br];
 function brow(cx,n){ // n = +1 when the nose is to the right of this eye
  const X=dx=>cx+dx*n,[arch,th,angled]=browSpec,pts=[];
  for(let i=0;i<=12;i++){const t=i/12,x=X(13-28*t);let y;
   if(angled)y=t<.62?85-arch*(t/.62)-1.5*t:85-arch-1.5*.62+(t-.62)/.38*(arch+.5);
   else y=85.5-(4*arch*t*(1-t))-1.2*t+ (t>.85?(t-.85)*6:0);
   pts.push([x,y,th*(t<.15?.75+t*1.6:1-.62*(t-.15)/.85)])}
  const outline='M'+pts.map(([x,y,w])=>f(x)+' '+f(y-w/2)).join('L')+'L'+pts.slice().reverse().map(([x,y,w])=>f(x)+' '+f(y+w/2)).join('L')+'Z';
  let hairs='';for(let i=0;i<(compact?10:40);i++){const t=rnd(),k=Math.min(11,Math.floor(t*12)),[x,y,w]=pts[k],[x2,y2]=pts[k+1],dx=x2-x,dy=y2-y,len=Math.hypot(dx,dy)||1,yy=y+rr(-w/2,w/2)*.9;
   const ang=t<.18?[n*-.35,-1]:[dx/len,dy/len-.25];
   hairs+=stroke(`M${f(x-ang[0]*1.6)} ${f(yy+.8)}l${f(ang[0]*4)} ${f(ang[1]*2.4)}`,i%4?browC:hairDark,f(rr(.3,.55)),`opacity="${f(rr(.45,.8))}"`)}
  return blur(.8,path(outline,browC,`opacity="${br===4?.62:.78}"`))+hairs;
 }

 /* ---------- eyes: lids, crease, wet sclera, fibrous iris, catchlight ---------- */
 const lashC=mix(dark(h,.7),'#120d0c',.6);
 function eye(cx,n){
  const w=11.4,hh=5,cy=EYE_Y,X=dx=>f(cx+dx*n),k=id+'e'+(n>0?'l':'r');
  const outer=`${X(-w)} ${cy+.4}`,inner=`${X(w)} ${cy+1.5}`;
  const top=`C${X(-w*.5)} ${f(cy-hh*1.25)} ${X(w*.45)} ${f(cy-hh*1.15)} ${inner}`;
  const shape=`M${outer}${top}C${X(w*.45)} ${f(cy+hh*.95)} ${X(-w*.5)} ${f(cy+hh*.95)} ${outer}Z`;
  defs.push(`<clipPath id="${k}"><path d="${shape}"/></clipPath>`);
  const ix=cx+n*.5,iy=cy+.4,ir=5.3;
  let fibres='';if(!compact)for(let i=0;i<22;i++){const ang=i/22*Math.PI*2+rr(-.1,.1),r1=2.3,r2=rr(4.2,5.1);fibres+=stroke(`M${f(ix+Math.cos(ang)*r1)} ${f(iy+Math.sin(ang)*r1)}L${f(ix+Math.cos(ang)*r2)} ${f(iy+Math.sin(ang)*r2)}`,i%2?light(e,.5):dark(e,.45),.4,`opacity="${i%2?.45:.35}"`)}
  const ball=path(shape,url('sclera'))+`<g clip-path="url(#${k})"><circle cx="${f(ix)}" cy="${f(iy)}" r="${ir}" fill="${url('iris')}"/>${fibres}<circle cx="${f(ix)}" cy="${f(iy)}" r="${ir-.35}" fill="none" stroke="${dark(e,.75)}" stroke-width=".9" opacity=".8"/><circle cx="${f(ix)}" cy="${f(iy)}" r="2.1" fill="#0d0b0e"/>${blur(1,ell(cx,cy-4.2,13,3.6,skDeep,.6))}<circle cx="${f(ix-1.9)}" cy="${f(iy-1.9)}" r="1.25" fill="#fff" opacity=".92"/><circle cx="${f(ix+1.7)}" cy="${f(iy+1.6)}" r=".5" fill="#fff" opacity=".45"/></g>`;
  const caruncle=ell(cx+n*(w-1.3),cy+1.4,1.7,1.25,'#d4938e',.85);
  const crease=blur(.7,stroke(`M${X(-w*.95)} ${cy-1.4}C${X(-w*.5)} ${f(cy-hh*2.05)} ${X(w*.45)} ${f(cy-hh*2)} ${X(w*.95)} ${cy-.6}`,skDeep,1,'opacity=".5"'))+blur(1,stroke(`M${X(-w*.6)} ${f(cy-hh*1.75)}C${X(-w*.1)} ${f(cy-hh*2.2)} ${X(w*.4)} ${f(cy-hh*2.05)} ${X(w*.7)} ${f(cy-hh*1.6)}`,skLight,1.2,'opacity=".35"'));
  const shadow=de===4?blur(2.2,ell(cx-n*1,cy-6.5,12,4.5,'#8f5a78',.45)):'';
  const lid=stroke(`M${outer}${top}`,lashC,de===5?2.4:1.6)+(de===5?stroke(`M${outer}l${f(-n*4.5)} -2.4`,lashC,1.6):'');
  let lashes='';if(!compact)for(let i=0;i<5;i++){const t=i/5*.5,x=cx-n*w*(1-t*1.4),y=cy-hh*.6*Math.sin((1-t)*Math.PI*.5+.4)-(i>2?.6:0);lashes+=stroke(`M${f(x)} ${f(y)}q${f(-n*1.2)} -.6 ${f(-n*1.8)} -1.9`,lashC,.45,'opacity=".55"')}
  const lower=stroke(`M${inner}C${X(w*.45)} ${f(cy+hh*.95)} ${X(-w*.5)} ${f(cy+hh*.95)} ${outer}`,shade(s,.5),.7,'opacity=".55"')+blur(.8,stroke(`M${X(w*.7)} ${f(cy+hh*1.25)}C${X(w*.2)} ${f(cy+hh*1.65)} ${X(-w*.4)} ${f(cy+hh*1.6)} ${X(-w*.85)} ${f(cy+hh*.8)}`,skShadow,1.1,'opacity=".35"'));
  return shadow+crease+ball+caruncle+lower+lid+lashes;
 }

 /* ---------- nose: no outline, only light and shadow ---------- */
 const nw=[6.2,4.8,7.4,9,6][no],ny=[116,115.5,116.5,117,114.5][no];
 const nose=blur(1.6,ell(105,104,3.2,11,skShadow,.42)+ell(100,ny-2.5,nw*.8,4.2,blushC,.12)+stroke(`M${100-nw-.5} ${ny-5.5}Q${100-nw-2.8} ${ny-.5} ${100-nw+1.2} ${ny+1.6}`,skDeep,1.6,'opacity=".45"')+stroke(`M${100+nw+.5} ${ny-5.5}Q${100+nw+2.8} ${ny-.5} ${100+nw-1.2} ${ny+1.6}`,skDeep,1.9,'opacity=".6"')+ell(100,ny+2.6,nw*.85,1.9,skDeep,.5))
  +blur(.6,ell(100-nw*.45,ny+.7,no===4?2.1:1.8,no===4?1.3:.95,shade(s,.8),.8,`transform="rotate(-12 ${f(100-nw*.45)} ${f(ny+.7)})"`)+ell(100+nw*.45,ny+.7,no===4?2.1:1.8,no===4?1.3:.95,shade(s,.8),.85,`transform="rotate(12 ${f(100+nw*.45)} ${f(ny+.7)})"`))
  +blur(1,stroke('M98.6 91Q97.8 100 98.2 108',skLight,1.7,'opacity=".42"')+ell(98.5,ny-3.8,2.6,1.8,glow(s,.45),.38));

 /* ---------- mouth ---------- */
 const mw=[15,16,15.5,14,18.5][li],my=[129,128.5,129.5,129,129][li],uh=[3.6,3.3,4.8,2.2,3.5][li],lh=[4.6,4.2,6.2,3,4.4][li],smile=li===1?2.2:.4;
 const cyM=my-smile,L=`${100-mw} ${f(cyM)}`,R=`${100+mw} ${f(cyM)}`;
 const lineF=`C${f(100-mw*.55)} ${f(my+1.2)} ${f(100-mw*.2)} ${f(my+.6)} 100 ${f(my+.9)}C${f(100+mw*.2)} ${f(my+.6)} ${f(100+mw*.55)} ${f(my+1.2)} ${R}`;
 const lineB=`C${f(100+mw*.55)} ${f(my+1.2)} ${f(100+mw*.2)} ${f(my+.6)} 100 ${f(my+.9)}C${f(100-mw*.2)} ${f(my+.6)} ${f(100-mw*.55)} ${f(my+1.2)} ${L}`;
 const upper=`M${L}C${f(100-mw*.7)} ${f(my-uh*.6)} ${f(100-mw*.35)} ${f(my-uh*1.1)} 96.4 ${f(my-uh)}Q100 ${f(my-uh+1.3)} 103.6 ${f(my-uh)}C${f(100+mw*.35)} ${f(my-uh*1.1)} ${f(100+mw*.7)} ${f(my-uh*.6)} ${R}${lineB}Z`;
 const lower=`M${L}${lineF}C${f(100+mw*.75)} ${f(my+lh*.9)} ${f(100+mw*.35)} ${f(my+lh*1.45)} 100 ${f(my+lh*1.45)}C${f(100-mw*.35)} ${f(my+lh*1.45)} ${f(100-mw*.75)} ${f(my+lh*.9)} ${L}Z`;
 const lipTint=de===4?mix(lipBase,'#b2475e',.35):lipBase;
 const lips=blur(1.2,stroke('M97 118Q96.5 123 96.8 126M103 118Q103.5 123 103.2 126',skShadow,1.2,'opacity=".35"')+ell(100,my+lh*1.55+2.4,mw*.55,2.6,skDeep,.4)+ell(100,my-uh-2.5,5,2.2,skLight,.25))
  +blur(.4,path(upper,de===4?shade(lipTint,.15):lipTop)+path(lower,de===4?glow(lipTint,.08):lipLow))
  +blur(1,ell(98,my+lh*.7,mw*.36,lh*.22,glow(lipBase,.7),.5)+stroke(`M${f(100-mw*.55)} ${f(my-uh*.85)}Q96.4 ${f(my-uh-.6)} 100 ${f(my-uh+.9)}`,glow(lipBase,.5),.8,'opacity=".45"'))
  +blur(.45,stroke(`M${L}${lineF}`,shade(lipBase,.8),1.3)+ell(100-mw,cyM,1.4,1,skDeep,.6)+ell(100+mw,cyM,1.4,1,skDeep,.6));

 /* ---------- skin details ---------- */
 let details='';
 if(de===1)for(let i=0;i<(compact?14:46);i++){const side=rnd()<.5?-1:1,x=100+side*rr(4,38),y=rr(100,122)-Math.max(0,Math.abs(x-100)-26)*.4;details+=ell(x,y,rr(.35,.85),rr(.3,.7),shade(s,.55),f(rr(.25,.6)))}
 if(de===2)details=blur(.3,ell(127.5,124,1.3,1.2,shade(s,.75),.9));
 if(de===3)details=blur(5,ell(68,114,14,8,blushC,.18)+ell(132,114,14,8,blushC,.16));

 /* ---------- facial hair ---------- */
 let beard='';
 if(fh===1){
  defs.push(`<clipPath id="${id}stubble"><path d="M48 98Q54 120 70 128L84 128Q86 120 100 120Q114 120 116 128L130 128Q146 120 152 98L150 120Q133 150 100 156Q67 150 50 120Z"/></clipPath>`);
  beard=clip('face',clip('stubble',blur(3,`<rect x="40" y="95" width="120" height="70" fill="${mix(s,h,.5)}" opacity=".22"/>`)+(compact?'':`<rect width="200" height="200" filter="${url('grain')}" opacity=".55"/>`+Array.from({length:120},()=>ell(rr(48,152),rr(100,156),.35,.35,hairDark,f(rr(.2,.45)))).join(''))));
 }else if(fh){
  const bd=fh===6?'M84 122Q92 116 100 118Q108 116 116 122L117 131Q116 146 100 151Q84 146 83 131Z':fh===7?'M49 99Q53 122 70 136Q86 150 100 151Q114 150 130 136Q147 122 151 99L152 108Q148 132 132 145Q116 158 100 158Q84 158 68 145Q52 132 48 108Z':fh===2?'M84 123Q92 117 100 119Q108 117 116 123L114 127Q107 124 100 125Q93 124 86 127Z':fh===3?'M87 128L91 138Q100 143 109 138L113 128Q111 151 100 152Q89 151 87 128Z':fh===5?'M49 98Q55 119 69 124L82 125Q87 118 100 119Q113 118 118 125L131 124Q145 119 151 98L152 123Q141 153 125 160Q100 169 75 160Q59 153 48 123Z':'M49 99Q54 118 70 127L83 127Q83 119 100 119Q117 119 117 127L130 127Q146 118 151 99L149 119Q132 146 100 154Q68 146 51 119Z';
  defs.push(`<clipPath id="${id}beardClip"><path d="${bd}"/></clipPath>`);
  let strands='';for(let i=0;i<(compact?24:(fh===2?60:fh===6?110:fh===7?90:170));i++){const x=rr(46,154),y=rr(96,166),dir=x<100?-1:1;strands+=stroke(`M${f(x)} ${f(y)}q${f(dir*rr(0,1.2))} ${f(rr(1.6,3.2))} ${f(dir*rr(.3,1.4))} ${f(rr(2.6,4.4))}`,rnd()<.3?hairLight:hairDark,f(rr(.4,.75)),`opacity="${f(rr(.35,.75))}"`)}
  beard=blur(1.1,path(bd,h,`opacity="${fh===2?.9:.82}"`))+clip('beardClip',blur(3,ell(130,140,22,26,hairDark,.5)+ell(80,132,14,8,hairLight,.18))+strands);
 }

 /* ---------- accessories ---------- */
 let accessories='';
 if([1,6,7].includes(acc)){
  const col=acc===7?'#1e2027':acc===6?'#8a6a3a':'#3a302b',sun=acc===7;
  const lens=acc===6?[`<circle cx="${EYE_L}" cy="95" r="15.5"/>`,`<circle cx="${EYE_R}" cy="95" r="15.5"/>`]:[`<rect x="${EYE_L-17}" y="84" width="34" height="23" rx="7"/>`,`<rect x="${EYE_R-17}" y="84" width="34" height="23" rx="7"/>`];
  const outerX=acc===6?15.5:17;
  accessories=blur(1.5,`<g transform="translate(1.5 3)" fill="none" stroke="${skDeep}" stroke-width="2.4" opacity=".35">${lens.join('')}</g>`)
   +`<g fill="${sun?url('shade'):'#d6ecf0'}" fill-opacity="${sun?.94:.1}" stroke="${col}" stroke-width="${acc===6?1.8:2.4}">${lens.join('')}</g>`
   +stroke(`M${EYE_L+outerX-1} 92Q100 87 ${EYE_R-outerX+1} 92M${EYE_L-outerX} 89L${left-1} 92M${EYE_R+outerX} 89L${right+1} 92`,col,acc===6?1.8:2.2)
   +`<g opacity="${sun?.5:.45}">${stroke(`M${EYE_L-10} 99L${EYE_L-2} 87M${EYE_L-4} 101L${EYE_L+3} 91M${EYE_R-10} 99L${EYE_R-2} 87`,'#fff',sun?1.4:1)}</g>`
   +(acc===6?'':stroke(`M${EYE_L-14} 85.5L${EYE_L+12} 85.5M${EYE_R-12} 85.5L${EYE_R+14} 85.5`,'#fff',.6,'opacity=".35"'));
 }else if([2,8].includes(acc)){
  const lx=earX-4,rx=200-earX+4;
  accessories=acc===2?`<g fill="none" stroke="${url('gold')}" stroke-width="2.4"><ellipse cx="${lx}" cy="124" rx="4.6" ry="8.2"/><ellipse cx="${rx}" cy="124" rx="4.6" ry="8.2"/></g>`+stroke(`M${lx-3.5} 120Q${lx-4} 126 ${lx-2} 130M${rx-3.5} 120Q${rx-4} 126 ${rx-2} 130`,'#fff6d8',.7,'opacity=".7"')
   :`<circle cx="${lx+.5}" cy="114" r="2.6" fill="${url('gem')}"/><circle cx="${rx-.5}" cy="114" r="2.6" fill="${url('gem')}"/><circle cx="${lx-.4}" cy="113" r=".8" fill="#fff"/><circle cx="${rx-1.4}" cy="113" r=".8" fill="#fff"/>`;
 }else if(acc===3)accessories=blur(2,stroke('M38 91V62Q38 12 100 12Q162 12 162 62V91',hairDark,7,'opacity=".5"'))+stroke('M38 91V62Q38 10 100 10Q162 10 162 62V91',url('band'),6)+stroke('M40 55Q49 15 100 13Q151 15 160 55','#c8d0d8',1.1,'opacity=".7"')+path(`M${left-14} 82Q${left} 76 ${left+2} 89V110Q${left-3} 123 ${left-14} 115Z`,url('band'))+path(`M${right+14} 82Q${right} 76 ${right-2} 89V110Q${right+3} 123 ${right+14} 115Z`,url('band'))+ell(left-8,96,2.5,9,'#fff',.18)+ell(right+8,99,2.5,9,'#000',.25);
 else if(acc===4)accessories=blur(2,ell(100,48,56,6,'#000',.35))+path('M45 47L40 15L67 31L100 3L133 31L160 15L155 47Z',url('gold'),'stroke="#7d5a22" stroke-width="1"')+stroke('M47 44L153 44',`#fff3c8`,.8,'opacity=".6"')+`<circle cx="100" cy="30" r="6.5" fill="${url('gem')}" stroke="#f4e1b2" stroke-width="1.3"/><circle cx="98" cy="28" r="1.8" fill="#fff" opacity=".85"/>`+[[40,15],[100,3],[160,15]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="2.6" fill="#f6e3a6"/>`).join('');
 else if(acc===5||acc===9){
  accessories=path(acc===5?'M40 59Q40 14 100 13Q160 14 160 59Z':'M38 63Q38 9 100 7Q162 9 162 63Z',url('cloth'))+blur(4,ell(70,28,22,10,light(c,.5),.35)+ell(146,48,18,14,dark(c,.6),.5));
  if(acc===9)accessories+=Array.from({length:16},(_,i)=>stroke(`M${44+i*7.5} 52Q${46+i*7.4} 28 ${70+i*4} 10`,dark(c,.35),.9,'opacity=".45"')).join('');
  accessories+=path(acc===5?'M29 61Q99 48 174 61L174 68H29Z':'M36 51H164V66H36Z',dark(c,.24))+blur(1.2,stroke(acc===5?'M30 68Q100 56 174 68':'M36 66H164',dark(c,.65),2,'opacity=".7"'))+stroke('M43 53Q101 43 157 53',light(c,.3),1.1,'opacity=".7"');
  if(acc===9)accessories+=Array.from({length:22},(_,i)=>stroke(`M${38+i*5.8} 52V65`,dark(c,.45),.9,'opacity=".5"')).join('');
 }
 else if(acc===10||acc===11)accessories=blur(.8,stroke('M73 152Q100 186 127 152','#000',2.4,'opacity=".25"'))+stroke('M73 151Q100 184 127 151',url('gold'),2.1,'stroke-dasharray="2.2 1.1"')+(acc===11?path('M100 173L106 180L100 188L94 180Z',url('gold'))+path('M100 175L103.5 180L100 185L96.5 180Z',url('gem')):'');
 else if(acc===12)accessories=blur(2,stroke('M45 66Q100 46 155 66',skDeep,4,'opacity=".4"'))+path('M44 58Q100 36 156 58L155 67Q100 45 45 67Z',url('band2'))+stroke('M46 59.5Q100 39 154 59.5',light(c,.6),.8,'opacity=".6"');
 // 7.0 season pass accessories (index 40 and up) are drawn by pass-core.js.
 else if(acc>=40)accessories=window.CUPassArt?.accessory(acc)||'';

 const blurs=[.3,.4,.45,.6,.7,.8,.9,1,1.1,1.2,1.5,1.6,2,2.2,2.5,3,4,5,12].map(n=>`<filter id="${id}b${n}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${n}"/></filter>`).join('');
 const grain=compact?'':`<filter id="${id}grain" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="1" seed="${seed%97}"/><feColorMatrix values="0 0 0 0 .22  0 0 0 0 .1  0 0 0 0 .06  1.6 0 0 0 -.62"/></filter><filter id="${id}coil" x="0" y="0" width="1" height="1"><feTurbulence type="turbulence" baseFrequency=".32" numOctaves="2" seed="${seed%89}"/><feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -3 1.2"/><feComposite in="SourceGraphic" operator="in"/></filter><filter id="${id}cloth-grain" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency="1.4 .5" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1.8 0 0 0 -.85"/></filter>`;
 return `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Custom avatar"><defs>
 ${radial('bg',[[0,light(b,.3)],[.6,b],[1,dark(b,.55)]],'45%','38%','80%')}
 ${radial('skin',[[0,skLight],[.45,s],[.8,skMid],[1,skShadow]],'40%','36%','72%')}
 ${grad('neck',[[0,skMid],[.35,s],[.75,skShadow],[1,skDeep]],'0%','50%','100%','50%')}
 ${grad('neckTop',[[0,skDeep,.85],[.45,skDeep,.35],[1,skDeep,0]],'50%','0%','50%','100%')}
 ${grad('hair',[[0,light(h,.12)],[.35,h],[.7,dark(h,.3)],[1,hairDark]],'20%','0%','80%','100%')}
 ${grad('cloth',[[0,light(c,.22)],[.5,c],[1,dark(c,.42)]])}
 ${radial('sclera',[[0,'#ece3da'],[.55,'#ddd1c6'],[1,mix('#b89a90',s,.4)]],'50%','55%','60%')}
 ${radial('iris',[[0,light(e,.25)],[.45,e],[.8,dark(e,.2)],[1,dark(e,.6)]],'50%','58%','55%')}
 ${grad('gold',[[0,'#f8e3a0'],[.4,'#b88a3a'],[.65,'#f0d48a'],[1,'#7d5420']])}
 ${radial('gem',[[0,'#d8fff0'],[.4,'#3fa27e'],[1,'#164a39']],'35%','30%','70%')}
 ${grad('shade',[[0,'#3f4552'],[.5,'#14161c'],[1,'#2a2f3a']])}
 ${grad('band',[[0,'#5b6474'],[.5,'#2f3541'],[1,'#1a1e26']])}
 ${grad('band2',[[0,light(c,.4)],[1,dark(c,.2)]],'0%','0%','0%','100%')}
 ${blurs}${grain}${defs.join('')}
 </defs>${background}<g transform="${HEAD}">${backHair}</g>${torso}${neck}${collar}<g transform="${HEAD}">${ears}${faceArt}${details}${beard}${eye(EYE_L,1)}${eye(EYE_R,-1)}${brow(EYE_L,1)}${brow(EYE_R,-1)}${nose}${lips}${hairArt}${acc===10||acc===11?'':accessories}</g>${acc===10||acc===11?accessories:''}
 ${blur(12,`<ellipse cx="100" cy="100" rx="130" ry="130" fill="none" stroke="#000" stroke-width="40" opacity=".35"/>`)}
 </svg>`;
}
function portrait(a,frame=0,small=false){return `<span class="cu-portrait${small?' small':''}">${art(a,small)}${window.CUCosmetics?.frame(typeof frame==='string'&&/^(s\d+|x\d{1,3})-\d$/.test(frame)?frame:clamp(frame,12))||''}</span>`}
window.CUAvatar={art,portrait};
})();
