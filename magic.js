/* Card Universe 7.7 · Card magic with Coach Max (magic.html).
   The trick shop (100 tricks, bought with coins by rarity), Max's lesson, a demonstration by Max, the deck
   setup table (from a plain deck) and the performance for Max, who plays the spectator and checks the result.
   Tricks run on the real deck simulation (magic-engine.js, magic-tricks.js); nothing is scripted.
   Saved: bought tricks as 'trick:<id>' and finished tricks as 'trick-done:<id>' / mastered as 'trick-ok:<id>' in
   the economy save's owned list (synced and merged like other purchases; no other code reads these ids).
   The player's set-up decks stay on this device (cu-magic-v1). */
(function () {
  'use strict';
  const E = window.CUMagicEngine, M = window.CUMagicTricks, EC = window.CUEconomy;
  if (!E || !M) return;
  const $ = (id) => document.getElementById(id);
  const TIERS = ['common', 'rare', 'epic', 'legendary', 'mythic'];
  const TIER = { common: 'Common', rare: 'Rare', epic: 'Epic', legendary: 'Legendary', mythic: 'Mythic' };
  const KEY = 'cu-magic-v1';
  const SHAPE = { common: 'circle', rare: 'diamond', epic: 'hexagon', legendary: 'star', mythic: 'spark' };
  const app = $('magicApp');
  const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; } };

  // ------------------------------------------------------------------ tiny DOM helper
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'html') e.innerHTML = v; else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(3)) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
    return e;
  }
  const btn = (text, fn, cls, extra) => h('button', Object.assign({ type: 'button', class: cls || '', onclick: fn }, extra || {}), text);

  // ------------------------------------------------------------------ saves
  function local() { try { const x = JSON.parse(localStorage.getItem(KEY) || '{}'); return x && typeof x === 'object' ? x : {}; } catch (_) { return {}; } }
  function saveLocal(x) { try { localStorage.setItem(KEY, JSON.stringify(x)); } catch (_) {} }
  const admin = () => { try { return !!window.CUAdmin?.active?.(); } catch (_) { return false; } };
  const econ = () => (EC ? EC.state() : { coins: 0, owned: [] });
  const owned = (s, id) => !!M.byId[id]?.free || admin() || s.owned.includes('trick:' + id);
  const done = (s, id) => s.owned.includes('trick-done:' + id) || s.owned.includes('trick-ok:' + id);
  const mastered = (s, id) => s.owned.includes('trick-ok:' + id);
  const price = (T) => (T.free ? 0 : M.PRICES[T.r]);
  function mark(id, ok) { if (!EC) return; const s = EC.state(), tag = (ok ? 'trick-ok:' : 'trick-done:') + id; if (s.owned.includes(tag)) return; s.owned.push(tag); EC.write(s); }
  function buy(T) {
    if (!EC) return false; const s = EC.state(); if (owned(s, T.id)) return true;
    if (s.coins < price(T)) return false; s.coins -= price(T); s.owned.push('trick:' + T.id); EC.write(s); return true;
  }
  const deckKey = (d) => d.map((c) => c.id + (c.up ? '*' : ''));
  function loadDeck(id) { const x = local().decks?.[id]; if (!Array.isArray(x) || x.length < 2) return null; try { return x.map((k) => { const c = E.parse(k.replace('*', '')); c.up = k.endsWith('*'); return c; }); } catch (_) { return null; } }
  function storeDeck(id, d) { const x = local(); x.decks = x.decks || {}; x.decks[id] = deckKey(d); saveLocal(x); }

  // ------------------------------------------------------------------ cards
  const isRed = (c) => c.s === 'H' || c.s === 'D';
  function card(c, opts = {}) {
    const face = opts.face !== undefined ? opts.face : c.up;
    const e = h(opts.tag || 'span', { class: 'mg-card' + (face ? (isRed(c) ? ' red' : ' black') : ' back') + (opts.cls ? ' ' + opts.cls : '') + (c.half ? ' half-' + c.half : ''), 'data-no-translate': '', title: face ? E.label(c) : null });
    if (face) e.append(h('b', null, E.RN[c.r]), h('i', null, E.SYM[c.s]));
    if (opts.onclick) { e.setAttribute('role', 'button'); e.tabIndex = 0; e.addEventListener('click', opts.onclick); e.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); opts.onclick(ev); } }); }
    return e;
  }
  const L = (c) => (c ? E.label(c) : '');

  // ------------------------------------------------------------------ view state
  let view = { name: 'shop', id: null, tab: 'learn', filter: 'all', mine: false };
  let run = null; // { T, S, mode: 'demo'|'perform', usedHelp, glimpse }
  let confirmBuy = null;

  function header() {
    const s = econ(), list = M.list;
    const have = list.filter((t) => owned(s, t.id)).length, dn = list.filter((t) => done(s, t.id)).length, ms = list.filter((t) => mastered(s, t.id)).length;
    return h('section', { class: 'mg-hero' },
      h('img', { src: './coach-max.png', class: 'cu-coach-portrait mg-portrait', width: 96, height: 96, alt: 'Coach Max' }),
      h('div', { class: 'mg-hero-copy' },
        h('p', { class: 'mg-eyebrow' }, 'Coach Max · Card magic'),
        h('h1', null, '100 real card tricks'),
        h('p', { class: 'mg-lead' }, 'Buy a trick, learn the secret from Max, set up a plain deck yourself, then perform it for him. Every trick really works with real cards.'),
        h('div', { class: 'mg-stats' },
          h('div', null, h('strong', null, admin() ? '∞' : String(s.coins)), h('span', null, 'Coins')),
          h('div', null, h('strong', null, `${have}/100`), h('span', null, 'Tricks you own')),
          h('div', null, h('strong', null, `${ms}/100`), h('span', null, 'Mastered ★')))));
  }

  function howItWorks() {
    return h('ol', { class: 'mg-how' },
      [['🪙', 'Buy', 'Rarer tricks cost more coins. The Key Card is free.'], ['🎓', 'Learn', 'Max shows you the effect, the secret and every step.'], ['🃏', 'Set up', 'Arrange a plain deck yourself. Max can check it.'], ['🎩', 'Perform', 'Max plays your spectator. Fool him without hints for a ★.']]
        .map(([i, t, d]) => h('li', null, h('span', { class: 'mg-how-i', 'aria-hidden': 'true' }, i), h('b', null, t), h('small', null, d))));
  }

  function tile(T, s) {
    const own = owned(s, T.id), st = mastered(s, T.id) ? 'mastered' : done(s, T.id) ? 'done' : own ? 'own' : 'locked';
    const foot = st === 'mastered' ? h('span', { class: 'mg-state ok' }, '★ Mastered') : st === 'done' ? h('span', { class: 'mg-state' }, '✓ Performed') : own ? h('span', { class: 'mg-state' }, T.free ? 'Free · Learn' : 'Learn') : h('span', { class: 'mg-price' }, '🪙 ' + price(T));
    return h('button', { type: 'button', class: `mg-tile cu-rarity-${T.r} ${st}`, onclick: () => open(T.id), 'aria-label': null },
      h('span', { class: 'mg-tile-top' }, h('span', { class: 'cu-rar-gem cu-rar-' + SHAPE[T.r], 'aria-hidden': 'true' }), h('small', null, TIER[T.r])),
      h('strong', null, T.n),
      h('span', { class: 'mg-tile-fx' }, T.fx.split(/(?<=\.)\s/)[0]),
      foot);
  }

  function shop() {
    const s = econ();
    const filters = h('div', { class: 'mg-filters', role: 'group', 'aria-label': 'Filter tricks' },
      ['all', ...TIERS].map((t) => btn(t === 'all' ? 'All' : TIER[t], () => { view.filter = t; render(); }, 'mg-chip' + (view.filter === t ? ' on' : '') + (t !== 'all' ? ' cu-rarity-' + t : ''), { 'aria-pressed': String(view.filter === t) })),
      btn('My tricks', () => { view.mine = !view.mine; render(); }, 'mg-chip' + (view.mine ? ' on' : ''), { 'aria-pressed': String(view.mine) }));
    const list = M.list.filter((t) => (view.filter === 'all' || t.r === view.filter) && (!view.mine || owned(s, t.id)));
    const groups = TIERS.filter((t) => list.some((x) => x.r === t)).map((t) => h('section', { class: 'mg-group' },
      h('h2', null, `${TIER[t]} · ${M.PRICES[t]} coins`),
      h('div', { class: 'mg-grid' }, list.filter((x) => x.r === t).map((x) => tile(x, s)))));
    return [header(), howItWorks(), filters, groups.length ? groups : h('p', { class: 'mg-empty' }, 'No tricks here yet. Buy one from All.')];
  }

  // ------------------------------------------------------------------ trick page
  function open(id, tab) { view = Object.assign(view, { name: 'trick', id, tab: tab || 'learn' }); run = null; confirmBuy = null; history.replaceState(null, '', '#' + id); render(); window.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' }); }
  function toShop() { view.name = 'shop'; run = null; history.replaceState(null, '', location.pathname + location.search); render(); }

  const stepText = (st, S) => { if (st.t2) return st.t2; const o = E.OPS[st.op]; try { return o.text(st, S); } catch (_) { return st.op; } };

  function trickPage(T) {
    const s = econ(), own = owned(s, T.id);
    const head = h('section', { class: `mg-head cu-rarity-${T.r}` },
      h('div', { class: 'mg-head-row' },
        h('div', null, h('p', { class: 'mg-eyebrow' }, TIER[T.r] + (mastered(s, T.id) ? ' · ★ Mastered' : done(s, T.id) ? ' · ✓ Performed' : '')), h('h1', null, T.n)),
        own ? null : buyBox(T, s)),
      h('p', { class: 'mg-fx' }, T.fx));
    if (!own) return [head, h('section', { class: 'mg-panel mg-locked' }, h('p', null, 'Buy this trick and Max will teach you the secret, show it to you step by step, and watch you perform it.'), h('p', { class: 'mg-muted' }, setupSummary(T)))];
    const tabs = h('div', { class: 'mg-tabs', role: 'tablist' }, [['learn', '1 · Learn'], ['watch', '2 · Watch Max'], ['setup', '3 · Set up'], ['perform', '4 · Perform']]
      .map(([k, label]) => btn(label, () => { view.tab = k; if (k !== 'perform' && k !== 'watch') run = null; if (k === 'watch') startDemo(T); else if (k === 'perform') run = null; render(); }, 'mg-tab' + (view.tab === k ? ' on' : ''), { role: 'tab', 'aria-selected': String(view.tab === k) })));
    const body = view.tab === 'watch' ? watchPanel(T) : view.tab === 'setup' ? setupPanel(T) : view.tab === 'perform' ? performPanel(T) : learnPanel(T);
    return [head, tabs, body];
  }
  const impromptu = (T) => T.need.length === 1 && T.need[0].t.startsWith('No setup');
  const setupSummary = (T) => (impromptu(T) ? 'No setup needed: it works with any deck.' : 'Needs a setup: you arrange the deck before you perform.');

  function buyBox(T, s) {
    const p = price(T), can = admin() || s.coins >= p, sure = confirmBuy === T.id;
    return h('div', { class: 'mg-buy' },
      btn(sure ? `Confirm · 🪙 ${p}` : `Buy · 🪙 ${p}`, () => {
        if (!can) return; if (!sure) { confirmBuy = T.id; render(); return; }
        confirmBuy = null; if (buy(T)) { toast('Max: “Great choice! Let’s learn it.”'); open(T.id, 'learn'); }
      }, 'primary' + (sure ? ' sure' : ''), { disabled: can ? null : true }),
      can ? null : h('small', null, `You need ${p - s.coins} more coins. Win matches and finish quests to earn them.`));
  }


  // ------------------------------------------------------------------ with real cards
  // How to make each of your moves with a real deck in your hands: the grip, which hand, where the cards go.
  const TURN = 'Lift the card by its long edge and turn it over sideways, like the page of a book, so it lands face up in the same place.';
  const SAY = 'Say it calmly and clearly, as if any answer would be fine.';
  const MIND = 'Say it slowly, as if you are reading Max’s mind. A little pause makes it more magical.';
  const SPELL = 'Say one letter out loud for every card. For each letter deal the top card face down onto one pile on the table. Turn over the card on the last letter.';
  const UNDER = 'Say one letter out loud for every card. For each letter take the top card and put it on the bottom of the deck. On the last letter turn the top card face up.';
  function realTip(st) {
    const o = st.op;
    switch (o) {
      case 'glimpse': return st.where === 'top' ? 'As you square the deck, lift the inner corner of the top card a little with your right thumb and peek at the corner index. Let it drop and keep talking.'
        : st.where === 'pos' ? 'As you square the deck, push the top cards over a little with your left thumb and count down to the card with your eyes. Square up and look at Max.'
          : st.where === 'pile0bottom' ? 'Pick up the left pile to square it and tilt it toward yourself for a moment: you see its bottom card. Put it straight back down.'
            : 'Square the deck with the faces toward the floor, then tilt it toward yourself for a moment so you see the bottom card. Don’t stare at it.';
      case 'deal': case 'mdeal': return st.up ? 'Hold the deck face down in your left hand. Push the top card over with your left thumb, take it with your right hand, turn it face up and put it down. Go from left to right, one card on each pile, and let the cards in each pile overlap so all of them can be seen.'
        : 'Hold the deck face down in your left hand. Push the top card over with your left thumb, take it with your right hand and put it face down on the first pile. Go from left to right, one card on each pile, then start again on the left.';
      case 'gather': case 'process4': return o === 'gather' ? 'Put the first pile you choose on top of the next one, pick both up and put them on the next pile, and so on. Keep each pile square so no card slips out of order.'
        : 'Pick up one pile. Move three cards from its top to its bottom, one at a time. Then deal one card from its top onto each of the other piles. Put it down and do the next pile.';
      case 'countoff': return 'Deal the cards one at a time onto one pile on the table and count aloud. Dealing one by one turns their order around: the first card ends up at the bottom.';
      case 'restack': return 'Pick up the dealt pile and put it squarely on top of the deck.';
      case 'turn': case 'fliprow': case 'flipbottom': case 'turntops': case 'turnpiles': case 'turnrow': return TURN;
      case 'rowfacedown': return 'Turn each card over sideways, like the page of a book, so it stays in its place in the row.';
      case 'spell': return st.mode === 'under' ? UNDER : st.words && st.words.length > 1 ? 'Choose the word, then say one letter for every card and deal the top card onto a pile for each letter. Turn over the card on the last letter.' : SPELL;
      case 'spellcard': return SPELL;
      case 'spellbee': return 'Say one letter out loud for every card. For each letter take the top card and put it on the bottom of the deck. On the last letter turn the top card face up and put it on the table. Then spell the next value.';
      case 'spellaces': return 'Deal one card face down onto a discard pile for each letter. On the last letter of each name, turn that card face up and lay it in the row. Then spell the next one.';
      case 'eliminate': return 'Say one letter for every card and move the top card to the bottom for each letter. Then deal the next card face down onto the table. Keep going round until only one card is left in your hand.';
      case 'halving': return 'Deal the cards one at a time into two piles, left and right. Push the left pile away. Pick up the right pile and deal it the same way. Repeat until one card is left.';
      case 'take': return 'Count the cards off the top in twos or threes without changing their order. Put the rest of the deck aside where it can’t get mixed in.';
      case 'faro': return 'Cut exactly 26 cards. Hold the halves end to end, line up their corners and push them gently into each other so the cards weave one by one. Out-faro: the top card of the top half stays on top. In-faro: it goes second. Practise slowly; one missed card spoils the order.';
      case 'overhand': return 'Hold the deck on its side in your right hand and pull small packets off the top into your left hand with your left thumb. To keep the top card on top, pull that one card off first, on its own, and shuffle the rest onto it: now it is at the bottom. Shuffle again and let that bottom card fall last, on its own, on top.';
      case 'runone': return 'Pull Max’s card (the top card) into your left hand on its own, then pull one more single card on top of it. Drop these two cards back on top of the deck: now exactly one card sits on Max’s card.';
      case 'control': return 'As Max pushes his card in, slip the tip of your left little finger into the deck just above it (a “break”). Then lift all the cards above your finger and put them underneath: his card is now on top.';
      case 'flipdeck': return 'Do it while Max looks away or the deck is behind your back: turn the whole deck over in one smooth move and keep it square.';
      case 'fixbottom': return 'Squaring the deck is the perfect cover: while your hands tidy the cards, turn the bottom card the right way round with your fingers.';
      case 'takeout': return 'Spread the deck face up toward yourself, find the card, slide it out and put it face up on the table.';
      case 'show': return 'Turn the top card face up on the deck. For a double lift, push the top two cards up a little with your right thumb, square them perfectly and turn them over together as if they were one card.';
      case 'insert': return 'Turn the card face down on the deck, take the top card and push it slowly into the middle so everyone sees it go in.';
      case 'secretcut': return 'Look at the faces, find the card that must become the top card and cut there: lift everything above it and put it underneath.';
      case 'cut': return 'Lift off the top cards, put the rest of the deck on top of them and square up. Count the cards if the number matters.';
      case 'mirror': return 'Take one card from the top and one from the bottom at the same time and lay them face up side by side as a pair. Repeat until no cards are left.';
      case 'halves': return 'Cut the packet into two equal halves and put them side by side, or deal half of it one card at a time onto the table (dealing turns that half’s order around).';
      case 'bottomdeal': return 'Deal the first hands normally. For your own card, pull the bottom card out with your right middle finger while your left thumb seems to push off the top card. The movement must look the same as a normal deal.';
      case 'place': return 'Count cards off the top into your other hand without changing their order, put Max’s card in at that place and put the counted cards back on top.';
      case 'top3mid': return 'Square the pieces, take the top three together as if they were one and push them into the middle (or to the bottom).';
      case 'tear': return 'Lay the four top halves in a pile, then the four bottom halves in a pile in the same order, and put one pile on top of the other.';
      case 'spreadup': return 'Put the cards on the table and push them sideways with flat fingers so every card shows a little.';
      case 'dealpairs': return 'Deal two cards face up side by side, then the next two, and so on. Pick them up pair by pair, each pair on top of the last one, keeping the two cards of a pair together.';
      case 'mutus': return 'Imagine the four words written on the table in four rows of five letters. Put the first pair on the two places with the same letter, then the next pair, and so on.';
      case 'clock': return 'Deal 12 cards into one pile, then lay them out in a circle like a clock face: start at 1 o’clock and go round clockwise.';
      case 'square': return 'Deal four cards face up in a row, then the next four under them, until you have four rows of four.';
      case 'dealhands': return 'Deal like a card game: one card to each hand from left to right, then the next card to each hand, and so on.';
      case 'groups': return 'Deal the cards face up in small groups side by side, keeping each group in the order you dealt it.';
      case 'row': case 'nimstart': case 'dealrow': case 'stopdeal': return 'Deal the cards face up one at a time from left to right in a neat row, slowly so everyone can follow.';
      case 'rowdown': return 'Deal the cards face down one at a time from left to right in a neat row.';
      case 'glide': return 'Hold the deck face down from above and show the bottom card. As you turn the deck down again, pull that card back a little with your fingertips and slide out the card above it instead.';
      case 'mslip': return 'Riffle down the outer corner with your left thumb until Max says stop. Lift the top part with your right hand. For a slip cut, hold the top card back with your left fingers so it falls onto the lower part.';
      case 'mhindu': return 'Hold the deck from above in your right hand. With your left thumb and fingers pull small packets off the top into your left hand until Max says stop. Then show him the card.';
      case 'hinduglimpse': return 'When Max says stop, lift your right hand to show him the bottom card of its packet and tilt it a little toward yourself too: you see the card at the same moment.';
      case 'deal13': return 'Count 13 cards into one pile without turning them over, then the next 13 to its right, and so on. Count carefully.';
      case 'stackpiles': return 'Pick up one pile and put it squarely on top of the other.';
      case 'nimyou': return 'Take the cards off the end of the row and push them aside.';
      case 'everyother': return 'Deal the cards one by one from your left hand to your right hand, turning over the ones you need as you go, and keep their order.';
      case 'predict': return 'Write your prediction on a slip of paper, fold it and put it where everyone can see it, before anything else happens.';
      case 'name': case 'names': case 'namein': return MIND;
      case 'callcolor': return 'Call out the colour before the card is turned.';
      case 'number': case 'option': case 'equi': case 'equipile': case 'yreturn': return o === 'yreturn' ? 'Hold the deck face down in your left hand. Say clearly where the card goes. For the middle, lift off about half the deck with your right hand so Max can put his card in.' : SAY;
      case 'tap': return 'Spread the cards and touch Max’s card with one finger.';
      case 'fitch': case 'princess': return 'Hand Max the cards one at a time, in exactly the order you chose.';
      case 'reveal': case 'hidetop': case 'showlast': return 'Take your time. Build up the moment, then turn it over slowly.';
      default: return '';
    }
  }

  function learnPanel(T) {
    const tipped = new Set();
    const steps = h('ol', { class: 'mg-steps' }, T.steps.map((st) => {
      const o = E.OPS[st.op]; const who = o.who === 'max' ? 'Max' : 'You';
      const tip = o.who === 'max' ? '' : realTip(st), showTip = tip && !tipped.has(tip); if (showTip) tipped.add(tip);
      return h('li', { class: 'mg-step ' + (o.who === 'max' ? 'max' : 'you'), 'data-same': stepText(st) + '|' + (st.why || '') }, h('span', { class: 'mg-who' }, who), h('span', null, stepText(st)), st.why ? h('em', null, st.why) : null,
        showTip ? h('small', { class: 'mg-real' }, h('b', null, h('span', { 'aria-hidden': 'true' }, '✋ '), 'With real cards', ':'), ' ', h('span', null, tip)) : null);
    }));
    const uniq = []; for (const li of [...steps.children]) { const k = li.dataset.same; if (uniq.length && uniq[uniq.length - 1].k === k) { uniq[uniq.length - 1].n++; li.remove(); } else uniq.push({ k, n: 1, li }); }
    uniq.forEach((u) => { if (u.n > 1) u.li.append(h('small', { class: 'mg-times' }, `× ${u.n}`)); });
    return h('section', { class: 'mg-panel' },
      h('div', { class: 'mg-max' }, h('img', { src: './coach-max.png', width: 56, height: 56, alt: '', class: 'cu-coach-portrait' }), h('p', null, 'Here’s how it works. Read the secret, then watch me do it once.')),
      h('h2', null, 'The secret'), h('p', { class: 'mg-secret' }, T.how),
      h('h2', null, 'Setup'), h('ul', { class: 'mg-need' }, T.need.map((n) => h('li', null, n.t))),
      h('h2', null, 'Step by step'), steps,
      h('div', { class: 'mg-actions' }, btn('▶ Watch Max do it', () => { view.tab = 'watch'; startDemo(T); render(); }, 'primary'), btn(impromptu(T) ? '🎩 Perform for Max' : '🃏 Set up the deck', () => { view.tab = impromptu(T) ? 'perform' : 'setup'; render(); })));
  }

  // ------------------------------------------------------------------ table rendering
  // Every card on the table carries a key (data-k), the place it is in (data-box: deck, pile3, row, hand…) and
  // its position there (data-i, 0 = top), so magic-anim.js can move each card from where it was to where it is.
  function table(S, mode) {
    const wrap = h('div', { class: 'mg-table' });
    const show = mode === 'demo';
    const mk = S.mark || {};
    const seen = new Map();
    const kc = (c, box, i, opts = {}) => {
      const base = c.id + (c.half ? '/' + c.half : ''), n = seen.get(base) || 0; seen.set(base, n + 1);
      const e = card(c, opts); e.dataset.k = n ? base + '#' + n : base; e.dataset.box = box; e.dataset.i = String(i); return e;
    };
    // A pile or the deck: every card is there (the top one in front), so a cut or a deal can lift the right ones.
    const stack = (cards, box, cls, opts = {}) => {
      if (!cards.length) return h('div', { class: 'mg-stack empty' + (cls ? ' ' + cls : '') }, '—');
      const st = h('div', { class: 'mg-stack' + (cls ? ' ' + cls : '') });
      cards.forEach((c, i) => { const e = kc(c, box, i, opts); e.dataset.stack = '1'; e.style.zIndex = String(cards.length - i); if (i) { e.classList.add('under'); e.setAttribute('aria-hidden', 'true'); } st.append(e); });
      st.append(h('span', { class: 'mg-count' }, String(cards.length)));
      return st;
    };
    if (S.hand.length || (show && S.max.card)) {
      wrap.append(h('div', { class: 'mg-zone mg-maxzone' }, h('span', { class: 'mg-label' }, show ? 'Max’s card' : 'Max’s hand'),
        S.hand.length ? h('div', { class: 'mg-row' }, S.hand.map((c, i) => kc(c, 'hand', i, { face: show }))) : show && S.max.card ? card(S.max.card, { face: true, cls: 'ghost' }) : null,
        show && S.max.card2 ? card(S.max.card2, { face: true, cls: 'ghost' }) : null));
    }
    if (S.piles.length) {
      const lay = S.layout;
      const piles = h('div', { class: 'mg-piles lay-' + lay });
      S.piles.forEach((p, i) => {
        const marked = mk.pile === i || (mk.piles || []).includes(i);
        let inner;
        if (lay === 'cols' || lay === 'rows') inner = h('div', { class: 'mg-fan' }, p.map((c, j) => kc(c, 'pile' + i, j, { cls: mk.cells && mk.cells.some(([r, col]) => r === i && col === j) ? 'hit' : '' })));
        else inner = stack(p, 'pile' + i);
        const pos = lay === 'clock' && S.piles.length === 12 ? { style: `left:${50 + 40 * Math.sin((i + 1) * Math.PI / 6)}%;top:${50 - 40 * Math.cos((i + 1) * Math.PI / 6)}%` } : {};
        piles.append(h('div', Object.assign({ class: 'mg-pile' + (marked ? ' marked' : '') }, pos), inner, lay === 'clock' ? h('small', null, String(i + 1)) : null));
      });
      wrap.append(h('div', { class: 'mg-zone' }, h('span', { class: 'mg-label' }, 'On the table'), piles));
    }
    if (S.row.length) wrap.append(h('div', { class: 'mg-zone' }, h('span', { class: 'mg-label' }, 'Row'), h('div', { class: 'mg-row wrap' }, S.row.map((c, i) => kc(c, 'row', i, { cls: mk.row === i ? 'hit' : '' })))));
    const d = S.deck;
    if (d.length) {
      const spread = S.layout === 'spread' || (S.done && d.some((c) => c.up));
      wrap.append(h('div', { class: 'mg-zone' }, h('span', { class: 'mg-label' }, `Deck · ${d.length} cards`),
        spread ? h('div', { class: 'mg-spread' }, d.map((c, i) => kc(c, 'deck', i))) : stack(d, 'deck', 'big')));
    }
    if (S.marker && !S.deck.some((x) => x.id === S.marker.id)) wrap.append(h('div', { class: 'mg-zone' }, h('span', { class: 'mg-label' }, 'Your face-up card'), kc(S.marker, 'marker', 0, { face: true })));
    if (S.aside.length || S.rest.length) wrap.append(h('p', { class: 'mg-aside' }, [S.rest.length ? `${S.rest.length} cards set aside` : '', S.aside.length ? (show ? `${S.aside.length} in Max’s pocket` : 'Max has some cards in his pocket') : ''].filter(Boolean).join(' · ')));
    if (show && (S.max.n != null)) wrap.append(h('p', { class: 'mg-aside' }, `Max’s number: ${S.max.n}`));
    // What the hands say aloud while they deal: the letter being spelled or the count.
    if (S.say) wrap.append(h('div', { class: 'mg-say', 'data-no-translate': '', 'aria-hidden': 'true' }, S.say));
    return wrap;
  }

  // ------------------------------------------------------------------ runner (demo and perform)
  function startDemo(T) { const d = E.arranged(T); run = { T, S: E.begin(T, d, (Math.random() * 1e9) | 0), mode: 'demo', said: 'I’ll perform it for you. You play the spectator; I’ll explain every move.' }; }
  function startPerform(T) {
    const own = loadDeck(T.id), d = own || E.plain();
    run = { T, S: E.begin(T, d, (Math.random() * 1e9) | 0), mode: 'perform', ownDeck: !!own, said: 'I’m your spectator. Go ahead, magician!' };
    const needOk = T.need.every((n) => { try { return n.test(d); } catch (_) { return false; } });
    run.setupOk = needOk; run.usedHelp = !!local().helped?.[T.id];
  }

  function watchPanel(T) {
    if (!run || run.mode !== 'demo') startDemo(T);
    return runnerPanel(T);
  }
  function performPanel(T) {
    if (!run || run.mode !== 'perform') {
      const own = loadDeck(T.id), d = own || E.plain(), ok = T.need.every((n) => n.test(d));
      return h('section', { class: 'mg-panel' },
        h('div', { class: 'mg-max' }, h('img', { src: './coach-max.png', width: 56, height: 56, alt: '', class: 'cu-coach-portrait' }),
          h('p', null, impromptu(T) ? 'No setup needed for this one. I’ll shuffle, you do the magic. Ready when you are!' : own ? (ok ? 'Your deck is set up. I won’t peek. Ready when you are!' : 'Hmm, your deck doesn’t look set up for this trick yet. You can try anyway, but it may not work.') : 'You haven’t set up a deck for this trick yet, so you’ll start with a plain deck. Set it up first, or just try it.')),
        h('p', { class: 'mg-muted' }, 'Max plays the spectator and doesn’t tell you the secret. Use 💡 Hint if you get stuck (no ★ then). Perform with no hints and no mistakes to master the trick.'),
        h('div', { class: 'mg-actions' }, btn('🎩 Start performing', () => { startPerform(T); render(); }, 'primary'), impromptu(T) ? null : btn('🃏 Set up the deck', () => { view.tab = 'setup'; render(); })));
    }
    return runnerPanel(T);
  }

  function runnerPanel(T) {
    const { S, mode } = run, demo = mode === 'demo';
    const pd = E.pending(T, S);
    const total = T.steps.filter((st) => !st.when).length || T.steps.length;
    const box = h('section', { class: 'mg-panel mg-runner' + (demo ? ' demo' : '') });
    box.append(h('div', { class: 'mg-progress' }, h('span', null, demo ? 'Max performs · you watch' : 'You perform · Max watches'), h('progress', { max: T.steps.length, value: Math.min(S.i, T.steps.length) })));
    const speech = h('p', { 'aria-live': 'polite' }, run.said || '');
    box.append(h('div', { class: 'mg-max' }, h('img', { src: './coach-max.png', width: 56, height: 56, alt: '', class: 'cu-coach-portrait' }), speech));
    box.append(playbar(T, demo));
    const tb = table(S, mode); wireTable(tb); box.append(tb);
    if (run.flash) { box.append(h('div', { class: 'mg-glimpse', role: 'status' }, h('span', null, run.flash.text), card(run.flash.card, { face: true }))); }
    const ctl = h('div', { class: 'mg-controls' + (pd && !demo && ['card', 'tap', 'cards4', 'order5', 'order'].includes(pd.ask) ? ' tall' : '') });
    if (!pd) { box.append(resultBox(T)); }
    else {
      const st = pd.step, text = stepText(st, S);
      ctl.append(h('p', { class: 'mg-now' }, h('span', { class: 'mg-who ' + (pd.who === 'max' ? 'max' : 'you') }, pd.who === 'max' ? 'Max' : demo ? 'Max (magician)' : 'You'), ' ', text));
      if (demo && st.why) ctl.append(h('p', { class: 'mg-why' }, '💡 ', st.why));
      const tip = pd.who === 'max' ? '' : realTip(st);
      if (tip && (demo || run.hint === S.i || !pd.ask)) ctl.append(h('p', { class: 'mg-real' }, h('b', null, h('span', { 'aria-hidden': 'true' }, '✋ '), 'With real cards', ':'), ' ', h('span', null, tip)));
      if (!demo && run.hint === S.i) ctl.append(h('p', { class: 'mg-why' }, '💡 ', st.why || 'Think about where Max’s card is right now.'));
      if (demo) ctl.append(btn(pd.ask ? 'Next ▶ (Max chooses)' : 'Next ▶', () => { stopAuto(); step(T, pd.ask ? E.solve(T, S) : undefined); }, 'primary'));
      else if (!pd.ask) ctl.append(btn(pd.who === 'max' ? 'Continue ▶' : actionLabel(st), () => step(T, undefined), 'primary'));
      else ctl.append(chooser(T, S, pd));
      if (!demo && pd.ask && run.hint !== S.i) ctl.append(btn('💡 Hint', () => { run.hint = S.i; S.hints++; render(); }, 'mg-ghost'));
      box.append(ctl);
    }
    const log = h('details', { class: 'mg-log' }, h('summary', null, 'What happened so far'), h('ol', null, S.log.map((x) => h('li', null, logLine(T, x)))));
    box.append(log);
    box.append(h('div', { class: 'mg-actions' }, btn('↺ Start again', () => { stopAuto(); if (demo) startDemo(T); else startPerform(T); render(); }, 'mg-ghost')));
    return box;
  }
  function actionLabel(st) { const o = st.op; return { glimpse: '👁 Glimpse', deal: 'Deal', restack: 'Put back', turn: 'Turn it over', spell: 'Spell it', spellbee: 'Spell them all', spellaces: 'Spell them', take: 'Take them', row: 'Deal the row', rowdown: 'Deal the row', mutus: 'Lay them out', clock: 'Make the clock', turnpiles: 'Turn them over', turntops: 'Turn them over', pairs: 'Turn the pairs', groups: 'Deal', square: 'Lay the square', dealhands: 'Deal the hands', mirror: 'Deal the pairs', halving: 'Deal it down', eliminate: 'Spell it out', dealpairs: 'Deal the pairs', deal13: 'Count the piles', insert: 'Push it in', spreadup: 'Spread', fliprow: 'Turn it over', flipbottom: 'Show it', turnrow: 'Turn them over', rowfacedown: 'Turn them down', nimstart: 'Deal 21 cards', tear: 'Tear them', hidetop: 'Continue', showlast: 'Reveal!', reveal: 'Reveal!', spellcard: 'Spell it' }[o] || 'Do it'; }
  function logLine(T, x) {
    const st = T.steps[x.i], o = E.OPS[st.op];
    const t = x.op === 'glimpse' && run.mode !== 'demo' ? 'You secretly glimpsed a card.' : stepText(st);
    return [h('b', null, o.who === 'max' ? 'Max' : 'You'), ' ', h('span', null, t)];
  }

  function step(T, choice) {
    const S = run.S, pd = E.pending(T, S); if (!pd) return;
    if (AN && AN.busy()) AN.skip();
    const before = S.i, pic = E.view(S);
    S.rec = [];
    try { E.act(T, S, choice); } finally { run.pics = [pic].concat(S.rec || []); delete S.rec; }
    run.flash = null;
    if (pd.step.op === 'glimpse') { run.flash = { text: run.mode === 'demo' ? 'Max glimpses:' : 'Remember this card!', card: S.glimpse }; if (run.mode !== 'demo') setTimeout(() => { if (run && run.flash && run.S === S) { run.flash = null; render(); } }, 3200); }
    run.said = maxLine(T, S, pd, choice);
    if (S.done) finish(T);
    render();
    if (window.CUHaptics?.tap) try { window.CUHaptics.tap(); } catch (_) {}
    replay();
    return before;
  }

  // ------------------------------------------------------------------ slow motion (magic-anim.js)
  const AN = window.CUMagicAnim || null;
  if (AN) AN.speed = local().speed || 'slow';
  const runTable = () => app.querySelector('.mg-runner .mg-table');
  function wireTable(t) { t.addEventListener('click', (e) => { if (AN && AN.busy() && !e.target.closest('button,[role=button]')) AN.skip(); }); }
  // Play the last step again in slow motion: every picture in between, then the table as it is now.
  function replay() {
    if (!AN || !run || !run.pics || !runTable()) { autoNext(); return; }
    const r = run, pics = r.pics, mode = r.mode;
    r.playing = true; markPlaying(true); keepTableInView();
    AN.sequence(pics.length + 1, (i) => {
      const cur = runTable(); if (!cur || run !== r) return null;
      const t = table(i < pics.length ? pics[i] : r.S, mode); wireTable(t); cur.replaceWith(t); return t;
    }, { out: () => app.querySelector('.mg-runner .mg-aside') }).then((mine) => {
      if (!mine) return;
      r.playing = false; if (run === r) { markPlaying(false); autoNext(); }
    });
  }
  // On a phone the buttons stay at the bottom of the screen: scroll so Max and the table are in view above them.
  function keepTableInView() {
    const t = runTable(), sp = app.querySelector('.mg-runner > .mg-max'); if (!t) return;
    const tabs = app.querySelector('.mg-tabs'), ctl = app.querySelector('.mg-runner .mg-controls');
    const top = (tabs ? tabs.getBoundingClientRect().bottom : 0) + 6;
    const nav = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cu-nav-height')) || 0;
    const bottom = innerHeight - nav - (ctl && getComputedStyle(ctl).position === 'sticky' ? ctl.offsetHeight + 8 : 0);
    const r = t.getBoundingClientRect(), from = sp ? sp.getBoundingClientRect().top : r.top;
    if (from >= top && r.bottom <= bottom) return;
    const y = r.bottom - from <= bottom - top ? from - top : r.top - top;
    window.scrollTo({ top: Math.max(0, scrollY + y), behavior: 'instant' });
  }
  function markPlaying(on) { const b = app.querySelector('.mg-runner'); if (b) b.classList.toggle('playing', on); }
  function stopAuto() { if (run) { run.auto = false; clearTimeout(run.autoT); } }
  // "Play it all": Max goes on by himself, with time to read what he says before each move.
  function autoNext() {
    if (!run || !run.auto || run.mode !== 'demo') return;
    const r = run, T = r.T, pd = E.pending(T, r.S);
    if (!pd) { r.auto = false; render(); return; }
    const text = stepText(pd.step, r.S) + (pd.step.why || ''), slow = !AN || AN.speed === 'slow';
    clearTimeout(r.autoT);
    r.autoT = setTimeout(() => { if (run === r && r.auto && view.tab === 'watch') step(T, pd.ask ? E.solve(T, r.S) : undefined); }, Math.min(9000, (slow ? 1800 : 800) + text.length * (slow ? 30 : 14)));
  }
  const ic = (icon, text) => [h('span', { 'aria-hidden': 'true' }, icon + ' '), text];
  function playbar(T, demo) {
    const bar = h('div', { class: 'mg-playbar' });
    if (AN && !AN.reduced()) {
      const sp = (v, label) => btn(label, () => { AN.speed = v; const x = local(); x.speed = v; saveLocal(x); bar.querySelectorAll('.mg-speed button').forEach((b) => { const on = b.dataset.v === AN.speed; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); }, AN.speed === v ? 'on' : '', { 'data-v': v, 'aria-pressed': String(AN.speed === v) });
      bar.append(h('div', { class: 'mg-speed', role: 'group', 'aria-label': 'Speed' }, sp('slow', ic('🐢', 'Slow')), sp('normal', ic('🐇', 'Fast'))));
      if (run.pics) bar.append(btn(ic('↺', 'Show again'), () => { stopAuto(); replay(); }, 'mg-ghost'));
    }
    if (demo && E.pending(T, run.S)) bar.append(run.auto ? btn(ic('⏸', 'Pause'), () => { stopAuto(); if (AN) AN.skip(); render(); }, 'mg-ghost') : btn(ic('▶', 'Play all'), () => { run.auto = true; render(); if (!(AN && AN.busy())) autoNext(); }, 'primary'));
    return bar;
  }
  function maxLine(T, S, pd, choice) {
    const st = pd.step, demo = run.mode === 'demo';
    if (pd.who === 'max') {
      if (st.op === 'mpick' || st.op === 'mtake' || st.op === 'mthink') return demo ? `My card is the ${L(S.max.card2 || S.max.card)}. In a real show you wouldn’t see it!` : 'Got it. I’ll remember my card. No peeking!';
      if (st.op === 'mnumber') return st.secret ? 'I’ve got my number. It stays in my head.' : `My number is ${S.max.n}.`;
      if (st.op === 'mpoint' || st.op === 'mpoint2') return 'That one.';
      return ['Done.', 'There you go.', 'All right.', 'Your turn.'][S.i % 4];
    }
    if (demo) return st.why || 'Watch closely.';
    return ['Hmm, interesting…', 'Go on.', 'I’m watching your hands!', 'OK…'][S.i % 4];
  }

  // ------------------------------------------------------------------ choices
  function chooser(T, S, pd) {
    const st = pd.step, o = pd.op, box = h('div', { class: 'mg-choose' });
    const go = (c) => step(T, c);
    if (pd.ask === 'option') {
      const opts = o.options(st, S);
      box.append(h('div', { class: 'mg-options' }, opts.map((label, i) => btn(label, () => go(i)))));
    } else if (pd.ask === 'number') {
      const [lo, hi] = o.range ? o.range(S, st) : [1, 52];
      let v = Math.max(lo, Math.min(hi, run.num ?? lo));
      const out = h('input', { type: 'number', min: lo, max: hi, value: v, class: 'mg-num', 'aria-label': 'Number', inputmode: 'numeric' });
      const set = (x) => { v = Math.max(lo, Math.min(hi, x)); out.value = v; run.num = v; };
      out.addEventListener('input', () => { const x = parseInt(out.value, 10); if (!isNaN(x)) v = Math.max(lo, Math.min(hi, x)); run.num = v; });
      box.append(h('div', { class: 'mg-stepper' }, btn('−', () => set(v - 1), 'mg-sq', { 'aria-label': 'Less' }), out, btn('+', () => set(v + 1), 'mg-sq', { 'aria-label': 'More' }), btn('OK', () => { run.num = null; go(v); }, 'primary')), h('small', { class: 'mg-muted' }, `From ${lo} to ${hi}`));
    } else if (pd.ask === 'card') {
      if (st.look) box.append(h('p', { class: 'mg-muted' }, 'You look through the deck:'), h('div', { class: 'mg-spread' }, S.deck.map((c) => card(c, { face: true }))));
      box.append(picker(go));
    } else if (pd.ask === 'order') {
      const picked = [];
      const n = S.piles.length;
      const info = h('p', { class: 'mg-muted' }, 'Tap the piles in order.');
      const piles = h('div', { class: 'mg-piles pick lay-' + S.layout });
      const draw = () => {
        piles.replaceChildren(...S.piles.map((p, i) => {
          const k = picked.indexOf(i);
          return h('button', { type: 'button', class: 'mg-pile pickable' + (k >= 0 ? ' chosen' : '') + (S.mark?.pile === i ? ' marked' : ''), onclick: () => { if (k >= 0) return; picked.push(i); if (picked.length === n) go(picked.slice()); else draw(); } },
            S.layout === 'stacks' ? h('div', { class: 'mg-stack' }, card(p[0]), h('span', { class: 'mg-count' }, String(p.length))) : h('div', { class: 'mg-fan' }, p.map((c) => card(c))),
            h('span', { class: 'mg-order' }, k >= 0 ? `${k + 1}` : `Pile ${i + 1}`));
        }));
        info.textContent = picked.length ? `Picked ${picked.length} of ${n}.` : (st.op === 'process4' ? 'Tap the piles in the order you work through them.' : 'Tap the piles in order: the first one goes on top.');
      };
      draw();
      box.append(info, piles, btn('Undo', () => { picked.pop(); draw(); }, 'mg-ghost'));
    } else if (pd.ask === 'tap' || pd.ask === 'cards4' || pd.ask === 'order5') {
      const k = pd.ask === 'cards4' ? 4 : pd.ask === 'order5' ? 5 : st.k || 1;
      const src = pd.ask === 'order5' ? S.row : st.op === 'princess' ? S.deck : st.src === 'row' ? S.row : st.src === 'piles' ? null : S.deck;
      const mixed = src && src.some((c) => c.up) && src.some((c) => !c.up);
      const picked = [];
      const area = h('div');
      const note = h('p', { class: 'mg-muted' }, pd.ask === 'order5' ? 'Tap the card to hide first, then the other four in order.' : k > 1 ? `Tap ${k} cards.` : st.op === 'secretcut' ? 'You look through the deck. Tap the card to cut to the top.' : 'Tap a card.');
      const draw = () => {
        const mkc = (c) => card(c, { face: mixed ? c.up : true, cls: picked.includes(c.id) ? 'picked' : '', onclick: () => { const j = picked.indexOf(c.id); if (j >= 0) picked.splice(j, 1); else picked.push(c.id); if (picked.length === k) { const v = picked.slice(); picked.length = 0; go(k === 1 ? v[0] : v); } else draw(); } });
        if (src) area.replaceChildren(h('div', { class: 'mg-spread' + (src === S.row ? ' row' : '') }, src.map(mkc)));
        else area.replaceChildren(h('div', { class: 'mg-piles lay-' + S.layout }, S.piles.map((p) => h('div', { class: 'mg-pile' }, h('div', { class: 'mg-fan' }, p.map(mkc))))));
        if (picked.length) note.textContent = `Chosen: ${picked.map((id) => E.label(E.parse(id))).join(', ')}`;
      };
      draw();
      box.append(note, area);
      if (mixed) box.append(h('p', { class: 'mg-muted' }, 'Some cards face the other way: you see their backs.'));
    } else if (pd.ask === 'dealrow') {
      const stop = !!o.stop; let n = 0;
      const row = h('div', { class: 'mg-row wrap' });
      const draw = () => row.replaceChildren(...S.deck.slice(0, n).map((c) => card(c, { face: true })));
      box.append(h('p', { class: 'mg-muted' }, stop ? 'Max deals. Say stop on his card.' : 'Deal as many as you like, then stop.'), row,
        h('div', { class: 'mg-options' }, btn(stop ? 'Next card ▶' : 'Deal one ▶', () => { if (n < S.deck.length) { n++; draw(); } }, 'primary'), btn(stop ? '✋ Stop! That’s it' : 'Stop and bet', () => { if (n > 0) go(n); })));
    }
    return box;
  }
  function picker(go) {
    const g = h('div', { class: 'mg-picker', role: 'grid', 'aria-label': 'Choose a card' });
    for (const s of ['S', 'H', 'C', 'D']) g.append(h('div', { class: 'mg-picker-row', role: 'row' }, Array.from({ length: 13 }, (_, i) => { const c = E.mk(i + 1, s); c.up = true; return card(c, { tag: 'button', onclick: () => go(c.id) }); })));
    return g;
  }

  // ------------------------------------------------------------------ result
  function describe(T, S, m) {
    const st = T.steps[m.i], o = E.OPS[st.op], ask = typeof o.ask === 'function' ? o.ask(st) : o.ask;
    const show = (v) => { if (v == null) return '—'; if (ask === 'option') { try { return o.options(st, S)[v]; } catch (_) { return String(v); } } if (ask === 'card' || ask === 'tap') return [].concat(v).map((id) => E.label(E.parse(id))).join(', '); if (ask === 'order') return [].concat(v).flatMap((x, i) => (i ? [' → ', h('span', null, 'Pile ' + (x + 1))] : [h('span', null, 'Pile ' + (x + 1))])); return String(v); };
    return h('li', null, h('b', null, stepText(st)), ' ', h('span', null, h('span', null, 'You chose:'), ' ', h('span', { 'data-no-translate': ask === 'option' || ask === 'order' ? null : '' }, show(m.choice))), ' ', h('span', { class: 'mg-right' }, h('span', null, 'Max’s method:'), ' ', h('span', { 'data-no-translate': ask === 'option' || ask === 'order' ? null : '' }, show(m.right))), st.why ? h('em', null, st.why) : null);
  }
  function finish(T) {
    const { S, mode } = run; if (mode !== 'perform') return;
    const clean = S.ok && !S.hints && !S.mistakes.length && !run.usedHelp;
    if (S.ok) mark(T.id, clean);
    run.result = { clean };
    // 7.9 daily challenges (challenges-core.js): a trick performed for Max, and whether it fooled him without help.
    if (S.ok) try { window.dispatchEvent(new CustomEvent('cu-play-event', { detail: { kind: 'magicTrick', clean, trick: T.id } })); } catch (_) {}
  }
  function resultBox(T) { const box = resultInner(T), o = box.querySelector('.mg-outcome'), h2 = box.querySelector('h2'); if (o && h2) h2.after(o); return box; }
  function resultInner(T) {
    const { S, mode } = run, demo = mode === 'demo';
    const box = h('div', { class: 'mg-result ' + (S.ok ? 'ok' : 'bad') });
    if (S.max.guess) box.append(h('p', { class: 'mg-outcome' }, `Max: “Your hidden card is the ${L(S.max.guess)}!”`, ' ', card(S.max.guess, { face: true })));
    else if (S.reveal) box.append(h('p', { class: 'mg-outcome' }, h('span', null, 'The reveal:'), ' ', card(S.reveal, { face: true })));
    if (demo) {
      box.append(h('h2', null, S.ok ? '✨ Ta-da!' : 'Hmm.'), h('p', null, S.ok ? 'That’s the whole trick. Now set up a deck and perform it for me.' : 'Something went wrong in my own demonstration. Please tell us in Help & feedback.'),
        h('div', { class: 'mg-actions' }, btn(impromptu(T) ? '🎩 Perform for Max' : '🃏 Set up the deck', () => { view.tab = impromptu(T) ? 'perform' : 'setup'; run = null; render(); }, 'primary'), btn('▶ Watch again', () => { startDemo(T); render(); })));
      return box;
    }
    if (S.ok) {
      const clean = run.result?.clean;
      box.append(h('h2', null, clean ? '★ You fooled me!' : '✨ It worked!'),
        clean ? h('p', null, 'No hints, no slips. That was real magic. Trick mastered!') : h('p', null, [S.hints ? 'You used a hint.' : '', S.mistakes.length ? 'Some of your steps didn’t follow my method.' : '', run.usedHelp ? 'I set up the deck for you.' : '', 'Do it again without help for the ★.'].filter(Boolean).map((t) => h('span', null, t + ' '))));
    } else {
      const lines = [];
      if (S.max.card) lines.push(S.max.card2 ? `My cards were the ${L(S.max.card)} and the ${L(S.max.card2)}.` : `My card was the ${L(S.max.card)}.`);
      if (S.out && S.you.pred) lines.push(`Your prediction was the ${L(S.you.pred)}, but the card that turned up was the ${L(S.out)}.`);
      else if (S.you.answer && S.max.card && !E.same(S.you.answer, S.max.card)) lines.push(`You showed me the ${L(S.you.answer)}.`);
      box.append(h('h2', null, 'Not quite!'), h('p', null, lines.length ? lines.map((t) => h('span', null, t + ' ')) : 'That didn’t come out right.'));
      const setupBad = T.need.filter((n) => { try { return !n.test(S.start); } catch (_) { return true; } });
      if (setupBad.length) box.append(h('h3', null, 'Your setup'), h('ul', { class: 'mg-need bad' }, setupBad.map((n) => h('li', null, '✗ ', n.t))));
      if (S.mistakes.length) box.append(h('h3', null, 'Where it went wrong'), h('ol', { class: 'mg-mistakes' }, S.mistakes.map((m) => describe(T, S, m))));
      if (!setupBad.length && !S.mistakes.length) box.append(h('p', { class: 'mg-muted' }, 'Your choices matched my method, so check the setup and try again.'));
    }
    box.append(h('div', { class: 'mg-actions' }, btn('🎩 Perform again', () => { startPerform(T); render(); }, 'primary'), impromptu(T) ? null : btn('🃏 Set up again', () => { view.tab = 'setup'; run = null; render(); }), btn('← All tricks', toShop, 'mg-ghost')));
    return box;
  }

  // ------------------------------------------------------------------ setup table
  let edit = null; // { id, deck, sel, undo: [] }
  function setupPanel(T) {
    if (!edit || edit.id !== T.id) edit = { id: T.id, deck: loadDeck(T.id) || E.plain(), sel: null, undo: [], msg: null };
    const d = edit.deck;
    const save = () => storeDeck(T.id, d);
    const change = (fn) => { edit.undo.push(deckKey(d)); if (edit.undo.length > 60) edit.undo.shift(); fn(); save(); edit.msg = null; render(); };
    const moveTo = (i, j) => change(() => { const [c] = d.splice(i, 1); d.splice(j, 0, c); edit.sel = j; });
    const box = h('section', { class: 'mg-panel mg-setup' });
    box.append(h('div', { class: 'mg-max' }, h('img', { src: './coach-max.png', width: 56, height: 56, alt: '', class: 'cu-coach-portrait' }),
      h('p', null, impromptu(T) ? 'This trick needs no setup: any deck works, and I’ll shuffle it myself. You can go straight to Perform.' : 'Set up the deck yourself, starting from a plain deck. Tap a card, then tap the place where it should go. Card 1 is the top of the deck.')));
    box.append(h('h2', null, 'What the deck needs'), h('ul', { class: 'mg-need live' }, T.need.map((n) => { const ok = (() => { try { return n.test(d); } catch (_) { return false; } })(); return h('li', { class: ok ? 'ok' : 'no' }, h('span', { 'aria-hidden': 'true' }, ok ? '✓ ' : '○ '), n.t); })));
    const sel = edit.sel;
    const tools = h('div', { class: 'mg-tools sel-bar' },
      sel != null ? h('span', { class: 'mg-selnote' }, 'Selected: ', card(d[sel], { face: true }), ` · number ${sel + 1}`) : h('span', { class: 'mg-muted' }, 'Tap a card to move it.'),
      btn('To top', () => sel != null && moveTo(sel, 0), '', { disabled: sel == null ? true : null }),
      btn('To bottom', () => sel != null && moveTo(sel, d.length - 1), '', { disabled: sel == null ? true : null }),
      h('span', { class: 'mg-moveto' }, h('input', { type: 'number', min: 1, max: d.length, inputmode: 'numeric', class: 'mg-num small', id: 'mgMoveTo', 'aria-label': 'Number from the top', placeholder: '#', disabled: sel == null ? true : null }),
        btn('Move to number', () => { const x = parseInt($('mgMoveTo').value, 10); if (sel != null && x >= 1 && x <= d.length) moveTo(sel, x - 1); }, '', { disabled: sel == null ? true : null })),
      btn('Turn over', () => sel != null && change(() => { d[sel].up = !d[sel].up; }), '', { disabled: sel == null ? true : null }),
      btn('Cancel', () => { edit.sel = null; render(); }, 'mg-ghost', { disabled: sel == null ? true : null }));
    const grid = h('div', { class: 'mg-setgrid' }, d.map((c, i) => h('div', { class: 'mg-slot' + (i === sel ? ' sel' : '') },
      h('small', null, String(i + 1)),
      card(c, { face: true, cls: (c.up ? 'turned' : '') + (i === sel ? ' picked' : ''), onclick: () => { if (edit.sel == null) { edit.sel = i; render(); } else if (edit.sel === i) { edit.sel = null; render(); } else moveTo(edit.sel, i); } }))));
    const bar = h('div', { class: 'mg-tools' },
      btn('↶ Undo', () => { const u = edit.undo.pop(); if (!u) return; const nd = u.map((k) => { const c = E.parse(k.replace('*', '')); c.up = k.endsWith('*'); return c; }); d.splice(0, d.length, ...nd); edit.sel = null; save(); render(); }, '', { disabled: edit.undo.length ? null : true }),
      btn('Plain deck', () => change(() => { d.splice(0, d.length, ...E.plain()); edit.sel = null; })),
      btn('Shuffle', () => change(() => { const R = E.rng((Math.random() * 1e9) | 0); R.shuffle(d); d.forEach((c) => { c.up = false; }); edit.sel = null; })),
      btn('Reds first', () => change(() => { const r = d.filter(isRed), b = d.filter((c) => !isRed(c)); d.splice(0, d.length, ...r, ...b); edit.sel = null; })),
      btn('Reverse order', () => change(() => { d.reverse(); edit.sel = null; })));
    box.append(h('h2', null, 'Your deck'), tools, grid, bar);
    if (edit.msg) box.append(h('p', { class: 'mg-check ' + edit.msg.cls, role: 'status' }, edit.msg.text));
    box.append(h('div', { class: 'mg-actions' },
      btn('✔ Ask Max to check', () => { const ok = T.need.every((n) => n.test(d)) && E.works(T, d, 40); edit.msg = ok ? { cls: 'ok', text: 'Max: “Perfect. That deck will do it. Show me!”' } : { cls: 'no', text: 'Max: “Not yet. Look at the lines with a circle above.”' }; render(); }),
      btn('🎩 Perform for Max', () => { save(); view.tab = 'perform'; startPerform(T); render(); }, 'primary'),
      impromptu(T) ? null : btn('Stuck? Let Max set it up', () => { change(() => { d.splice(0, d.length, ...E.arranged(T)); edit.sel = null; }); const x = local(); x.helped = x.helped || {}; x.helped[T.id] = 1; saveLocal(x); edit.msg = { cls: 'ok', text: 'Max: “Here, I set it up for you. Next time try it yourself, for the ★.”' }; render(); }, 'mg-ghost')));
    return box;
  }

  // ------------------------------------------------------------------ render
  let toastT = 0;
  function toast(t) { const el = $('mgToast'); if (!el) return; el.textContent = t; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, 2600); }
  function render() {
    if (AN && AN.busy()) AN.skip();
    const T = view.name === 'trick' ? M.byId[view.id] : null;
    if (view.name === 'trick' && !T) view.name = 'shop';
    // a deck being set up is saved per trick; a perform/demo keeps going across re-renders
    if (T && view.tab === 'setup') { /* setupPanel reads edit */ } else if (edit && (!T || edit.id !== T.id)) edit = null;
    if (T && view.tab === 'perform' && run && run.T !== T) run = null;
    app.replaceChildren(...[T ? trickPage(T) : shop()].flat(3).filter(Boolean));
    document.body.classList.toggle('mg-in-trick', !!T);
    const back = $('backLink'); if (back) { back.textContent = T ? '← All tricks' : '← Coach Max'; back.href = T ? '#' : './tutorial.html'; back.onclick = T ? (e) => { e.preventDefault(); toShop(); } : null; }
  }
  // A new free trick for everyone: the Key Card is owned without buying.
  window.addEventListener('cu-economy-change', () => { if (!run || run.S.done || view.tab === 'setup' || view.name === 'shop') { const y = scrollY; render(); scrollTo(0, y); } });
  window.addEventListener('cu-cloud-applied', () => { if (view.name === 'shop') render(); });
  function fromHash() { const id = decodeURIComponent(location.hash.slice(1)); if (M.byId[id]) { if (view.name !== 'trick' || view.id !== id) { view.name = 'trick'; view.id = id; view.tab = 'learn'; run = null; } } else if (view.name === 'trick') { view.name = 'shop'; run = null; } }
  window.addEventListener('hashchange', () => { fromHash(); render(); });
  fromHash();
  render();
  window.CUMagic = { open, render, get run() { return run; }, get view() { return view; } };
})();
