'use strict';
// Reminders as notifications (Web Push): the daily reward at 18:00 on the player's
// clock, and the weekend Arena cup 10 minutes before it starts. Needs VAPID keys
// (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT); without them reminders are off.
const { weekendStarts, weekendId } = require('../arena/service.cjs');

const SOON = 10 * 60000;

const TEXTS = {
  en: { daily: ['Your daily reward is ready', 'Claim today’s coins and keep your streak going.'], weekend: ['The weekend cup starts soon', 'The Arena knockout cup starts in 10 minutes. Join now, it’s free.'] },
  ru: { daily: ['Ежедневная награда ждёт', 'Заберите сегодняшние монеты и не прерывайте серию.'], weekend: ['Скоро кубок выходного дня', 'Турнир на выбывание в Арене начнётся через 10 минут. Участие бесплатное.'] },
  uk: { daily: ['Щоденна нагорода чекає', 'Заберіть сьогоднішні монети й не переривайте серію.'], weekend: ['Скоро кубок вихідного дня', 'Турнір на вибування в Арені почнеться за 10 хвилин. Участь безкоштовна.'] },
  es: { daily: ['Tu recompensa diaria está lista', 'Reclama las monedas de hoy y mantén tu racha.'], weekend: ['La copa del fin de semana empieza pronto', 'La copa eliminatoria de la Arena empieza en 10 minutos. Únete gratis.'] },
  pt: { daily: ['A sua recompensa diária está pronta', 'Receba as moedas de hoje e mantenha a sequência.'], weekend: ['A taça de fim de semana começa em breve', 'A taça eliminatória da Arena começa daqui a 10 minutos. Entre já, é grátis.'] },
  fr: { daily: ['Votre récompense du jour est prête', 'Récupérez les pièces du jour et gardez votre série.'], weekend: ['La coupe du week-end commence bientôt', 'La coupe à élimination de l’Arène commence dans 10 minutes. Inscription gratuite.'] },
  de: { daily: ['Deine Tagesbelohnung ist bereit', 'Hol dir die Münzen von heute und halte deine Serie.'], weekend: ['Der Wochenend-Cup beginnt gleich', 'Der K.-o.-Cup in der Arena beginnt in 10 Minuten. Mach kostenlos mit.'] },
  it: { daily: ['La ricompensa giornaliera è pronta', 'Riscatta le monete di oggi e mantieni la serie.'], weekend: ['La coppa del weekend inizia a breve', 'La coppa a eliminazione dell’Arena inizia tra 10 minuti. Partecipa gratis.'] },
  pl: { daily: ['Dzienna nagroda czeka', 'Odbierz dzisiejsze monety i nie przerywaj serii.'], weekend: ['Weekendowy puchar zaraz się zacznie', 'Turniej pucharowy na Arenie zaczyna się za 10 minut. Udział jest darmowy.'] },
  cs: { daily: ['Denní odměna je připravená', 'Vyzvedni si dnešní mince a udrž svou sérii.'], weekend: ['Víkendový pohár brzy začne', 'Vyřazovací pohár v Aréně začne za 10 minut. Účast je zdarma.'] },
};

function message(kind, lang, siteUrl) {
  const t = (TEXTS[lang] || TEXTS.en)[kind];
  return { title: t[0], body: t[1], url: siteUrl + (kind === 'daily' ? 'index.html' : 'arena.html'), tag: 'cu-' + kind };
}

function createPush({ cfg, db, sender = null, log = console }) {
  const keys = cfg.push || {};
  let send = sender;
  if (!send && keys.publicKey && keys.privateKey) {
    const webpush = require('web-push');
    const ok = v => /^(https:|mailto:)/.test(v || '');
    const subject = ok(keys.subject) ? keys.subject : ok(cfg.siteUrl) ? cfg.siteUrl : 'mailto:support@carduniverse.app';
    try {
      webpush.setVapidDetails(subject, keys.publicKey, keys.privateKey);
      send = (sub, payload) => webpush.sendNotification(sub, payload, { TTL: 3 * 3600 });
    } catch (e) { log.error('[push] reminders off, VAPID keys rejected:', e.message); }
  }
  const enabled = !!(send && keys.publicKey);

  async function deliver(rows, kind) {
    let sent = 0;
    for (const r of rows) {
      const payload = JSON.stringify(message(kind, r.lang, cfg.siteUrl));
      try { await send({ endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } }, payload); sent++; }
      catch (e) {
        if (e && (e.statusCode === 404 || e.statusCode === 410)) await db.arena(c => c.query('select cu.push_drop($1)', [r.endpoint])).catch(() => {});
        else log.error('[push] send failed:', e && (e.statusCode || e.message));
      }
    }
    return sent;
  }

  // One pass of the reminder worker. Safe to run every minute on every instance.
  async function tick(now = Date.now()) {
    if (!enabled) return { daily: 0, weekend: 0 };
    const out = { daily: 0, weekend: 0 };
    for (;;) {
      const rows = (await db.arena(c => c.query('select * from cu.push_due_daily($1, 200)', [new Date(now)]))).rows;
      out.daily += await deliver(rows, 'daily');
      if (rows.length < 200) break;
    }
    const start = weekendStarts(now).find(t => t > now && t - now <= SOON);
    if (start) {
      for (;;) {
        const rows = (await db.arena(c => c.query('select * from cu.push_due_weekend($1, 200)', [weekendId(start)]))).rows;
        out.weekend += await deliver(rows, 'weekend');
        if (rows.length < 200) break;
      }
    }
    return out;
  }

  let timer = null;
  function start() {
    if (!enabled || timer) return;
    const run = () => tick().catch(e => log.error('[push] tick failed:', e.message));
    timer = setInterval(run, 60000);
    timer.unref();
    setTimeout(run, 10000).unref();
  }
  function stop() { if (timer) clearInterval(timer); timer = null; }

  // 7.3: one notification to one player's devices (a friend's challenge). build(lang) -> {title, body, url, tag}.
  async function toUser(uid, build) {
    if (!enabled) return 0;
    const rows = (await db.arena(c => c.query('select * from cu.push_for_user($1)', [uid]))).rows;
    let sent = 0;
    for (const r of rows) {
      try { await send({ endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } }, JSON.stringify(build(r.lang))); sent++; }
      catch (e) {
        if (e && (e.statusCode === 404 || e.statusCode === 410)) await db.arena(c => c.query('select cu.push_drop($1)', [r.endpoint])).catch(() => {});
        else log.error('[push] send failed:', e && (e.statusCode || e.message));
      }
    }
    return sent;
  }

  return { enabled, publicKey: keys.publicKey || null, tick, start, stop, message, toUser };
}

module.exports = { createPush, PUSH_TEXTS: TEXTS };
