(()=>{'use strict';// 6.6 UI styles: one per card design, each made to match that deck and a table
// texture. [ui id (= deck id), table id, name, Russian name, price]. A bundle sells
// the deck, its table and its UI style together for less (see bundlePrice).
const uiStyles=[['gold-luxury','black-leather','Gold Luxury','Золотой люкс',500],['matte-black','dark-walnut','Matte Black','Матовый чёрный',400],['classic-casino','emerald-casino','Classic Casino','Классика казино',400],['neon-cyber','carbon-fiber','Neon Cyber','Неон',600],['dark-marble','slate-stone','Dark Marble','Тёмный мрамор',500],['rustic-engraving','honey-oak','Rustic Engraving','Гравюра',450],['frosted-silver','white-marble','Frosted Silver','Матовое серебро',450],['royal-sapphire','blue-felt','Royal Sapphire','Королевский сапфир',550],['rose-gold','burgundy-felt','Rose Gold','Розовое золото',550],['aurora-prism','midnight-denim','Aurora Prism','Северное сияние',650]],BUNDLE_OFF=0.7;
const KEY='cu-economy-v1',styles=['matte-black','classic-casino','gold-luxury','neon-cyber','dark-marble','rustic-engraving','frosted-silver','royal-sapphire','rose-gold','aurora-prism'],tables=['green-felt','dark-walnut','black-leather','emerald-casino','blue-felt','white-marble','burgundy-felt','royal-velvet','carbon-fiber','slate-stone','honey-oak','midnight-denim'];const ru=()=>localStorage.getItem('card-universe-app-language')==='ru',T=(a,b)=>ru()?b:(window.CardLocales?CardLocales.t(a):a);const parts={
 face:['Oval','Round','Angular','Soft','Long','Heart','Square','Diamond'],
 hair:['Short','Wavy','Side part','Curly','Long','Bun','Buzz','Spiky','Fade','Afro','Braids','Bob','Curtain','Ponytail','Slick back','Shaved','Textured fringe','French crop','Quiff','Man bun','Pixie cut','Long waves','Locs','Side-swept fringe'],
 hairColor:['Black','Brown','Blonde','Silver','Copper','Purple','Chestnut','Dark blonde','Auburn','Platinum','Blue black','Rose','Ash brown','Strawberry blonde','Ice blue'],
 eyes:['Brown','Blue','Green','Gray','Amber','Hazel','Dark brown','Ice blue','Olive','Violet'],
 skin:['Porcelain','Fair','Tan','Olive','Brown','Deep','Warm ivory','Golden','Rich bronze','Ebony'],
 clothes:['T-shirt','Hoodie','Sweater','Jacket','Royal coat','Cyber suit','Dress shirt','Denim jacket','Blazer','Polo','Turtleneck','Cardigan','Leather jacket'],
 accessory:['None','Glasses','Earrings','Headphones','Crown','Cap','Round glasses','Sunglasses','Studs','Beanie','Chain necklace','Pendant','Headband'],
 background:['Forest','Sky','Rose','Mountains','Galaxy','Gold','Ocean','Sunset','Studio gray','Midnight','Teal','Lavender','Marble','Warm sand'],
 brows:['Natural','Straight','Arched','Thick','Fine','Angled'],
 nose:['Natural','Narrow','Rounded','Broad','Upturned'],
 lips:['Natural','Soft smile','Full','Thin','Wide'],
 facialHair:['Clean shaven','Stubble','Mustache','Goatee','Short beard','Full beard','Circle beard','Chin strap'],
 clothesColor:['Original','Charcoal','Ivory','Navy','Burgundy','Forest','Slate','Sand','Lavender','Rose'],
 details:['None','Freckles','Beauty mark','Rosy cheeks','Light makeup','Eyeliner']
};
const free={face:3,hair:3,hairColor:3,eyes:3,skin:10,clothes:2,accessory:1,background:2,brows:3,nose:3,lips:3,facialHair:2,clothesColor:4,details:2};
const partRU={face:'Лицо',hair:'Волосы',hairColor:'Цвет волос',eyes:'Глаза',skin:'Кожа',clothes:'Одежда',accessory:'Аксессуары',background:'Фон',brows:'Брови',nose:'Нос',lips:'Губы',facialHair:'Борода',clothesColor:'Цвет одежды',details:'Детали'};
const partLabels={face:'Face shape',hair:'Hair style',hairColor:'Hair color',eyes:'Eye color',skin:'Skin tone',clothes:'Clothing',accessory:'Accessories',background:'Background',brows:'Eyebrows',nose:'Nose',lips:'Lips',facialHair:'Facial hair',clothesColor:'Outfit color',details:'Face details'};
const partNamesRU={
 face:['Овал','Круг','Угловатое','Мягкое','Удлинённое','Сердце','Квадрат','Ромб'],
 hair:['Короткие','Волнистые','Боковой пробор','Кудри','Длинные','Пучок','Ёжик','Шипы','Фейд','Афро','Косы','Каре','Шторки','Хвост','Зачёс назад','Бритая голова','Текстурная чёлка','Французский кроп','Кок','Мужской пучок','Пикси','Длинные волны','Локи','Чёлка набок'],
 hairColor:['Чёрный','Коричневый','Блонд','Серебро','Медь','Фиолетовый','Каштан','Тёмный блонд','Рыжий','Платина','Сине-чёрный','Роза','Пепельно-русый','Клубничный блонд','Ледяной голубой'],
 eyes:['Карие','Голубые','Зелёные','Серые','Янтарные','Ореховые','Тёмно-карие','Ледяные','Оливковые','Фиолетовые'],
 skin:['Фарфор','Светлая','Загар','Олива','Коричневая','Тёмная','Слоновая кость','Золотистая','Бронза','Эбен'],
 clothes:['Футболка','Худи','Свитер','Куртка','Королевское пальто','Киберкостюм','Рубашка','Джинсовка','Пиджак','Поло','Водолазка','Кардиган','Кожаная куртка'],
 accessory:['Нет','Очки','Серьги','Наушники','Корона','Кепка','Круглые очки','Солнцезащитные очки','Гвоздики','Шапка','Цепочка','Кулон','Повязка'],
 background:['Лес','Небо','Роза','Горы','Галактика','Золото','Океан','Закат','Серая студия','Полночь','Бирюза','Лаванда','Мрамор','Песок'],
 brows:['Естественные','Прямые','Дуга','Густые','Тонкие','Угловатые'],
 nose:['Естественный','Узкий','Округлый','Широкий','Курносый'],
 lips:['Естественные','Улыбка','Полные','Тонкие','Широкие'],
 facialHair:['Чистое бритьё','Щетина','Усы','Эспаньолка','Короткая борода','Густая борода','Круглая борода','Шкиперская бородка'],
 clothesColor:['Исходный','Уголь','Кремовый','Синий','Бордо','Лесной','Сланец','Песочный','Лаванда','Роза'],
 details:['Нет','Веснушки','Родинка','Румянец','Макияж','Подводка']
};
const defaultAvatar=Object.fromEntries(Object.keys(parts).map(k=>[k,0]));const catalog=[...styles.map((id,i)=>({id:'deck:'+id,kind:'deck',name:['Matte Black','Classic Casino','Gold Luxury','Neon Cyber','Dark Marble','Rustic Engraving','Frosted Silver','Royal Sapphire','Rose Gold','Aurora Prism'][i],ru:['Матовый чёрный','Классика','Золотой люкс','Неон','Тёмный мрамор','Гравюра','Матовое серебро','Королевский сапфир','Розовое золото','Северное сияние'][i],price:[450,0,1300,850,950,700,550,800,750,1100][i]})),...tables.map((id,i)=>({id:'table:'+id,kind:'table',name:['Green Felt','Dark Walnut','Black Leather','Emerald Casino','Blue Felt','White Marble','Burgundy Felt','Royal Velvet','Carbon Fiber','Slate Stone','Honey Oak','Midnight Denim'][i],ru:['Зелёный фетр','Орех','Чёрная кожа','Изумруд','Синий фетр','Белый мрамор','Бордовый фетр','Королевский бархат','Карбон','Сланец','Медовый дуб','Тёмный деним'][i],price:[0,500,650,1000,400,850,350,650,800,500,550,400][i]})),...['Silver','Gold','Emerald','Ruby','Ice','Fire','Neon','Royal','Wood','Black Metal','Cosmic','Celestial'].map((name,i)=>({id:'frame:'+i,kind:'frame',name,ru:['Серебро','Золото','Изумруд','Рубин','Лёд','Огонь','Неон','Корона','Дерево','Металл','Космос','Легенда'][i],price:[0,250,450,500,550,650,650,950,350,450,900,1300][i]})),...uiStyles.map(([id,,name,ru,price])=>({id:'ui:'+id,kind:'ui',name,ru,price})),
// 6.7 Arena season rewards: never sold, paid into the save by the Arena server.
{id:'table:platinum-arena',kind:'table',name:'Platinum Arena',ru:'Платиновая арена',price:0,exclusive:['Arena season reward · Platinum rank','Награда сезона Арены · Платина'],rarity:'legendary'},{id:'table:diamond-arena',kind:'table',name:'Diamond Arena',ru:'Бриллиантовая арена',price:0,exclusive:['Arena season reward · Diamond rank','Награда сезона Арены · Бриллиант'],rarity:'mythic'}];for(let [k,names] of Object.entries(parts))names.forEach((name,i)=>catalog.push({id:'part:'+k+':'+i,kind:'part',part:k,index:i,name,ru:partNamesRU[k][i],price:i<free[k]?0:100+Math.floor(i/2)*75}));const byId=Object.fromEntries(catalog.map(x=>[x.id,x]));
// 7.3 Cosmetic rarities: every catalog item has rarity common|rare|epic|legendary|mythic. It is derived from the catalog
// and never stored in the save, so ids, prices, ownership, equipped items and older apps are unaffected. Rule (rarityOf):
// an item that names its rarity keeps it (season pass, Arena rewards, championship and other module items); an exclusive
// reward without one is Epic; every other item goes by its shop price: free or under 300 coins Common, 300-599 Rare,
// 600-899 Epic, 900-1 299 Legendary, 1 300 and more Mythic (the two flagship items, Gold Luxury cards and the Celestial frame).
// Card backs use the rarity of the deck (or back:) item they come from. rarity.js (window.CURarity) draws it.
const RARITIES=['common','rare','epic','legendary','mythic'];
function rarityOf(x){if(!x)return 'common';if(RARITIES.includes(x.rarity))return x.rarity;if(x.exclusive)return 'epic';const p=Number(x.price)||0;return p>=1300?'mythic':p>=900?'legendary':p>=600?'epic':p>=300?'rare':'common'}
for(const x of catalog)x.rarity=rarityOf(x);
function rarityCount(s,r){const own=new Set(Array.isArray(s&&s.owned)?s.owned:[]),got=new Set();let n=0;for(const x of catalog)if(own.has(x.id)){const t=rarityOf(x);got.add(t);if(t===r)n++}return r==='set'?got.size:n}
// 7.0 extension points. Modules loaded after economy.js (puzzle-core.js, pass-core.js) call
// CUEconomy.extend({items, slots, claims, hook}). items join the catalog; slots are extra equip
// slots (banner, title); claims[type](s, op, api) applies one reward claim to the save s and returns
// {count, achievement} or null when it is not allowed (prepareRewardClaim keeps it pure and the cloud
// path unchanged); hook(s, event) runs inside the same save write for match/quest/login/puzzle events
// and may return {completed, unlocked} like achEvent.
const EXT={claims:{},hooks:[],slots:['deck','back','table','frame','ui']};
function extend(def={}){for(const x of def.items||[])if(x&&x.id&&!byId[x.id]){x.rarity=rarityOf(x);catalog.push(x);byId[x.id]=x}Object.assign(EXT.claims,def.claims||{});if(typeof def.hook==='function')EXT.hooks.push(def.hook);for(const k of def.slots||[])if(!EXT.slots.includes(k))EXT.slots.push(k)}
function fire(s,event,into){const out=into||{completed:[],unlocked:[]};for(const h of EXT.hooks){try{const r=h(s,event);if(r){out.completed.push(...(r.completed||[]));out.unlocked.push(...(r.unlocked||[]))}}catch(e){console.error(e)}}return out}
const day=()=>new Date().toISOString().slice(0,10);const week=()=>{let d=new Date(day()+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));return d.toISOString().slice(0,10)};const init=()=>({version:1,coins:300,owned:[],equip:{deck:'original',back:'original',table:'original',frame:'0',ui:'original'},avatar:{...defaultAvatar},history:[],day:null,week:null,streak:0,lastDaily:null,chain:null});// A stored save that cannot be read is never silently replaced: keep the raw text, and on a
// signed-in device mark the sync as conflicted so the cloud copy is restored instead of overwritten.
function unreadable(raw){try{if(localStorage.getItem(KEY+'-unreadable')!==raw)localStorage.setItem(KEY+'-unreadable',raw);const m=JSON.parse(localStorage.getItem('cu-cloud-sync-v1')||'null');if(m&&m.uid&&!m.conflict){m.conflict=true;localStorage.setItem('cu-cloud-sync-v1',JSON.stringify(m))}}catch(_){}}
function read(raw){let s=init();const stored=raw===undefined?localStorage.getItem(KEY):raw;let a=null;try{a=JSON.parse(stored||'null')}catch(e){a=undefined}if(raw===undefined&&stored&&(!a||typeof a!=='object'||a.version!==1))unreadable(stored);try{if(a&&a.version===1){Object.assign(s,a);s.equip={...init().equip,...a.equip};s.avatar=Object.fromEntries(Object.entries(parts).map(([k,list])=>[k,Number.isInteger(a.avatar?.[k])&&a.avatar[k]>=0&&(a.avatar[k]<list.length||k==='accessory'&&a.avatar[k]>=40&&a.avatar[k]<1000)?a.avatar[k]:0]));s.history=Array.isArray(a.history)?a.history:[];s.owned=Array.isArray(a.owned)?a.owned:[];s.coins=Math.max(0,Math.floor(Number(a.coins)||0));keepAccessory(s);keepSlots(s)}}catch(e){}return s}// 7.0: 6.10 resets an avatar accessory it does not know (season accessories, index 40+) to 0 and saves that. The
// chosen season accessory is also remembered in avatarKeep (a top-level key 6.10 keeps) and put back while it is
// still owned, unless the player changed the accessory in this version (saveAvatar) or picked another one in 6.10.
function keepAccessory(s){const k=s.avatarKeep&&s.avatarKeep.accessory;if(Number.isInteger(k)&&k>=40&&k<1000&&s.avatar.accessory!==k&&s.avatar.accessory!==0)delete s.avatarKeep;else if(Number.isInteger(k)&&k>=40&&k<1000){if(s.avatar.accessory===0&&s.owned.includes('part:accessory:'+k))s.avatar.accessory=k}else delete s.avatarKeep}
// 7.7.2 avatar slots: up to 3 saved avatars in avatarSlots {v:1,active,list:[{name,look}|null ×3]}. s.avatar stays the
// avatar in use (every page, older apps and other players read it), and the active slot always mirrors it. A part
// added in 7.7.2 (index at or past OLD_PARTS) is put back from the active slot when an older app reset it to 0.
const SLOTS=3,OLD_PARTS={hair:16,hairColor:12,facialHair:6};
function validLook(x){if(!x||typeof x!=='object'||Array.isArray(x))return null;return Object.fromEntries(Object.entries(parts).map(([k,list])=>[k,Number.isInteger(x[k])&&x[k]>=0&&(x[k]<list.length||k==='accessory'&&x[k]>=40&&x[k]<1000)?x[k]:0]))}
function slotName(v){return typeof v==='string'?v.replace(/[\u0000-\u001f<>]/g,'').trim().slice(0,18):''}
function keepSlots(s){const a=s.avatarSlots;if(!a||typeof a!=='object'||Array.isArray(a)){delete s.avatarSlots;return}const list=Array.from({length:SLOTS},(_,i)=>{const e=Array.isArray(a.list)?a.list[i]:null,look=e&&validLook(e.look);return look?{name:slotName(e.name),look}:null});const active=Number.isInteger(a.active)&&a.active>=0&&a.active<SLOTS?a.active:0;const cur=list[active];if(cur)for(const [k,old] of Object.entries(OLD_PARTS)){const v=cur.look[k];if(v>=old&&s.avatar[k]===0&&s.owned.includes('part:'+k+':'+v))s.avatar[k]=v}list[active]={name:cur?cur.name:'',look:{...s.avatar}};s.avatarSlots={v:1,active,list}}
function avatarSlots(){const s=state(),a=s.avatarSlots;return a?{active:a.active,list:a.list.map(e=>e&&{name:e.name,look:{...e.look}})}:{active:0,list:[{name:'',look:{...s.avatar}},null,null]}}
function useAvatarSlot(i,from){if(!Number.isInteger(i)||i<0||i>=SLOTS)return false;let s=state();if(!s.avatarSlots)s.avatarSlots={v:1,active:0,list:[{name:'',look:{...s.avatar}},null,null]};const a=s.avatarSlots;a.list[a.active]={name:a.list[a.active]?.name||'',look:{...s.avatar}};const e=a.list[i];let look=e?{...e.look}:{...(from&&validLook(from))||s.avatar};for(const k of Object.keys(parts))if(!owns(s,'part:'+k+':'+look[k]))look[k]=0;a.list[i]={name:e?e.name:'',look};a.active=i;s.avatar={...look};if(!(look.accessory>=40))delete s.avatarKeep;write(s);return true}
function nameAvatarSlot(i,name){if(!Number.isInteger(i)||i<0||i>=SLOTS)return false;let s=state();if(!s.avatarSlots)s.avatarSlots={v:1,active:0,list:[{name:'',look:{...s.avatar}},null,null]};const e=s.avatarSlots.list[i];if(!e)return false;e.name=slotName(name);write(s);return true}
function clearAvatarSlot(i){let s=state();const a=s.avatarSlots;if(!a||!Number.isInteger(i)||i===a.active||!a.list[i])return false;a.list[i]=null;write(s);return true}
function write(s){if(s.avatar&&Number.isInteger(s.avatar.accessory)&&s.avatar.accessory>=40)s.avatarKeep={accessory:s.avatar.accessory};rewardReceipts(s);localStorage.setItem(KEY,JSON.stringify(s));window.dispatchEvent(new CustomEvent('cu-economy-change'))}// 7.6: administrators' own items (admin-items.js, admin:true) are owned only while an administrator is signed in.
const owns=(s,id)=>!!byId[id]&&(byId[id].admin?!!window.CUAdmin?.active():byId[id].price===0&&!byId[id].exclusive||s.owned.includes(id));function preferred(s){let counts={};for(let e of s.history)if(e.kind==='match')counts[e.game]=(counts[e.game]||0)+1;if(!Object.keys(counts).length){for(let i=0;i<localStorage.length;i++){let k=localStorage.key(i),m=/^card-universe-score-v1:([a-z0-9-]+):/.exec(k||'');if(m)try{counts[group(m[1])]=(counts[group(m[1])]||0)+(Number(JSON.parse(localStorage.getItem(k)).rounds)||0)}catch(e){}}}return Object.keys(counts).sort((a,b)=>counts[b]-counts[a])[0]||'durak'}const RU_GAME={durak:'Дурак',eights:'Безумные восьмёрки',fish:'Рыбалка',war:'Пьяница',blackjack:'Блэкджек',nine:'Девятка',akulina:'Акулина',solitaire:'Косынка',cheat:'Верю — не верю',president:'Президент',hearts:'Червы',spades:'Пики',rummy:'Рамми'};
const ruN=(n,one,few,many)=>{const a=Math.abs(n)%100,b=a%10;return a>10&&a<20?many:b===1?one:b>=2&&b<=4?few:many};
const GAME_EXT={};// 7.2: games added through games-meta.js (CUGames.define -> addGame)
const prettyRu=g=>RU_GAME[g]||GAME_EXT[g]?.nameRu||pretty(g);
const pretty=g=>({durak:'Durak',uno:'UNO',eights:'Crazy Eights',fish:'Go Fish',war:'War',ochko:'21',blackjack:'Blackjack',nine:'Devyatka',akulina:'Akulina',thousand:'1000',solitaire:'Solitaire',cheat:'Cheat',president:'President',hearts:'Hearts',spades:'Spades',rummy:'Rummy','101':'101'}[g]||GAME_EXT[g]?.name||g);function group(g){return g.startsWith('durak')?'durak':['classic','mercy','flip','wild','attack','flex','go','junior','party','teams','chaos'].includes(g)?'uno':g}const POLICY_KEY='cu-public-policy-v1';const DEFAULT_POLICY={daily:'balanced',weekly:'balanced',rewardPercent:100,announcement:''};function policy(){try{let v=JSON.parse(localStorage.getItem(POLICY_KEY)||'null')?.data||{};return {...DEFAULT_POLICY,daily:['relaxed','balanced','challenge'].includes(v.daily)?v.daily:'balanced',weekly:['relaxed','balanced','challenge'].includes(v.weekly)?v.weekly:'balanced',rewardPercent:[75,100,125,150].includes(v.rewardPercent)?v.rewardPercent:100,announcement:typeof v.announcement==='string'?v.announcement.slice(0,240):''}}catch(_){return {...DEFAULT_POLICY}}}// Endless quests: each cycle covers ten distinct skills. Targets grow per cycle,
 // with sensible caps on diversity and consecutive-win requirements.
const CHAIN_TYPES=['matches','unoAction','wins','variety','durakDefend','winVariety','solitaireFoundation','fishBook','wildEights','winStreak'];
const GAMES=['durak','uno','eights','fish','war','ochko','blackjack','nine','akulina','thousand','solitaire','cheat','president','hearts','spades','rummy','101'];
const ACTIONS=['unoAction','durakDefend','solitaireFoundation','fishBook','wildEights'];
// Achievement catalogue and lifetime progression. Stored inside the existing account economy snapshot.
const ACH_GROUPS=[
 ['durak','🛡️','Durak','Дурак'],['uno','🌈','UNO','UNO'],['eights','8️⃣','Crazy Eights','Безумные восьмёрки'],['fish','🐟','Go Fish','Рыбалка'],['war','⚔️','War','Война'],['ochko','🎴','21','21'],['blackjack','♦️','Blackjack','Блэкджек'],['nine','9️⃣','Devyatka','Девятка'],['akulina','🌙','Akulina','Акулина'],['thousand','💯','1000','1000'],['solitaire','♠️','Solitaire','Пасьянс'],['cheat','🎭','Cheat','Обман'],['president','👑','President','Президент'],['hearts','♥️','Hearts','Червы'],['spades','♠️','Spades','Пики'],['rummy','🧩','Rummy','Рамми'],['101','🎯','101','101']
];
const ACH_SKILLS=[
 ['unoAction','⚡','Action card artist','Мастер специальных карт','uno','Play {n} UNO action cards (not number cards) in bot UNO.','Сыграйте {n} специальных карт UNO с ботами.'],
 ['durakDefend','🛡️','Unbreakable defense','Крепкая защита','durak','Successfully beat {n} attacking cards in bot Durak.','Отбейте {n} карт в Дураке с ботами.'],
 ['solitaireFoundation','🏛️','Foundation builder','Строитель стопок','solitaire','Place {n} new cards on the foundation piles in Solitaire.','Перенесите {n} новых карт в базовые стопки пасьянса.'],
 ['fishBook','🐠','Four of a kind','Четвёрки','fish','Collect {n} complete sets of four matching cards in bot Go Fish.','Соберите {n} четвёрок в Рыбалке с ботами.'],
 ['wildEights','✨','Suit switcher','Смена масти','eights','Play {n} wild eights and choose a suit in bot Crazy Eights.','Сыграйте {n} восьмёрок и выберите масть в игре с ботами.']
];
const ACH_SETS=[],ACH_BADGES=[],ACH_BY_METRIC={},ACH_TIERS=['Bronze','Silver','Gold','Platinum','Diamond','Legend'],ACH_TIERS_RU=['Бронза','Серебро','Золото','Платина','Алмаз','Легенда'];
const THRESHOLDS=[1,3,5,10,15,25,40,60,90,130,180,250,350,500,750,1000];
const SET_NAMES={games:['Game mastery','Мастерство игр'],skills:['Card skills','Навыки'],journey:['Your journey','Ваш путь'],quests:['Quest milestones','Достижения заданий'],cosmetics:['Collection','Коллекция']};
const ACH_DEFS={
 puzzleSolve:['Solve {n} daily puzzles.','Решите {n} головоломок дня.'],
 puzzleExpert:['Solve {n} expert daily puzzles.','Решите {n} экспертных головоломок дня.'],
 puzzleClean:['Solve {n} daily puzzles without a hint.','Решите {n} головоломок дня без подсказок.'],
 puzzleStreak:['Solve a daily puzzle {n} days in a row.','Решайте головоломку дня {n} дней подряд.'],
 passLevels:['Reach {n} season pass levels in total.','Получите {n} уровней сезонного пропуска.'],
 passComplete:['Reach level 50 of the season pass {n} times.','Дойдите до 50 уровня сезонного пропуска {n} раз.'],
 clubJoin:['Join or create a club.','Вступите в клуб или создайте свой.'],
 clubQuest:['Claim {n} club quest rewards.','Получите {n} наград клубных заданий.'],
 clubPodium:['Finish a weekly club competition in the top 3, {n} times.','Займите с клубом место в тройке недели {n} раз.'],

 matches:['Finish {n} matches in any game. Wins and losses count.','Завершите {n} игр с любым результатом.'],
 wins:['Win {n} matches in any game.','Выиграйте {n} игр.'],
 winStreak:['Win {n} matches in a row. A loss or draw resets the current streak.','Выиграйте {n} игр подряд. Поражение или ничья сбрасывают текущую серию.'],
 activeDays:['Finish a match on {n} different UTC dates. Days do not have to be consecutive.','Завершите игру в {n} разных дней по UTC. Не обязательно подряд.'],
 dailyClaim:['Earn and claim {n} daily quests.','Выполните и получите награды {n} ежедневных заданий.'],
 weeklyClaim:['Earn and claim {n} weekly quests.','Выполните и получите награды {n} еженедельных заданий.'],
 chainComplete:['Finish {n} endless quest levels through play.','Выполните {n} уровней бесконечных заданий в игре.'],
 'owned:deck':['Own {n} paid card styles.','Откройте {n} платных стилей карт.'],
 'owned:table':['Own {n} paid table textures.','Откройте {n} платных столов.'],
 'owned:frame':['Own {n} paid profile frames.','Откройте {n} платных рамок.'],
 'owned:part':['Own {n} paid avatar customizations.','Откройте {n} платных деталей аватара.']
};
for(const [k,ic,en,rn,game,desc,descRU] of ACH_SKILLS)ACH_DEFS[k]=[desc,descRU];
for(const [g,ic,name,rn] of ACH_GROUPS){
 ACH_DEFS['match:'+g]=['Finish {n} '+name+' matches. Any result counts.','Завершите {n} игр: '+rn+'. Любой результат.'];
 ACH_DEFS['win:'+g]=['Win {n} '+name+' matches.','Выиграйте {n} игр: '+rn+'.'];
 ACH_DEFS['streak:'+g]=['Win {n} '+name+' matches in a row. Playing other games does not break this streak.','Выиграйте {n} игр подряд: '+rn+'. Другие игры не прерывают серию.'];
}
const achText=(metric,n)=>T(...(ACH_DEFS[metric]||ACH_DEFS.matches)).replace('{n}',String(n));
function achSet(id,category,icon,name,ruName,steps){
 const x={id,category,icon,name,ru:ruName,badges:[],steps};ACH_SETS.push(x);return x;
}
function achBatch(set,metric,targets,name,ruName,icon=set.icon){
 targets.forEach((target,i)=>{
  const tier=Math.min(5,Math.floor(i*6/targets.length)),id=set.id+'-'+(set.badges.length+1);
  const b={id,set:set.id,metric,target,name:name+' '+(i+1),ru:ruName+' '+(i+1),tier,icon,reward:10+tier*10};
  set.badges.push(b);ACH_BADGES.push(b);(ACH_BY_METRIC[metric]??=[]).push(b);
 });
}
const finish=[1,3,5,10,15,25,40,60,90,125],win=[1,2,4,7,12,20,30,45,70,100];
for(const [g,icon,name,rn] of ACH_GROUPS){
 const x=achSet('game-'+g,'games',icon,name+' mastery',rn+' · мастерство',[
  {metric:'match:'+g,target:3},{metric:'win:'+g,target:4},{metric:'win:'+g,target:7}
 ]);
 if(g==='solitaire'){
  achBatch(x,'win:solitaire',[1,2,3,5,8,12,18,25,35,50,75,100],'Patient victor','Победитель', '🏆');
  achBatch(x,'solitaireFoundation',[5,10,25,50,80,120,200,300,450,650,900,1200],'Stack architect','Архитектор стопок','♠️');
  x.steps=[{metric:'solitaireFoundation',target:25},{metric:'win:solitaire',target:2},{metric:'solitaireFoundation',target:100}];
 }else{
  achBatch(x,'match:'+g,finish,'Table regular','Завсегдатай',icon);
  achBatch(x,'win:'+g,win,'Champion','Чемпион','🏆');
  achBatch(x,'streak:'+g,[2,3,5,8],'Winning run','Серия побед','🔥');
 }
}
for(const [metric,icon,name,rn,g] of ACH_SKILLS){
 const x=achSet('skill-'+metric,'skills',icon,name,rn,[{metric,target:10},{metric:'win:'+g,target:3},{metric,target:30}]);
 achBatch(x,metric,THRESHOLDS,name,rn);
}
for(const [id,icon,name,rn,targets,steps] of [
 ['matches','🃏','Table traveler','Путешественник',[1,5,10,20,35,50,75,100,150,200,300,450,600,800,1000,1500],[{metric:'matches',target:4},{metric:'wins',target:5},{metric:'matches',target:12}]],
 ['wins','🏆','Victory vault','Хранилище побед',[1,3,5,10,20,30,50,75,100,150,200,300,400,500,750,1000],[{metric:'wins',target:3},{metric:'wins',target:6},{metric:'wins',target:10}]],
 ['winStreak','🔥','On a roll','Полоса побед',[2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,20],[{metric:'wins',target:3},{metric:'matches',target:6},{metric:'wins',target:8}]],
 ['activeDays','📆','Card calendar','Календарь игр',[1,2,3,5,7,10,14,21,30,45,60,90,120,180,270,365],[{metric:'activeDays',target:2},{metric:'activeDays',target:3},{metric:'activeDays',target:5}]]
]){let x=achSet('journey-'+id,'journey',icon,name,rn,steps);achBatch(x,id,targets,name,rn)}
for(const [id,icon,name,rn,targets] of [
 ['dailyClaim','☀️','Daily dedication','Ежедневные задания',[1,3,5,10,15,20,30,45,60,90,120,150,200,250,300,365]],
 ['weeklyClaim','📚','Weekly wisdom','Еженедельные задания',[1,2,3,5,7,10,15,20,25,30,40,50,60,75,90,100]],
 ['chainComplete','♾️','Endless explorer','Бесконечный путь',[1,2,3,5,7,10,15,20,25,35,50,65,80,100,125,150]]
]){const x=achSet('quest-'+id,'quests',icon,name,rn,[{metric:id,target:2},{metric:id,target:3},{metric:id,target:5}]);achBatch(x,id,targets,name,rn)}
const cosmeticsSet=achSet('style-vault','cosmetics','💎','Style vault','Коллекция стилей',[{metric:'matches',target:4},{metric:'wins',target:5},{metric:'matches',target:10}]);
for(const [metric,icon,name,rn,targets] of [
 ['owned:deck','🃏','Deck curator','Коллекционер карт',[1,2,3,5,7,9]],
 ['owned:table','🎨','Table curator','Коллекционер столов',[1,2,4,6,9,11]],
 ['owned:frame','🖼️','Frame curator','Коллекционер рамок',[1,2,4,6,9,11]],
 ['owned:part','👤','Avatar curator','Коллекционер деталей',[1,3,7,15,30,60]]
])achBatch(cosmeticsSet,metric,targets,name,rn,icon);
const legacySet=achSet('legacy','journey','⭐','First steps','Первые шаги',[{metric:'matches',target:2},{metric:'wins',target:2},{metric:'matches',target:5}]);
for(const [metric,target,name,rn,icon] of [['matches',1,'First game','Первая игра','🃏'],['wins',1,'First win','Первая победа','🏆'],['wins',5,'Five wins','Пять побед','🏅'],['matches',10,'Ten games','Десять игр','🎴'],['wins',20,'Card master','Мастер карт','👑']]){
 achBatch(legacySet,metric,[target],name,rn,icon);const b=legacySet.badges.at(-1);b.name=name;b.ru=rn;
}
// 7.0 Daily puzzles, the free season pass and player clubs.
// Sets from here on are unknown to 6.10 (see rewardReceipts: their claims are mirrored in rewardReceipts.ext).
const ACH_EXT_FROM=ACH_SETS.length;
const puzzleSet=achSet('puzzles','skills','🧩','Puzzle solver','Решатель головоломок',[{metric:'puzzleSolve',target:10},{metric:'puzzleExpert',target:3},{metric:'puzzleClean',target:15}]);
for(const [metric,targets,name,rn,icon] of [['puzzleSolve',[1,5,15,30,60,100,180,300],'Daily thinker','Мыслитель','🧩'],['puzzleExpert',[1,5,15,40],'Expert solver','Эксперт головоломок','🧠'],['puzzleClean',[1,10,30,75],'No hints needed','Без подсказок','💡'],['puzzleStreak',[3,7,14,30,60,100],'Puzzle streak','Серия головоломок','🔥']])achBatch(puzzleSet,metric,targets,name,rn,icon);
const passSet=achSet('season-pass','quests','🎟️','Season traveller','Путешественник сезонов',[{metric:'passLevels',target:10},{metric:'passLevels',target:25},{metric:'passComplete',target:1}]);
for(const [metric,targets,name,rn,icon] of [['passLevels',[1,5,10,20,35,50,75,100,150],'Season climber','Покоритель сезона','🎟️'],['passComplete',[1,2,3,5],'Season finisher','Сезон пройден','🏁']])achBatch(passSet,metric,targets,name,rn,icon);
const clubSet=achSet('clubs','journey','🛡️','Club spirit','Дух клуба',[{metric:'clubQuest',target:5},{metric:'clubQuest',target:15},{metric:'clubPodium',target:1}]);
for(const [metric,targets,name,rn,icon] of [['clubJoin',[1],'Team player','Командный игрок','🤝'],['clubQuest',[1,5,15,30,60,100],'Club quest hero','Герой клуба','⚑'],['clubPodium',[1,3,10],'Club podium','Клуб на пьедестале','🏆']])achBatch(clubSet,metric,targets,name,rn,icon);
// 7.3 Collector: own items of each rarity. Counted from owned (achValue 'owned:rarity-<tier>', 'owned:rarity-set' = tiers
// with at least one item), so nothing new is stored and the cloud merge (owned is a union) needs no new rule.
Object.assign(ACH_DEFS,{'owned:rarity-common':['Own {n} Common items.','Соберите {n} обычных предметов.'],'owned:rarity-rare':['Own {n} Rare items.','Соберите {n} редких предметов.'],'owned:rarity-epic':['Own {n} Epic items.','Соберите {n} эпических предметов.'],'owned:rarity-legendary':['Own {n} Legendary items.','Соберите {n} легендарных предметов.'],'owned:rarity-mythic':['Own {n} Mythic items.','Соберите {n} мифических предметов.'],'owned:rarity-set':['Own an item of each of the {n} rarities.','Соберите по предмету каждой из {n} редкостей.']});
const collectorSet=achSet('collector','cosmetics','💠','Collector','Коллекционер',[{metric:'matches',target:6},{metric:'wins',target:6},{metric:'matches',target:15}]);
for(const [r,targets,name,rn,icon] of [['common',[1,3,6,10],'Common collector','Собиратель обычных','⚪'],['rare',[1,3,6,10,15],'Rare collector','Собиратель редких','🔷'],['epic',[1,3,6,10],'Epic collector','Собиратель эпических','🟣'],['legendary',[1,2,4,6],'Legendary collector','Собиратель легендарных','⭐'],['mythic',[1,2,3],'Mythic collector','Собиратель мифических','✨']])achBatch(collectorSet,'owned:rarity-'+r,targets,name,rn,icon);
achBatch(collectorSet,'owned:rarity-set',[5],'Full spectrum','Полный спектр','🌈');collectorSet.badges.at(-1).name='Full spectrum';collectorSet.badges.at(-1).ru='Полный спектр';
const ACH_IDS=Object.fromEntries(ACH_BADGES.map(b=>[b.id,b])),ACH_SET_IDS=Object.fromEntries(ACH_SETS.map(x=>[x.id,x]));
const ACH_EXT_SETS=new Set(ACH_SETS.slice(ACH_EXT_FROM).map(x=>x.id));
const ACH_JOINED=new Set(['puzzleSolve','puzzleExpert','puzzleClean','passComplete','matches','wins','winStreak','activeDays','dailyClaim','weeklyClaim','chainComplete',...ACH_SKILLS.map(a=>a[0]),...ACH_GROUPS.flatMap(a=>['match:'+a[0],'win:'+a[0],'streak:'+a[0]])]);
// 7.2 game registry: CUGames.define (games-meta.js) adds each new game to the chain variety list, the quest games and
// destinations, the names and a 'game-<id>' achievement set (like every other game, plus the game's extra lines).
// The new sets count as 7.0+ sets (rewardReceipts.ext), so an older app keeps their claims. Idempotent.
function addGame(m){if(!m||typeof m.id!=='string'||!/^[a-z0-9-]{2,24}$/.test(m.id)||GAME_EXT[m.id]||GAMES.includes(m.id))return false;const g=m.id,name=m.name||g,rn=m.nameRu||name,icon=(m.ach&&m.ach.icon)||m.icon||'🃏',qn=(m.quest&&m.quest.name)||[];GAME_EXT[g]={name:qn[0]||name,nameRu:qn[1]||rn,href:m.href||'party.html?game='+encodeURIComponent(g)+'&solo=1'};GAMES.push(g);QUEST_GAMES.push(g);ACH_GROUPS.push([g,icon,name,rn]);ACH_DEFS['match:'+g]=['Finish {n} '+name+' matches. Any result counts.','Завершите {n} игр: '+rn+'. Любой результат.'];ACH_DEFS['win:'+g]=['Win {n} '+name+' matches.','Выиграйте {n} игр: '+rn+'.'];ACH_DEFS['streak:'+g]=['Win {n} '+name+' matches in a row. Playing other games does not break this streak.','Выиграйте {n} игр подряд: '+rn+'. Другие игры не прерывают серию.'];const x=achSet('game-'+g,'games',icon,name+' mastery',rn+' · мастерство',[{metric:'match:'+g,target:3},{metric:'win:'+g,target:4},{metric:'win:'+g,target:7}]);achBatch(x,'match:'+g,[1,3,5,10,15,25,40,60,90,125],'Table regular','Завсегдатай',icon);achBatch(x,'win:'+g,[1,2,4,7,12,20,30,45,70,100],'Champion','Чемпион','🏆');achBatch(x,'streak:'+g,[2,3,5,8],'Winning run','Серия побед','🔥');for(const e of (m.ach&&m.ach.extra)||[]){if(!e||typeof e.metric!=='string'||!/^[a-zA-Z0-9-]{2,40}$/.test(e.metric)||ACH_BY_METRIC[e.metric]||!Array.isArray(e.targets))continue;ACH_DEFS[e.metric]=e.desc;achBatch(x,e.metric,e.targets,e.name[0],e.name[1],e.icon||icon)}for(const b of x.badges)ACH_IDS[b.id]=b;ACH_SET_IDS[x.id]=x;ACH_EXT_SETS.add(x.id);for(const k of ['match:','win:','streak:'])ACH_JOINED.add(k+g);return true}
// 7.9 Achievement sets added by a module (challenges-core.js): {id, category, group:[en,ru], icon, name, ru, steps,
// lines:[{metric, targets, name, ru, icon, desc:[en,ru]}]}. Like addGame: the set counts as a 7.0+ set (rewardReceipts.ext
// keeps its claims for older apps), its metrics are counted with achEvent({kind:'add'|'max', metric}). Idempotent.
function addAchievements(d){if(!d||typeof d.id!=='string'||!/^[a-z0-9-]{2,32}$/.test(d.id)||ACH_SET_IDS[d.id]||!Array.isArray(d.lines))return false;if(d.category&&!SET_NAMES[d.category]&&Array.isArray(d.group))SET_NAMES[d.category]=d.group;const x=achSet(d.id,d.category||'journey',d.icon||'🏆',d.name||d.id,d.ru||d.name||d.id,Array.isArray(d.steps)?d.steps:[]);for(const e of d.lines){if(!e||typeof e.metric!=='string'||!/^[a-zA-Z0-9-]{2,40}$/.test(e.metric)||ACH_BY_METRIC[e.metric]||!Array.isArray(e.targets))continue;if(Array.isArray(e.desc))ACH_DEFS[e.metric]=e.desc;achBatch(x,e.metric,e.targets,e.name,e.ru||e.name,e.icon||x.icon)}for(const b of x.badges)ACH_IDS[b.id]=b;ACH_SET_IDS[x.id]=x;ACH_EXT_SETS.add(x.id);return true}
// Extra per-game achievement lines (e.g. ginGin): counted once per recorded match by the caller (party.js saveResult).
function countMetric(metric,n=1){if(!ACH_BY_METRIC[metric]||!(n>0))return null;const s=state(),a=achEvent(s,{kind:'add',metric,n:Math.min(1000,Math.floor(n))});write(s);achNotify(a);return a}
function achNumber(n){return Number.isSafeInteger(n)&&n>=0?Math.min(n,1000000000):0}
function achIncrement(a,metric,n=1){a.counts[metric]=achNumber(a.counts[metric])+n}
function achRound(a,e){
 if(!ACH_GROUPS.some(g=>g[0]===e.game))return;
 const g=e.game,won=!!e.won,day=e.date;
 achIncrement(a,'matches');achIncrement(a,'match:'+g);
 if(won){achIncrement(a,'wins');achIncrement(a,'win:'+g)}
 a.current=won?achNumber(a.current)+1:0;
 a.streaks[g]=won?achNumber(a.streaks[g])+1:0;
 a.counts.winStreak=Math.max(achNumber(a.counts.winStreak),a.current);
 a.counts['streak:'+g]=Math.max(achNumber(a.counts['streak:'+g]),a.streaks[g]);
 if(typeof day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(day)&&(!a.lastDay||day>a.lastDay)){a.lastDay=day;achIncrement(a,'activeDays')}
}
function achievementInit(s){
 let a=s.achievements;
 if(!a||a.schema!==1){
  a={schema:1,counts:{},current:0,streaks:{},lastDay:null,claimed:[],collections:{}};
  const past=s.history.filter(e=>e?.kind==='match').slice().sort((a,b)=>String(a.date).localeCompare(String(b.date)));
  for(const e of past)achRound(a,e);
  try{const p=JSON.parse(localStorage.getItem('cu-profile')||'{}');a.counts.matches=Math.max(achNumber(a.counts.matches),achNumber(p.games));a.counts.wins=Math.max(achNumber(a.counts.wins),achNumber(p.wins))}catch(_){}
  a.counts.dailyClaim=(s.day?.quests||[]).filter(q=>q.claimed).length;
  a.counts.weeklyClaim=(s.week?.quests||[]).filter(q=>q.claimed).length;
  a.counts.chainComplete=Math.max(0,achNumber(s.chain?.level)-1);
  if(ACH_SKILLS.some(x=>x[0]===s.chain?.metric))a.counts[s.chain.metric]=achNumber(s.chain.progress);
  s.achievements=a;return a;
 }
 // Older accounts and recovered snapshots may omit individual fields.
 if(!a.counts||typeof a.counts!=='object'||Array.isArray(a.counts))a.counts={};
 if(!a.streaks||typeof a.streaks!=='object'||Array.isArray(a.streaks))a.streaks={};
 if(!Array.isArray(a.claimed))a.claimed=[];
 if(!a.collections||typeof a.collections!=='object'||Array.isArray(a.collections))a.collections={};
 return a;
}
function achValue(s,metric){
 if(metric.startsWith('owned:rarity-'))return rarityCount(s,metric.slice(13));
 if(metric.startsWith('owned:')){const type=metric.slice(6);return catalog.filter(x=>x.kind===type&&x.price>0&&s.owned.includes(x.id)).length}
 return achNumber(s.achievements?.counts?.[metric]);
}
const achSetReward=x=>150+x.badges.length*5;
const achStepReward=i=>[60,110,200][i]||0;
function achCompletion(s,x){
 let unlocked=0,claimed=0,ready=0;
 const claims=new Set(s.achievements?.claimed||[]);
 for(const b of x.badges){const got=claims.has(b.id),ok=got||achValue(s,b.metric)>=b.target;if(ok)unlocked++;if(got)claimed++;else if(ok)ready++}
 return {unlocked,claimed,ready,total:x.badges.length,complete:unlocked===x.badges.length,collectionClaimed:!!s.achievements?.collections?.[x.id],reward:achSetReward(x)}
}
function achSummary(s){
 let unlocked=0,claimed=0,ready=0,collections=0,complete=0,available=0;
 for(const x of ACH_SETS){let v=achCompletion(s,x);unlocked+=v.unlocked;claimed+=v.claimed;ready+=v.ready;if(v.collectionClaimed)collections++;if(v.complete)complete++;if(v.complete&&!v.collectionClaimed)available++}
 return {unlocked,claimed,ready,collections,complete,available,total:ACH_BADGES.length,setTotal:ACH_SETS.length};
}
function achClaim(setId,badgeId=null){return claimRewardLocal({type:'badge',setId,badgeId})}
function achClaimCollection(id){return claimRewardLocal({type:'collection',id}).ok}
function achSpecial(s,id){
 const x=ACH_SET_IDS[id],r=s.achievements?.collections?.[id];
 if(!x||!r||!Number.isInteger(r.stage)||r.stage<0||r.stage>=x.steps.length)return null;
 const step=x.steps[r.stage];
 return {id,level:r.stage+1,metric:step.metric,target:step.target,progress:Math.min(achNumber(r.progress),step.target),reward:achStepReward(r.stage),game:achGame(step.metric),text:achText(step.metric,step.target),set:x};
}
function achGame(metric){
 if(metric.includes(':')&&!metric.startsWith('owned:'))return metric.split(':')[1];
 return ACH_SKILLS.find(x=>x[0]===metric)?.[4]||null;
}
function achSpecialList(s){return ACH_SETS.filter(x=>s.achievements?.collections?.[x.id]).map(x=>({set:x,stage:achNumber(s.achievements.collections[x.id].stage),active:achSpecial(s,x.id)}))}
function achEvent(s,event){
 let a=achievementInit(s),before={...a.counts},old=event.oldOwned||{},completed=[];
 if(event.kind==='match')achRound(a,event);else if(event.kind==='max'&&ACH_BY_METRIC[event.metric])a.counts[event.metric]=Math.max(achNumber(a.counts[event.metric]),achNumber(event.value));else if(event.kind==='add'&&ACH_BY_METRIC[event.metric])achIncrement(a,event.metric,achNumber(event.n));
 else if(ACH_JOINED.has(event.kind))achIncrement(a,event.kind);
 // Measure only newly earned values. Even when a step completes, the remaining
 // amount does not spill into a later stage of that same line.
 for(const [id,line] of Object.entries(a.collections)){
  const q=achSpecial(s,id);if(!q)continue;
  let delta=achValue(s,q.metric)-(q.metric.startsWith('owned:')?achNumber(old[q.metric]):achNumber(before[q.metric]));
  if(delta<=0)continue;
  line.progress=Math.min(q.target,achNumber(line.progress)+delta);
  if(line.progress>=q.target){
   if(!Number.isSafeInteger(s.coins+q.reward))continue;
   s.coins+=q.reward;line.stage++;line.progress=0;
   completed.push({period:'special',id:id+'-'+q.level,text:T(q.set.name,q.set.ru)+' · '+T('Stage ','Этап ')+q.level,reward:q.reward,auto:true});
  }
 }
 const unlocked=[];
 for(const metric of new Set([...Object.keys(a.counts),...Object.keys(old)])){
  const prev=metric.startsWith('owned:')?achNumber(old[metric]):achNumber(before[metric]),now=achValue(s,metric);
  if(now<=prev)continue;
  for(const b of ACH_BY_METRIC[metric]||[])if(prev<b.target&&now>=b.target&&!a.claimed.includes(b.id))unlocked.push(b);
 }
 return {completed,unlocked};
}
function achNotify(result){
 if(result?.completed?.length)window.dispatchEvent(new CustomEvent('cu-quest-completed',{detail:result.completed}));
 if(result?.unlocked?.length)window.dispatchEvent(new CustomEvent('cu-achievement-unlocked',{detail:result.unlocked.map(b=>({id:b.id,text:T(b.name,b.ru),reward:b.reward,icon:b.icon}))}));
}
// Durable reward receipts share the same atomic save as the wallet. A receipt
// repairs only claim flags; it never adds coins when it is replayed.
function rewardReceipts(s){
 const r=s.rewardReceipts&&s.rewardReceipts.schema===1?s.rewardReceipts:{schema:1,badges:[],collections:{},day:null,week:null};
 const a=s.achievements;
 if(!a)return r;
 // 7.0: an older app (6.10) keeps only the badges and collections it knows in achievements.claimed,
 // achievements.collections and the receipts below, but it keeps this object and its unknown keys. So the
 // receipts of newer sets are mirrored in r.ext {badges, collections} and joined back on every read; ids this
 // version does not know either (a later app's) stay in ext untouched. Claims only ever grow.
 const ext=r.ext&&typeof r.ext==='object'&&!Array.isArray(r.ext)?r.ext:{};
 const extBadges=(Array.isArray(ext.badges)?ext.badges:[]).filter(id=>typeof id==='string'&&id.length<=40);
 const extSets=ext.collections&&typeof ext.collections==='object'&&!Array.isArray(ext.collections)?ext.collections:{};
 const bids=new Set([...(Array.isArray(r.badges)?r.badges:[]),...(Array.isArray(a.claimed)?a.claimed:[]),...extBadges].filter(id=>!!ACH_IDS[id]));
 r.badges=[...bids].sort();a.claimed=[...r.badges];
 const sets={};
 const add=(id,v)=>{
  const x=ACH_SET_IDS[id];if(!x||!v||!Number.isInteger(v.stage)||v.stage<0||v.stage>x.steps.length)return;
  const stage=v.stage,progress=stage===x.steps.length?0:Math.min(achNumber(v.progress),x.steps[stage].target-1);
  const old=sets[id];if(!old||stage>old.stage||stage===old.stage&&progress>old.progress)sets[id]={stage,progress};
 };
 for(const [id,v] of Object.entries(r.collections||{}))add(id,v);
 for(const [id,v] of Object.entries(a.collections||{}))add(id,v);
 for(const [id,v] of Object.entries(extSets))add(id,v);
 r.collections=Object.fromEntries(Object.keys(sets).sort().map(id=>[id,sets[id]]));
 a.collections=Object.fromEntries(Object.entries(r.collections).map(([id,v])=>[id,{...v}]));
 const keepSets=Object.fromEntries(Object.entries(extSets).filter(([id,v])=>!ACH_SET_IDS[id]&&/^[a-z0-9-]{1,32}$/.test(id)&&v&&typeof v==='object'));
 for(const id of Object.keys(sets))if(ACH_EXT_SETS.has(id))keepSets[id]={...sets[id]};
 r.ext={badges:[...new Set([...extBadges.filter(id=>!ACH_IDS[id]),...r.badges.filter(id=>ACH_EXT_SETS.has(ACH_IDS[id].set))])].sort(),collections:Object.fromEntries(Object.keys(keepSets).sort().map(id=>[id,keepSets[id]]))};
 for(const period of ['day','week']){
  const group=s[period];if(!group?.id||!Array.isArray(group.quests))continue;
  const ids=new Set(r[period]?.id===group.id&&Array.isArray(r[period].ids)?r[period].ids:[]);
  for(const q of group.quests)if(q.claimed)ids.add(q.id);
  for(const q of group.quests)if(ids.has(q.id))q.claimed=true;
  r[period]={id:group.id,ids:group.quests.filter(q=>ids.has(q.id)).map(q=>q.id).sort()};
 }
 s.rewardReceipts=r;return r;
}
// Recover reward flags from a pre-hotfix, owner-matched copy only if the entire
// economic snapshot (including coin balance) matches except for reward flags.
// A different balance or activity is ambiguous and is never silently merged.
function recoverRewardReceipts(currentRaw,previousRaw,confirmed=false){
 try{
  const current=JSON.parse(currentRaw),previous=JSON.parse(previousRaw);
  if(current?.version!==1||previous?.version!==1||!previous.achievements&&!previous.rewardReceipts)return null;
  if(!current.achievements&&!confirmed)return null;
  const canonicalValue=v=>v===null||typeof v!=='object'?v:Array.isArray(v)?v.map(canonicalValue):Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonicalValue(v[k])]));
  function fingerprint(v){let x=JSON.parse(JSON.stringify(v));delete x.rewardReceipts;delete x.achievements.claimed;delete x.achievements.collections;for(const p of ['day','week'])for(const q of x[p]?.quests||[])delete q.claimed;return JSON.stringify(canonicalValue(x))}
  if(!confirmed&&fingerprint(current)!==fingerprint(previous))return null;
  achievementInit(current);achievementInit(previous);rewardReceipts(current);rewardReceipts(previous);
  const before=JSON.stringify(current.rewardReceipts);
  current.achievements.claimed.push(...previous.rewardReceipts.badges);
  for(const [id,v] of Object.entries(previous.rewardReceipts.collections)){const old=current.achievements.collections[id];if(!old||v.stage>old.stage||v.stage===old.stage&&v.progress>old.progress)current.achievements.collections[id]={...v}}
  for(const p of ['day','week'])if(current[p]?.id===previous.rewardReceipts[p]?.id){const ids=new Set(previous.rewardReceipts[p].ids);for(const q of current[p].quests)if(ids.has(q.id))q.claimed=true}
  rewardReceipts(current);
  return before===JSON.stringify(current.rewardReceipts)?null:JSON.stringify(current);
 }catch(_){return null}
}
function prepareRewardClaim(op,raw){
 const s=reset(read(raw)),a=s.achievements,before=s.coins;
 const fail=()=>({ok:false,count:0,reward:0,message:'This reward is not available or was already claimed.'});
 let count=0,achievement=null;
 if(op?.type==='badge'){
  const set=op.setId===null?null:ACH_SET_IDS[op.setId];
  if(op.setId!==null&&!set)return fail();
  const claimed=new Set(a.claimed);
  for(const b of set?set.badges:ACH_BADGES){
   if(op.badgeId&&op.badgeId!==b.id||claimed.has(b.id)||achValue(s,b.metric)<b.target)continue;
   claimed.add(b.id);s.coins+=b.reward;count++;
  }
  if(!count)return fail();a.claimed=[...claimed];
 }else if(op?.type==='collection'){
  const x=ACH_SET_IDS[op.id];if(!x||!achCompletion(s,x).complete||a.collections[op.id])return fail();
  a.collections[op.id]={stage:0,progress:0};s.coins+=achSetReward(x);count=1;
 }else if(op?.type==='quest'){
  if(!['day','week'].includes(op.period)||op.periodId&&op.periodId!==s[op.period]?.id)return fail();
  const q=s[op.period]?.quests.find(q=>q.id===op.id);
  if(!q||q.claimed||progress(s,q,op.period)<q.target)return fail();
  creditQuest(s,op.period,q);achievement=achEvent(s,{kind:op.period==='day'?'dailyClaim':'weeklyClaim'});count=1;
 }else if(op?.type==='login'){
  const info=loginInfo(s);if(info.claimed)return {...fail(),message:'Today’s reward is already claimed. Come back tomorrow.'};
  const streak=info.streak+1;s.coins+=info.reward;fire(s,{kind:'login'});s.login={last:info.today,streak,best:Math.max(info.best,streak),total:info.total+1,got:info.reward};count=1;
 }else if(op&&Object.prototype.hasOwnProperty.call(EXT.claims,op.type)){const x=EXT.claims[op.type](s,op,{achEvent,fire,day,week,owns,byId});if(!x)return fail();count=x.count||1;achievement=x.achievement||null}else return fail();
 if(!Number.isSafeInteger(s.coins)||s.coins<before)return fail();
 rewardReceipts(s);
 return {ok:true,count,reward:s.coins-before,state:s,achievement};
}
function claimRewardLocal(op){
 const r=prepareRewardClaim(op);if(!r.ok)return r;
 write(r.state);achNotify(r.achievement);return {ok:true,count:r.count,reward:r.reward};
}

const Achievements={sets:ACH_SETS,badges:ACH_BADGES,groups:SET_NAMES,tiers:ACH_TIERS,tiersRU:ACH_TIERS_RU,text:achText,value:achValue,summary:achSummary,completion:achCompletion,claim:achClaim,claimAll:()=>achClaim(null),claimCollection:achClaimCollection,special:achSpecial,specialList:achSpecialList,game:achGame,setReward:achSetReward,stepReward:achStepReward};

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
 case 'unoAction':return T('Play '+n+' UNO action cards','Сыграйте '+n+' '+ruN(n,'специальную карту','специальные карты','специальных карт')+' UNO');
 case 'durakDefend':return T('Beat '+n+' cards in Durak','Отбейте '+n+' '+ruN(n,'карту','карты','карт')+' в Дураке');
 case 'solitaireFoundation':return T('Move '+n+' cards to Solitaire foundations','Перенесите '+n+' '+ruN(n,'карту','карты','карт')+' в базовые стопки пасьянса');
 case 'fishBook':return T('Collect '+n+' four-card sets in Go Fish','Соберите '+n+' '+ruN(n,'набор','набора','наборов')+' из 4 карт в Рыбалке');
 case 'wildEights':return T('Play '+n+' wild eights in Crazy Eights','Сыграйте '+n+' '+ruN(n,'восьмёрку','восьмёрки','восьмёрок')+' в Безумных восьмёрках');
 case 'wins':return T('Win '+n+(n===1?' match':' matches'),'Выиграйте '+n+' '+ruN(n,'партию','партии','партий'));
 case 'variety':return T('Play '+n+' different game types','Сыграйте в разных играх: '+n);
 case 'winVariety':return T('Win in '+n+' different game types','Победите в разных играх: '+n);
 case 'winStreak':return T('Win '+n+' matches in a row','Выиграйте '+n+' '+ruN(n,'партию','партии','партий')+' подряд');
 default:return T('Finish '+n+(n===1?' match':' matches'),'Завершите '+n+' '+ruN(n,'партию','партии','партий'));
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
 const href=g==='uno'?'uno.html?quest='+quest+'#setup':g==='solitaire'?'solitaire.html?quest='+quest:['101','cheat','president','hearts','spades','rummy','thousand'].includes(g)?'party.html?game='+g+'&solo=1&quest='+quest:GAME_EXT[g]?GAME_EXT[g].href+'&quest='+quest:'library.html?game='+g+'&quest='+quest+'#setup';
 return {game:g,href,label:pretty(g)};
}
function chainLink(c){return questDestination(state(),c,'chain').href}
function activeQuest(param){
 const s=state();if(param==='chain')return {q:s.chain,period:'chain',text:chainText(s.chain),progress:s.chain.progress};
 const [period,id]=String(param||'').split(':');if(period==='special'){let q=achSpecial(s,id);return q?{q,period,text:q.text,progress:q.progress}:null}if(!['day','week'].includes(period))return null;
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
 let s=state(),achievement=achEvent(s,{kind}),result=advanceChain(s,{kind});fire(s,{kind},achievement);
 if(result.completed){let more=achEvent(s,{kind:'chainComplete'});achievement.completed.push(...more.completed);achievement.unlocked.push(...more.unlocked)}
 write(s);if(result.completed)window.dispatchEvent(new CustomEvent('cu-quest-completed',{detail:[result.completed]}));achNotify(achievement);return !!result.changed;
}
// A quest names only games this app knows (a save from a newer app may prefer a game not shipped here).
const known=g=>GAMES.includes(g)?g:'durak';
function reset(s){normalizeChain(s);let p=known(preferred(s)),cfg=policy(),recent=s.history.filter(e=>e.kind==='match'&&e.date>=new Date(Date.now()-14*86400000).toISOString().slice(0,10)).length,regular=recent>=8;const q=(id,metric,target,reward,game=null)=>({id,metric,target,reward:Math.round(reward*cfg.rewardPercent/100),game,claimed:false});let dailyTarget=cfg.daily==='relaxed'?2:cfg.daily==='challenge'?4:3;let daily=[q('d1','matches',1,50,p),q('d2','matches',Math.max(1,dailyTarget-1),75),q('d3','matchesOrWin',dailyTarget,100)];if(s.day?.id!==day()){s.day={id:day(),balanceVersion:2,quests:daily}}else if(s.day.balanceVersion!==2){let old=s.day.quests||[];s.day={id:day(),balanceVersion:2,quests:daily.map(x=>old.find(o=>o.id===x.id&&o.claimed)||x)};}if(s.week?.id!==week()){let n=cfg.weekly==='relaxed'?6:cfg.weekly==='challenge'?14:regular?10:8;let wins=cfg.weekly==='challenge'?6:cfg.weekly==='relaxed'?2:regular?4:3;s.week={id:week(),quests:[q('w1','matches',n,500),q('w2','wins',wins,650),q('w3','variety',cfg.weekly==='challenge'?4:3,750)]}}achievementInit(s);rewardReceipts(s);return s}function state(){let s=read(),before=JSON.stringify(s);reset(s);if(before!==JSON.stringify(s)||!localStorage.getItem(KEY))write(s);return s}function progress(s,q,period){let h=s.history.filter(e=>e.kind==='match'&&(period==='day'?e.date===s.day.id:e.date>=s.week.id)&&(!q.game||e.game===q.game));return q.metric==='matchesOrWin'?(h.some(e=>e.won)?q.target:h.length):q.metric==='wins'?h.filter(e=>e.won).length:q.metric==='variety'?new Set(h.map(e=>e.game)).size:h.length}function creditQuest(s,period,q){fire(s,{kind:'quest',period,id:q.id});
 q.claimed=true;s.coins+=q.reward;
 if(period==='day'&&s.day.quests.every(q=>q.claimed)&&s.lastDaily!==day()){
  let yesterday=new Date(Date.now()-86400000).toISOString().slice(0,10);s.streak=s.lastDaily===yesterday?s.streak+1:1;s.lastDaily=day();s.coins+=50;
 }
}
function claim(period,id){return claimRewardLocal({type:'quest',period,id}).ok}
// 6.7 Daily login reward: one claim per UTC day. Claiming on consecutive days
// builds a streak; the reward grows over a 7-day cycle (day 7 is the big one),
// then the cycle starts again while the streak keeps counting. Missing a day
// resets the streak to day 1.
// 6.8 App tour: remembered in the save (so it follows the account) as well as
// on the device (tour.js keeps its own device flag that sign-out never clears).
function tourDone(s=read()){return !!(s&&s.tour&&typeof s.tour.done==='string')}
function markTour(){const s=state();if(tourDone(s))return;s.tour={v:1,done:new Date().toISOString()};write(s)}
const LOGIN_REWARDS=[50,75,100,125,150,200,400];
function loginInfo(s=state()){
 const today=day(),yesterday=new Date(Date.parse(today+'T00:00:00Z')-86400000).toISOString().slice(0,10),l=s.login&&typeof s.login==='object'?s.login:{};
 const claimed=l.last===today,alive=claimed||l.last===yesterday,streak=alive&&Number.isSafeInteger(l.streak)&&l.streak>0?l.streak:0;
 const next=claimed?streak+1:streak+1,cycleDay=((next-1)%7)+1,scale=policy().rewardPercent/100;
 return {today,claimed,streak,best:Math.max(streak,Number.isSafeInteger(l.best)?l.best:0),total:Number.isSafeInteger(l.total)?l.total:0,
  day:claimed?((streak-1)%7)+1:cycleDay,nextDay:cycleDay,rewards:LOGIN_REWARDS.map(n=>Math.round(n*scale)),reward:Math.round(LOGIN_REWARDS[cycleDay-1]*scale)}
}
// Pure preparation only: the cloud layer verifies the administrator and commits
// the resulting snapshot. This helper never writes local or remote data.
const ADMIN_COINS=10000000;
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
 }else if(op.type==='topup'){
  // 7.6 unlimited coins: fill the administrator's wallet up to ADMIN_COINS (never lowers it).
  if(s.coins>=ADMIN_COINS)throw Error('Your coins are already full.');
  s.coins=ADMIN_COINS;label='Coins filled up';
 }else if(op.type==='unlockAll'){
  // 7.6: every item in the game (shop, seasons, boxes, Arena rewards) joins the administrator's collection.
  // Trophies stay earned-only; the administrators' own items need no unlocking.
  const add=catalog.filter(x=>!x.admin&&x.kind!=='trophy'&&!owns(s,x.id)).map(x=>x.id);
  if(!add.length)throw Error('You already own everything.');
  s.owned=[...s.owned,...add];label='Unlocked '+add.length+' items';
 }else throw Error('Invalid admin action.');
 if(!Number.isSafeInteger(s.coins)||s.coins<before)throw Error('Coin balance exceeds the supported limit.');
 rewardReceipts(s);return {state:s,added:s.coins-before,label};
}
function record(game,won,id,legacy=false){let s=state();if(s.history.some(e=>e.id===id))return false;const pending=['day','week'].flatMap(period=>s[period].quests.filter(q=>!q.claimed&&progress(s,q,period)<q.target).map(q=>({period,q})));s.history.push({kind:'match',game:group(String(game)),won:!!won,id:String(id),date:day()});let cutoff=new Date(Date.now()-35*86400000).toISOString().slice(0,10);s.history=s.history.filter(e=>e.date>=cutoff).slice(-700);s.coins+=won?25:10;const completed=pending.filter(({period,q})=>progress(s,q,period)>=q.target).map(({period,q})=>({period,id:q.id,text:questText(q),reward:q.reward}));const event={kind:'match',game:group(String(game)),won:!!won,date:day()},ach=achEvent(s,event),chainResult=advanceChain(s,event);fire(s,{...event,id:String(id)},ach);if(chainResult.completed){completed.push(chainResult.completed);const more=achEvent(s,{kind:'chainComplete'});ach.completed.push(...more.completed);ach.unlocked.push(...more.unlocked)}write(s);achNotify(ach);if(completed.length)window.dispatchEvent(new CustomEvent('cu-quest-completed',{detail:completed}));if(!legacy){try{let p=JSON.parse(localStorage.getItem('cu-profile')||'{}');p.games=(Number(p.games)||0)+1;p.wins=(Number(p.wins)||0)+(won?1:0);localStorage.setItem('cu-profile',JSON.stringify(p))}catch(e){}}return true}
// 7.4 custom games are unranked: a finished custom game pays 5 coins, for at most 10 games a day (CUSTOM_DAILY), and never counts
// for quests, achievements, chains, streaks or match statistics. Its history entry (kind 'custom') only enforces the daily cap.
const CUSTOM_COINS=5,CUSTOM_DAILY=10;function recordCustom(id,won,rules){let s=state();id=String(id);if(s.history.some(e=>e.id===id))return false;const today=day(),n=s.history.filter(e=>e.kind==='custom'&&e.date===today).length;s.history.push({kind:'custom',game:'custom',won:!!won,id,date:today});let cutoff=new Date(Date.now()-35*86400000).toISOString().slice(0,10);s.history=s.history.filter(e=>e.date>=cutoff).slice(-700);const pay=n<CUSTOM_DAILY?CUSTOM_COINS:0;s.coins+=pay;
// 7.9: hooks see a finished custom game too (challenges-core.js pays this week's game modes, which are custom rules).
const ach=rules&&typeof rules==='object'?fire(s,{kind:'custom',id,won:!!won,rules,date:today}):null;write(s);if(ach)achNotify(ach);return pay}function buy(id){let s=state(),x=byId[id];if(!x||x.exclusive||owns(s,id)||s.coins<x.price)return false;let metric='owned:'+x.kind,oldOwned={[metric]:achValue(s,metric)};for(const m of ['owned:rarity-'+rarityOf(x),'owned:rarity-set'])oldOwned[m]=achValue(s,m);s.coins-=x.price;s.owned.push(id);const a=achEvent(s,{kind:'purchase',oldOwned});write(s);achNotify(a);return true}
const bundles=uiStyles.map(([id,table,name,ru])=>({id:'bundle:'+id,name,ru,items:['deck:'+id,'table:'+table,'ui:'+id],equip:{deck:id,back:id,table,ui:id}}));
// Price of a bundle for this save: the items not owned yet, at BUNDLE_OFF of their
// shop price (free items cost nothing either way). 0 when everything is owned.
function bundleMissing(s,b){return b.items.filter(i=>byId[i]&&!owns(s,i))}
function bundlePrice(s,b){return Math.round(bundleMissing(s,b).reduce((n,i)=>n+byId[i].price,0)*BUNDLE_OFF/10)*10}
function buyBundle(bid){let s=state(),b=bundles.find(x=>x.id===bid);if(!b)return false;let missing=bundleMissing(s,b),price=bundlePrice(s,b);if(s.coins<price)return false;let oldOwned={};for(const i of missing)for(const m of ['owned:'+byId[i].kind,'owned:rarity-'+rarityOf(byId[i]),'owned:rarity-set'])if(!(m in oldOwned))oldOwned[m]=achValue(s,m);s.coins-=price;for(const i of missing)s.owned.push(i);Object.assign(s.equip,b.equip);const a=missing.length?achEvent(s,{kind:'purchase',oldOwned}):null;write(s);if(a)achNotify(a);return true}
function equip(kind,id){let s=state();if(id!=='original'&&!(owns(s,(kind==='back'?'deck':kind)+':'+id)||(kind==='back'&&owns(s,'back:'+id))))return false;if(!EXT.slots.includes(kind))return false;s.equip[kind]=id;write(s);return true}function saveAvatar(a){let s=state();for(let k of Object.keys(parts))if(!owns(s,'part:'+k+':'+a[k]))return false;s.avatar={...a};if(!s.avatarSlots)s.avatarSlots={v:1,active:0,list:[null,null,null]};{const e=s.avatarSlots.list[s.avatarSlots.active];s.avatarSlots.list[s.avatarSlots.active]={name:e?e.name:'',look:{...a}}}if(!(a.accessory>=40))delete s.avatarKeep;write(s);return true}function questText(q){let n=q.target,name=q.game?' '+pretty(q.game):'',P=ruN(n,'партию','партии','партий');return q.metric==='matchesOrWin'?T('Finish '+n+' matches or win 1','Завершите '+n+' '+P+' или выиграйте 1'):q.metric==='matches'?T('Finish '+n+name+(n===1?' match':' matches'),'Завершите '+n+' '+P+(q.game?' в '+prettyRu(q.game):'')):q.metric==='wins'?T('Win '+n+(n===1?' match':' matches'),'Выиграйте '+n+' '+P):T('Play '+n+' different game types','Сыграйте в '+n+' '+ruN(n,'разную игру','разные игры','разных игр'))}
// 7.0 Server-corrected clock for season and puzzle days (pass-core.js, puzzle-core.js): cu-backend's api.now
// (the device clock plus the offset measured on every API answer) once the account connection is ready, so a
// device clock set ahead cannot move a signed-in account into a later season or day. Device clock until then.
let clockApi=null,clockBound=false;
function bindClock(){clockBound=true;try{const c=window.CUCloud&&window.CUCloud.connection;if(c&&typeof c.then==='function')c.then(sdk=>{if(sdk&&sdk.api&&typeof sdk.api.now==='function')clockApi=sdk.api},()=>{})}catch(_){}}
function serverNow(){if(!clockApi&&!clockBound&&window.CUCloud)bindClock();try{if(clockApi){const t=Number(clockApi.now());if(Number.isFinite(t))return t}}catch(_){}return Date.now()}
try{window.addEventListener('cu-auth-connection',bindClock);if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bindClock,{once:true})}catch(_){}
window.CUEconomy={now:serverNow,addGame,addAchievements,countMetric,games:()=>GAMES.slice(),extend,fire,achEvent,write,tourDone,markTour,loginInfo,LOGIN_REWARDS,Achievements,prepareRewardClaim,claimRewardLocal,recoverRewardReceipts,notifyReward:achNotify,KEY,styles,tables,parts,partRU,partLabels,free,catalog,byId,RARITIES,rarityOf,rarityCount,read,state,owns,buy,equip,uiStyles,bundles,bundlePrice,bundleMissing,buyBundle,saveAvatar,avatarSlots,useAvatarSlot,nameAvatarSlot,clearAvatarSlot,AVATAR_SLOTS:SLOTS,record,recordCustom,claim,progress,questText,T,day,week,pretty,policy,chainGoal,chainSpec,chainText,chainHint,chainIcon,chainLink,questDestination,activeQuest,action,prepareAdminChange,ADMIN_COINS};if(window.CUGames&&CUGames.all)for(const m of CUGames.all())addGame(m);})();

// Ask the browser once to keep this site's storage, so saved progress is not cleared when the device runs low on space.
(()=>{try{if(!navigator.storage?.persist||localStorage.getItem('cu-storage-persist'))return;const ask=()=>{try{if(localStorage.getItem('cu-storage-persist'))return;localStorage.setItem('cu-storage-persist','1');navigator.storage.persisted().then(p=>p||navigator.storage.persist()).catch(()=>{})}catch(_){}};window.addEventListener('cu-economy-change',ask,{once:true})}catch(_){}})();
// 7.2: the game registry (games-meta.js) follows economy.js on every page, so quests and achievements know every game.
(()=>{try{if(window.CUGames)return;const d=document,c=d.currentScript;if(!c||!c.src||!/economy\.js/.test(c.src))return;const src=c.src.replace(/economy\.js/,'games-meta.js');if(d.readyState==='loading')d.write('<script src="'+src+'"><\/script>');else{const x=d.createElement('script');x.src=src;d.head.append(x)}}catch(_){}})();
// 7.9: daily challenges, the card album and the weekly game modes (challenges-core.js) follow on every page, like games-meta.js.
(()=>{try{if(window.CUChallenges)return;const d=document,c=d.currentScript;if(!c||!c.src||!/economy\.js/.test(c.src))return;const src=c.src.replace(/economy\.js/,'challenges-core.js');if(d.readyState==='loading')d.write('<script src="'+src+'"><\/script>');else{const x=d.createElement('script');x.src=src;d.head.append(x)}}catch(_){}})();
// 7.10: your lounge and pets (lounge-core.js) follow on every page too: the pet sits by your cards and levels up as you play.
(()=>{try{if(window.CULounge)return;const d=document,c=d.currentScript;if(!c||!c.src||!/economy\.js/.test(c.src))return;const src=c.src.replace(/economy\.js/,'lounge-core.js');if(d.readyState==='loading')d.write('<script src="'+src+'"><\/script>');else{const x=d.createElement('script');x.src=src;d.head.append(x)}}catch(_){}})();
// 7.3: exclusive championship titles (paid by the server with championship prizes through the gift path; never sold).
(()=>{try{const E=window.CUEconomy;if(!E||!E.extend||E.byId['title:champ-contender'])return;const X=['Championship reward','Награда чемпионата'],L=[['contender','Contender','Претендент','common'],['semifinalist','Semifinalist','Полуфиналист','rare'],['finalist','Finalist','Финалист','epic'],['bronze','Bronze Champion','Бронзовый чемпион','epic'],['silver','Silver Champion','Серебряный чемпион','epic'],['gold','Gold Champion','Золотой чемпион','legendary'],['grand','Grand Champion','Великий чемпион','mythic']];E.extend({items:L.map(([k,name,ru,rarity])=>({id:'title:champ-'+k,kind:'title',name,ru,price:0,exclusive:X,rarity,season:'champ'}))})}catch(_){}})();
