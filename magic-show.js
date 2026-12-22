/* Card Universe 7.9 · Magic show (party.html).
   Perform a card trick from Card magic for the friends in your room, online or nearby without internet. One
   friend is the volunteer: they pick, cut, choose numbers and think of cards on their own phone, exactly where
   Coach Max plays the spectator in Card magic. Everyone else in the room is the audience: they see the
   volunteer's card, but never the magician's secret moves. At the end the magician reveals the card, and each
   friend says "You fooled me!" or "I know how!" (and then guesses the secret from three). The magician scores
   a point for every friend fooled, a friend a point for spotting the secret; during a party night the points
   go on the scoreboard (party-night.js).

   The trick runs on the real deck simulation (magic-engine.js, magic-tricks.js) on the host's phone, like the
   card games. Where the engine lets Max choose at random (which card, where to cut, which number), the
   volunteer chooses instead: the host finds out what kind of choice the step makes by running it once on a
   copy of the table (probe), and feeds the volunteer's answer to the step in place of the random one.
   The magician sends the trick and their set-up deck (kept on their phone by Card magic); nothing is bought
   or saved here. party.js calls CUMagicShow.host() for commands, view(seat) for each phone's copy and
   render() after drawing the room. */
(function () {
  'use strict';
  const ME = window.CUMagicEngine, MT = window.CUMagicTricks;
  if (!ME || !MT) return;
  const A = () => window.CUPartyAPI;
  const $ = (id) => document.getElementById(id);
  const T = (s) => (window.CardLocales ? CardLocales.t(s) : s);
  // A translated pattern is filled in directly. One with plural forms ("{0|one:# очко|few:# очка|…}") is left
  // to the language pack: fill in the English first and translate the whole line, so it picks the right form.
  const fill = (s, a) => s.replace(/\{(\d+)\}/g, (m, i) => (a[+i] ?? ''));
  const F = (s, ...a) => { const p = T(s); if (p !== s && !/\{\d+\|/.test(p)) return fill(p, a); const en = fill(s, a), t = T(en); return t !== en ? t : fill(p, a); };
  const AN = window.CUMagicAnim || null;
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(3)) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
    return e;
  }
  const btn = (text, fn, cls, extra) => h('button', Object.assign({ type: 'button', class: cls || '', onclick: fn }, extra || {}), text);
  const who = (name) => h('span', { 'data-user-text': '', 'data-no-translate': '' }, name);
  // Already translated text with a player's name in it: the page translator must leave it alone.
  const said = (text, cls) => h('span', { class: cls || '', 'data-no-translate': '' }, text);
  const TIER = { common: 'Common', rare: 'Rare', epic: 'Epic', legendary: 'Legendary', mythic: 'Mythic' };

  /* ---------------------------------------------------------------- what the volunteer is asked to do
     Card magic tells each of Max's steps as "Max does…". In a show a friend does it, so every one of those
     lines is said here as an instruction to the volunteer ("you" in Card magic is the magician). Keys are
     the Card magic lines with numbers as #. */
  const VOL = {
    'Max shuffles the deck.': 'Shuffle the deck.',
    'Max takes a card from the deck, looks at it and remembers it.': 'Take a card from the deck, look at it and remember it.',
    'Max cuts the deck (a complete cut).': 'Cut the deck (a complete cut).',
    'You spread the top half for Max. He takes a card and remembers it.': 'The magician spreads the top half for you. Take a card and remember it.',
    'Max takes the top card and looks at it.': 'Take the top card and look at it.',
    'Max cuts off a packet from the top and hides it in his hand.': 'Cut off a packet from the top and hide it in your hand.',
    'Max secretly takes a card and hides it in his pocket.': 'Secretly take a card and hide it in your pocket.',
    'Max thinks of one of the cards and tells no one.': 'Think of one of the cards and tell no one.',
    'Max points to the pile that holds his card.': 'Point to the pile that holds your card.',
    'Max cuts the deck and puts the bottom part crosswise on top. You talk for a moment. Then he lifts the top part and takes the card under it.': 'Cut the deck and put the bottom part crosswise on top. The magician talks for a moment. Then lift the top part and take the card under it.',
    'Max turns over the card in his hand.': 'Turn over the card in your hand.',
    'Max cuts off some cards, turns them face up and puts them back on the deck.': 'Cut off some cards, turn them face up and put them back on the deck.',
    'Max cuts deeper this time, turns that whole packet over and puts it back.': 'Cut deeper this time, turn that whole packet over and put it back.',
    'Max deals that many cards, one at a time, onto the table.': 'Deal that many cards, one at a time, onto the table.',
    'Max turns over the last card he dealt.': 'Turn over the last card you dealt.',
    'Max adds the two digits of his number and deals that many cards from his pile onto a new pile.': 'Add the two digits of your number and deal that many cards from your pile onto a new pile.',
    'Max turns over the top card of the pile in his hand.': 'Turn over the top card of the pile in your hand.',
    'Max deals cards one at a time onto the table and stops whenever he likes.': 'Deal cards one at a time onto the table and stop whenever you like.',
    'Max drops the rest of the deck on top of the cards he dealt.': 'Drop the rest of the deck on top of the cards you dealt.',
    'Max puts your face-up card on the dealt pile and drops the rest of the deck on top.': 'Put the magician’s face-up card on the dealt pile and drop the rest of the deck on top.',
    'Max deals the deck into two piles of #: one for him, one for you.': 'Deal the deck into two piles of #: one for you, one for the magician.',
    'Max points to one of the cards on the table.': 'Point to one of the cards on the table.',
    'Max takes the top card and holds it face down under his hand.': 'Take the top card and hold it face down under your hand.',
    'Max deals three cards with different values from # to # and makes a three-digit number. He reverses it, takes the smaller from the larger, then adds that answer to its own reverse.': 'Deal three cards with different values from # to # and make a three-digit number. Reverse it, take the smaller from the larger, then add that answer to its own reverse.',
    'While you look away, Max moves that many cards, one at a time, from the top of the deck to the bottom.': 'While the magician looks away, move that many cards, one at a time, from the top of the deck to the bottom.',
    'While you look away, Max turns over any two cards at a time, as often as he likes. Then he covers one card with his hand.': 'While the magician looks away, turn over any two cards at a time, as often as you like. Then cover one card with your hand.',
    'Max cuts the deck into two piles side by side: the top part on the left.': 'Cut the deck into two piles side by side: the top part on the left.',
    'Max takes a card from the middle of the left pile, looks at it, and puts it on top of the right pile.': 'Take a card from the middle of the left pile, look at it, and put it on top of the right pile.',
    'Max snaps his fingers and turns over the card on the table.': 'Snap your fingers and turn over the card on the table.',
    'Max shuffles the top # cards.': 'Shuffle the top # cards.',
    'Max takes a second card and remembers it too.': 'Take a second card and remember it too.',
    'Max turns over the top card and deals cards onto it, counting up from its value to # (J, Q and K count #). He does this # times.': 'Turn over the top card and deal cards onto it, counting up from its value to # (J, Q and K count #). Do this # times.',
    'Max adds up the three face-up values and deals that many cards.': 'Add up the three face-up values and deal that many cards.',
    'Max turns over the top card of the deck.': 'Turn over the top card of the deck.',
    'Max turns over the top card and deals cards onto it, counting up from its value to # (J = #, Q = #, K = #). He does this # times.': 'Turn over the top card and deal cards onto it, counting up from its value to # (J = #, Q = #, K = #). Do this # times.',
    'Max adds up the two face-up values and deals that many cards.': 'Add up the two face-up values and deal that many cards.',
    'While you look away, Max takes that many cards from the top and pockets them.': 'While the magician looks away, take that many cards from the top and put them in your pocket.',
    'Max turns over the card at his hour.': 'Turn over the card at your hour.',
    'While you look away, Max moves that many cards, one at a time, from the bottom of the deck to the top.': 'While the magician looks away, move that many cards, one at a time, from the bottom of the deck to the top.',
    'Max cuts the deck into four piles, from left to right: the top part of the deck ends up on the right.': 'Cut the deck into four piles, from left to right: the top part of the deck ends up on the right.',
    'Max deals the packet “down, under”: the top card onto the table, the next one under the packet, and so on until one card is left.': 'Deal the packet “down, under”: the top card onto the table, the next one under the packet, and so on until one card is left.',
    'Max deals the packet “under, down”: the top card goes under the packet, the next one onto the table, and so on until one card is left.': 'Deal the packet “under, down”: the top card goes under the packet, the next one onto the table, and so on until one card is left.',
    'You show Max five court cards. He thinks of one of them.': 'The magician shows you five court cards. Think of one of them.',
    'Max pushes his card back into the middle of the deck.': 'Push your card back into the middle of the deck.',
    'Max puts his card back on top of the deck.': 'Put your card back on top of the deck.',
    'Max puts his card on the bottom of the deck.': 'Put your card on the bottom of the deck.',
    'Max cuts off a few cards from the top and puts them underneath.': 'Cut off a few cards from the top and put them underneath.',
    'Max points to one of the piles.': 'Point to one of the piles.',
    'You spread the top part for Max. He takes a card and remembers it.': 'The magician spreads the top part for you. Take a card and remember it.',
    'Max deals cards one at a time, counting up to his number, and turns over the card at his number.': 'Deal cards one at a time, counting up to your number, and turn over the card at your number.',
    'While you look away, Max swaps the two cards he did NOT think of.': 'While the magician looks away, swap the two cards you did NOT think of.',
    'Max swaps pairs of cards several times, telling you which places he swaps each time.': 'Swap pairs of cards several times, telling the magician which places you swap each time.',
    'Max spells his name, M-A-X, moving one piece from the top to the bottom for each letter.': 'Spell M-A-X, moving one piece from the top to the bottom for each letter.',
    'Max spells M-A-G-I-C, moving one piece from the top to the bottom for each letter.': 'Spell M-A-G-I-C, moving one piece from the top to the bottom for each letter.',
    'Max secretly takes that many cards.': 'Secretly take that many cards.',
    'Max counts down to his number and secretly looks at the card there. He leaves the deck as it was.': 'Count down to your number and secretly look at the card there. Leave the deck as it was.',
    'Max deals cards onto the table, counting from his number up to #, and turns over the card on “#”.': 'Deal cards onto the table, counting from your number up to #, and turn over the card on “#”.',
    'Max takes his cards.': 'Take 1, 2 or 3 cards.',
    'Max deals four piles, counting down from # to # as he deals each card face up. When the count matches the card, he stops that pile. If he reaches # without a match, he covers the pile with one more card face down.': 'Deal four piles, counting down from # to # as you deal each card face up. When the count matches the card, stop that pile. If you reach # without a match, cover the pile with one more card face down.',
    'Max adds up the stopping values and deals that many cards.': 'Add up the stopping values and deal that many cards.',
    'Max turns over a card and deals cards onto it, counting up from its value to # (J = #, Q = #, K = #). He makes as many piles as he can and turns them face down. Then he keeps any three piles and gives you the rest of the cards.': 'Turn over a card and deal cards onto it, counting up from its value to # (J = #, Q = #, K = #). Make as many piles as you can and turn them face down. Then keep any three piles and give the magician the rest of the cards.',
    'Max deals about half the deck into a pile.': 'Deal about half the deck into a pile.',
    'Max riffle shuffles the two halves together.': 'Riffle shuffle the two halves together.',
    'Max turns over the next card.': 'Turn over the next card.',
    'Max cuts the deck about in half and riffle shuffles it once.': 'Cut the deck about in half and riffle shuffle it once.',
    'Max picks a card, and removes the other cards in its row and column. He does this four times, until he holds four cards.': 'Pick a card, and remove the other cards in its row and column. Do this four times, until you hold four cards.',
    'Max looks at the ten pairs on the table and remembers one pair.': 'Look at the ten pairs on the table and remember one pair.',
    'Max points to the rows that hold his two cards.': 'Point to the rows that hold your two cards.',
    'Max mixes the packet his way, as many times as he likes: either he cuts it, or he turns the top two cards over together.': 'Mix the packet your way, as many times as you like: either cut it, or turn the top two cards over together.',
    'While you look away, Max thinks of one card in the packet and turns just that card over, in its place.': 'While the magician looks away, think of one card in the packet and turn just that card over, in its place.',
    'Max cuts a few cards from the top to the bottom.': 'Cut a few cards from the top to the bottom.',
    'Max shuffles, deals five cards, and hands them to you.': 'Shuffle, deal five cards, and hand them to the magician.',
  };
  // The magician's lines that speak of Max as "he" are said without it; the others only get the volunteer's name.
  const MAG = {
    'Tell Max where to put his card back.': 'Tell {0} where to put the card back.',
    'Max deals cards face up one at a time. Say “stop” on his card.': '{0} deals cards face up one at a time. Say “stop” on the chosen card.',
    'Tell Max how many cards he cut off.': 'Tell {0} how many cards were cut off.',
    'Max turns over the card where he stopped (the bottom card of the cards he dropped).': '{0} turns over the card at the stopping point (the bottom card of the dropped cards).',
    'Tell Max what happens to the card he pointed to.': 'Tell {0} what happens to the chosen card.',
    'Tell Max what he cut.': 'Tell {0} what was cut.',
    'Hindu shuffle: pull small packets off the top of the deck into your left hand. Max says “stop!” whenever he likes. Show him a card.': 'Hindu shuffle: pull small packets off the top of the deck into your left hand. {0} says “stop!” at any moment. Show {0} a card.',
    'Riffle down the corner of the deck. Max says “stop!”. Lift the cards above that point and offer him the card at the cut.': 'Riffle down the corner of the deck. {0} says “stop!”. Lift the cards above that point and offer {0} the card at the cut.',
    'Tell Max how many cards he moved.': 'Tell {0} how many cards were moved.',
    'Tell Max his number.': 'Tell {0} the number.',
    'Take the five cards back, turn away and pocket one. Hand back the rest. Which four do you show him?': 'Take the five cards back, turn away and pocket one. Hand back the rest. Which four do you show?',
    'While Max is busy looking at his card…': 'While {0} is busy looking at the card…',
    'Tell Max what happens to the pile he pointed to.': 'Tell {0} what happens to the chosen pile.',
    'Hindu shuffle the deck. Max says “stop!” and you show him the bottom card of the packet in your right hand.': 'Hindu shuffle the deck. {0} says “stop!” and you show the bottom card of the packet in your right hand.',
    'Count your cards and tell Max the total of his three bottom cards.': 'Count your cards and tell {0} the total of the three bottom cards.',
    'Max pushes his card into the middle. Your little finger is ready…': '{0} pushes the card into the middle. Your little finger is ready…',
    'Show Max his card on top.': 'Show {0} the card on top.',
    'Max names his card. Spell it, dealing one card onto the table for each letter, and turn over the card on the last letter.': '{0} names the card. Spell it, dealing one card onto the table for each letter, and turn over the card on the last letter.',
  };
  const CARD = /^(A|[2-9]|10|J|Q|K)[SHCD]$/;
  const norm = (s) => String(s).replace(/\d+/g, '#');
  function fillNums(tpl, src) { const nums = String(src).match(/\d+/g) || []; let i = 0; return tpl.replace(/#/g, () => nums[i++] ?? '#'); }
  const stepText = (st, S) => { if (st.t2) return st.t2; const o = ME.OPS[st.op]; try { return o.text(st, S); } catch (_) { return st.op; } };
  // English instruction for the volunteer (the phones translate it).
  function volLine(st, S) {
    if (st.op === 'mnumber') return st.secret ? `Secretly think of a number from ${st.a} to ${st.b}.` : `Choose a number from ${st.a} to ${st.b}.`;
    if (st.op === 'mremainders') return 'Deal your secret cards into 3 piles, then 4 piles, then 5 piles, and tell the magician how many are left over each time.';
    if (st.op === 'mnameask') return 'Name a card and a number.';
    if (st.op === 'mswaps') return 'Swap pairs of cards several times, telling the magician which places you swap each time.';
    const t = stepText(st, null), k = norm(t);
    if (VOL[k]) return fillNums(VOL[k], t);
    if (VOL[t]) return VOL[t];
    return 'Your move.';
  }
  // What everyone learns after the volunteer's step (Card magic says it in Max's line).
  function volAfter(st, S) {
    if (st.op === 'mnumber' && !st.secret && S.max.n != null) return ['{0} chose {1}.', String(S.max.n)];
    if (st.op === 'mremainders' && S.rems) return ['Left over: {1} with 3 piles, {2} with 4 piles, {3} with 5 piles.', ...S.rems.map(String)];
    if (st.op === 'mnameask' && S.max.card) return ['{0} names the {1} and the number {2}.', ME.label(S.max.card), String(S.max.n)];
    if (st.op === 'mswaps' && S.swaps) return ['{0} swapped: {1}.', S.swaps.map(([a, b]) => ['left', 'middle', 'right'][a] + ' ↔ ' + ['left', 'middle', 'right'][b]).join(', ')];
    if (st.op === 'nimmax' && S.maxTook) return ['{0} took {1}.', String(S.maxTook)];
    return null;
  }
  const MAXRE = /(?:Max|Макс|Maks|Maxe|Maxi)[\p{L}]*/gu;
  function magLine(orig, name) {
    if (MAG[orig]) return F(MAG[orig], name);
    if (MAG[norm(orig)]) return F(fillNums(MAG[norm(orig)], orig), name);
    return T(orig).replace(MAXRE, name);
  }

  /* ---------------------------------------------------------------- the volunteer's choices (probe) */
  const cloneS = (S) => { const { R, rec, ...rest } = S; try { return structuredClone(rest); } catch (_) { return JSON.parse(JSON.stringify(rest)); } };
  const STOP = {};
  const RANDOM_OPS = ['flipany', 'mswaps', 'math1089', 'mcato', 'mgive5'];
  // Runs the step once on a copy and reports the first random choice it makes.
  function probe(T, S) {
    const pd = ME.pending(T, S); if (!pd || pd.who !== 'max') return null;
    const C = cloneS(S); let got = { kind: 'none' };
    const R = () => { got = { kind: 'random' }; throw STOP; };
    R.int = (lo, hi) => { got = { kind: 'int', lo, hi }; throw STOP; };
    R.pick = (arr) => { got = { kind: 'pick', ids: arr.map((c) => (c && c.id) || String(c)) }; throw STOP; };
    R.shuffle = () => { got = { kind: 'random' }; throw STOP; };
    try { pd.op.run(C, pd.step, undefined, R); } catch (e) { if (e !== STOP) got = { kind: 'random' }; }
    if (got.kind === 'int' && !(got.hi >= got.lo)) got = { kind: 'random' };
    const op = pd.step.op;
    // Steps that make many random moves at once are a single button: the engine mixes the cards.
    if (RANDOM_OPS.includes(op) || (got.kind === 'pick' && !got.ids.every((id) => CARD.test(id)))) got = { kind: 'random' };
    if (got.kind === 'int') got.style = op === 'mnumber' || op === 'nimmax' ? 'number' : op === 'mpointrow' ? 'row' : op === 'mpointpile' ? 'pile' : op === 'mpairs' || op === 'mreverse' ? 'index' : op === 'mstopdeal' ? 'stop' : op === 'mreturn' ? 'return' : /cut|lift|split|riffle/.test(op) ? 'cut' : 'take';
    got.op = op;
    return got;
  }
  function randomChoice(p) {
    if (!p) return {};
    if (p.kind === 'int') return { v: p.lo + Math.floor(Math.random() * (p.hi - p.lo + 1)) };
    if (p.kind === 'pick') return { v: Math.floor(Math.random() * p.ids.length) };
    return {};
  }
  // Performs the volunteer's step with their choice in place of the random one.
  function volAct(T, S, p, c) {
    const orig = S.R; let used = false;
    const R = () => orig();
    R.int = (lo, hi) => { if (!used && p && p.kind === 'int' && Number.isInteger(c.v)) { used = true; return Math.max(lo, Math.min(hi, c.v)); } return orig.int(lo, hi); };
    R.pick = (arr) => { if (!used && p && p.kind === 'pick' && Number.isInteger(c.v) && arr[c.v] !== undefined) { used = true; return arr[c.v]; } return orig.pick(arr); };
    R.shuffle = (a) => orig.shuffle(a);
    S.R = R;
    try { ME.act(T, S, undefined); } finally { S.R = orig; }
  }

  /* ---------------------------------------------------------------- host */
  let SH = null;
  const live = () => { const r = A()?.room; if (SH && SH.room !== r) SH = null; return SH; };
  const seatOf = (id) => A().room.players.findIndex((p) => p.id === id);
  const BLOCK = ['openChooser', 'start', 'nightStart', 'nightNext', 'nightFinish', 'again', 'new', 'lobby', 'bots', 'removeBot', 'kick', 'choose', 'vote', 'mode', 'backLobby', 'settings'];
  function deckFrom(list) {
    if (!Array.isArray(list) || list.length < 1 || list.length > 52) return null;
    const seen = new Set(), out = [];
    for (const k of list) { if (typeof k !== 'string') return null; const id = k.replace(/\*$/, ''); if (!CARD.test(id) || seen.has(id)) return null; seen.add(id); const c = ME.parse(id); c.up = k.endsWith('*'); out.push(c); }
    return out;
  }
  function reactors(sh) { const r = A().room; return r.players.filter((p) => !p.bot && p.id !== sh.by); }
  function maybeDone(sh) {
    if (sh.phase !== 'react') return;
    const list = reactors(sh).filter((p) => p.connected !== false);
    if (list.every((p) => { const x = sh.reacts[p.id]; return x && (x.v === 'fooled' || x.right != null); })) finishShow(sh);
  }
  function finishShow(sh) {
    if (sh.phase === 'done') return;
    sh.phase = 'done';
    const pts = {}; let fooled = 0;
    if (sh.S.ok) for (const p of reactors(sh)) { const x = sh.reacts[p.id]; if (!x) continue; if (x.v === 'fooled' || x.right === false) fooled++; else if (x.right === true) pts[p.id] = 1; }
    if (fooled) pts[sh.by] = fooled;
    sh.points = pts;
    sh.awarded = !!window.CUNight?.award(pts, 'Magic show', sh.by);
  }
  function scheduleBot(sh) {
    clearTimeout(sh.botT);
    const r = A().room, pd = sh.phase === 'perform' ? ME.pending(sh.T, sh.S) : null, vol = r.players.find((p) => p.id === sh.vol);
    if (!pd || pd.who !== 'max' || !vol || !vol.bot) return;
    sh.botT = setTimeout(() => { if (live() !== sh) return; const rev = sh.rev; doAct(sh, 'bot', { rev, c: randomChoice(probe(sh.T, sh.S)) }); A().broadcast(); }, 1500);
  }
  function doAct(sh, actor, m) {
    const T = sh.T, S = sh.S, pd = ME.pending(T, S);
    if (!pd || sh.phase !== 'perform' || m.rev !== sh.rev) return false;
    const r = A().room, vol = r.players.find((p) => p.id === sh.vol);
    if (pd.who === 'max') {
      const forOther = actor !== 'bot' && actor !== sh.vol && (actor === sh.by || actor === r.players[0].id) && (!vol || vol.connected === false || vol.bot);
      if (actor !== sh.vol && actor !== 'bot' && !forOther) return false;
      const p = probe(T, S), c = forOther ? randomChoice(p) : (m.c && typeof m.c === 'object' ? m.c : {});
      if (p.kind === 'int' && Number.isInteger(c.v) && (c.v < p.lo || c.v > p.hi)) return false;
      if (p.kind === 'pick' && Number.isInteger(c.v) && (c.v < 0 || c.v >= p.ids.length)) return false;
      const bk = cloneS(S);
      try { volAct(T, S, p, c); } catch (e) { console.error(e); for (const k of Object.keys(S)) if (k !== 'R') delete S[k]; Object.assign(S, bk); return false; }
      sh.log.push({ who: 'vol', text: volLine(pd.step, S), after: volAfter(pd.step, S) });
    } else {
      if (actor !== sh.by) return false;
      let choice = m.choice;
      if (pd.ask) {
        const ok = pd.ask === 'option' || pd.ask === 'number' || pd.ask === 'dealrow' ? Number.isInteger(choice)
          : pd.ask === 'card' ? typeof choice === 'string' && CARD.test(choice)
          : pd.ask === 'order' ? Array.isArray(choice) && choice.every(Number.isInteger) && choice.length <= 13
          : typeof choice === 'string' ? CARD.test(choice) : Array.isArray(choice) && choice.length <= 13 && choice.every((x) => typeof x === 'string' && CARD.test(x));
        if (!ok) return false;
      } else choice = undefined;
      const bk = cloneS(S);
      try { ME.act(T, S, choice); } catch (e) { console.error(e); for (const k of Object.keys(S)) if (k !== 'R') delete S[k]; Object.assign(S, bk); return false; }
      sh.flash = pd.step.op === 'glimpse' ? S.glimpse : null;
      sh.log.push({ who: 'mag', text: stepText(pd.step, S), op: pd.step.op });
    }
    if (sh.log.length > 40) sh.log.shift();
    sh.rev++;
    if (sh.hint !== S.i) sh.hint = -1;
    if (S.done) { sh.phase = S.ok ? 'react' : 'done'; if (!S.ok) finishShow(sh); else maybeDone(sh); }
    scheduleBot(sh);
    return true;
  }
  function host(id, p, m) {
    const api = A(), r = api.room; if (!r || !m || typeof m.type !== 'string') return false;
    const sh = live(), isHost = p === 0, player = r.players[p];
    if (m.type === 'showStart') {
      if (sh || api.role === 'local' || !player || player.bot) return true;
      if (!((r.phase === 'lobby' && r.screen === 'waiting') || r.phase === 'end')) return true;
      const T = MT.byId[m.trick], deck = deckFrom(m.deck), vol = r.players.find((x) => x.id === m.vol);
      if (!T || !deck || !vol || vol.id === id) return true;
      const seed = (Math.random() * 1e9) | 0;
      SH = { room: r, key: Date.now().toString(36) + seed.toString(36), by: id, vol: vol.id, T, S: ME.begin(T, deck, seed), phase: 'perform', reacts: {}, quiz: {}, hint: -1, flash: null, log: [], rev: 0, points: null };
      ME.settle(T, SH.S);
      if (SH.S.done) SH.phase = SH.S.ok ? 'react' : 'done';
      scheduleBot(SH); api.broadcast(); return true;
    }
    if (!sh) return false;
    if (m.type === 'showAct') { if (doAct(sh, id, m)) api.broadcast(); else api.broadcast(); return true; }
    if (m.type === 'showHint') { if (id === sh.by && sh.phase === 'perform') { const pd = ME.pending(sh.T, sh.S); if (pd && pd.ask && sh.hint !== sh.S.i) { sh.hint = sh.S.i; sh.S.hints++; api.broadcast(); } } return true; }
    if (m.type === 'showReact') {
      if (sh.phase !== 'react' || id === sh.by || !player || player.bot) return true;
      const x = sh.reacts[id];
      if (m.v === 'fooled' && !x) sh.reacts[id] = { v: 'fooled' };
      else if (m.v === 'know' && !x) {
        const others = MT.list.filter((t) => t.id !== sh.T.id).sort(() => Math.random() - 0.5).slice(0, 2).map((t) => t.id);
        const opts = [sh.T.id, ...others].sort(() => Math.random() - 0.5);
        sh.quiz[id] = { opts, right: opts.indexOf(sh.T.id) };
        sh.reacts[id] = { v: 'know', right: null };
      } else if (m.v === 'guess' && x && x.v === 'know' && x.right == null && Number.isInteger(m.k)) x.right = m.k === sh.quiz[id].right;
      maybeDone(sh); api.broadcast(); return true;
    }
    if (m.type === 'showEnd') {
      if (id !== sh.by && !isHost) return true;
      if (sh.phase === 'react') finishShow(sh);
      if (sh.phase === 'perform') { SH = null; clearTimeout(sh.botT); api.broadcast(); return true; }
      SH = null; clearTimeout(sh.botT); api.broadcast(); return true;
    }
    if (BLOCK.includes(m.type)) { if (isHost) api.notice(T('Finish the magic show first.')); return true; }
    return false;
  }

  /* ---------------------------------------------------------------- what each phone gets */
  function view(seat) {
    const sh = live(); if (!sh) return null;
    const r = A().room, T = sh.T, S = sh.S, me = r.players[seat]; if (!me) return null;
    const role = me.id === sh.by ? 'mag' : me.id === sh.vol ? 'vol' : 'aud';
    const pd = sh.phase === 'perform' ? ME.pending(T, S) : null;
    const tbl = ME.view(S);
    if (role === 'mag') tbl.max = {};
    const v = { key: sh.key, rev: sh.rev, trick: T.id, r: T.r, mag: seatOf(sh.by), vol: seatOf(sh.vol), role, phase: sh.phase, i: Math.min(S.i, T.steps.length), total: T.steps.length, tbl, log: sh.log.slice(-14) };
    if (role === 'mag') v.log = v.log.map((x) => x.who === 'vol' && /^Secretly|secretly/.test(x.text) ? { ...x, after: null } : x);
    else v.log = v.log.map((x) => (x.who === 'mag' ? { who: 'mag' } : x));
    if (pd) {
      const now = { who: pd.who === 'max' ? 'vol' : 'mag', ask: pd.ask || null };
      if (now.who === 'vol') { now.text = volLine(pd.step, S); const vp = r.players.find((p) => p.id === sh.vol); if (role === 'vol' || (vp && (vp.connected === false || vp.bot))) now.probe = probe(T, S); if (role !== 'mag' && now.probe && now.probe.kind === 'pick') now.cards = now.probe.ids; }
      else if (role === 'mag') {
        now.text = stepText(pd.step, S); now.op = pd.step.op;
        if (pd.ask) {
          const st = pd.step, o = pd.op;
          if (pd.ask === 'option') { try { now.options = o.options(st, S); } catch (_) { now.options = []; } }
          if (pd.ask === 'number') { try { now.range = o.range ? o.range(S, st) : [1, 52]; } catch (_) { now.range = [1, 52]; } }
          if (pd.ask === 'card') now.look = !!st.look;
          if (pd.ask === 'tap' || pd.ask === 'cards4' || pd.ask === 'order5') { now.k = pd.ask === 'cards4' ? 4 : pd.ask === 'order5' ? 5 : st.k || 1; now.src = pd.ask === 'order5' ? 'row' : st.op === 'princess' ? 'deck' : st.src === 'row' ? 'row' : st.src === 'piles' ? 'piles' : 'deck'; }
          if (pd.ask === 'dealrow') now.stop = !!o.stop;
          if (pd.ask === 'order') now.process = st.op === 'process4';
          if (sh.hint === S.i) now.why = st.why || 'Think about where your volunteer’s card is right now.';
        }
      }
      v.now = now;
    }
    if (role === 'mag' && sh.flash) v.flash = sh.flash;
    if (sh.phase !== 'perform') {
      v.result = { ok: S.ok, reveal: S.reveal || null, guess: S.max.guess || null, card: S.max.card || null, card2: S.max.card2 || null, answer: S.you.answer || null, pred: S.you.pred || null, out: S.out || null };
      v.reacts = reactors(sh).map((p) => ({ seat: seatOf(p.id), v: sh.reacts[p.id]?.v || null, right: sh.reacts[p.id]?.right ?? null }));
      if (role !== 'mag') { v.myReact = sh.reacts[me.id] || null; if (v.myReact && v.myReact.v === 'know' && v.myReact.right == null) v.quiz = sh.quiz[me.id].opts; }
      if (sh.phase === 'done') { v.points = sh.points || {}; v.awarded = sh.awarded; v.how = role === 'mag' || (v.myReact && v.myReact.right != null) ? T.id : null; }
    }
    return v;
  }

  /* ---------------------------------------------------------------- drawing */
  const isRed = (c) => c.s === 'H' || c.s === 'D';
  function card(c, opts = {}) {
    const face = opts.face !== undefined ? opts.face : c.up;
    const e = h(opts.tag || 'span', { class: 'mg-card' + (face ? (isRed(c) ? ' red' : ' black') : ' back') + (opts.cls ? ' ' + opts.cls : '') + (c.half ? ' half-' + c.half : ''), 'data-no-translate': '', title: face ? ME.label(c) : null });
    if (face) e.append(h('b', null, ME.RN[c.r]), h('i', null, ME.SYM[c.s]));
    if (opts.onclick) { e.setAttribute('role', 'button'); e.tabIndex = 0; e.addEventListener('click', opts.onclick); e.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); opts.onclick(ev); } }); }
    return e;
  }
  const cardOf = (id) => { const c = ME.parse(id); c.up = true; return c; };
  function table(S, v, names) {
    const wrap = h('div', { class: 'mg-table' }), secret = v.role !== 'mag', mk = S.mark || {}, seen = new Map();
    const kc = (c, box, i, opts = {}) => { const base = c.id + (c.half ? '/' + c.half : ''), n = seen.get(base) || 0; seen.set(base, n + 1); const e = card(c, opts); e.dataset.k = n ? base + '#' + n : base; e.dataset.box = box; e.dataset.i = String(i); return e; };
    const stack = (cards, box, cls) => {
      if (!cards.length) return h('div', { class: 'mg-stack empty' + (cls ? ' ' + cls : '') }, '—');
      const st = h('div', { class: 'mg-stack' + (cls ? ' ' + cls : '') });
      cards.forEach((c, i) => { const e = kc(c, box, i); e.dataset.stack = '1'; e.style.zIndex = String(cards.length - i); if (i) { e.classList.add('under'); e.setAttribute('aria-hidden', 'true'); } st.append(e); });
      st.append(h('span', { class: 'mg-count' }, String(cards.length)));
      return st;
    };
    const mx = S.max || {};
    if (S.hand.length || (secret && mx.card)) {
      wrap.append(h('div', { class: 'mg-zone mg-maxzone' }, h('span', { class: 'mg-label' }, said(F(S.hand.length ? '{0}’s hand' : '{0}’s card', names.vol))),
        S.hand.length ? h('div', { class: 'mg-row' }, S.hand.map((c, i) => kc(c, 'hand', i, { face: secret || c.up }))) : card(mx.card, { face: true, cls: 'ghost' }),
        secret && mx.card2 ? card(mx.card2, { face: true, cls: 'ghost' }) : null));
    }
    if (S.piles.length) {
      const lay = S.layout, piles = h('div', { class: 'mg-piles lay-' + lay });
      S.piles.forEach((p, i) => {
        const marked = mk.pile === i || (mk.piles || []).includes(i);
        const inner = lay === 'cols' || lay === 'rows' ? h('div', { class: 'mg-fan' }, p.map((c, j) => kc(c, 'pile' + i, j, { cls: mk.cells && mk.cells.some(([rr, col]) => rr === i && col === j) ? 'hit' : '' }))) : stack(p, 'pile' + i);
        const pos = lay === 'clock' && S.piles.length === 12 ? { style: `left:${50 + 40 * Math.sin((i + 1) * Math.PI / 6)}%;top:${50 - 40 * Math.cos((i + 1) * Math.PI / 6)}%` } : {};
        piles.append(h('div', Object.assign({ class: 'mg-pile' + (marked ? ' marked' : '') }, pos), inner, lay === 'clock' ? h('small', null, String(i + 1)) : null));
      });
      wrap.append(h('div', { class: 'mg-zone' }, h('span', { class: 'mg-label' }, T('On the table')), piles));
    }
    if (S.row.length) wrap.append(h('div', { class: 'mg-zone' }, h('span', { class: 'mg-label' }, T('Row')), h('div', { class: 'mg-row wrap' }, S.row.map((c, i) => kc(c, 'row', i, { cls: mk.row === i ? 'hit' : '' })))));
    const d = S.deck;
    if (d.length) {
      const spread = S.layout === 'spread' || (S.done && d.some((c) => c.up));
      wrap.append(h('div', { class: 'mg-zone' }, h('span', { class: 'mg-label' }, F('Deck · {0} cards', d.length)), spread ? h('div', { class: 'mg-spread' }, d.map((c, i) => kc(c, 'deck', i))) : stack(d, 'deck', 'big')));
    }
    if (S.marker && !S.deck.some((x) => x.id === S.marker.id)) wrap.append(h('div', { class: 'mg-zone' }, h('span', { class: 'mg-label' }, v.role === 'mag' ? T('Your face-up card') : T('The magician’s face-up card')), kc(S.marker, 'marker', 0, { face: true })));
    const aside = [S.rest.length ? F('{0} cards set aside', S.rest.length) : '', S.aside.length ? (secret ? F('{0} cards in {1}’s pocket', S.aside.length, names.vol) : F('{0} has some cards in a pocket', names.vol)) : ''].filter(Boolean).join(' · ');
    if (aside) wrap.append(h('p', { class: 'mg-aside' }, said(aside)));
    if (secret && mx.n != null) wrap.append(h('p', { class: 'mg-aside' }, said(F('{0}’s number: {1}', names.vol, mx.n))));
    if (S.say) wrap.append(h('div', { class: 'mg-say', 'data-no-translate': '', 'aria-hidden': 'true' }, S.say));
    return wrap;
  }

  // The volunteer's controls.
  function volControls(v, send, tbl) {
    const p = v.now.probe || { kind: 'none' }, box = h('div', { class: 'mg-choose cu-show-choose' });
    const go = (c) => send({ type: 'showAct', rev: v.rev, c });
    if (p.kind === 'int' && p.style === 'number') {
      const n = p.hi - p.lo + 1;
      if (n <= 30) box.append(h('div', { class: 'cu-show-numbers' }, Array.from({ length: n }, (_, k) => btn(String(p.lo + k), () => go({ v: p.lo + k }), 'cu-show-num'))));
      else {
        let val = p.lo; const out = h('input', { type: 'number', min: p.lo, max: p.hi, value: val, class: 'mg-num', 'aria-label': T('Number'), inputmode: 'numeric' });
        const set = (x) => { val = Math.max(p.lo, Math.min(p.hi, x)); out.value = val; };
        out.addEventListener('input', () => { const x = parseInt(out.value, 10); if (!isNaN(x)) val = Math.max(p.lo, Math.min(p.hi, x)); });
        box.append(h('div', { class: 'mg-stepper' }, btn('−', () => set(val - 1), 'mg-sq'), out, btn('+', () => set(val + 1), 'mg-sq'), btn(T('OK'), () => go({ v: val }), 'primary')), h('small', { class: 'mg-muted' }, F('From {0} to {1}', p.lo, p.hi)));
      }
    } else if (p.kind === 'int' && p.style === 'row' && tbl.row.length) {
      box.append(h('p', { class: 'mg-muted' }, T('Tap a card.')), h('div', { class: 'mg-row wrap' }, tbl.row.map((c, k) => card(c, { onclick: () => go({ v: Math.max(p.lo, Math.min(p.hi, k)) }) }))));
    } else if (p.kind === 'int' && p.style === 'pile' && tbl.piles.length) {
      box.append(h('p', { class: 'mg-muted' }, T('Tap a pile.')), h('div', { class: 'mg-piles pick lay-stacks' }, tbl.piles.map((pl, k) => h('button', { type: 'button', class: 'mg-pile pickable', onclick: () => go({ v: Math.max(p.lo, Math.min(p.hi, k)) }) }, pl[0] ? card(pl[0]) : '—', h('span', { class: 'mg-order' }, F('Pile {0}', k + 1))))));
    } else if (p.kind === 'int' && p.style === 'index') {
      box.append(h('p', { class: 'mg-muted' }, T('Choose one:')), h('div', { class: 'cu-show-numbers' }, Array.from({ length: p.hi - p.lo + 1 }, (_, k) => btn(String(k + 1), () => go({ v: p.lo + k }), 'cu-show-num'))));
    } else if (p.kind === 'int') {
      const n = Math.min(52, p.hi - p.lo + 1);
      box.append(h('p', { class: 'mg-muted' }, p.style === 'cut' ? T('Tap where to cut.') : p.style === 'stop' ? T('Tap where to stop.') : p.style === 'return' ? T('Tap where to push your card in.') : T('Tap a card to take it.')),
        h('div', { class: 'cu-show-fan', role: 'group' }, Array.from({ length: n }, (_, k) => { const e = card({ r: 1, s: 'S', id: 'x' + k }, { face: false, onclick: () => go({ v: p.lo + k }) }); e.setAttribute('aria-label', F('Card {0}', p.lo + k)); return e; })));
    } else if (p.kind === 'pick') {
      box.append(h('p', { class: 'mg-muted' }, T('Tap the card you choose. Only you and the audience see it.')), h('div', { class: 'mg-spread row' }, p.ids.map((id, k) => card(cardOf(id), { onclick: () => go({ v: k }) }))));
    } else {
      const label = /shuffle|riffle/.test(p.op) ? '🔀 ' + T('Shuffle') : /point/.test(p.op) ? '☝ ' + T('Point to it') : T('Do it') + ' ▶';
      box.append(btn(label, () => go({}), 'primary'));
    }
    return box;
  }
  // The magician's controls (the same choices as performing for Max in Card magic).
  function magControls(v, send, tbl) {
    const n = v.now, box = h('div', { class: 'mg-choose cu-show-choose' }), go = (choice) => send({ type: 'showAct', rev: v.rev, choice });
    if (!n.ask) { box.append(btn(T('Do it') + ' ▶', () => go(undefined), 'primary')); return box; }
    if (n.ask === 'option') box.append(h('div', { class: 'mg-options' }, (n.options || []).map((label, i) => btn(T(label), () => go(i)))));
    else if (n.ask === 'number') {
      const [lo, hi] = n.range || [1, 52]; let val = lo;
      const out = h('input', { type: 'number', min: lo, max: hi, value: val, class: 'mg-num', 'aria-label': T('Number'), inputmode: 'numeric' });
      const set = (x) => { val = Math.max(lo, Math.min(hi, x)); out.value = val; };
      out.addEventListener('input', () => { const x = parseInt(out.value, 10); if (!isNaN(x)) val = Math.max(lo, Math.min(hi, x)); });
      box.append(h('div', { class: 'mg-stepper' }, btn('−', () => set(val - 1), 'mg-sq'), out, btn('+', () => set(val + 1), 'mg-sq'), btn(T('OK'), () => go(val), 'primary')), h('small', { class: 'mg-muted' }, F('From {0} to {1}', lo, hi)));
    } else if (n.ask === 'card') {
      if (n.look) box.append(h('p', { class: 'mg-muted' }, T('You look through the deck:')), h('div', { class: 'mg-spread' }, tbl.deck.map((c) => card(c, { face: true }))));
      const g = h('div', { class: 'mg-picker', role: 'grid', 'aria-label': T('Choose a card') });
      for (const s of ['S', 'H', 'C', 'D']) g.append(h('div', { class: 'mg-picker-row', role: 'row' }, Array.from({ length: 13 }, (_, i) => { const c = ME.mk(i + 1, s); c.up = true; return card(c, { tag: 'button', onclick: () => go(c.id) }); })));
      box.append(g);
    } else if (n.ask === 'order') {
      const picked = [], count = tbl.piles.length, info = h('p', { class: 'mg-muted' }), piles = h('div', { class: 'mg-piles pick lay-' + tbl.layout });
      const draw = () => {
        piles.replaceChildren(...tbl.piles.map((p, i) => { const k = picked.indexOf(i); return h('button', { type: 'button', class: 'mg-pile pickable' + (k >= 0 ? ' chosen' : '') + (tbl.mark?.pile === i ? ' marked' : ''), onclick: () => { if (k >= 0) return; picked.push(i); if (picked.length === count) go(picked.slice()); else draw(); } },
          tbl.layout === 'stacks' ? h('div', { class: 'mg-stack' }, p[0] ? card(p[0]) : '—') : h('div', { class: 'mg-fan' }, p.map((c) => card(c))), h('span', { class: 'mg-order' }, k >= 0 ? String(k + 1) : F('Pile {0}', i + 1))); }));
        info.textContent = picked.length ? F('Picked {0} of {1}.', picked.length, count) : n.process ? T('Tap the piles in the order you work through them.') : T('Tap the piles in order: the first one goes on top.');
      };
      draw(); box.append(info, piles, btn(T('Undo'), () => { picked.pop(); draw(); }, 'mg-ghost'));
    } else if (n.ask === 'tap' || n.ask === 'cards4' || n.ask === 'order5') {
      const k = n.k || 1, src = n.src === 'row' ? tbl.row : n.src === 'piles' ? null : tbl.deck, picked = [], area = h('div');
      const mixed = src && src.some((c) => c.up) && src.some((c) => !c.up);
      const note = h('p', { class: 'mg-muted' }, n.ask === 'order5' ? T('Tap the card to hide first, then the other four in order.') : k > 1 ? F('Tap {0} cards.', k) : n.op === 'secretcut' ? T('You look through the deck. Tap the card to cut to the top.') : T('Tap a card.'));
      const draw = () => {
        const mkc = (c) => card(c, { face: mixed ? c.up : true, cls: picked.includes(c.id) ? 'picked' : '', onclick: () => { const j = picked.indexOf(c.id); if (j >= 0) picked.splice(j, 1); else picked.push(c.id); if (picked.length === k) { const val = picked.slice(); picked.length = 0; go(k === 1 ? val[0] : val); } else draw(); } });
        if (src) area.replaceChildren(h('div', { class: 'mg-spread' + (src === tbl.row ? ' row' : '') }, src.map(mkc)));
        else area.replaceChildren(h('div', { class: 'mg-piles lay-' + tbl.layout }, tbl.piles.map((p) => h('div', { class: 'mg-pile' }, h('div', { class: 'mg-fan' }, p.map(mkc))))));
      };
      draw(); box.append(note, area);
    } else if (n.ask === 'dealrow') {
      let k = 0; const row = h('div', { class: 'mg-row wrap' }), draw = () => row.replaceChildren(...tbl.deck.slice(0, k).map((c) => card(c, { face: true })));
      box.append(h('p', { class: 'mg-muted' }, n.stop ? T('Cards are dealt one at a time. Say stop on the right one.') : T('Deal as many as you like, then stop.')), row,
        h('div', { class: 'mg-options' }, btn(n.stop ? T('Next card ▶') : T('Deal one ▶'), () => { if (k < tbl.deck.length) { k++; draw(); } }, 'primary'), btn(n.stop ? T('✋ Stop! That’s it') : T('Stop and bet'), () => { if (k > 0) go(k); })));
    }
    return box;
  }
  function logList(v, names) {
    return h('ol', null, v.log.map((x) => {
      if (x.who === 'mag') return h('li', null, h('b', null, '🎩 ', who(names.mag)), ' ', x.text ? said(magLine(x.text, names.vol)) : T('works the cards…'));
      const after = x.after ? said(F(x.after[0], names.vol, ...x.after.slice(1).map((y) => String(y).replace(/\b(left|middle|right)\b/g, (w) => T(w))))) : null;
      return h('li', null, h('b', null, '🙋 ', who(names.vol)), ' ', T(x.text), after ? [' ', after] : null);
    }));
  }
  function trickName(id) { const t = MT.byId[id]; return t ? T(t.n) : id; }
  function resultBox(v, names, send, isHost) {
    const R = v.result, box = h('div', { class: 'cu-show-result ' + (R.ok ? 'ok' : 'bad') });
    const shown = R.guess || R.reveal || R.out || R.answer;
    if (R.ok) {
      box.append(h('h2', null, '✨ ', T('Ta-da!')));
      if (shown) box.append(h('p', { class: 'mg-outcome' }, said(F('{0} reveals:', names.mag)), ' ', card(Object.assign({}, shown, { up: true }), { face: true })));
      if (R.card) box.append(h('p', null, said(F('{0}’s card was', names.vol)), ' ', card(Object.assign({}, R.card, { up: true }), { face: true }), R.card2 ? [' ', card(Object.assign({}, R.card2, { up: true }), { face: true })] : null));
    } else {
      box.append(h('h2', null, T('Not quite!')), h('p', null, said(F('The trick didn’t come out right this time. {0} can practise it with Coach Max in Card magic.', names.mag))));
      if (R.card) box.append(h('p', null, said(F('{0}’s card was', names.vol)), ' ', card(Object.assign({}, R.card, { up: true }), { face: true })));
    }
    if (v.phase === 'react' && v.role !== 'mag') {
      if (!v.myReact) box.append(h('p', { class: 'cu-show-ask' }, T('Did the magician fool you?')), h('div', { class: 'party-grid' }, btn('🤯 ' + T('You fooled me!'), () => send({ type: 'showReact', v: 'fooled' }), 'primary'), btn('🧐 ' + T('I know how!'), () => send({ type: 'showReact', v: 'know' }))));
      else if (v.quiz) box.append(h('p', { class: 'cu-show-ask' }, T('Then which secret was it? (Coach Max’s lessons, where Max plays the spectator.)')), h('div', { class: 'cu-show-quiz' }, v.quiz.map((id, k) => btn(T(MT.byId[id].how), () => send({ type: 'showReact', v: 'guess', k })))));
      else box.append(h('p', { class: 'quiet' }, T('Waiting for the others…')));
    }
    if (v.reacts && v.reacts.length) {
      const pl = A().snapshot?.room?.players || [];
      box.append(h('ul', { class: 'cu-show-reacts' }, v.reacts.map((x) => h('li', null, who(pl[x.seat]?.name || ''), ': ',
        x.v === 'fooled' ? '🤯 ' + T('Fooled!') : x.v === 'know' ? (x.right == null ? '🧐 ' + T('Thinks they know…') : x.right ? '🎯 ' + T('Spotted the secret!') : '🤯 ' + T('Fooled after all!')) : '…'))));
    }
    if (v.phase === 'done') {
      const pl = A().snapshot?.room?.players || [], pts = v.points || {}, lines = Object.entries(pts).map(([id, n]) => { const p = pl.find((x) => x.id === id); return p ? h('li', null, who(p.name), ' +' + n) : null; }).filter(Boolean);
      if (lines.length) box.append(h('h3', null, v.awarded ? T('Points for the party night') : T('Points')), h('ul', { class: 'cu-show-points' }, lines));
      if (v.how && v.role === 'mag') box.append(h('p', { class: 'quiet' }, T('Practise it again any time in Card magic.')));
      if (v.role === 'mag' || isHost) box.append(btn('🎩 ' + T('Close the show'), () => send({ type: 'showEnd' }), 'primary wide'));
      else box.append(h('p', { class: 'quiet' }, T('The magician closes the show.')));
    } else if (v.phase === 'react' && (v.role === 'mag' || isHost)) box.append(btn(T('Finish without waiting'), () => send({ type: 'showEnd' }), 'mg-ghost'));
    return box;
  }

  let last = { sig: '', key: '', rev: -1, tbl: null };
  function sendCmd(m) { A().command(m); }
  function render(x) {
    const api = A(); if (!api || !x || !x.room) return;
    let sec = $('magicShow');
    const v = x.show, r = x.room;
    entry(x);
    if (!v) { if (sec) sec.hidden = true; if (document.querySelector('.party-app')?.dataset.screen === 'show') document.querySelector('.party-app').dataset.screen = r.phase === 'lobby' ? (r.screen === 'select' ? 'select' : 'waiting') : r.phase; last = { sig: '', key: '', rev: -1, tbl: null }; return; }
    if (!sec) { sec = h('section', { id: 'magicShow', class: 'cu-show' }); $('room').append(sec); }
    for (const id of ['waitingScreen', 'selectionScreen', 'match', 'score']) { const e = $(id); if (e) e.hidden = true; }
    const np = $('nightPanel'); if (np) np.hidden = true;
    sec.hidden = false;
    document.querySelector('.party-app').dataset.screen = 'show';
    const pl = r.players, names = { mag: pl[v.mag]?.name || '', vol: pl[v.vol]?.name || '' };
    const sig = [v.key, v.rev, v.phase, JSON.stringify(v.myReact || null), JSON.stringify(v.reacts || null), (v.now && v.now.why) || '', !!v.flash, pl.map((p) => p.name + (p.connected === false ? '0' : '1')).join(','), api.lang].join('|');
    if (sig === last.sig) return;
    const animate = last.key === v.key && last.rev !== v.rev && last.tbl && AN && !AN.reduced();
    const prevTbl = last.tbl;
    last = { sig, key: v.key, rev: v.rev, tbl: v.tbl };
    const isHost = api.role !== 'guest', T0 = MT.byId[v.trick];
    const roleLine = v.role === 'mag' ? T('You are the magician. Only you see your secret moves.') : v.role === 'vol' ? T('You are the volunteer. The magician can’t see what you choose.') : T('You are in the audience. You see the volunteer’s choices, but not the magician’s secrets.');
    sec.replaceChildren(
      h('div', { class: 'cu-show-head cu-rarity-' + v.r },
        h('div', { class: 'kicker' }, '🎩 ', T('MAGIC SHOW')),
        h('h2', null, trickName(v.trick)),
        h('p', { class: 'cu-show-cast' }, '🎩 ', who(names.mag), ' · 🙋 ', who(names.vol)),
        h('p', { class: 'quiet' }, roleLine),
        h('progress', { max: v.total, value: v.i, 'aria-label': T('Progress') })));
    const tb = table(v.tbl, v, names);
    tb.addEventListener('click', (e) => { if (AN && AN.busy() && !e.target.closest('button,[role=button]')) AN.skip(); });
    sec.append(tb);
    if (v.flash) sec.append(h('div', { class: 'mg-glimpse', role: 'status' }, h('span', null, T('Remember this card!')), card(Object.assign({}, v.flash, { up: true }), { face: true })));
    const ctl = h('div', { class: 'mg-controls cu-show-controls' });
    if (v.now) {
      const n = v.now, vp = pl[v.vol];
      if (n.who === 'vol') {
        ctl.append(h('p', { class: 'mg-now' }, h('span', { class: 'mg-who max' }, '🙋 ', who(names.vol)), ' ', T(n.text)));
        if (v.role === 'vol') ctl.append(volControls(v, sendCmd, v.tbl));
        else if (n.probe && vp && (vp.bot || vp.connected === false) && (v.role === 'mag' || isHost)) ctl.append(vp.bot ? h('p', { class: 'quiet' }, T('The computer volunteer is choosing…')) : btn(F('Choose for {0}', names.vol), () => sendCmd({ type: 'showAct', rev: v.rev, c: {} }), 'mg-ghost'));
        else ctl.append(h('p', { class: 'quiet' }, said(F('Waiting for {0}…', names.vol))));
        if (v.role !== 'mag' && n.cards) ctl.append(h('div', { class: 'mg-spread row' }, n.cards.map((id) => card(cardOf(id)))));
      } else if (v.role === 'mag') {
        ctl.append(h('p', { class: 'mg-now' }, h('span', { class: 'mg-who you' }, '🎩 ', T('You')), ' ', said(magLine(n.text, names.vol))));
        if (n.why) ctl.append(h('p', { class: 'mg-why' }, '💡 ', h('b', null, T('Coach Max’s tip:')), ' ', T(n.why)));
        ctl.append(magControls(v, sendCmd, v.tbl));
        if (n.ask && !n.why) ctl.append(btn('💡 ' + T('Hint'), () => sendCmd({ type: 'showHint' }), 'mg-ghost'));
      } else ctl.append(h('p', { class: 'mg-now' }, h('span', { class: 'mg-who you' }, '🎩 ', who(names.mag)), ' ', T('works the cards…')));
      sec.append(ctl);
    } else if (v.result) sec.append(resultBox(v, names, sendCmd, isHost));
    sec.append(h('details', { class: 'mg-log' }, h('summary', null, T('What happened so far')), logList(v, names)));
    if (v.phase === 'perform' && (v.role === 'mag' || isHost)) sec.append(h('div', { class: 'mg-actions' }, btn(T('Stop the show'), () => sendCmd({ type: 'showEnd' }), 'mg-ghost')));
    if (animate) {
      const cur = sec.querySelector('.mg-table'), old = table(prevTbl, v, names);
      cur.replaceWith(old);
      AN.sequence(2, (i) => { const c = sec.querySelector('.mg-table'); if (!c) return null; const t = i === 0 ? old : table(v.tbl, v, names); if (i) { t.addEventListener('click', (e) => { if (AN.busy() && !e.target.closest('button,[role=button]')) AN.skip(); }); c.replaceWith(t); } return t; }, { out: () => sec.querySelector('.mg-aside') });
    }
    if (v.phase === 'react' && last.phaseSeen !== v.key) { last.phaseSeen = v.key; try { window.CUSound?.play('win'); } catch (_) {} }
  }

  /* ---------------------------------------------------------------- starting a show */
  function ownedTricks() {
    const EC = window.CUEconomy, s = EC ? EC.state() : { owned: [] };
    let admin = false; try { admin = !!window.CUAdmin?.active?.(); } catch (_) {}
    return MT.list.filter((t) => t.free || admin || s.owned.includes('trick:' + t.id)).map((t) => ({ t, mastered: s.owned.includes('trick-ok:' + t.id), done: s.owned.includes('trick-done:' + t.id) }));
  }
  function savedDeck(T) {
    try {
      const x = JSON.parse(localStorage.getItem('cu-magic-v1') || '{}')?.decks?.[T.id];
      if (!Array.isArray(x) || x.length < 2) return null;
      const d = x.map((k) => { const c = ME.parse(String(k).replace('*', '')); c.up = String(k).endsWith('*'); return c; });
      return T.need.every((n) => { try { return n.test(d); } catch (_) { return false; } }) ? d : null;
    } catch (_) { return null; }
  }
  const impromptu = (T) => T.need.length === 1 && /^No setup/.test(T.need[0].t);
  function deckFor(T) { const own = savedDeck(T); if (own) return { deck: own, own: true }; return { deck: impromptu(T) ? ME.plain() : ME.arranged(T), own: false }; }
  let dlg = null;
  function openDialog() {
    const api = A(), r = api.snapshot?.room; if (!r) return;
    const meIdx = api.me, mine = r.players[meIdx], others = r.players.map((p, i) => ({ p, i })).filter((x) => x.i !== meIdx);
    if (dlg) dlg.remove();
    dlg = h('dialog', { class: 'cu-show-dialog' });
    const list = ownedTricks().sort((a, b) => (b.mastered - a.mastered) || (b.done - a.done));
    let pick = list[0]?.t.id || null, vol = (others.find((x) => !x.p.bot) || others[0])?.p.id || null;
    const draw = () => {
      const T0 = MT.byId[pick], dk = T0 ? deckFor(T0) : null;
      dlg.replaceChildren(h('form', { method: 'dialog' },
        h('div', { class: 'row' }, h('h2', null, '🎩 ', T('Magic show')), btn('×', () => dlg.close(), '', { 'aria-label': T('Close') })),
        h('p', { class: 'quiet' }, T('Perform a trick you learned in Card magic. Your volunteer picks the cards on their own phone, and everyone else watches. Fool your friends to score points.')),
        h('h3', null, T('Your trick')),
        list.length ? h('div', { class: 'cu-show-tricks' }, list.map(({ t, mastered, done }) => h('button', { type: 'button', class: 'cu-show-trick cu-rarity-' + t.r + (t.id === pick ? ' on' : ''), 'aria-pressed': String(t.id === pick), onclick: () => { pick = t.id; draw(); } },
          h('b', null, T(t.n)), h('small', null, T(TIER[t.r] || t.r), mastered ? ' · ★' : done ? ' · ✓' : '')))) : h('p', null, T('You don’t have any tricks yet.')),
        T0 ? h('p', { class: 'quiet' }, h('b', null, T('In Card magic:')), ' ', T(T0.fx)) : null,
        T0 && !impromptu(T0) ? h('p', { class: 'quiet' }, dk.own ? '✓ ' + T('Your set-up deck is ready.') : '🃏 ' + T('No set-up deck saved for this trick, so Coach Max sets one up for you backstage.')) : null,
        h('h3', null, T('Your volunteer')),
        others.length ? h('div', { class: 'cu-show-vols' }, others.map(({ p }) => h('button', { type: 'button', class: p.id === vol ? 'on' : '', 'aria-pressed': String(p.id === vol), onclick: () => { vol = p.id; draw(); } }, who(p.name), p.bot ? ' 🤖' : ''))) : h('p', null, T('Invite a friend first.')),
        h('a', { href: 'magic.html', class: 'quiet cu-show-learn' }, T('Learn more tricks in Card magic →')),
        btn('🎩 ' + T('Start the show'), () => { if (!pick || !vol) return; const d = deckFor(MT.byId[pick]).deck; A().command({ type: 'showStart', trick: pick, vol, deck: d.map((c) => c.id + (c.up ? '*' : '')) }); dlg.close(); }, 'primary wide', { disabled: !pick || !vol ? true : null })));
    };
    draw();
    (document.querySelector('.party-app') || document.body).append(dlg);
    dlg.addEventListener('close', () => { dlg.remove(); dlg = null; });
    dlg.showModal();
  }
  function entry(x) {
    const api = A(), r = x.room;
    let box = $('showEntry');
    const where = !x.show && api.role !== 'local' && r.players.length >= 2 && ((r.phase === 'lobby' && r.screen === 'waiting') || r.phase === 'end');
    if (!where) { if (box) box.hidden = true; return; }
    if (!box) box = h('div', { id: 'showEntry', class: 'party-panel cu-show-entry' });
    const anchor = r.phase === 'end' ? $('result') : ($('nightPanel') && !$('nightPanel').hidden ? $('nightPanel') : $('lobbyPanel'));
    if (anchor && box.previousElementSibling !== anchor) anchor.after(box);
    box.hidden = false;
    const key = r.phase + '|' + api.lang;
    if (box.dataset.k === key) return;
    box.dataset.k = key;
    box.replaceChildren(h('div', { class: 'cu-show-entry-copy' }, h('b', null, '🎩 ', T('Magic show')), h('small', { class: 'quiet' }, T('Perform a trick you learned for everyone here. A friend picks the card on their own phone.'))),
      btn(T('Perform a trick'), openDialog, 'cu-show-open'));
  }

  window.CUMagicShow = { host, view, render, _test: { probe, volLine, magLine, VOL, MAG, randomChoice, volAct, live: () => live() } };
})();
