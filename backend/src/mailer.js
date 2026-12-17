'use strict';
// Account emails (verification and password reset). 'log' prints links for
// local development; 'resend' sends through the Resend HTTP API. Add another
// transport here if the owner picks a different email provider.

function createMailer(cfg, { fetch = globalThis.fetch, log = console.log } = {}) {
  const sent = [];
  async function send(to, subject, text) {
    if (cfg.transport === 'memory') { sent.push({ to, subject, text }); return; }
    if (cfg.transport === 'resend') {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + cfg.resendApiKey, 'content-type': 'application/json' },
        body: JSON.stringify({ from: cfg.from, to: [to], subject, text }),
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
  };
}

module.exports = { createMailer };
