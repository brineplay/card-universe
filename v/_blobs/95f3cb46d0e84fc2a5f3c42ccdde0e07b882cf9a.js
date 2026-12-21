/* Separate, non-redeemable virtual wallet. All operations are pure until saved. */
(function(root){'use strict';
const P=root.CUPokerEngine,E=root.CUEconomy;if(!P||!E)return;
const LIMIT=1000000000;
const empty=()=>({version:1,chips:0,active:null,last:null,receipts:[],stats:{hands:0,wins:0,holdem:0,draw:0},practice:{hands:0,wins:0,holdem:0,draw:0,lessons:[]}});
const int=(x,d=0)=>Number.isSafeInteger(x)&&x>=0?x:d;
function wallet(s=E.read()){
 const w=s.poker?.version===1?s.poker:empty();
 return {version:1,chips:Math.min(LIMIT,int(w.chips)),active:w.active?.id&&w.active?.table?.kind==='poker'&&w.active.table.phase!=='end'?w.active:null,last:w.last||null,receipts:Array.isArray(w.receipts)?w.receipts.filter(x=>typeof x==='string').slice(-120):[],stats:{hands:int(w.stats?.hands),wins:int(w.stats?.wins),holdem:int(w.stats?.holdem),draw:int(w.stats?.draw)},practice:{hands:int(w.practice?.hands),wins:int(w.practice?.wins),holdem:int(w.practice?.holdem),draw:int(w.practice?.draw),lessons:Array.isArray(w.practice?.lessons)?w.practice.lessons.filter(v=>P.VARIANTS.includes(v)):[]}};
}
function prepare(op,raw){
 const s=E.read(raw),w=wallet(s),fail=message=>({ok:false,count:0,reward:0,message});
 if(op?.type!=='poker'||!['buy','start','move','leave'].includes(op.action)||typeof op.request!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(op.request))return fail('Invalid poker request.');
 if(w.receipts.includes(op.request))return fail('This poker request was already saved.');
 if(op.action==='buy'){
  if(!P.PACKS.includes(op.coins))return fail('Choose a chip pack.');
  if(s.coins<op.coins)return fail('Not enough Card Universe coins.');
  if(w.chips+op.coins*10>LIMIT)return fail('Your chip wallet is full.');
  s.coins-=op.coins;w.chips+=op.coins*10;
 }else if(op.action==='start'){
  if(w.active)return fail('Resume your saved hand first.');
  if(!P.STACKS.includes(op.stack)||!P.VARIANTS.includes(op.variant)||!Number.isInteger(op.players)||op.players<2||op.players>6||!Number.isInteger(op.seed))return fail('Invalid table setup.');
  if(w.chips<op.stack)return fail('Not enough poker chips. Choose practice or use a smaller table.');
  w.chips-=op.stack;
  w.active={id:op.request,table:P.bots(P.create(op.variant,op.players,op.stack,op.seed,false))};w.last=null;
 }else{
  const x=w.active;
  if(!x||x.id!==op.tableId||x.table.rev!==op.rev)return fail('This hand changed. Resume the latest saved table.');
  if(op.action==='leave'){
   // Folding on departure forfeits committed chips only; unused chips return.
   const t=x.table;if(t.actor!==0)return fail('Wait for your turn.');
   if(t.phase==='draw'){if(!P.apply(t,0,{type:'doneDraw'}))return fail('Could not finish drawing.');P.bots(t)}
   if(t.phase!=='end'){if(!P.apply(t,0,{type:'fold'}))return fail('Could not fold.');P.bots(t)}
   // If other bots remain, finish their hand without the player.
   let limit=0;while(t.phase!=='end'){if(++limit>200||!P.apply(t,t.actor,P.botAction(t,t.actor)))return fail('Could not finish this hand.')}
  }else{
   if(!P.apply(x.table,0,op.move))return fail('That move is not allowed.');
   P.bots(x.table);
  }
 }
 if(w.active?.table.phase==='end'){
  const x=w.active,t=x.table,returned=t.stacks[0];
  if(w.chips+returned>LIMIT)return fail('Your chip wallet is full.');
  w.chips+=returned;w.stats.hands++;w.stats[t.variant]++;if(t.winners.includes(0))w.stats.wins++;
  w.last={id:x.id,table:t,return:returned,net:returned-t.startStack};w.active=null;
 }
 w.receipts=[...w.receipts.slice(-119),op.request];s.poker=w;
 return {ok:true,count:1,reward:0,state:s};
}
function local(op){const r=prepare(op,undefined);if(!r.ok)return r;localStorage.setItem(E.KEY,JSON.stringify(r.state));root.dispatchEvent(new CustomEvent('cu-economy-change'));return {ok:true,count:1,reward:0,cloud:false}}
function practice(table){
 if(table?.phase!=='end'||!P.VARIANTS.includes(table.variant))return false;
 const s=E.read(),w=wallet(s);w.practice.hands++;w.practice[table.variant]++;if(table.winners.includes(0))w.practice.wins++;
 if(table.lesson&&table.winners.includes(0)&&!w.practice.lessons.includes(table.variant))w.practice.lessons.push(table.variant);
 s.poker=w;localStorage.setItem(E.KEY,JSON.stringify(s));root.dispatchEvent(new CustomEvent('cu-economy-change'));return true;
}
root.CUPokerWallet={wallet,prepare,local,practice};
})(window);
