'use strict';
// Email providers: Brevo (sender taken from the account when MAIL_FROM is empty), Resend, and auto-selection.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createMailer } = require('../src/mailer');
const { loadConfig } = require('../src/config');

test('auto picks the provider whose key is set', () => {
  assert.equal(loadConfig({}).mail.transport, 'log');
  assert.equal(loadConfig({ MAIL_TRANSPORT: 'auto', BREVO_API_KEY: 'b' }).mail.transport, 'brevo');
  assert.equal(loadConfig({ RESEND_API_KEY: 'r' }).mail.transport, 'resend');
  assert.equal(loadConfig({ MAIL_TRANSPORT: 'log', BREVO_API_KEY: 'b' }).mail.transport, 'log');
});

test('Brevo sends from the confirmed sender of the account', async () => {
  const calls = [];
  const fetch = async (url, opts = {}) => {
    calls.push({ url, opts });
    if (url.endsWith('/v3/senders')) return { ok: true, status: 200, json: async () => ({ senders: [{ email: 'off@example.test', active: false }, { email: 'owner@example.test', active: true }] }) };
    return { ok: true, status: 201, json: async () => ({ messageId: 'x' }) };
  };
  const m = createMailer({ transport: 'brevo', brevoApiKey: 'key-1', from: '' }, { fetch });
  await m.verification('player@example.test', 'https://play.example.test/#verify=abc');
  await m.passwordReset('player@example.test', 'https://play.example.test/#reset=abc');
  const sends = calls.filter(c => c.url === 'https://api.brevo.com/v3/smtp/email');
  assert.equal(sends.length, 2);
  assert.equal(calls.filter(c => c.url.endsWith('/v3/senders')).length, 1, 'the sender is looked up once');
  const body = JSON.parse(sends[0].opts.body);
  assert.deepEqual(body.sender, { name: 'Card Universe', email: 'owner@example.test' });
  assert.deepEqual(body.to, [{ email: 'player@example.test' }]);
  assert.match(body.textContent, /#verify=abc/);
  assert.equal(sends[0].opts.headers['api-key'], 'key-1');
});

test('a refused message is an error, so the player is told to try again', async () => {
  const fetch = async () => ({ ok: false, status: 401, json: async () => ({}) });
  const m = createMailer({ transport: 'brevo', brevoApiKey: 'bad', from: 'Card Universe <owner@example.test>' }, { fetch });
  await assert.rejects(m.verification('p@example.test', 'https://x/#verify=1'), /rejected/);
});

test('Cloudflare Email Sending uses the account API with the configured sender', async () => {
  assert.equal(loadConfig({ CLOUDFLARE_EMAIL_TOKEN: 't', CLOUDFLARE_ACCOUNT_ID: 'a', BREVO_API_KEY: 'b' }).mail.transport, 'cloudflare');
  const calls = [];
  const fetch = async (url, opts) => { calls.push({ url, opts }); return { ok: true, status: 200, json: async () => ({ success: true, result: { message_id: 'm' } }) }; };
  const m = createMailer({ transport: 'cloudflare', cloudflareToken: 'tok', cloudflareAccountId: 'acc1', from: 'Card Universe <no-reply@carduniverse.app>' }, { fetch });
  await m.verification('player@example.test', 'https://carduniverse.app/account.html#verify=abc');
  assert.equal(calls[0].url, 'https://api.cloudflare.com/client/v4/accounts/acc1/email/sending/send');
  assert.equal(calls[0].opts.headers.authorization, 'Bearer tok');
  const body = JSON.parse(calls[0].opts.body);
  assert.deepEqual(body.from, { address: 'no-reply@carduniverse.app', name: 'Card Universe' });
  assert.equal(body.to, 'player@example.test');
  const bad = createMailer({ transport: 'cloudflare', cloudflareToken: 'tok', cloudflareAccountId: 'acc1', from: 'no-reply@carduniverse.app' },
    { fetch: async () => ({ ok: false, status: 403, json: async () => ({ success: false, errors: [{ code: 10204 }] }) }) });
  await assert.rejects(bad.passwordReset('p@example.test', 'https://x/#reset=1'), /403 10204/);
});
