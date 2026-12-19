'use strict';
// Account emails (verification, password reset and new-passkey notices). 'log' prints links for
// local development; 'cloudflare' (Cloudflare Email Sending), 'resend' and 'brevo' send through those providers' HTTP
// APIs (hosts such as Railway block SMTP). With Brevo and no MAIL_FROM, the
// first active sender confirmed in the Brevo account is used.

function createMailer(cfg, { fetch = globalThis.fetch, log = console.log } = {}) {
  const sent = [];
  const parseFrom = f => { const m = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(f || ''); return m ? { name: m[1] || 'Card Universe', email: m[2] } : f ? { name: 'Card Universe', email: f.trim() } : null; };
  let senderPromise = null;
  function brevoSender() {
    const fixed = parseFrom(cfg.from);
    if (fixed) return Promise.resolve(fixed);
    return senderPromise || (senderPromise = (async () => {
      const res = await fetch('https://api.brevo.com/v3/senders', { headers: { 'api-key': cfg.brevoApiKey, accept: 'application/json' } });
      const data = await res.json().catch(() => ({}));
      const s = (data.senders || []).find(x => x.active !== false && x.email);
      if (!res.ok || !s) throw new Error('No confirmed sender in the Brevo account.');
      return { name: 'Card Universe', email: s.email };
    })().catch(e => { senderPromise = null; throw e; }));
  }
  async function send(to, subject, text) {
    if (cfg.transport === 'memory') { sent.push({ to, subject, text }); return; }
    if (cfg.transport === 'resend') {
      if (!cfg.from) throw new Error('MAIL_FROM is required for Resend.');
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + cfg.resendApiKey, 'content-type': 'application/json' },
        body: JSON.stringify({ from: cfg.from, to: [to], subject, text }),
      });
      if (!res.ok) throw new Error('Email provider rejected the message (' + res.status + ').');
      return;
    }
    if (cfg.transport === 'cloudflare') {
      const from = parseFrom(cfg.from);
      if (!from) throw new Error('MAIL_FROM is required for Cloudflare Email Sending.');
      const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cfg.cloudflareAccountId)}/email/sending/send`, {
        method: 'POST',
        headers: { authorization: 'Bearer ' + cfg.cloudflareToken, 'content-type': 'application/json' },
        body: JSON.stringify({ from: { address: from.email, name: from.name }, to: to, subject, text }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.success === false) throw new Error('Email provider rejected the message (' + res.status + (data?.errors?.[0]?.code ? ' ' + data.errors[0].code : '') + ').');
      return;
    }
    if (cfg.transport === 'brevo') {
      const sender = await brevoSender();
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': cfg.brevoApiKey, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ sender, to: [{ email: to }], subject, textContent: text }),
      });
      if (!res.ok) throw new Error('Email provider rejected the message (' + res.status + ').');
      return;
    }
    log(`[mail:log] to=${to} subject="${subject}"\n${text}`);
  }
  return {
    sent,
    verification: (to, link) => send(to, 'Verify your Card Universe email',
      `Open this link to verify your email and turn on cloud saves:\n\n${link}\n\nThe link works for 3 days. If you did not create a Card Universe account, ignore this email.`),
    passwordReset: (to, link) => send(to, 'Reset your Card Universe password',
      `Open this link to choose a new password:\n\n${link}\n\nThe link works for 1 hour and only once. If you did not ask for this, ignore this email; your password stays the same.`),
    passkeyAdded: (to, name, link) => send(to, 'A passkey was added to your Card Universe account',
      `A passkey (${name}) was just added to your Card Universe account. You can now sign in with Face ID, your fingerprint or your device's screen lock.\n\nIf this was not you, reset your password right away; that signs out every device and removes all passkeys:\n\n${link}`),
  };
}

module.exports = { createMailer };
