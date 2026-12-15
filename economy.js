(()=>{'use strict';const KEY='cu-economy-v1',styles=['matte-black','classic-casino','gold-luxury','neon-cyber','dark-marble','rustic-engraving','frosted-silver','royal-sapphire','rose-gold','aurora-prism'],tables=['green-felt','dark-walnut','black-leather','emerald-casino','blue-felt','white-marble','burgundy-felt','royal-velvet','carbon-fiber','slate-stone','honey-oak','midnight-denim'];const ru=()=>localStorage.getItem('card-universe-app-language')==='ru',T=(a,b)=>ru()?b:a;const parts={
 face:['Oval','Round','Angular','Soft','Long','Heart','Square','Diamond'],
 hair:['Short','Wavy','Side part','Curly','Long','Bun','Buzz','Spiky','Fade','Afro','Braids','Bob','Curtain','Ponytail','Slick back','Shaved'],
 hairColor:['Black','Brown','Blonde','Silver','Copper','Purple','Chestnut','Dark blonde','Auburn','Platinum','Blue black','Rose'],
 eyes:['Brown','Blue','Green','Gray','Amber','Hazel','Dark brown','Ice blue','Olive','Violet'],
 skin:['Porcelain','Fair','Tan','Olive','Brown','Deep','Warm ivory','Golden','Rich bronze','Ebony'],
 clothes:['T-shirt','Hoodie','Sweater','Jacket','Royal coat','Cyber suit','Dress shirt','Denim jacket','Blazer','Polo','Turtleneck','Cardigan','Leather jacket'],
 accessory:['None','Glasses','Earrings','Headphones','Crown','Cap','Round glasses','Sunglasses','Studs','Beanie','Chain necklace','Pendant','Headband'],
 background:['Forest','Sky','Rose','Mountains','Galaxy','Gold','Ocean','Sunset','Studio gray','Midnight','Teal','Lavender','Marble','Warm sand'],
 brows:['Natural','Straight','Arched','Thick','Fine','Angled'],
 nose:['Natural','Narrow','Rounded','Broad','Upturned'],
 lips:['Natural','Soft smile','Full','Thin','Wide'],
 facialHair:['Clean shaven','Stubble','Mustache','Goatee','Short beard','Full beard'],
 clothesColor:['Original','Charcoal','Ivory','Navy','Burgundy','Forest','Slate','Sand','Lavender','Rose'],
 details:['None','Freckles','Beauty mark','Rosy cheeks','Light makeup','Eyeliner']
};
const free={face:3,hair:3,hairColor:3,eyes:3,skin:10,clothes:2,accessory:1,background:2,brows:3,nose:3,lips:3,facialHair:2,clothesColor:4,details:2};
const partRU={face:'Лицо',hair:'Волосы',hairColor:'Цвет волос',eyes:'Глаза',skin:'Кожа',clothes:'Одежда',accessory:'Аксессуары',background:'Фон',brows:'Брови',nose:'Нос',lips:'Губы',facialHair:'Борода',clothesColor:'Цвет одежды',details:'Детали'};
const partLabels={face:'Face shape',hair:'Hair style',hairColor:'Hair color',eyes:'Eye color',skin:'Skin tone',clothes:'Clothing',accessory:'Accessories',background:'Background',brows:'Eyebrows',nose:'Nose',lips:'Lips',facialHair:'Facial hair',clothesColor:'Outfit color',details:'Face details'};
const partNamesRU={
 face:['Овал','Круг','Угловатое','Мягкое','Удлинённое','Сердце','Квадрат','Ромб'],
 hair:['Короткие','Волнистые','Боковой пробор','Кудри','Длинные','Пучок','Ёжик','Шипы','Фейд','Афро','Косы','Каре','Шторки','Хвост','Зачёс назад','Бритая голова'],
 hairColor:['Чёрный','Коричневый','Блонд','Серебро','Медь','Фиолетовый','Каштан','Тёмный блонд','Рыжий','Платина','Сине-чёрный','Роза'],
 eyes:['Карие','Голубые','Зелёные','Серые','Янтарные','Ореховые','Тёмно-карие','Ледяные','Оливковые','Фиолетовые'],
 skin:['Фарфор','Светлая','Загар','Олива','Коричневая','Тёмная','Слоновая кость','Золотистая','Бронза','Эбен'],
 clothes:['Футболка','Худи','Свитер','Куртка','Королевское пальто','Киберкостюм','Рубашка','Джинсовка','Пиджак','Поло','Водолазка','Кардиган','Кожаная куртка'],
 accessory:['Нет','Очки','Серьги','Наушники','Корона','Кепка','Круглые очки','Солнцезащитные очки','Гвоздики','Шапка','Цепочка','Кулон','Повязка'],
 background:['Лес','Небо','Роза','Горы','Галактика','Золото','Океан','Закат','Серая студия','Полночь','Бирюза','Лаванда','Мрамор','Песок'],
 brows:['Естественные','Прямые','Дуга','Густые','Тонкие','Угловатые'],
 nose:['Естественный','Узкий','Округлый','Широкий','Курносый'],
 lips:['Естественные','Улыбка','Полные','Тонкие','Широкие'],
 facialHair:['Чистое бритьё','Щетина','Усы','Эспаньолка','Короткая борода','Густая борода'],
 clothesColor:['Исходный','Уголь','Кремовый','Синий','Бордо','Лесной','Сланец','Песочный','Лаванда','Роза'],
 details:['Нет','Веснушки','Родинка','Румянец','Макияж','Подводка']
};
const defaultAvatar=Object.fromEntries(Object.keys(parts).map(k=>[k,0]));const catalog=[...styles.map((id,i)=>({id:'deck:'+id,kind:'deck',name:['Matte Black','Classic Casino','Gold Luxury','Neon Cyber','Dark Marble','Rustic Engraving','Frosted Silver','Royal Sapphire','Rose Gold','Aurora Prism'][i],ru:['Матовый чёрный','Классика','Золотой люкс','Неон','Тёмный мрамор','Гравюра','Матовое серебро','Королевский сапфир','Розовое золото','Северное сияние'][i],price:[450,0,1300,850,950,700,550,800,750,1100][i]})),...tables.map((id,i)=>({id:'table:'+id,kind:'table',name:['Green Felt','Dark Walnut','Black Leather','Emerald Casino','Blue Felt','White Marble','Burgundy Felt','Royal Velvet','Carbon Fiber','Slate Stone','Honey Oak','Midnight Denim'][i],ru:['Зелёный фетр','Орех','Чёрная кожа','Изумруд','Синий фетр','Белый мрамор','Бордовый фетр','Королевский бархат','Карбон','Сланец','Медовый дуб','Тёмный деним'][i],price:[0,500,650,1000,400,850,350,650,800,500,550,400][i]})),...['Silver','Gold','Emerald','Ruby','Ice','Fire','Neon','Royal','Wood','Black Metal','Cosmic','Celestial'].map((name,i)=>({id:'frame:'+i,kind:'frame',name,ru:['Серебро','Золото','Изумруд','Рубин','Лёд','Огонь','Неон','Корона','Дерево','Металл','Космос','Легенда'][i],price:[0,250,450,500,550,650,650,950,350,450,900,1300][i]}))];for(let [k,names] of Object.entries(parts))names.forEach((name,i)=>catalog.push({id:'part:'+k+':'+i,kind:'part',part:k,index:i,name,ru:partNamesRU[k][i],price:i<free[k]?0:100+Math.floor(i/2)*75}));const byId=Object.fromEntries(catalog.map(x=>[x.id,x]));const day=()=>new Date().toISOString().slice(0,10);const week=()=>{let d=new Date(day()+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));return d.toISOString().slice(0,10)};const init=()=>({version:1,coins:300,owned:[],equip:{deck:'original',back:'original',table:'original',frame:'0'},avatar:{...defaultAvatar},history:[],day:null,week:null,streak:0,lastDaily:null,chain:null});function read(){let s=init();try{let a=JSON.parse(localStorage.getItem(KEY)||'null');if(a&&a.version===1){Object.assign(s,a);s.equip={...init().equip,...a.equip};s.avatar=Object.fromEntries(Object.entries(parts).map(([k,list])=>[k,Number.isInteger(a.avatar?.[k])&&a.avatar[k]>=0&&a.avatar[k]<list.length?a.avatar[k]:0]));s.history=Array.isArray(a.history)?a.history:[];s.owned=Array.isArray(a.owned)?a.owned:[];s.coins=Math.max(0,Math.floor(Number(a.coins)||0))}}catch(e){}return s}function write(s){localStorage.setItem(KEY,JSON.stringify(s));window.dispatchEvent(new CustomEvent('cu-economy-change'))}const owns=(s,id)=>!!byId[id]&&(byId[id].price===0||s.owned.includes(id));function preferred(s){let counts={};for(let e of s.history)if(e.kind==='match')counts[e.game]=(counts[e.game]||0)+1;if(!Object.keys(counts).length){for(let i=0;i<localStorage.length;i++){let k=localStorage.key(i),m=/^card-universe-score-v1:([a-z0-9-]+):/.exec(k||'');if(m)try{counts[group(m[1])]=(counts[group(m[1])]||0)+(Number(JSON.parse(localStorage.getItem(k)).rounds)||0)}catch(e){}}}return Object.keys(counts).sort((a,b)=>counts[b]-counts[a])[0]||'durak'}const pretty=g=>({durak:'Durak',uno:'UNO',eights:'Crazy Eights',fish:'Go Fish',war:'War',ochko:'21',blackjack:'Blackjack',nine:'Devyatka',akulina:'Akulina',thousand:'1000',solitaire:'Solitaire',cheat:'Cheat',president:'President',hearts:'Hearts',spades:'Spades',rummy:'Rummy','101':'101'}[g]||g);function group(g){return g.startsWith('durak')?'durak':['classic','mercy','flip','wild','attack','flex','go','junior','party','teams','chaos'].includes(g)?'uno':g}const POLICY_KEY='cu-public-policy-v1';const DEFAULT_POLICY={daily:'balanced',weekly:'balanced',rewardPercent:100,announcement:''};function policy(){try{let v=JSON.parse(localStorage.getItem(POLICY_KEY)||'null')?.data||{};return {...DEFAULT_POLICY,daily:['relaxed','balanced','challenge'].includes(v.daily)?v.daily:'balanced',weekly:['relaxed','balanced','challenge'].includes(v.weekly)?v.weekly:'balanced',rewardPercent:[75,100,125,150].includes(v.rewardPercent)?v.rewardPercent:100,announcement:typeof v.announcement==='string'?v.announcement.slice(0,240):''}}catch(_){return {...DEFAULT_POLICY}}}// Endless quests: each cycle covers ten distinct skills. Targets grow per cycle,
 // with sensible caps on diversity and consecutive-win requirements.
const CHAIN_TYPES=['matches','unoAction','wins','variety','durakDefend','winVariety','solitaireFoundation','fishBook','wildEights','winStreak'];
const GAMES=['durak','uno','eights','fish','war','ochko','blackjack','nine','akulina','thousand','solitaire','cheat','president','hearts','spades','rummy','101'];
const ACTIONS=['unoAction','durakDefend','solitaireFoundation','fishBook','wildEights'];
function chainSpec(level){
 let tier=Math.floor((level-1)/CHAIN_TYPES.length),metric=CHAIN_TYPES[(level-1)%CHAIN_TYPES.length];
 let target={matches:1+2*tier,unoAction:3+2*tier,wins:1+tier,variety:Math.min(5,2+tier),durakDefend:3+3*tier,winVariety:Math.min(4,2+tier),solitaireFoundation:6+4*tier,fishBook:2+tier,wildEights:2+tier,winStreak:Math.min(3,2+Math.floor(tier/2))}[metric];
 const base={matches:15+10*target,unoAction:20+5*target,wins:25+25*target,variety:25+20*target,durakDefend:20+7*target,winVariety:35+30*target,solitaireFoundation:20+5*target,fishBook:25+15*target,wildEights:20+15*target,winStreak:30+35*target}[metric];
 return {metric,target,reward:Math.round(base*policy().rewardPercent/100)};
}
function chainGoal(level){return chainSpec(level).target}
function newChain(level=1,earned=0){return {schema:2,level,...chainSpec(level),progress:0,earned,seen:[]}}
function goodInt(v,min=0){return Number.isSafeInteger(v)&&v>=min}
function normalizeChain(s){
 let c=s.chain;
 if(!c||!goodInt(c.level,1)||!goodInt(c.target,1)||!goodInt(c.progress)||c.progress>=c.target||!goodInt(c.reward,1)||!goodInt(c.earned)){s.chain=newChain();return}
 if(c.schema!==2){ // Keep the currently active v5.5.2 match goal, progress, and reward intact.
  const oldTarget=c.level<=10?c.level:10+Math.ceil((c.level-10)/3);
  if(c.target!==oldTarget){s.chain=newChain(c.level,c.earned);return}
  s.chain={schema:2,level:c.level,metric:'matches',target:c.target,progress:c.progress,reward:c.reward,earned:c.earned,seen:[],legacy:true};return;
 }
 if(!CHAIN_TYPES.includes(c.metric)||(!c.legacy&&(c.metric!==chainSpec(c.level).metric||c.target!==chainGoal(c.level)))||(c.legacy&&c.metric!=='matches')){s.chain=newChain(c.level,c.earned);return}
 if(c.metric==='variety'||c.metric==='winVariety'){
  c.seen=[...new Set(Array.isArray(c.seen)?c.seen.filter(g=>GAMES.includes(g)):[])].slice(0,c.target-1);
  c.progress=c.seen.length;
 }else if(!Array.isArray(c.seen)||c.seen.length)c.seen=[];
}
function chainText(c){let n=c.target;switch(c.metric){
 case 'unoAction':return T('Play '+n+' UNO action cards','Сыграйте '+n+' специальных карт UNO');
 case 'durakDefend':return T('Beat '+n+' cards in Durak','Отбейте '+n+' карт в Дураке');
 case 'solitaireFoundation':return T('Move '+n+' cards to Solitaire foundations','Перенесите '+n+' карт в базовые стопки пасьянса');
 case 'fishBook':return T('Collect '+n+' four-card sets in Go Fish','Соберите '+n+' наборов из 4 карт в Рыбалке');
 case 'wildEights':return T('Play '+n+' wild eights in Crazy Eights','Сыграйте '+n+' восьмёрок в Безумных восьмёрках');
 case 'wins':return T('Win '+n+(n===1?' match':' matches'),'Выиграйте игр: '+n);
 case 'variety':return T('Play '+n+' different game types','Сыграйте в разных играх: '+n);
 case 'winVariety':return T('Win in '+n+' different game types','Победите в разных играх: '+n);
 case 'winStreak':return T('Win '+n+' matches in a row','Выиграйте подряд: '+n);
 default:return T('Finish '+n+(n===1?' match':' matches'),'Завершите игр: '+n);
}}
function chainHint(c){return ({
 matches:T('Any game · Wins or losses count','Любая игра · Любой результат'),
 wins:T('Win in any game, solo or in a party.','Побеждайте в одиночной игре или в компании.'),
 variety:T('Each different game family counts once; variants count as one.','Каждый тип игры один раз; варианты считаются одной игрой.'),
 winVariety:T('Win once in each of several different game families.','Победите по разу в нескольких разных типах игр.'),
 winStreak:T('Any game · A loss or draw resets this goal only.','Любая игра · Поражение или ничья сбрасывает только эту цель.'),
 unoAction:T('Bot UNO · Skip, Reverse, Wild, draw cards and other non-number cards count.','UNO с ботами · Специальные карты, не числовые.'),
 durakDefend:T('Bot Durak · Each successfully covered attack card counts.','Дурак с ботами · Каждая успешно отбитая карта засчитывается.'),
 fishBook:T('Bot Go Fish · Collect four cards of the same rank during play.','Рыбалка с ботами · Собирайте по 4 карты одного ранга.'),
 wildEights:T('Bot Crazy Eights · Play an eight and choose a suit.','Безумные восьмёрки с ботами · Сыграйте восьмёрку и выберите масть.'),
 solitaireFoundation:T('Solitaire · Each new card placed on a foundation counts, even before a win.','Пасьянс · Каждая новая карта в базовой стопке засчитывается до победы.')
 })[c.metric]||''}
function chainIcon(c){return ({matches:'🎯',wins:'🏆',variety:'🌍',winVariety:'🏅',winStreak:'🔥',unoAction:'⚡',durakDefend:'🛡️',solitaireFoundation:'♠️',fishBook:'🐟',wildEights:'8️⃣'})[c.metric]||'🎯'}
const QUEST_GAMES=['durak','uno','eights','fish','nine','akulina','war','blackjack','ochko','101','cheat','president','hearts','spades','rummy','thousand','solitaire'];
function questDestination(s,q,period){
 const specific={unoAction:'uno',durakDefend:'durak',solitaireFoundation:'solitaire',fishBook:'fish',wildEights:'eights'};
 let g=specific[q.metric]||q.game;
 if(!QUEST_GAMES.includes(g)){
  if(q.metric==='variety'||q.metric==='winVariety'){
   const seen=period==='chain'?new Set(q.seen||[]):new Set(s.history.filter(e=>e.kind==='match'&&(period==='day'?e.date===s.day.id:e.date>=s.week.id)&&(q.metric!=='winVariety'||e.won)).map(e=>e.game));
   g=QUEST_GAMES.find(x=>!seen.has(x))||'durak';
  }else {let f=preferred(s);g=QUEST_GAMES.includes(f)?f:'durak'}
 }
 const quest=encodeURIComponent(period==='chain'?'chain':period+':'+q.id);
 const href=g==='uno'?'uno.html?quest='+quest+'#setup':g==='solitaire'?'solitaire.html?quest='+quest:['101','cheat','president','hearts','spades','rummy','thousand'].includes(g)?'party.html?game='+g+'&solo=1&quest='+quest:'library.html?game='+g+'&quest='+quest+'#setup';
 return {game:g,href,label:pretty(g)};
}
function chainLink(c){return questDestination(state(),c,'chain').href}
function activeQuest(param){
 const s=state();if(param==='chain')return {q:s.chain,period:'chain',text:chainText(s.chain),progress:s.chain.progress};
 const [period,id]=String(param||'').split(':');if(!['day','week'].includes(period))return null;
 const q=s[period].quests.find(x=>x.id===id);return q&&!q.claimed?{q,period,text:questText(q),progress:Math.min(q.target,progress(s,q,period))}:null;
}
function advanceChain(s,event){
 let c=s.chain,prev=c.progress;
 if(event.kind==='match'){
  if(c.metric==='matches')c.progress++;
  else if(c.metric==='wins'&&event.won)c.progress++;
  else if((c.metric==='variety'||c.metric==='winVariety')&&(c.metric==='variety'||event.won)&&GAMES.includes(event.game)&&!c.seen.includes(event.game)){c.seen.push(event.game);c.progress=c.seen.length}
  else if(c.metric==='winStreak')c.progress=event.won?c.progress+1:0;
 }else if(event.kind===c.metric&&ACTIONS.includes(event.kind))c.progress++;
 if(c.progress>=c.target){
  s.coins+=c.reward;s.chain=newChain(c.level+1,c.earned+c.reward);
  return {changed:true,completed:{period:'chain',id:'chain-'+c.level,text:T('Level '+c.level+' complete · Next: ','Уровень '+c.level+' пройден · Далее: ')+chainText(s.chain),reward:c.reward,auto:true}};
 }
 return {changed:c.progress!==prev};
}
function action(kind){
 if(!ACTIONS.includes(kind))return false;
 // The caller invokes this only after a legal human move has committed.
 let s=state();if(s.chain.metric!==kind)return false;
 let result=advanceChain(s,{kind});if(!result.changed)return false;
 write(s);if(result.completed)window.dispatchEvent(new CustomEvent('cu-quest-completed',{detail:[result.completed]}));return true;
}
function reset(s){normalizeChain(s);let p=preferred(s),cfg=policy(),recent=s.history.filter(e=>e.kind==='match'&&e.date>=new Date(Date.now()-14*86400000).toISOString().slice(0,10)).length,regular=recent>=8;const q=(id,metric,target,reward,game=null)=>({id,metric,target,reward:Math.round(reward*cfg.rewardPercent/100),game,claimed:false});let dailyTarget=cfg.daily==='relaxed'?2:cfg.daily==='challenge'?4:3;let daily=[q('d1','matches',1,50,p),q('d2','matches',Math.max(1,dailyTarget-1),75),q('d3','matchesOrWin',dailyTarget,100)];if(s.day?.id!==day()){s.day={id:day(),balanceVersion:2,quests:daily}}else if(s.day.balanceVersion!==2){let old=s.day.quests||[];s.day={id:day(),balanceVersion:2,quests:daily.map(x=>old.find(o=>o.id===x.id&&o.claimed)||x)};}if(s.week?.id!==week()){let n=cfg.weekly==='relaxed'?6:cfg.weekly==='challenge'?14:regular?10:8;let wins=cfg.weekly==='challenge'?6:cfg.weekly==='relaxed'?2:regular?4:3;s.week={id:week(),quests:[q('w1','matches',n,500),q('w2','wins',wins,650),q('w3','variety',cfg.weekly==='challenge'?4:3,750)]}}return s}function state(){let s=read(),before=JSON.stringify(s);reset(s);if(before!==JSON.stringify(s)||!localStorage.getItem(KEY))write(s);return s}function progress(s,q,period){let h=s.history.filter(e=>e.kind==='match'&&(period==='day'?e.date===s.day.id:e.date>=s.week.id)&&(!q.game||e.game===q.game));return q.metric==='matchesOrWin'?(h.some(e=>e.won)?q.target:h.length):q.metric==='wins'?h.filter(e=>e.won).length:q.metric==='variety'?new Set(h.map(e=>e.game)).size:h.length}function creditQuest(s,period,q){
 q.claimed=true;s.coins+=q.reward;
 if(period==='day'&&s.day.quests.every(q=>q.claimed)&&s.lastDaily!==day()){
  let yesterday=new Date(Date.now()-86400000).toISOString().slice(0,10);s.streak=s.lastDaily===yesterday?s.streak+1:1;s.lastDaily=day();s.coins+=50;
 }
}
function claim(period,id){if(!['day','week'].includes(period))return false;let s=state(),q=s[period]?.quests.find(q=>q.id===id);if(!q||q.claimed||progress(s,q,period)<q.target)return false;creditQuest(s,period,q);write(s);return true}
// Pure preparation only: the cloud layer verifies the administrator and commits
// the resulting snapshot. This helper never writes local or remote data.
function prepareAdminChange(op){
 if(!op||typeof op!=='object')throw Error('Invalid admin action.');
 let s=reset(read()),before=s.coins,label='';
 if(op.type==='coins'){
  let n=op.amount;
  if(!Number.isSafeInteger(n)||n<1||n>1000000)throw Error('Enter a whole number from 1 to 1,000,000.');
  s.coins+=n;label='Coins granted';
 }else if(op.type==='quest'){
  if(op.period==='chain'){
   let c=s.chain;
   if(op.level!==c.level)throw Error('That endless quest is no longer active. Refresh the list.');
   label='Endless level '+c.level+' completed';
   s.coins+=c.reward;s.chain=newChain(c.level+1,c.earned+c.reward);
  }else if(['day','week'].includes(op.period)){
   let group=s[op.period];
   if(op.periodId!==group.id)throw Error('The quest period has reset. Refresh the list.');
   let q=group.quests.find(x=>x.id===op.id);
   if(!q||q.claimed)throw Error('This quest is not available or has already been claimed.');
   label=(op.period==='day'?'Daily: ':'Weekly: ')+questText(q);creditQuest(s,op.period,q);
  }else throw Error('Invalid quest category.');
 }else throw Error('Invalid admin action.');
 if(!Number.isSafeInteger(s.coins)||s.coins<before)throw Error('Coin balance exceeds the supported limit.');
 return {state:s,added:s.coins-before,label};
}
function record(game,won,id,legacy=false){let s=state();if(s.history.some(e=>e.id===id))return false;const pending=['day','week'].flatMap(period=>s[period].quests.filter(q=>!q.claimed&&progress(s,q,period)<q.target).map(q=>({period,q})));s.history.push({kind:'match',game:group(String(game)),won:!!won,id:String(id),date:day()});let cutoff=new Date(Date.now()-35*86400000).toISOString().slice(0,10);s.history=s.history.filter(e=>e.date>=cutoff).slice(-700);s.coins+=won?25:10;const completed=pending.filter(({period,q})=>progress(s,q,period)>=q.target).map(({period,q})=>({period,id:q.id,text:questText(q),reward:q.reward}));const chainResult=advanceChain(s,{kind:'match',game:group(String(game)),won:!!won});if(chainResult.completed)completed.push(chainResult.completed);write(s);if(completed.length)window.dispatchEvent(new CustomEvent('cu-quest-completed',{detail:completed}));if(!legacy){try{let p=JSON.parse(localStorage.getItem('cu-profile')||'{}');p.games=(Number(p.games)||0)+1;p.wins=(Number(p.wins)||0)+(won?1:0);localStorage.setItem('cu-profile',JSON.stringify(p))}catch(e){}}return true}function buy(id){let s=state(),x=byId[id];if(!x||owns(s,id)||s.coins<x.price)return false;s.coins-=x.price;s.owned.push(id);write(s);return true}function equip(kind,id){let s=state();if(id!=='original'&&!owns(s,(kind==='back'?'deck':kind)+':'+id))return false;if(!['deck','back','table','frame'].includes(kind))return false;s.equip[kind]=id;write(s);return true}function saveAvatar(a){let s=state();for(let k of Object.keys(parts))if(!owns(s,'part:'+k+':'+a[k]))return false;s.avatar={...a};write(s);return true}function questText(q){let name=q.game?' '+pretty(q.game):'';return q.metric==='matchesOrWin'?T('Finish '+q.target+' matches or win 1','Завершите '+q.target+' игр или выиграйте 1'):q.metric==='matches'?T('Finish '+q.target+name+' matches','Завершите '+q.target+' игр'+name):q.metric==='wins'?T('Win '+q.target+' matches','Выиграйте '+q.target+' игр'):T('Play '+q.target+' different game types','Сыграйте в '+q.target+' разных игр')}
window.CUEconomy={KEY,styles,tables,parts,partRU,partLabels,free,catalog,byId,read,state,owns,buy,equip,saveAvatar,record,claim,progress,questText,T,day,week,pretty,policy,chainGoal,chainSpec,chainText,chainHint,chainIcon,chainLink,questDestination,activeQuest,action,prepareAdminChange};})();
