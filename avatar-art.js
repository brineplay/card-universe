/* Original editable portrait renderer. Layered, shaded illustration rather than stock photos.
   Every catalog index is stable; older avatars receive neutral values for the new categories. */
(()=>{'use strict';
let serial=0;
const skins=['#efd0b8','#dfa884','#bd805e','#a77c55','#855135','#573623','#f1c8a4','#d8a068','#9b5d3a','#40291e'];
const hairColors=['#282322','#553625','#bd8950','#aeb0b9','#9a482d','#694779','#714630','#96734b','#713326','#dfd1b6','#202c3c','#a4656e'];
const eyes=['#65442e','#47799e','#577b53','#8a8e94','#b27c31','#857442','#36251f','#8fbfce','#596b3d','#766392'];
const backgrounds=['#3d6451','#658da6','#a66e81','#73838c','#51447c','#bb8751','#377e89','#cb8262','#858c94','#283348','#3c9290','#998ab5','#8d9698','#bf9e7d'];
const outfits=['#435f70','#555c60','#873f50','#645345','#223f5b','#3b3459','#d9d5ca','#416688','#303a4c','#465b47','#755349','#6b6158','#35312f'];
const outfitColors=[null,'#30343b','#ded6c3','#2d456c','#843f52','#3e6952','#6d7a88','#c4a17b','#8475a2','#b37a88'];
const mix=(h,k,t)=>'#'+[1,3,5].map(i=>Math.round(parseInt(h.slice(i,i+2),16)*(1-t)+parseInt(k.slice(i,i+2),16)*t).toString(16).padStart(2,'0')).join('');
const light=(c,t)=>mix(c,'#fff1dd',t),dark=(c,t)=>mix(c,'#191721',t),clamp=(v,n)=>Math.max(0,Math.min(n-1,Math.floor(Number(v)||0)));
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
 null
];
const faceShapes=[
 [47,153,66,134,100,151],[43,157,63,137,100,151],[47,153,62,132,100,154],[45,155,65,136,100,150],
 [48,152,69,139,100,164],[44,156,73,132,100,154],[45,155,60,141,100,152],[49,151,73,133,100,153]
];
function art(a={},compact=false){
 const id='av'+(++serial),p=(k,n)=>clamp(a[k],n);
 const f=p('face',8),hstyle=p('hair',16),acc=p('accessory',Math.max(13,window.CUEconomy?.parts?.accessory?.length||13)),cl=p('clothes',13),bc=p('background',14),br=p('brows',6),no=p('nose',5),li=p('lips',5),fh=p('facialHair',6),de=p('details',6);
 const s=skins[p('skin',10)],h=hairColors[p('hairColor',12)],e=eyes[p('eyes',10)],b=backgrounds[bc],c=outfitColors[p('clothesColor',10)]||outfits[cl];
 const [left,right,jaw,jawY,cx,chin]=faceShapes[f],far=200-jaw;
 const faceD=`M${left} 64C${left} 38 72 27 100 27C128 27 ${right} 38 ${right} 64L${right-2} 104C${right-3} 117 ${far+8} 130 ${far} ${jawY}Q116 ${chin} 100 ${chin}Q84 ${chin} ${jaw} ${jawY}C${jaw-8} 130 ${left+3} 117 ${left+2} 104Z`;
 const skDark=dark(s,.48),skMid=dark(s,.20),skLight=light(s,.35),hairDark=dark(h,.60),hairLight=light(h,.25);
 const lip=mix(s,'#893f4e',.57),lipHi=mix(s,'#e6a5a0',.45);
 const url=k=>`url(#${id}${k})`;
 const grad=(k,stops,x1='0%',y1='0%',x2='100%',y2='100%')=>`<linearGradient id="${id}${k}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops.map(([o,c])=>`<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
 const radial=(k,stops,cx='40%',cy='32%',r='75%')=>`<radialGradient id="${id}${k}" cx="${cx}" cy="${cy}" r="${r}">${stops.map(([o,c,alpha])=>`<stop offset="${o}" stop-color="${c}"${alpha===undefined?'':` stop-opacity="${alpha}"`}/>`).join('')}</radialGradient>`;
 const path=(d,fill,extra='')=>`<path d="${d}" fill="${fill}" ${extra}/>`;
 const stroke=(d,col,w=1,extra='')=>path(d,'none',`stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${extra}`);
 let backdrop='';
 if(bc===0||bc===3)backdrop=path('M0 144L29 99L49 122L83 67L113 121L155 62L200 137V200H0Z',light(b,.25),'opacity=".35"')+path('M0 158L43 116L75 153L120 100L166 137L200 105V200H0Z',dark(b,.3),'opacity=".6"');
 else if(bc===4||bc===9)backdrop=Array.from({length:28},(_,i)=>`<circle cx="${(i*71+9)%200}" cy="${(i*47+4)%180}" r="${i%5===0?1.8:.7}" fill="#fff6d9" opacity="${.28+(i%4)*.14}"/>`).join('');
 else if(bc===6||bc===1)backdrop=path('M0 116Q70 90 130 115T200 118V200H0Z',light(b,.32),'opacity=".28"')+path('M0 141Q65 120 130 139T200 135V200H0Z',dark(b,.35),'opacity=".24"');
 else if(bc===7)backdrop=`<circle cx="161" cy="47" r="32" fill="#ffe0a6" opacity=".48"/>`+path('M0 139L58 108L100 139L163 88L200 111V200H0Z',dark(b,.45),'opacity=".45"');
 else if(bc===12)backdrop=Array.from({length:8},(_,i)=>stroke(`M${-60+i*34} 0Q${100+i*18} 55 ${10+i*35} 120T${100+i*17} 200`,light(b,.54),.7+i%3,'opacity=".36"')).join('');
 else if(bc===5)backdrop=Array.from({length:6},(_,i)=>stroke(`M${i*45-60} 0L${i*45+100} 200`,'#ffe2a3',1.3,'opacity=".22"')).join('');
 else backdrop=`<circle cx="145" cy="55" r="43" fill="${light(b,.3)}" opacity=".15"/><circle cx="21" cy="142" r="31" fill="${light(b,.2)}" opacity=".19"/>`;
 const hairPath=hairShapes[hstyle];let backHair='';
 if([4,11,13].includes(hstyle)){
  backHair=path(hstyle===13?'M133 49C170 30 188 71 165 118Q145 139 168 176L138 173Q121 129 131 96Z':'M40 53C13 88 21 132 27 170Q53 187 72 162L128 162Q147 188 174 170C179 130 185 80 155 53Z',url('hair'));
  backHair+=stroke('M40 69Q24 116 40 163M49 81Q37 130 53 163M153 70Q177 130 155 166M144 82Q163 132 147 163',hairLight,1.3,'opacity=".42"');
 }
 if(hstyle===5)backHair+=`<ellipse cx="141" cy="28" rx="25" ry="23" fill="${url('hair')}"/>`+stroke('M126 17Q154 13 159 33M130 9Q149 18 147 44',hairLight,1.6,'opacity=".55"');
 let clothes=path('M0 200C4 174 26 161 68 151L82 143H118L132 151C174 160 196 174 200 200Z',url('cloth'));
 clothes+=stroke('M6 193Q19 175 54 167M146 167Q181 175 194 193',light(c,.27),1.5,'opacity=".6"');
 // Collar and materials change substantially with the selected outfit.
 const neckline=path('M72 151Q100 177 128 151L135 155Q100 186 65 155Z',dark(c,.36))+stroke('M72 153Q100 175 128 153',light(c,.18),1.5);
 if(cl===0)clothes+=neckline;
 if(cl===1)clothes+=path('M45 160Q51 137 77 143L100 178L123 143Q149 137 155 160L138 178L100 190L62 178Z',dark(c,.28))+stroke('M65 155L87 178L85 196M135 155L113 178L115 196',light(c,.43),1.4);
 if(cl===2)clothes+=neckline+Array.from({length:9},(_,i)=>stroke(`M${20+i*20} 177L${18+i*20} 200`,dark(c,.2),.8,'opacity=".55"')).join('');
 if([3,7,8,12].includes(cl)){
  clothes+=path('M68 151L47 170L77 200H123L153 170L132 151L100 179Z',dark(c,.28))+path('M82 149L100 181L118 149L125 161L113 189H87L75 161Z',cl===8?'#e0dacd':light(c,.18))+stroke('M100 179V200M47 170L66 174M153 170L134 174',light(c,.40),1.2);
  if(cl===7)clothes+=stroke('M18 181L51 174M149 174L182 181',light(c,.55),1.4,'stroke-dasharray="2 2"');
  if(cl===12)clothes+=stroke('M85 171L112 198M110 191L118 192','#c4b5a0',1.4);
 }
 if(cl===4)clothes+=path('M68 151L53 167L82 200H118L147 167L132 151L100 174Z',dark(c,.24))+stroke('M54 167L81 197M146 167L119 197M100 175V200','#d4b274',2.2)+`<circle cx="100" cy="185" r="3" fill="#dfbd71"/>`;
 if(cl===5)clothes+=path('M67 153L48 174L72 200H128L152 174L133 153L100 176Z',dark(c,.25))+stroke('M54 166L76 184L100 177L124 184L146 166','#68c4c8',1.6);
 if([6,9,11].includes(cl))clothes+=path('M73 148L100 166L127 148L143 161L118 180L100 171L82 180L57 161Z',dark(c,.25))+stroke('M100 171V200',light(c,.4),1.4)+[178,188,198].map(y=>`<circle cx="100" cy="${y}" r="1.65" fill="${light(c,.65)}"/>`).join('');
 if(cl===10)clothes+=path('M75 145H125V164Q100 176 75 164Z',dark(c,.23))+Array.from({length:9},(_,i)=>stroke(`M${78+i*5.5} 150V165`,light(c,.16),.8)).join('');
 let hairArt='';
 if(hairPath){
  hairArt=path(hairPath,url('hair'));
  if([3,9].includes(hstyle)){
   hairArt+=`<g clip-path="${url('hairClip')}">`+Array.from({length:compact?15:40},(_,i)=>{let x=30+(i*37)%140,y=9+(i*31)%79,r=hstyle===9?7+i%4:5+i%5;return `<circle cx="${x}" cy="${y}" r="${r}" fill="${i%3===0?hairLight:hairDark}" opacity="${i%3===0?.14:.25}"/>`+stroke(`M${x-r/2} ${y+1}Q${x-r/2} ${y-r} ${x+r/2} ${y-r/3}`,hairLight,.7,'opacity=".32"')}).join('')+'</g>';
  }else{
   hairArt+=`<g clip-path="${url('hairClip')}">`+Array.from({length:compact?12:24},(_,i)=>{let x=23+i*7.1;return stroke(`M${x} 95Q${x-24+(i%4)*8} 45 ${100+(x-100)*.63} ${8+(i%5)*3}`,i%3?hairLight:hairDark,i%4===0?1.15:.55,`opacity="${hstyle===6||hstyle===8?.38:.46}"`)}).join('')+'</g>';
  }
 }
 if(hstyle===10){
  for(let i=0;i<5;i++){let x=53+i*12;hairArt+=stroke(`M${100+(x-100)*.5} 24Q${x} 44 ${x} 76`,hairDark,2.8)+stroke(`M${100+(x-100)*.5} 24Q${x} 44 ${x} 76`,hairLight,.8)}
  for(let side of [-1,1])for(let i=0;i<3;i++){let x=100+side*(47+i*4);hairArt+=stroke(`M${x} 52Q${x+side*5} 105 ${x+side*3} 151`,hairDark,6)+Array.from({length:10},(_,j)=>stroke(`M${x-2} ${67+j*8}l5 4`,hairLight,.8)).join('')}
 }
 const brows=[['M54 84Q70 77 87 84',3.2],['M54 83L87 83',2.8],['M54 85Q70 72 87 83',3],['M53 83Q70 75 87 82',4.7],['M55 84Q70 79 87 84',1.8],['M54 86L70 77L87 83',3.2]][br];
 let eyebrow=stroke(brows[0],dark(h,.15),brows[1])+Array.from({length:10},(_,i)=>stroke(`M${55+i*3.2} ${84-(i>4?0:i*.5)}l1 -${1.3+(i%3)*.4}`,hairLight,.42,'opacity=".5"')).join('')+ `<g transform="translate(200 0) scale(-1 1)">${stroke(brows[0],dark(h,.15),brows[1])}</g>`;
 function eye(x,mirror=false){
  let d=`M${x-14} 95Q${x} 85 ${x+14} 95Q${x} 101 ${x-14} 95Z`;
  return path(d,'#e8ddd2')+`<circle cx="${x}" cy="94.6" r="5.7" fill="${url('iris')}"/><circle cx="${x}" cy="94.6" r="2.5" fill="#182027"/><circle cx="${x-1.5}" cy="92.8" r="1.5" fill="#fff" opacity=".94"/><circle cx="${x+2}" cy="96.2" r=".7" fill="#fff" opacity=".65"/>`+stroke(`M${x-14} 95Q${x} 85 ${x+14} 95`,dark(s,.66),de===5?2.3:1.15)+stroke(`M${x-12} 98Q${x} 102 ${x+12} 98`,skMid,.65);
 }
 const noseWidth=[5.4,3.5,6.7,8.6,5.8][no],noseY=[115,115,116,116,112][no];
 const nose=path(`M100 92Q${100-noseWidth} 104 ${100-noseWidth} ${noseY-1}Q100 ${noseY+4} ${100+noseWidth} ${noseY-1}Q${100+noseWidth/2} 104 100 92Z`,url('nose'))+stroke(`M${100-noseWidth} ${noseY-1}Q100 ${noseY+3} ${100+noseWidth} ${noseY-1}`,skDark,.75,'opacity=".62"')+stroke(`M100 99Q98 106 99 ${noseY-3}`,skLight,1.05,'opacity=".75"')+`<ellipse cx="${100-noseWidth+1}" cy="${noseY-1}" rx="1.1" ry=".65" fill="${skDark}" opacity=".45"/><ellipse cx="${100+noseWidth-1}" cy="${noseY-1}" rx="1.1" ry=".65" fill="${skDark}" opacity=".45"/>`;
 const mouthW=[13,15,14,13,18][li],mouthY=li===1?126:129,mouthH=[4.1,4,6,2.4,4][li];
 const lips=path(`M${100-mouthW} ${mouthY}Q91 ${mouthY-mouthH-1} 97 ${mouthY-mouthH}L100 ${mouthY-mouthH+1}L103 ${mouthY-mouthH}Q109 ${mouthY-mouthH-1} ${100+mouthW} ${mouthY}Q100 ${mouthY+mouthH+3} ${100-mouthW} ${mouthY}Z`,url('lip'))+stroke(`M${100-mouthW} ${mouthY}Q100 ${mouthY+(li===1?4:1.5)} ${100+mouthW} ${mouthY}`,dark(lip,.47),.9)+stroke(`M94 ${mouthY+mouthH}Q100 ${mouthY+mouthH+1} 106 ${mouthY+mouthH}`,lipHi,.85,'opacity=".7"');
 let details='';
 if(de===1)details=Array.from({length:28},(_,i)=>`<circle cx="${55+(i*31)%90}" cy="${104+(i*13)%10}" r="${.45+(i%3)*.2}" fill="${dark(s,.5)}" opacity=".52"/>`).join('');
 if(de===2)details=`<circle cx="129" cy="123" r="1.35" fill="${skDark}"/>`;
 if(de===3||de===4)details=`<ellipse cx="64" cy="113" rx="17" ry="10" fill="${url('blush')}" opacity=".8"/><ellipse cx="136" cy="113" rx="17" ry="10" fill="${url('blush')}" opacity=".8"/>`;
 if(de===4)details+=stroke('M56 89Q70 84 84 89M116 89Q130 84 144 89','#9e6c83',2.4,'opacity=".55"');
 let beard='';
 if(fh){
  let bd=fh===2?'M85 123Q100 114 115 123L112 127Q100 123 88 127Z':fh===3?'M87 128L91 138Q100 143 109 138L113 128Q111 150 100 151Q89 150 87 128Z':fh===5?'M49 98Q55 119 69 124L82 125Q87 118 100 119Q113 118 118 125L131 124Q145 119 151 98L152 123Q141 153 125 160Q100 169 75 160Q59 153 48 123Z':'M49 99Q54 118 70 127L83 127Q83 119 100 119Q117 119 117 127L130 127Q146 118 151 99L149 119Q132 146 100 154Q68 146 51 119Z';
  beard=path(bd,h,fh===1?'opacity=".22"':`opacity="${fh===2?.91:fh===3?.79:.74}"`)+`<g clip-path="${url('beardClip')}">${Array.from({length:compact?20:57},(_,i)=>{let x=47+(i*29)%106,y=99+(i*17)%(fh===5?65:52);return stroke(`M${x} ${y}l${(i%3)-1} ${fh===1?1.1:2.4}`,hairDark,.65,'opacity=".56"')}).join('')}</g>`;
  
  var beardDef=`<clipPath id="${id}beardClip"><path d="${bd}"/></clipPath>`;
 }
 let accessories='';
 if([1,6,7].includes(acc)){
  let col=acc===7?'#22252d':'#473b35',fill=acc===7?'#33313a':'#c8e2e6',alpha=acc===7?'.88':'.12';
  accessories=`<g fill="${fill}" fill-opacity="${alpha}" stroke="${col}" stroke-width="2.5">${acc===6?'<circle cx="70" cy="94" r="19"/><circle cx="130" cy="94" r="19"/>':'<rect x="49" y="82" width="42" height="27" rx="8"/><rect x="109" y="82" width="42" height="27" rx="8"/>'}</g>`+stroke('M91 92Q100 88 109 92M49 87L42 85M151 87L158 85',col,2.2)+stroke('M54 87L78 84M115 87L138 84','#fff7e6',1.3,'opacity=".55"');
 }else if([2,8].includes(acc)){
  accessories=acc===2?`<g fill="none" stroke="#e7bb6f" stroke-width="2.7"><ellipse cx="43" cy="119" rx="4.7" ry="8.5"/><ellipse cx="157" cy="119" rx="4.7" ry="8.5"/></g>`:`<circle cx="43" cy="112" r="3.4" fill="#eddcaa"/><circle cx="157" cy="112" r="3.4" fill="#eddcaa"/><circle cx="42" cy="111" r="1" fill="white"/><circle cx="156" cy="111" r="1" fill="white"/>`;
 }else if(acc===3)accessories=stroke('M38 91V62Q38 10 100 10Q162 10 162 62V91','#424957',6)+stroke('M39 55Q49 14 100 13Q151 14 161 55','#a2abb3',1.5)+path('M33 78Q47 73 49 86V111Q44 123 33 115Z','#353c47')+path('M167 78Q153 73 151 86V111Q156 123 167 115Z','#353c47');
 else if(acc===4)accessories=path('M45 47L40 15L67 31L100 3L133 31L160 15L155 47Z',url('gold'),'stroke="#eed49b" stroke-width="1.5"')+`<circle cx="100" cy="30" r="6.5" fill="#388c6a" stroke="#f4e1b2" stroke-width="1.3"/>`;
 else if(acc===5||acc===9)accessories=path(acc===5?'M40 59Q40 14 100 13Q160 14 160 59Z':'M38 63Q38 9 100 7Q162 9 162 63Z',url('cloth'))+path(acc===5?'M29 61Q99 48 174 61L174 68H29Z':'M36 51H164V66H36Z',dark(c,.24))+stroke('M43 53Q101 43 157 53',light(c,.2),1.2);
 else if(acc===10||acc===11)accessories=stroke('M73 151Q100 184 127 151','#c9aa68',2.1,'stroke-dasharray="2 1"')+(acc===11?path('M100 173L106 180L100 188L94 180Z',url('gold')):'');
 else if(acc===12)accessories=path('M44 58Q100 36 156 58L155 67Q100 45 45 67Z',light(c,.32));
 // 7.0 season pass accessories (index 40 and up) are drawn by pass-core.js.
 else if(acc>=40)accessories=window.CUPassArt?.accessory(acc)||'';
 return `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Custom avatar"><defs>
 ${radial('bg',[[0,light(b,.24)],[1,dark(b,.48)]])}
 ${radial('skin',[[0,skLight],[.46,s],[.87,skMid],[1,skDark]],'42%','37%','74%')}
 ${grad('neck',[[0,skDark],[.5,s],[1,skMid]],'50%','0%','50%','100%')}
 ${grad('hair',[[0,hairDark],[.28,hairLight],[.55,h],[1,hairDark]])}
 ${grad('cloth',[[0,light(c,.24)],[.55,c],[1,dark(c,.37)]])}
 ${radial('iris',[[0,dark(e,.4)],[.55,e],[.84,light(e,.15)],[1,dark(e,.55)]])}
 ${grad('nose',[[0,skLight],[.53,s],[1,skMid]])}
 ${grad('lip',[[0,lip],[.55,lip],[1,lipHi]],'0%','0%','0%','100%')}
 ${grad('gold',[[0,'#f5db91'],[.45,'#a97d31'],[.7,'#e1c079'],[1,'#8b5c25']])}
 ${radial('blush',[[0,'#bd6970',.31],[1,'#bd6970',0]],'50%','50%','50%')}
 ${radial('shine',[[0,'#fff1de',.18],[1,'#fff1de',0]],'50%','50%','50%')}
 ${hairPath?`<clipPath id="${id}hairClip"><path d="${hairPath}"/></clipPath>`:''}${beardDef||''}
 </defs><rect width="200" height="200" fill="${url('bg')}"/>${backdrop}${backHair}${clothes}${path('M79 123H121V152Q100 166 79 152Z',url('neck'))}${path('M77 136Q100 150 123 136L123 146Q100 160 77 146Z',skDark,'opacity=".27"')}
 <ellipse cx="43" cy="98" rx="9" ry="18" fill="${url('skin')}"/><ellipse cx="157" cy="98" rx="9" ry="18" fill="${url('skin')}"/>
 ${stroke('M44 91Q36 96 43 107M156 91Q164 96 157 107',skDark,1.3,'opacity=".58"')}
 ${path(faceD,url('skin'))}
 ${Array.from({length:compact?0:48},(_,i)=>`<circle cx="${58+(i*29)%84}" cy="${68+(i*13)%65}" r=".32" fill="${skDark}" opacity=".10"/>`).join('')}
 <ellipse cx="73" cy="111" rx="17" ry="10" fill="${url('shine')}"/><ellipse cx="127" cy="111" rx="17" ry="10" fill="${url('shine')}"/>
 ${stroke('M52 105Q54 124 70 134M148 105Q146 124 130 134',skMid,.8,'opacity=".4"')}
 ${hairArt}${eyebrow}${eye(70)}${eye(130)}${nose}${details}${beard}${lips}${accessories}
 </svg>`;
}
function portrait(a,frame=0,small=false){return `<span class="cu-portrait${small?' small':''}">${art(a,small)}${window.CUCosmetics?.frame(typeof frame==='string'&&/^(s\d+|x\d{1,3})-\d$/.test(frame)?frame:clamp(frame,12))||''}</span>`}
window.CUAvatar={art,portrait};
})();
