(function(root){
'use strict';
const names={'♠':'spades','♥':'hearts','♦':'diamonds','♣':'clubs'},letters={A:'Ace',J:'Jack',Q:'Queen',K:'King'};
const symbol=s=>names[s]?names[s]+' ('+s+')':s||'';
const rank=r=>letters[r]||String(r);
const colors=c=>c?c[0].toUpperCase()+c.slice(1):'';
const special={skip:'Skip',reverse:'Reverse',all:'Skip everyone',discard:'Discard all',d1:'Draw one (+1)',d2:'Draw two (+2)',d4:'Draw four (+4)',d5:'Draw five (+5)',d6:'Draw six (+6)',d10:'Draw ten (+10)',r4:'Reverse and draw four',roulette:'Color roulette',wild:'Wild',flip:'Flip',skip2:'Skip two',swap:'Swap hands',target:'Choose someone to draw two',hit:'Hit twice',attack:'Attack',power:'Power',powerall:'Change everyone’s power',point:'Point at someone',pile:'Pile up',link:'Link two players',team:'Team exchange',partner:'Partner discard'};
function card(c){if(!c)return 'a hidden card';return c.t!==undefined?(c.c==='wild'?'Wild':colors(c.c))+' '+(c.c==='wild'&&c.t==='wild'?'card':special[c.t]||c.t):rank(c.r)+' of '+symbol(c.s)}
const goals={
 "durak-throw":"Get rid of all your cards. The last player still holding cards loses.",
 "durak-transfer":"Get rid of all your cards. The last player still holding cards loses.\nYou can also pass an attack on to the next player.",
 "durak-combined":"Get rid of all your cards. The last player still holding cards loses.\nYou can add cards to an attack, and you can pass an attack on.",
 "classic":"Be the first to put down all your cards.\nMatch the color, number or picture of the top card. Special cards change what happens next.",
 "mercy":"Be the first to put down all your cards, or be the last player left in the game.",
 "flip":"Be the first to put down all your cards. Every card has a light side and a dark side.",
 "wild":"Every card is wild! Be the first to put down all your cards.",
 "attack":"Be the first to put down all your cards. Watch out for the card launcher!",
 "flex":"Be the first to put down all your cards. Some cards have two colors.",
 "go":"Be the first to put down all your cards. This is a short game with 5 cards each.",
 "junior":"Be the first to put down all your cards. This is the easy version.",
 "party":"Be the first to put down all your cards. Party cards bring everyone into the game.",
 "teams":"Work with your teammate. Your team wins when both of you have put down all your cards.",
 "chaos":"Be the first to put down all your cards, or be the last player left. Anything can happen!",
 "eights":"Be the first to put down all your cards. Match the number or the symbol. An 8 lets you choose a new symbol.",
 "fish":"Collect the most groups of four cards with the same number.",
 "war":"Win all the cards. Everyone turns over one card at a time, and the higher card wins.",
 "ochko":"Get as close to 21 as you can without going over. We play for points, not money.",
 "blackjack":"Get as close to 21 as you can without going over. We play for points, not money.",
 "nine":"Put down all your cards by building four lines of cards. Every line starts with a 9.",
 "akulina":"Make pairs and get rid of your cards. Do not be the one left with the Queen of spades (Q♠).",
 "101":"Be the first to put down all your cards. Some cards make the next player take more cards.",
 "cheat":"Get rid of all your cards. Put 1 to 3 cards face down and say what they are. You can tell the truth, or fib!",
 "president":"Be the first to put down all your cards. Each card must be higher than the last one. In this game, 2 is the highest card.",
 "hearts":"Try to get the fewest points. Each ♥ costs 1 point, and the Q♠ costs 13.",
 "spades":"Work with your teammate. Say how many times your team will win the four cards, then win at least that many.",
 "rummy":"Get rid of your cards by making groups: three cards with the same number, or three in a row with the same symbol.",
 "thousand":"Get the most points. Say how many points you can win, then win them with high cards and King and Queen pairs.",
 "solitaire":"Move every card to the four home piles, one for each symbol. Start with the Aces, then 2, 3 and so on, up to King."
};
const words=[
 [/stock pile|stock/gi,'draw pile'],[/face value/gi,'the number printed on the card'],[/ranks?/gi,m=>m.toLowerCase().endsWith('s')?'numbers or letters':'number or letter'],[/suits?/gi,m=>m.toLowerCase().endsWith('s')?'card symbols':'card symbol'],
 [/trump card/gi,'special stronger card'],[/trump(s)?/gi,(_,s)=>s?'stronger cards':'stronger symbol'],
 [/discard pile/gi,'pile of played cards'],[/discard(s|ed|ing)?/gi,(_,s)=>s==='ing'?'putting down':s==='ed'?'put down':s==='s'?'puts down':'put down'],
 [/melds?/gi,m=>m.toLowerCase().endsWith('s')?'groups of cards':'group of cards'],[/tricks?/gi,m=>m.toLowerCase().endsWith('s')?'sets of played cards':'set of played cards'],
 [/foundations?/gi,m=>m.toLowerCase().endsWith('s')?'home piles':'home pile'],[/tableau/gi,'card columns'],[/bust(s|ed|ing)?/gi,(_,x)=>x==='ed'?'gone over 21':x==='ing'?'going over 21':'go over 21'],
 [/void/gi,'out of that symbol'],[/bidder/gi,'player who made the promise'],[/bid(s|ding)?/gi,(_,x)=>x==='ding'?'promising points or wins':x==='s'?'promises':'promise'],
 [/kitty/gi,'three extra cards'],[/marriage/gi,'King and Queen of the same symbol'],[/bluffing/gi,'pretending your card is different'],[/claim(s|ed|ing)?/gi,(_,x)=>x==='ing'?'saying':x==='ed'?'said':x==='s'?'says':'say'],
 [/consecutive/gi,'next to each other in order'],[/active color/gi,'color to match'],[/legal/gi,'allowed'],[/non-trump/gi,'ordinary'],[/ascending/gi,'going up'],[/descending/gi,'going down']
];
function simple(t){
 // Translated languages use the original lesson text, which the language packs translate in plain words.
 if(root.CardLocales&&root.CardLocales.get&&root.CardLocales.get()!=='en')return String(t);
 t=String(t).replace(/non-trump/gi,'ordinary').replace(/higher trump/gi,'higher card with the stronger symbol').replace(/low trump/gi,'low card with the stronger symbol').replace(/a trump(?! card)/gi,'a card with the stronger symbol').replace(/trump(s)? beats?/gi,'a card with the stronger symbol beats');
 // Keep special card names recognizable on their buttons.
 const saved=[];t=t.replace(/Discard All|Partner Discard|Power Flip|Draw Two|Draw Four|Wild Draw Four|Skip Everyone|Color Roulette|Drawn Together|Pile Up|Point Taken|Wild Reverse/gi,m=>{saved.push(m);return '¤'+(saved.length-1)+'¤'});
 for(const [a,b] of words)t=t.replace(new RegExp('\\b(?:'+a.source+')\\b',a.flags),b);
 return t.replace(/¤(\d+)¤/g,(_,n)=>saved[n]).replace(/a ordinary/gi,'an ordinary').replace(/the stronger symbol cards/gi,'cards with the stronger symbol')
}
function specialWhy(t){return ({
 skip:'This makes the next player miss a turn.',reverse:'This changes whose turn comes next. With two people, the other person misses a turn.',all:'Everyone else misses a turn, so you go again.',discard:'Put down your other cards of this color together.',d1:'The next player picks up one more card.',d2:'The next player picks up two cards.',d4:'This can make the next player pick up four cards.',d5:'The next player picks up five more cards.',d6:'The next player picks up six cards.',d10:'The next player picks up ten cards.',r4:'The order reverses and another player has to pick up four.',roulette:'The next player picks up cards until the chosen color appears.',wild:'A Wild card lets you choose what color everyone must match next.',flip:'Everyone turns all cards over. The other side has different colors and actions.',skip2:'Two other turns are skipped.',swap:'You exchange your cards with the chosen player.',target:'The chosen player must pick up two cards.',hit:'The launcher may give another player extra cards.',attack:'The launcher may give another player extra cards.',power:'This changes your power, which can let you match a second color.',powerall:'This changes every player’s power.',point:'Choose someone to receive a vote. Each vote means extra cards.',pile:'This starts a pile that can grow with matching colors.',link:'Two connected players can share extra cards.',team:'You exchange cards with your partner.',partner:'Your partner can get rid of cards of this color.'})[t]||''}
// 7.2 game modules explain their own moves (module.coach.why).
const modCoach=id=>root.PartyEngine&&root.PartyEngine.module&&root.PartyEngine.module(id)&&root.PartyEngine.module(id).coach||null;
function why(id,v,a,playerName=()=> 'Max'){if(modCoach(id)&&modCoach(id).why)return modCoach(id).why(v,a);
 const c=v.hand.find(x=>x.id===a.id),cn=card(c),top=v.top?.at(-1),nm=i=>playerName(i),sameSymbol=c&&top&&c.s===top.s;
 switch(a.type){
 case 'play':
  if(v.kind==='uno'){let match=v.pen?'The special card adds to the extra cards the next player must take.':c?.c==='wild'?'Wild cards can be played without matching a color.':c?.c===v.active?'Its '+v.active+' color matches the table.':c?.t===top?.t?'Its number or picture matches the table.':'This card has a matching second color and your power is on.';return 'Tap '+cn+'. '+match+' '+(id==='wild'&&c?.t==='wild'?'All cards are Wild in this version.':specialWhy(c?.t))+(c?.t==='d4'&&!['mercy','chaos','wild'].includes(id)?' You can use Draw Four only when you have no card of the color to match.':'')+(['mercy','chaos'].includes(id)&&c?.t==='7'?' A 7 exchanges hands with another player.':'')+(['mercy','chaos'].includes(id)&&c?.t==='0'?' A 0 passes everyone’s cards to the next player.':'')+(a.color?' Choose '+colors(a.color)+' so everyone matches that color next.':'')+(a.target!=null?' Choose '+nm(a.target)+'.':'')}
  if(id==='eights'||id==='101'){let explain=c?.r==='8'&&id==='eights'||c?.r==='Q'&&id==='101'?'This card lets you choose a new card symbol.':sameSymbol?'The card symbol matches.':'Its number or letter matches the card on the table.';return 'Tap '+cn+'. '+explain+(a.color?' Choose '+symbol(a.color)+'.':'')+(id==='101'&&['6','7','A'].includes(c?.r)?' This special card affects the next player.':'')}
  if(id==='cheat')return v.phase==='respond'?'Tap '+cn+' to add it face down. You are saying it is '+rank(v.claim)+'. '+(String(c?.r)===String(v.claim)?'You are telling the truth.':'It is a different card; Max may check what you said.'):'Tap '+cn+' to put it face down. You can put down up to 3 cards, then say what they are.';
  if(id==='president')return 'Tap '+cn+'. '+(c?.r==='2'?'A 2 beats every other card in this game.':'You can play it to start or beat the last card played. Higher cards beat lower ones.');
  if(id==='nine')return 'Tap '+cn+'. '+(c?.r==='9'?'A 9 starts a new line for that symbol.':'It fits next to a card already in the line, with the same symbol.');
  if(id==='rummy')return 'Tap '+cn+' to put it down and finish your turn. Keep the cards that can form a group.';
  if(['hearts','spades','thousand'].includes(id))return 'Tap '+cn+'. '+(v.trick?.length?'The first card is '+card(v.trick[0].card)+'. If you have that symbol, you must play it.':'You are starting a set of played cards; the others will play one each.')+(id==='hearts'?' Try not to win hearts or the Queen of spades.':id==='spades'?' Spades can beat other symbols when you have no matching card.':' Higher cards can help you collect points.');
  return 'Tap '+cn+' to put it on the table.';
 case 'attack':return 'Tap '+cn+' to attack. '+(v.pairs?.length?'It has the same number or letter as a card already on the table.':'Max must cover it with a higher card of the same symbol, or a card with the stronger symbol (trump).');
 case 'beat':{let incoming=v.pairs?.[a.pair]?.a;return 'Tap '+cn+' to cover '+card(incoming)+'. '+(c?.s===incoming?.s?'It has the same symbol and is higher.':symbol(v.trump)+' is the stronger symbol (called trump), so it beats a different symbol.')+' That is how you defend.'}
 case 'transfer':return 'Tap '+cn+'. Its number or letter matches an attack. You pass the job of covering the cards to '+nm(a.target)+'.';
 case 'take':return 'Tap Take table cards. You pick them all up instead of covering them. Try to get rid of them again later.';
 case 'pass':return 'Tap Pass. This ends your part of the turn.'+(v.kind==='durak'?' If every attack was covered, the cards leave the table.':'');
 case 'draw':return v.pen?'Tap Pick up '+v.pen+' cards. The special cards played before your turn require this.':'Tap Draw a card to pick one up from the face-down pile. '+(id==='rummy'?'You must take a card at the start of a turn.':'Check whether the new card can be played.');
 case 'drawDiscard':return 'Take the last card put down, '+card(top)+'. It may help make a group.';
 case 'hit':return 'You have '+v.total+' points. Tap Draw one more card. Aim for 21, but more than 21 loses.';
 case 'stand':return 'You have '+v.total+' points. Tap Keep my cards. Taking another card could take you over 21.';
 case 'ask':return 'Ask '+nm(a.target)+' for '+rank(a.rank)+'s. If they have one, they give it to you. Four of the same number or letter make a group.';
 case 'reveal':return 'Tap Turn over a card. Everyone turns one over; the higher card wins. If the numbers tie, more cards are turned over.';
 case 'pick':return 'Tap hidden card '+(a.index+1)+'. You cannot see it before choosing. If it forms a pair, both cards disappear.';
 case 'bid':return 'Tap '+a.bid+'. This is your promise of how '+(id==='spades'?'many sets of cards your team can win':'many points you can collect')+'.';
 case 'give':return 'Give '+cn+' to '+nm(a.target)+'. You took extra cards earlier; now give one to each other player.';
 case 'marriage':return 'Play '+cn+' and announce your matching King and Queen. This earns extra points and makes their symbol stronger.';
 case 'point':return 'Tap '+nm(a.target)+'. This player receives one vote, which can make them pick up a card.';
 case 'roulette':return 'Choose '+colors(a.color)+'. Cards will be drawn until that color appears.';
 case 'challenge':return 'Tap Don’t believe! The last cards are turned over. If one of them is not what Max said, Max takes the pile. If they are all true, you take it.';
 case 'accept':return 'Tap I believe. The cards stay hidden and the next player decides. If everyone believes, the pile is set aside.';
 case 'claim':return v.phase==='lead'?'Say what your face-down cards are: '+rank(a.rank)+'. It can be the truth, or a fib.':'Put your face-down cards on the pile as '+rank(a.rank)+' too.';
 case 'back':return 'Take your face-down cards back into your hand.';
 case 'meld':return 'Put these three together: '+[a.id,a.b,a.c].map(i=>card(v.hand.find(c=>c.id===i))).join(', ')+'. They match by number or letter, or follow one another with the same symbol.';
 case 'layoff':return 'Add '+cn+' to the group already on the table. It fits with those cards and leaves your hand.';
 default:return 'Follow the highlighted button to continue. Watch how the table changes.';
 }
}
if(root.PartyEngine&&root.PartyEngine.catalog)for(const [id] of root.PartyEngine.catalog){const M=modCoach(id);if(M&&M.goal)goals[id]=M.goal}
root.CUCoachBeginner={goals,symbol,rank,card,simple,why,specialWhy};
if(typeof module!=='undefined')module.exports=root.CUCoachBeginner;
})(typeof window==='undefined'?globalThis:window);
