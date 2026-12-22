/* Card Universe 7.8 · Card magic: slow-motion card moves on Max's table (magic.html).
   The page draws the table before and after a step (or every picture in between, for steps that move many
   cards one at a time); this file moves every card from where it was to where it is now, one move after
   another, the way hands do it with real cards: dealing, cutting, turning over, gathering, shuffling.
   A white magician's glove follows the cards being moved. Cards are matched by their data-k key; data-box
   and data-i say which pile, row or deck a card is in and its place there (0 = top). Nothing here changes
   the trick: it only animates what the trick engine already did. */
(function () {
  'use strict';
  const SPEED = { slow: { move: 1100, cap: 11000, frameCap: 16000 }, normal: { move: 480, cap: 4200, frameCap: 6500 } };
  let speed = 'slow';
  let running = [];      // Web Animations in progress
  let ghosts = [];       // temporary copies of cards that left the table or are turning over
  let layer = null, glove = null, endTimer = 0, resolveEnd = null;
  const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; } };

  const GLOVE = '<svg viewBox="0 0 64 64" width="44" height="44" aria-hidden="true"><g fill="#fffdf6" stroke="#2c2a26" stroke-width="2.6" stroke-linejoin="round">' +
    '<path d="M22 58c-6-4-11-12-12-19-1-4 3-6 6-3l5 6V14c0-3 2-5 4.5-5S30 11 30 14v15-19c0-3 2-5 4.5-5S39 7 39 10v19-15c0-3 2-5 4.5-5S48 11 48 14v17-9c0-3 2-5 4.3-5S57 19 57 22v17c0 10-6 19-15 19z"/>' +
    '<path d="M30 29v-6M39 29v-6M48 31v-6" fill="none"/></g><path d="M20 52h24" stroke="#2c2a26" stroke-width="2.6" stroke-linecap="round"/></svg>';

  function ensureLayer() {
    if (layer && layer.isConnected) return;
    layer = document.createElement('div'); layer.className = 'mg-anim-layer'; layer.setAttribute('aria-hidden', 'true');
    glove = document.createElement('div'); glove.className = 'mg-glove'; glove.innerHTML = GLOVE;
    layer.append(glove); document.body.append(layer);
  }

  // Where every card is right now.
  function snap(root) {
    const m = new Map();
    if (!root) return m;
    root.querySelectorAll('.mg-card[data-k]').forEach((el, order) => {
      const r = el.getBoundingClientRect();
      m.set(el.dataset.k, { el, r, box: el.dataset.box, i: +el.dataset.i, face: !el.classList.contains('back'), order, z: +el.style.zIndex || 0, stack: el.dataset.stack === '1' });
    });
    return m;
  }

  function finishAll() {
    for (const a of running) { try { a.finish(); } catch (_) {} }
    running = [];
    ghosts.forEach((g) => g.remove()); ghosts = [];
    if (glove) glove.classList.remove('on');
    clearTimeout(endTimer);
    if (resolveEnd) { const r = resolveEnd; resolveEnd = null; r(); }
  }
  const busy = () => running.length > 0 || !!resolveEnd;

  function anim(el, frames, opts) { const a = el.animate(frames, Object.assign({ fill: 'backwards', easing: 'cubic-bezier(.35,.1,.25,1)' }, opts)); running.push(a); return a; }
  function ghostOf(o) {
    const g = o.el.cloneNode(true);
    g.removeAttribute('data-k'); g.classList.add('mg-ghostcard');
    Object.assign(g.style, { position: 'fixed', left: o.r.left + 'px', top: o.r.top + 'px', width: o.r.width + 'px', height: o.r.height + 'px', margin: '0', zIndex: '2', transform: 'none' });
    layer.append(g); ghosts.push(g); return g;
  }
  const center = (r) => [r.left + r.width * 0.72, r.top + r.height * 0.62];

  // Build the list of moves from the old picture to the new one, grouped into "packets" that the hand moves
  // together (a cut-off packet, a pile picked up), in the order a person would make them.
  function plan(old, now, outTarget) {
    const moves = [];
    // Cards that changed places inside one pile or deck: only the ones that went below others really move
    // (the packet cut to the bottom). Everything else just shifts down or up with no visible motion.
    const byBox = new Map();
    for (const [k, n] of now) { const o = old.get(k); if (o && o.box === n.box) { if (!byBox.has(n.box)) byBox.set(n.box, []); byBox.get(n.box).push({ k, o, n }); } }
    const sink = new Set();
    for (const list of byBox.values()) {
      const byOld = list.slice().sort((a, b) => a.o.i - b.o.i), byNew = list.slice().sort((a, b) => a.n.i - b.n.i);
      const rOld = new Map(byOld.map((x, j) => [x.k, j])), rNew = new Map(byNew.map((x, j) => [x.k, j]));
      for (const x of list) if (rNew.get(x.k) > rOld.get(x.k) && x.o.face === x.n.face) sink.add(x.k);
    }
    for (const [k, n] of now) {
      const o = old.get(k);
      if (!o) { moves.push({ k, n, appear: true, order: 1e6 + n.order }); continue; }
      const dx = o.r.left - n.r.left, dy = o.r.top - n.r.top, flipped = o.face !== n.face;
      const shifted = Math.abs(dx) > 1.5 || Math.abs(dy) > 1.5 || Math.abs(o.r.width - n.r.width) > 1.5;
      const under = sink.has(k) && n.stack && !shifted;
      if (!shifted && !flipped && !under) { if (sink.has(k) && !n.stack) { /* a fanned row reordered: shown by the shift */ } continue; }
      moves.push({ k, o, n, dx, dy, sc: o.r.width / (n.r.width || 1), flipped, under, order: o.order });
    }
    for (const [k, o] of old) if (!now.has(k)) moves.push({ k, o, gone: true, order: o.order, target: outTarget });
    moves.sort((a, b) => a.order - b.order);
    const packets = [];
    for (const m of moves) {
      const last = packets[packets.length - 1], p = last && last[last.length - 1];
      const same = p && !m.appear && !p.appear && !!m.gone === !!p.gone && m.o.box === p.o.box && m.o.i === p.o.i + 1 && m.flipped === p.flipped && m.under === p.under &&
        (m.gone || (m.n.box === p.n.box && (m.n.i === p.n.i + 1 || (m.flipped && m.n.i === p.n.i - 1))));
      const appearTogether = p && m.appear && p.appear;
      if (same || appearTogether) last.push(m); else packets.push([m]);
    }
    // Several packets landing on one pile: the one that ends lowest lands first, so each new packet lands on top.
    const into = new Map();
    packets.forEach((pk, j) => { const m = pk[0]; if (m.n && m.n.stack && !m.appear && !m.under && m.o && m.o.box !== m.n.box) { if (!into.has(m.n.box)) into.set(m.n.box, []); into.get(m.n.box).push(j); } });
    for (const slots of into.values()) {
      if (slots.length < 2) continue;
      const list = slots.map((j) => packets[j]).sort((a, b) => Math.max(...b.map((m) => m.n.i)) - Math.max(...a.map((m) => m.n.i)));
      slots.forEach((j, t) => { packets[j] = list[t]; });
    }
    return packets;
  }

  // A shuffle: lots of cards changing places inside one deck. Shown as the two halves riffling together.
  function shuffleBoxes(packets) {
    const per = new Map();
    for (const pk of packets) { const m = pk[0]; if (m.under || (m.o && m.n && m.o.box === m.n.box && !m.flipped && m.n.stack)) per.set(m.o.box, (per.get(m.o.box) || 0) + 1); }
    return new Set([...per].filter(([, c]) => c >= 4).map(([b]) => b));
  }

  function playPackets(packets, t0, D, gap) {
    let t = t0, w = 46;
    const shuffled = shuffleBoxes(packets);
    const doneShuffle = new Set();
    for (const pk of packets) {
      const m0 = pk[0];
      if (m0.n && m0.n.r) w = m0.n.r.width;
      if (m0.appear) {
        for (const m of pk) anim(m.n.el, [{ opacity: 0, transform: 'translateY(-10px) scale(.7)' }, { opacity: 1, transform: 'none' }], { duration: D * 0.7, delay: t });
        t += gap; continue;
      }
      if (!m0.gone && m0.o.box === m0.n.box && shuffled.has(m0.o.box) && !m0.flipped) {
        if (doneShuffle.has(m0.o.box)) continue;
        doneShuffle.add(m0.o.box);
        // Riffle: the whole deck splits left and right and falls back together, a few times.
        const els = [...document.querySelectorAll(`.mg-card[data-box="${m0.o.box}"]`)];
        const r = els[0] ? els[0].getBoundingClientRect() : null; if (r) w = r.width;
        const n = els.length;
        els.forEach((el, j) => {
          const side = j % 2 ? 1 : -1, lift = -6 - (j / n) * 10;
          anim(el, [{ transform: 'none', zIndex: 400 + j }, { transform: `translate(${side * w * 0.62}px,${lift}px) rotate(${side * 9}deg)`, zIndex: 400 + j, offset: 0.3 },
            { transform: `translate(${side * w * 0.62}px,${lift}px) rotate(${side * 9}deg)`, zIndex: 400 + j, offset: 0.45 + 0.35 * (j / n) }, { transform: 'none', zIndex: +el.style.zIndex || 1 }], { duration: D * 1.6, delay: t, fill: 'none' });
        });
        hand(r, r, t, D * 1.6);
        t += D * 1.6 + gap * 0.3; continue;
      }
      const first = m0, r0 = first.o.r, r1 = first.gone ? null : first.n.r;
      for (let j = 0; j < pk.length; j++) {
        const m = pk[j];
        if (m.gone) {
          const g = ghostOf(m.o), tr = m.target ? m.target.getBoundingClientRect() : null;
          const tx = tr ? tr.left + tr.width / 2 - (m.o.r.left + m.o.r.width / 2) : 0, ty = tr ? tr.top + tr.height / 2 - (m.o.r.top + m.o.r.height / 2) : -60;
          anim(g, [{ transform: 'none' }, { transform: `translate(${tx * 0.5}px,${ty * 0.5 - 20}px) scale(1.05)`, opacity: 1, offset: 0.5 }, { transform: `translate(${tx}px,${ty}px) scale(.5)`, opacity: 0 }], { duration: D, delay: t, fill: 'both' });
          continue;
        }
        const T0 = `translate(${m.dx}px,${m.dy}px) scale(${m.sc})`, z = +m.n.el.style.zIndex || 1;
        if (m.under) {
          const out = `translate(${w * 1.2}px,-${10 + j * 0.15}px)`;
          anim(m.n.el, [{ transform: T0, zIndex: 300 + j }, { transform: out, zIndex: 300 + j, offset: 0.42 }, { transform: out, zIndex: 0, offset: 0.58 }, { transform: 'none', zIndex: z }], { duration: D * 1.3, delay: t });
        } else if (m.flipped) {
          const g = ghostOf(m.o);
          const mid = `translate(${-m.dx / 2}px,${-m.dy / 2 - 16}px)`;
          anim(g, [{ transform: 'perspective(700px) rotateY(0deg)' }, { transform: mid + ' perspective(700px) rotateY(90deg) scale(1.08)' }], { duration: D / 2, delay: t, fill: 'both', easing: 'ease-in' });
          anim(m.n.el, [{ transform: `translate(${m.dx / 2}px,${m.dy / 2 - 16}px) scale(${(m.sc + 1) / 2 * 1.08}) perspective(700px) rotateY(-90deg)`, zIndex: 300 + j }, { transform: 'none', zIndex: z }], { duration: D / 2, delay: t + D / 2, easing: 'ease-out' });
        } else {
          const lift = Math.min(28, 10 + Math.hypot(m.dx, m.dy) * 0.08);
          anim(m.n.el, [{ transform: T0, zIndex: 300 + j, boxShadow: 'none' },
            { transform: `translate(${m.dx / 2}px,${m.dy / 2 - lift}px) scale(${(m.sc + 1) / 2 * 1.08})`, zIndex: 300 + j, boxShadow: '0 14px 18px #0008', offset: 0.5 },
            { transform: 'none', zIndex: z, boxShadow: '0 2px 4px #0006' }], { duration: D, delay: t });
        }
      }
      hand(r0, r1 || (first.target ? first.target.getBoundingClientRect() : null), t, first.under ? D * 1.3 : D);
      t += first.under ? D * 1.3 + gap * 0.3 : gap;
    }
    return t;
  }

  let handAt = null;
  function hand(r0, r1, t, D) {
    if (!glove || !r0) return;
    const [x0, y0] = center(r0), [x1, y1] = r1 ? center(r1) : [x0, y0 - 60];
    const from = handAt || [x0 + 30, y0 + 40];
    // reach for the card, then carry it
    anim(glove, [{ transform: `translate(${from[0]}px,${from[1]}px)` }, { transform: `translate(${x0}px,${y0}px)` }], { duration: Math.min(260, D * 0.25), delay: Math.max(0, t - Math.min(260, D * 0.25)), fill: 'forwards' });
    anim(glove, [{ transform: `translate(${x0}px,${y0}px)` }, { transform: `translate(${(x0 + x1) / 2}px,${(y0 + y1) / 2 - 22}px)`, offset: 0.5 }, { transform: `translate(${x1}px,${y1}px)` }], { duration: D, delay: t, fill: 'forwards' });
    handAt = [x1, y1];
  }

  /* Play the move from `old` (a snap taken before the table changed) to the table now inside `root`.
     opts.out: an element that cards leaving the table fly to. opts.budget: time limit for this picture. */
  function play(old, root, opts = {}) {
    if (reduced() || !root) return Promise.resolve();
    ensureLayer();
    const S = SPEED[speed];
    const now = snap(root);
    const packets = plan(old, now, opts.out || null);
    const n = packets.length;
    if (!n) return Promise.resolve();
    const cap = opts.budget || S.cap;
    let D = Math.min(S.move, cap / (0.6 * (n - 1) + 1));
    D = Math.max(opts.budget ? 140 : 220, D);
    if (!opts.keepHand) handAt = null;
    const gap = n > 1 ? D * 0.6 : D;
    glove.classList.add('on');
    const end = playPackets(packets, 0, D, gap) + D * 0.4;
    return new Promise((res) => {
      resolveEnd = res;
      endTimer = setTimeout(() => { running = running.filter((a) => a.playState !== 'finished'); ghosts.forEach((g) => g.remove()); ghosts = []; if (resolveEnd === res) { resolveEnd = null; res(); } }, end + 80);
    });
  }

  /* Several pictures in a row: draw(i) puts picture i on the table and returns the table element.
     Resolves true when this run ended (played out or skipped), false when a newer run replaced it. */
  let gen = 0, stopped = false;
  async function sequence(count, draw, opts = {}) {
    const my = ++gen; stopped = false; handAt = null;
    try {
      if (reduced() || count < 2) { draw(count - 1); return true; }
      const S = SPEED[speed];
      const per = Math.max(140, Math.min(S.move, S.frameCap / (count - 1)));
      let root = draw(0);
      for (let i = 1; i < count; i++) {
        if (my !== gen) return false;
        if (stopped) { draw(count - 1); return true; }
        const old = snap(root);
        root = draw(i);
        if (!root) return my === gen;
        // one picture: give it the normal time; many pictures: share the time between them
        await play(old, root, { budget: count > 2 ? per * (i === count - 1 ? 1.4 : 1) : 0, out: opts.out && opts.out(), keepHand: true });
      }
      return my === gen;
    } finally { if (my === gen && glove) glove.classList.remove('on'); }
  }
  function skip() { stopped = true; finishAll(); }

  window.CUMagicAnim = {
    snap, play, sequence, skip, busy,
    get speed() { return speed; }, set speed(v) { speed = SPEED[v] ? v : 'slow'; },
    reduced,
    done() { handAt = null; if (glove) glove.classList.remove('on'); }
  };
})();
