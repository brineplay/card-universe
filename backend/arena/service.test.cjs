'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),E=require('./party-engine.js'),{profile,dispatch,path,GAMES,TURN,liveList,spectate,chatAllowed,tagFor,messagePeer,findPlayers}=require('./service.cjs');
const copy=x=>x===undefined?null:JSON.parse(JSON.stringify(x));
class Store{
 constructor(){this.docs=new Map;this.tail=Promise.resolve()}
 async read(p){return copy(this.docs.get(p))}
 async top(p,n){return [...this.docs.entries()].filter(([k])=>k.startsWith(p+'/')).map(([,v])=>copy(v)).sort((a,b)=>b.points-a.points).slice(0,n)}
 async queues(){return [...this.docs.entries()].filter(([k])=>k.startsWith('onlineQueues/')).map(([k,v])=>({id:k.slice(13),data:copy(v)}))}
 async searchPlayers(q,n){return [...this.docs.entries()].filter(([k])=>/^onlinePlayers\/[^/]+$/.test(k)).map(([k,v])=>({uid:k.slice(14),data:copy(v)})).filter(r=>(r.data.name||r.data.alias).toLowerCase().includes(q)).slice(0,n)}
 async liveMatches(n){return [...this.docs.entries()].filter(([k,v])=>k.startsWith('onlineMatches/')&&!v.finished).map(([,v])=>copy(v)).sort((a,b)=>b.updated-a.updated).slice(0,n)}
 transaction(fn){const execute=async()=>{let temp=new Map([...this.docs].map(([k,v])=>[k,copy(v)])),paid=[];let r=await fn({get:async p=>copy(temp.get(p)),set:(p,d)=>temp.set(p,copy(d)),reward:(...a)=>paid.push(a)});this.docs=temp;(this.rewards||=[]).push(...paid);return r};let r=this.tail.then(execute);this.tail=r.catch(()=>{});return r}
}
const setup=()=>{let S=new Store,now=Date.UTC(2026,11,16),run=(u,op,d={},advance=1000)=>dispatch(S,u,op,d,now+=advance);return {S,run}};
async function duel(s,a,b,game='classic',mode='ranked'){await s.run(a,'queue',{game,mode});await s.run(b,'queue',{game,mode});let p=await s.S.read(path.p(a));assert.ok(p.active);let q=await s.S.read(path.p(b));assert.equal(p.active,q.active);return p.active}
test('verified-seat actions, private views, stale replay, rank result, duplicate forfeit, history, reconnect',async()=>{
 let s=setup(),id=await duel(s,'alpha','beta'),m=await s.S.read(path.m(id)),state=JSON.parse(m.state),actor=m.players[state.actor],other=m.players[1-state.actor];
 let a=await s.S.read(path.v(actor,id)),b=await s.S.read(path.v(other,id)),av=JSON.parse(a.view),bv=JSON.parse(b.view);
 assert.deepEqual(av.hand,state.h[state.actor].map(c=>JSON.parse(JSON.stringify({...c,alt:undefined}))));
 assert.equal(bv.legal.length,0);assert.equal(av.deck,undefined);assert.equal(av.h,undefined);assert.ok(av.legal.length);
 await assert.rejects(s.run('stranger','move',{id,rev:state.rev,action:av.legal[0]}),/Not your match/);
 await assert.rejects(s.run(other,'move',{id,rev:state.rev,action:av.legal[0]}),/Not your turn/);
 await assert.rejects(s.run(actor,'move',{id,rev:state.rev,action:{type:'fake'}}),/not allowed/);
 await s.run(actor,'move',{id,rev:state.rev,action:av.legal[0]});
 await assert.rejects(s.run(actor,'move',{id,rev:state.rev,action:av.legal[0]}));
 assert.equal((await s.S.read(path.p(actor))).active,id);
 await s.run(other,'forfeit',{id});await s.run(other,'forfeit',{id});
 let w=await s.S.read(path.s('2026-12',actor)),l=await s.S.read(path.s('2026-12',other));assert.equal(w.points,1025);assert.equal(l.points,985);assert.equal(w.played,1);
 assert.equal((await s.S.read(path.h(actor,id))).outcome,'win');assert.equal((await s.S.read(path.p(actor))).active,null);
 let board=await s.run(actor,'leaderboard');assert.equal(board.rows[0].points,1025)
});
test('all 9 supported modes: engine moves, private views, match completes',async()=>{
 for(let g of GAMES){
  let s=setup(),id=await duel(s,'a','b',g,'casual'),steps=0;
  while(steps++<450){let m=await s.S.read(path.m(id));if(m.finished)break;let state=JSON.parse(m.state),u=m.players[state.actor],view=JSON.parse((await s.S.read(path.v(u,id))).view);assert.equal(view.deck,undefined);assert.equal(view.h,undefined);let action=E.botAction(state,state.actor)||view.legal[0];assert.ok(action,g+' has no action');await s.run(u,'move',{id,rev:state.rev,action});}
  let m=await s.S.read(path.m(id));if(!m.finished)await s.run('a','forfeit',{id});assert.ok((await s.S.read(path.m(id))).finished);assert.equal((await s.S.read(path.p('a'))).lifetime.played,1);assert.equal((await s.S.read(path.s('2026-12','a'))).points,1000)
 }
});
test('queue races, cancellation and expiration; no self-matching',async()=>{
 let s=setup();await s.run('x','queue',{game:'classic',mode:'casual'});await s.run('x','queue',{game:'classic',mode:'casual'});assert.equal((await s.S.read(path.q('casual_classic'))).wait.length,1);await s.run('x','cancel');assert.equal((await s.S.read(path.q('casual_classic'))).wait.length,0);
 await s.run('x','queue',{game:'classic',mode:'casual'});await s.run('y','queue',{game:'classic',mode:'casual'},130000);assert.equal((await s.S.read(path.p('y'))).active,null);
 await s.run('z','queue',{game:'classic',mode:'casual'});assert.ok((await s.S.read(path.p('z'))).active);assert.equal((await s.S.read(path.p('x'))).active,null)
});
test('four-player cup semifinals, final, award once and timeout',async()=>{
 let s=setup();for(let uid of ['a','b','c','d'])await s.run(uid,'queue',{mode:'tournament',game:'eights'});
 let a=await s.S.read(path.p('a')),b=await s.S.read(path.p('b')),c=await s.S.read(path.p('c')),d=await s.S.read(path.p('d'));assert.equal(a.active,b.active);assert.equal(c.active,d.active);assert.notEqual(a.active,c.active);
 await s.run('b','forfeit',{id:b.active});assert.equal((await s.S.read(path.p('a'))).active,null);assert.ok((await s.S.read(path.p('a'))).tournament);
 await assert.rejects(s.run('c','timeout',{id:c.active}),/still running/);
 await s.run('d','forfeit',{id:d.active});
 a=await s.S.read(path.p('a'));c=await s.S.read(path.p('c'));assert.ok(a.active);assert.equal(a.active,c.active);
 let final=await s.S.read(path.m(a.active));assert.equal(final.stage,'final');await s.run('c','forfeit',{id:c.active});
 a=await s.S.read(path.p('a'));assert.equal(a.tournament,null);assert.equal(a.lifetime.tournaments,1);assert.ok(a.badges.includes('2026-12:cup'));
 await s.run('c','forfeit',{id:final.id});assert.equal((await s.S.read(path.p('a'))).lifetime.tournaments,1);
 let id=await duel(s,'e','f','nine','casual');await s.run('e','timeout',{id},TURN+1000);assert.ok((await s.S.read(path.m(id))).finished)
});
test('friends mutual consent, invitation privacy, equip validation, friend board, season reset',async()=>{
 let s=setup();await s.run('alice','init');await s.run('jane','init');let p=await s.S.read(path.p('jane'));
 await s.run('alice','friendRequest',{code:p.code});assert.equal((await s.S.read(path.p('alice'))).friends.length,0);assert.equal((await s.S.read(path.p('jane'))).requests.length,1);
 await assert.rejects(s.run('alice','invite',{uid:'jane',game:'classic'}),/available friend/);
 await s.run('jane','respondFriend',{uid:'alice',accept:true});assert.equal((await s.S.read(path.p('alice'))).friends[0].uid,'jane');
 await s.run('alice','invite',{uid:'jane',game:'rummy'});await s.run('jane','respondInvite',{uid:'alice',accept:true});let a=await s.S.read(path.p('alice')),j=await s.S.read(path.p('jane'));assert.equal(a.active,j.active);assert.equal((await s.S.read(path.m(a.active))).mode,'friend');await s.run('jane','forfeit',{id:j.active});
 await assert.rejects(s.run('alice','equip',{badge:'fake'}),/locked/);
 for(let i=0;i<4;i++){let id=await duel(s,'alice','jane','classic');await s.run('jane','forfeit',{id})}
 let sc=await s.S.read(path.s('2026-12','alice'));assert.equal(sc.points,1075);assert.equal(sc.ranked,3);assert.equal(sc.played,5);
 a=await s.S.read(path.p('alice'));assert.ok(a.badges.includes('2026-12:first'));await s.run('alice','equip',{badge:'2026-12:first'});let br=await s.run('alice','leaderboard',{friends:true});assert.equal(br.rows.length,2);
 await s.run('alice','removeFriend',{uid:'jane'});assert.equal((await s.S.read(path.p('jane'))).friends.length,0);await s.run('alice','init',{},31*86400000);assert.equal((await s.S.read(path.s('2027-01','alice'))).points,1000);assert.equal((await s.S.read(path.p('alice'))).equipped,'2026-12:first')
});
test('current matches: open tables, joining a chosen player, watching without private cards',async()=>{
 let s=setup(),t=Date.UTC(2026,11,16)+60000;
 await s.run('h1','queue',{game:'classic',mode:'casual'});await s.run('h2','queue',{game:'classic',mode:'casual'});
 // h1 and h2 were matched together; queue two more hosts and a cup player.
 await s.run('w1','queue',{game:'rummy',mode:'casual'},10);await s.run('w2','queue',{game:'eights',mode:'ranked'},10);await s.run('c1','queue',{game:'nine',mode:'tournament'},10);
 let list=await liveList(s.S,'viewer',t);
 assert.deepEqual(list.open.map(x=>x.game).sort(),['eights','nine','rummy']);
 let cup=list.open.find(x=>x.mode==='tournament');assert.equal(cup.have,1);assert.equal(cup.need,4);assert.equal(cup.host,null);
 let table=list.open.find(x=>x.game==='rummy');assert.equal(table.host,tagFor('w1'));assert.equal(JSON.stringify(list).includes('w1'),false,'no account ids in the list');
 assert.equal((await liveList(s.S,'w1',t)).open.find(x=>x.game==='rummy').mine,true);
 assert.equal(list.live.length,1);let live=list.live[0];assert.equal(live.game,'classic');assert.deepEqual(live.counts,[7,7]);assert.equal(live.mine,false);
 // Joining a specific waiting player seats that player, and a closed table is refused.
 await s.run('w3','queue',{game:'rummy',mode:'casual'},10);let w3=await s.S.read(path.p('w3'));assert.ok(w3.active);
 await assert.rejects(s.run('w4','queue',{game:'rummy',mode:'casual',host:tagFor('w1')}),/already started/);
 await s.run('w5','queue',{game:'eights',mode:'ranked'},10);await s.run('w6','queue',{game:'eights',mode:'ranked'},10);
 // w2, w5 waiting? w5 matched w2. w6 now waits alone; w7 joins w6 by tag.
 assert.ok((await s.S.read(path.p('w5'))).active);await s.run('w7','queue',{game:'eights',mode:'ranked',host:tagFor('w6')});
 let m7=await s.S.read(path.m((await s.S.read(path.p('w7'))).active));assert.deepEqual(m7.players.sort(),['w6','w7']);
 await assert.rejects(s.run('w8','queue',{game:'eights',mode:'ranked',host:'not-a-tag'}),/Invalid table/);
 // Spectators see the table and card counts, never a hand or legal moves.
 let watch=await spectate(s.S,'viewer',live.id,t),v=JSON.parse(watch.view),m=await s.S.read(path.m(live.id)),state=JSON.parse(m.state);
 assert.equal(v.hand,undefined);assert.equal(v.legal,undefined);assert.equal(v.power,undefined);assert.deepEqual(v.counts,state.h.map(h=>h.length));assert.equal(watch.mine,false);
 const ids=[];JSON.stringify(v,(k,x)=>{if(k==='id'&&typeof x==='number')ids.push(x);return x});for(const c of state.h.flat())assert.equal(ids.includes(c.id),false,'a hand card is visible to spectators');
 // Friend matches are private: not listed, not watchable, chat closed to others.
 await s.run('fa','init');await s.run('fb','init');await s.run('fa','friendRequest',{code:(await s.S.read(path.p('fb'))).code});await s.run('fb','respondFriend',{uid:'fa',accept:true});
 await s.run('fa','invite',{uid:'fb',game:'fish'});await s.run('fb','respondInvite',{uid:'fa',accept:true});let fid=(await s.S.read(path.p('fa'))).active;
 assert.equal((await liveList(s.S,'viewer',t)).live.some(x=>x.id===fid),false);assert.equal(await spectate(s.S,'viewer',fid,t),null);assert.ok(await spectate(s.S,'fa',fid,t));
 assert.equal(await chatAllowed(s.S,'viewer',fid),false);assert.equal(await chatAllowed(s.S,'fb',fid),true);assert.equal(await chatAllowed(s.S,'viewer',live.id),true);assert.equal(await chatAllowed(s.S,'viewer','lobby'),true);
 // Finished matches leave the list.
 await s.run(m.players[0],'forfeit',{id:live.id});assert.equal((await liveList(s.S,'viewer',t)).live.some(x=>x.id===live.id),false);
});
test('find players by name, friend requests by tag, invite links and short codes, blocking, message permissions',async()=>{
 let s=setup();for(const [u,name] of [['ann','Annie'],['ben','Ben'],['cat','Cat'],['dan','Annabel']])await s.run(u,'init',{name});
 const tag=u=>tagFor(u),t=()=>Date.UTC(2026,11,17);
 // Search by name: exact, partial, never yourself; results carry tag and name only.
 let found=await findPlayers(s.S,'ben','ann');assert.deepEqual(found.rows.map(r=>r.name).sort(),['Annabel','Annie']);assert.equal(found.rows[0].tag.length,12);assert.equal(JSON.stringify(found).includes('"uid"'),false);
 assert.equal((await findPlayers(s.S,'ann','ann')).rows.some(r=>r.name==='Annie'),false);await assert.rejects(findPlayers(s.S,'ann','a'),/at least 2/);
 // Tags are registered for everyone who opens Arena.
 assert.deepEqual(await s.S.read(path.g(tag('cat'))),{uid:'cat'});assert.equal((await s.S.read(path.p('cat'))).tag,tag('cat'));
 // Friend request by tag, then the other side asks back: that accepts it.
 await s.run('ben','friendRequest',{tag:tag('ann')});assert.equal((await s.S.read(path.p('ann'))).requests[0].tag,tag('ben'));
 assert.equal((await findPlayers(s.S,'ben','annie')).rows[0].requested,true);
 let r=await s.run('ann','friendRequest',{tag:tag('ben')});assert.equal(r.friends,true);
 assert.equal((await s.S.read(path.p('ann'))).friends[0].uid,'ben');assert.equal((await s.S.read(path.p('ben'))).friends[0].tag,tag('ann'));assert.equal((await s.S.read(path.p('ben'))).requests.length,0);
 await assert.rejects(s.run('ann','friendRequest',{tag:tag('ann')}),/That’s you/);await assert.rejects(s.run('ann','friendRequest',{tag:'000000000000'}),/not found/);
 // Invite link: the same code until renewed; opening it shows the owner; accepting makes friends at once.
 let link=await s.run('cat','friendLink');assert.match(link.code,/^[2-9A-HJ-NP-Z]{6}$/);assert.equal((await s.run('cat','friendLink')).code,link.code);
 let info=await s.run('dan','friendLinkInfo',{code:link.code.toLowerCase().slice(0,3)+'-'+link.code.slice(3)});assert.equal(info.name,'Cat');assert.equal(info.friend,false);assert.equal(info.self,false);
 assert.equal((await s.run('cat','friendLinkInfo',{code:link.code})).self,true);
 let added=await s.run('dan','acceptFriendLink',{code:link.code});assert.equal(added.added,true);assert.ok((await s.S.read(path.p('cat'))).friends.some(x=>x.uid==='dan'));assert.ok((await s.S.read(path.p('dan'))).friends.some(x=>x.uid==='cat'));
 assert.equal((await s.run('dan','acceptFriendLink',{code:link.code})).friend,true);
 let renewed=await s.run('cat','friendLink',{renew:true});assert.notEqual(renewed.code,link.code);assert.equal((await s.run('ben','acceptFriendLink',{code:link.code})).missing,true);
 // Expired links stop working; wrong codes are limited.
 assert.equal((await s.run('ben','friendLinkInfo',{code:renewed.code},8*86400000)).missing,true);
 for(let i=0;i<19;i++)await s.run('ben','friendLinkInfo',{code:'ZZZZZZ'});await assert.rejects(s.run('ben','friendLinkInfo',{code:'ZZZZZZ'}),/Too many wrong codes/);
 await assert.rejects(s.run('ann','friendLinkInfo',{code:'12'}),/6-character/);
 // Messages: friends may write; "friends only" stops strangers; blocks stop both ways without saying so.
 assert.equal((await messagePeer(s.S,'ann',tag('ben'))).canSend,true);assert.equal((await messagePeer(s.S,'ann',tag('cat'))).canSend,true);
 await s.run('cat','dmSetting',{who:'friends'});let p=await messagePeer(s.S,'ann',tag('cat'));assert.equal(p.canSend,false);assert.match(p.reason,/friends/);assert.equal((await messagePeer(s.S,'dan',tag('cat'))).canSend,true);
 assert.equal((await findPlayers(s.S,'ann','cat')).rows[0].dm,false);
 await s.run('ann','block',{tag:tag('ben')});assert.equal((await s.S.read(path.p('ann'))).friends.length,0);assert.equal((await s.S.read(path.p('ben'))).friends.length,0);
 assert.equal((await messagePeer(s.S,'ann',tag('ben'))).blocked,true);let b=await messagePeer(s.S,'ben',tag('ann'));assert.equal(b.canSend,false);assert.equal(b.blocked,false);assert.doesNotMatch(b.reason,/block/i);
 // A blocked player's friend request is dropped silently.
 await s.run('ben','friendRequest',{tag:tag('ann')});assert.equal((await s.S.read(path.p('ann'))).requests.length,0);
 await assert.rejects(s.run('ann','friendRequest',{tag:tag('ben')}),/Unblock/);
 await s.run('ann','unblock',{tag:tag('ben')});assert.equal((await messagePeer(s.S,'ben',tag('ann'))).canSend,true);
 await assert.rejects(s.run('ann','dmSetting',{who:'nobody'}),/Choose/);void t;
});
// ---- 6.7: private tables, season rewards, weekend tournaments, profiles -----
async function friends(s,a,b){let l=await s.run(a,'friendLink');await s.run(b,'acceptFriendLink',{code:l.code})}
test('private tables: create, invite a friend, join by code, start a three-player match, leave',async()=>{
 let s=setup();for(const u of ['host','ann','ben','eve'])await s.run(u,'init');
 await friends(s,'host','ann');
 let r=await s.run('host','roomCreate',{game:'classic',seats:3});assert.match(r.code,/^[2-9A-HJ-NP-Z]{6}$/);
 await assert.rejects(s.run('host','queue',{game:'classic',mode:'casual'}),/Leave your private table/);
 await assert.rejects(s.run('host','roomInvite',{tag:tagFor('ben')}),/Invite a friend|Player not found/);
 await s.run('host','roomInvite',{uid:'ann'});
 let ann=await s.S.read(path.p('ann'));assert.equal(ann.invites[0].room,r.code);
 await s.run('ann','respondInvite',{uid:'host',accept:true});
 ann=await s.S.read(path.p('ann'));assert.equal(ann.room,r.code);assert.equal(ann.roomView.players.length,2);assert.equal(ann.invites.length,0);
 assert.deepEqual(await s.run('ben','roomJoin',{code:'ZZZZZZ'}),{missing:true});
 await s.run('ben','roomJoin',{code:r.code.toLowerCase()});
 await assert.rejects(s.run('eve','roomJoin',{code:r.code}),/full/);
 await assert.rejects(s.run('ann','roomStart'),/Only the host/);
 let st=await s.run('host','roomStart');assert.ok(st.matched);
 let m=await s.S.read(path.m(st.id));assert.equal(m.players.length,3);assert.equal(m.mode,'friend');
 for(const u of ['host','ann','ben']){let p=await s.S.read(path.p(u));assert.equal(p.active,st.id);assert.equal(p.room,null);let v=await s.S.read(path.v(u,st.id));assert.equal(v.players.length,3);assert.equal(JSON.parse(v.view).counts.length,3)}
 // One player leaves: the other two share the result as a draw, the leaver loses.
 await s.run('ben','forfeit',{id:st.id});
 assert.equal((await s.S.read(path.h('ben',st.id))).outcome,'loss');assert.equal((await s.S.read(path.h('host',st.id))).outcome,'draw');
 assert.equal((await s.S.read(path.p('host'))).games.classic.p,1);
 // Host hand-over when the host leaves an open table.
 let r2=await s.run('ann','roomCreate',{game:'eights'});await s.run('eve','roomJoin',{code:r2.code});await s.run('ann','roomLeave');
 let eve=await s.S.read(path.p('eve'));assert.equal(eve.roomView.host,true);await s.run('eve','roomLeave');
 assert.equal((await s.S.read(path.r(r2.code))).status,'closed');
});
test('season rewards: last month’s rank pays once, with Diamond items; test preview only in test mode',async()=>{
 let S=new Store,now=Date.UTC(2026,11,5),run=(u,op,d={})=>dispatch(S,u,op,d,now+=1000,{});
 await run('dia','init');await run('bro','init');
 await S.transaction(async tx=>{tx.set(path.s('2026-11','dia'),{alias:'Dia',points:1820,ranked:40,rankedWins:35,played:40,wins:35});tx.set(path.s('2026-11','bro'),{alias:'Bro',points:1000,ranked:1,played:1})});
 let info=await run('dia','seasonInfo');assert.equal(info.last.tier,'Diamond');assert.equal(info.last.claimed,false);assert.equal(info.test,undefined);
 let c=await run('dia','claimSeason');assert.equal(c.coins,2000);assert.deepEqual(c.items,['table:diamond-arena','table:platinum-arena']);
 await assert.rejects(run('dia','claimSeason'),/already claimed/);
 assert.ok((await S.read(path.p('dia'))).badges.includes('2026-11:diamond'));
 assert.equal((await run('bro','claimSeason')).coins,100);
 await assert.rejects(run('nobody','claimSeason'),/at least one ranked/);
 assert.equal(S.rewards.length,2);assert.equal(S.rewards[0][4],'season:2026-11:dia');
 await assert.rejects(run('dia','claimSeason',{test:true}),/after the season ends/);
 let t=await dispatch(S,'dia','seasonInfo',{},now,{testing:true});assert.ok(t.test);
});
test('weekend tournament: registration, lazy start at 18:00 UTC, bracket with a bye, prizes and badge',async()=>{
 let S=new Store,now=Date.UTC(2026,11,19,12),run=(u,op,d={},o={})=>dispatch(S,u,op,d,now+=1000,o);
 const players=['w1','w2','w3','w4','w5'];for(const u of players)await run(u,'init');
 let v=await run('w1','weekend'),next=v.list.find(t=>t.status==='open');assert.equal(next.id,'wk-2026-12-19');assert.equal(next.start,Date.UTC(2026,11,19,18));
 for(const u of players)await run(u,'weekendJoin',{id:next.id});
 await assert.rejects(run('w1','weekendJoin',{id:next.id}),/already registered/);
 await run('w5','weekendLeave',{id:next.id});await run('w5','weekendJoin',{id:next.id});
 now=Date.UTC(2026,11,19,17,55);await assert.rejects(run('w1','queue',{game:'classic',mode:'casual'}),/starts soon/);
 now=Date.UTC(2026,11,19,18,0,5);
 v=await run('w2','weekend');let t=v.list.find(x=>x.id==='wk-2026-12-19');assert.equal(t.status,'playing');assert.equal(t.rounds.length,3);assert.equal(t.pool,1000);
 // Play it out by forfeits: whoever is in a live match forfeits until a champion is left.
 for(let guard=0;guard<20;guard++){
  let doc=await S.read(path.t('wk-2026-12-19'));if(doc.status==='finished')break;
  let live=doc.rounds.flat().find(x=>x.match&&!x.winner);assert.ok(live,'a match should be live');
  let m=await S.read(path.m(live.match));assert.equal(m.mode,'weekend');await run(m.players[0],'forfeit',{id:m.id});
 }
 let doc=await S.read(path.t('wk-2026-12-19'));assert.equal(doc.status,'finished');
 let champ=await S.read(path.p(doc.champion));assert.ok(champ.badges.includes('2026-12-19:weekend'));assert.equal(champ.weekend,null);
 assert.deepEqual(S.rewards.map(r=>r[1]).sort((a,b)=>b-a),[500,250,130,130]);
 for(const u of players){let p=await S.read(path.p(u));assert.equal(p.weekend,null)}
});
test('weekend tournament: too few players is called off; test mode starts early with two; no-shows time out',async()=>{
 let S=new Store,now=Date.UTC(2026,11,20,10),run=(u,op,d={},o={})=>dispatch(S,u,op,d,now+=1000,o);
 for(const u of ['a1','a2'])await run(u,'init');
 let id='wk-2026-12-20';await run('a1','weekendJoin',{id});await run('a2','weekendJoin',{id});
 await assert.rejects(run('a1','weekendStart',{id}),/scheduled time/);
 now=Date.UTC(2026,11,20,18,1);await run('a1','queue',{game:'classic',mode:'casual'}).catch(()=>{});
 assert.equal((await S.read(path.t(id))).status,'cancelled');assert.equal((await S.read(path.p('a1'))).weekendReg,null);
 let T=new Store;now=Date.UTC(2026,11,20,10);const r2=(u,op,d={})=>dispatch(T,u,op,d,now+=1000,{testing:true});
 for(const u of ['b1','b2'])await r2(u,'init');await r2('b1','weekendJoin',{id});await r2('b2','weekendJoin',{id});
 let st=await r2('b1','weekendStart',{id});assert.ok(st.started);
 let doc=await T.read(path.t(id));let mid=doc.rounds[0][0].match;assert.ok(mid);
 now+=TURN+60000;await r2('b2','weekend');
 doc=await T.read(path.t(id));assert.equal(doc.status,'finished');assert.equal((await T.read(path.m(mid))).result.reason,'Turn timed out');
});
test('profiles: per-game record, favourite game, rank, privacy',async()=>{
 let s=setup(),id=await duel(s,'pa','pb','eights','casual');await s.run('pb','forfeit',{id});
 let pr=await profile(s.S,'pb',tagFor('pa'),Date.UTC(2026,11,17));
 assert.equal(pr.name.startsWith('Player'),true);assert.equal(pr.favorite,'eights');assert.equal(pr.games[0].wins,1);assert.equal(pr.winRate,100);assert.equal(pr.rank,'Bronze I');assert.equal(pr.uid,undefined);
 let me=await profile(s.S,'pa',tagFor('pa'),Date.UTC(2026,11,17));assert.equal(me.self,true);
 await s.run('pa','block',{tag:tagFor('pb')});
 await assert.rejects(profile(s.S,'pb',tagFor('pa'),Date.UTC(2026,11,17)),/not found/);
 let board=await s.run('pa','leaderboard');assert.ok(Array.isArray(board.rows));
});
test('club credit runs after the match commits: once per match, and a club error never stops the match',async()=>{
 const C=require('../clubs/service.cjs');
 // a club member and a stranger play a ranked match; the club is credited once, even when the forfeit repeats
 let s=setup();await C.dispatch(s.S,'cm1','create',{name:'Arena Club',desc:'',emblem:1,colors:[0,1],public:true},Date.UTC(2026,11,16));
 let id=await duel(s,'cm1','cs1');await s.run('cs1','forfeit',{id});await s.run('cs1','forfeit',{id});
 let m=await s.S.read(path.m(id));assert.ok(m.finished);
 let mem=await s.S.read(C.path.mem('cm1')),c=await s.S.read(C.path.club(mem.club));assert.equal(c.stats.matches,1);assert.equal(c.stats.wins,1);
 // a store whose club documents fail: the match still finishes and the result is saved
 s=setup();await C.dispatch(s.S,'cm2','create',{name:'Broken Club',desc:'',emblem:1,colors:[0,1],public:true},Date.UTC(2026,11,16));
 id=await duel(s,'cm2','cs2');
 const tx0=s.S.transaction.bind(s.S);let failed=0;
 s.S.transaction=fn=>tx0(tx=>fn({...tx,get:async p=>{if(p.startsWith('clubMembers/')){failed++;throw Object.assign(new Error('club store down'),{code:'XX000'})}return tx.get(p)}}));
 const err=console.error;console.error=()=>{};
 try{await s.run('cs2','forfeit',{id})}finally{console.error=err}
 assert.ok(failed>0);assert.ok((await s.S.read(path.m(id))).finished);
 assert.equal((await s.S.read(path.h('cm2',id))).outcome,'win');assert.equal((await s.S.read(path.p('cm2'))).active,null);
});
test('7.4 banners and titles: stored on change, shown on profiles, friend lists and match seats, bad ids dropped',async()=>{
 let s=setup();await s.run('ann','init');await s.run('bob','init');let b=await s.S.read(path.p('bob'));
 await s.run('ann','friendRequest',{code:b.code});await s.run('bob','respondFriend',{uid:'ann',accept:true});
 // A first look, then the same look again: one stored copy, also copied into the friend's list.
 await s.run('ann','init',{look:{title:'s2-3',banner:'s1-2'}});
 assert.deepEqual((await s.S.read(path.p('ann'))).look,{title:'s2-3',banner:'s1-2'});
 assert.deepEqual((await s.S.read(path.p('bob'))).friends.find(x=>x.uid==='ann').look,{title:'s2-3',banner:'s1-2'});
 // Malformed ids and extra keys are dropped; an empty look removes it everywhere.
 await s.run('ann','init',{look:{title:'s2-9',banner:'<svg>',coins:5}});
 assert.equal((await s.S.read(path.p('ann'))).look,undefined);
 assert.equal((await s.S.read(path.p('bob'))).friends.find(x=>x.uid==='ann').look,undefined);
 await s.run('ann','init',{look:{title:'s3-1'}});
 // Requests without a look leave it as it is.
 await s.run('ann','init');assert.deepEqual((await s.S.read(path.p('ann'))).look,{title:'s3-1'});
 const prof=await profile(s.S,'bob',(await s.S.read(path.p('ann'))).tag,Date.UTC(2026,11,16));assert.deepEqual(prof.look,{title:'s3-1'});
 // Match seats carry each player's look in the private view.
 let id=await duel(s,'ann','bob','classic','casual');let v=await s.S.read(path.v('bob',id));
 const seat=v.players.indexOf(v.players.find((_,i)=>i!==v.seat));assert.deepEqual(v.looks[seat],{title:'s3-1'});assert.equal(v.looks[v.seat],null);
});
