'use strict';
// READ-ONLY copy of a Firebase project over Google's REST APIs, using a service
// account key (the JSON file from Firebase console > Project settings > Service
// accounts). Nothing in Firebase is changed. Produces the same files as
// `firebase auth:export --format=json` and scripts/export-firestore.js, so the
// existing importers handle them unchanged, plus the password hash settings and
// the Google sign-in client of the project.
//
// Used by scripts/firebase-migrate.js; see that file for how it runs on Railway.
const crypto = require('node:crypto');

const SCOPES = [
  'https://www.googleapis.com/auth/cloud-platform',
  'https://www.googleapis.com/auth/firebase',
  'https://www.googleapis.com/auth/identitytoolkit',
  'https://www.googleapis.com/auth/datastore',
].join(' ');

// Accepts the key file as pasted into a host's settings, including common paste
// damage: surrounding quotes, real line breaks inside the private key, base64.
function parseServiceAccount(text) {
  let key = typeof text === 'object' && text ? text : null;
  const raw = String(typeof text === 'string' ? text : '').trim();
  const attempts = [
    t => JSON.parse(t),
    t => JSON.parse(/^(['"])[\s\S]*\1$/.test(t) ? t.slice(1, -1) : t),
    t => JSON.parse(JSON.parse(t)),
    t => { // line breaks inside strings
      let out = '', inStr = false, esc = false;
      for (const ch of t) {
        if (inStr) {
          if (esc) { esc = false; out += ch; continue; }
          if (ch === '\\') { esc = true; out += ch; continue; }
          if (ch === '"') inStr = false;
          out += ch === '\n' ? '\\n' : ch === '\r' ? '' : ch;
        } else { if (ch === '"') inStr = true; out += ch; }
      }
      return JSON.parse(out);
    },
    t => JSON.parse(Buffer.from(t, 'base64').toString('utf8')),
  ];
  for (const f of attempts) {
    if (key && typeof key === 'object') break;
    try { const v = f(raw); if (v && typeof v === 'object') key = v; } catch { /* next */ }
  }
  if (!key) {
    throw new Error(`FIREBASE_SERVICE_ACCOUNT is not valid JSON (${raw.length} characters, starts with ${JSON.stringify(raw.slice(0, 1))}, ends with ${JSON.stringify(raw.slice(-1))}). Paste the whole downloaded key file.`);
  }
  if (typeof key.private_key === 'string' && !key.private_key.includes('\n') && key.private_key.includes('\\n')) key.private_key = key.private_key.replace(/\\n/g, '\n');
  if (key.type !== 'service_account' || !key.private_key || !key.client_email || !key.project_id) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT is not a service account key (needs type, project_id, client_email, private_key).');
  }
  return key;
}

const b64u = b => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

function createGoogleClient(key, { fetch = globalThis.fetch, now = () => Date.now() } = {}) {
  let token = null, expires = 0;
  async function accessToken() {
    if (token && now() < expires - 60_000) return token;
    const iat = Math.floor(now() / 1000);
    const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const body = b64u(JSON.stringify({ iss: key.client_email, scope: SCOPES, aud: key.token_uri || 'https://oauth2.googleapis.com/token', iat, exp: iat + 3600 }));
    const sig = b64u(crypto.sign('RSA-SHA256', Buffer.from(head + '.' + body), key.private_key));
    const res = await fetch(key.token_uri || 'https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${body}.${sig}` }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.access_token) throw new Error('Google refused the service account key (' + res.status + ' ' + (data.error || '') + ').');
    token = data.access_token; expires = now() + (data.expires_in || 3600) * 1000;
    return token;
  }
  async function call(method, url, body, { allow404 = false } = {}) {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, {
        method,
        headers: { authorization: 'Bearer ' + await accessToken(), ...(body ? { 'content-type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (allow404 && res.status === 404) return null;
      if ((res.status === 429 || res.status >= 500) && attempt < 5) { await new Promise(r => setTimeout(r, 500 * 2 ** attempt)); continue; }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`${method} ${url.replace(/\?.*/, '')} failed: ${res.status} ${data.error?.message || ''}`.trim());
      return data;
    }
  }
  return { call, accessToken };
}

// Firestore REST values -> the plain shapes scripts/export-firestore.js writes.
function plain(v, prefix) {
  if (!v || typeof v !== 'object') return null;
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('stringValue' in v) return v.stringValue;
  if ('timestampValue' in v) return { __ts: new Date(v.timestampValue).toISOString() };
  if ('referenceValue' in v) return { __ref: v.referenceValue.startsWith(prefix) ? v.referenceValue.slice(prefix.length) : v.referenceValue };
  if ('geoPointValue' in v) return { latitude: v.geoPointValue.latitude ?? 0, longitude: v.geoPointValue.longitude ?? 0 };
  if ('bytesValue' in v) return { __bytes: v.bytesValue };
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(x => plain(x, prefix));
  if ('mapValue' in v) return fields(v.mapValue.fields, prefix);
  return null;
}
function fields(f, prefix) { return Object.fromEntries(Object.entries(f || {}).map(([k, x]) => [k, plain(x, prefix)])); }

async function pullFirestore(google, project, write) {
  const root = `projects/${project}/databases/(default)/documents`;
  const base = 'https://firestore.googleapis.com/v1/' + root;
  const prefix = root + '/';
  const counts = {};
  async function collectionIds(docPath) {
    const ids = [];
    let pageToken;
    do {
      const r = await google.call('POST', base + (docPath ? '/' + docPath : '') + ':listCollectionIds', { pageSize: 300, ...(pageToken ? { pageToken } : {}) });
      ids.push(...(r.collectionIds || []));
      pageToken = r.nextPageToken;
    } while (pageToken);
    return ids;
  }
  async function walk(collectionPath) {
    let pageToken;
    do {
      const q = new URLSearchParams({ pageSize: '300', showMissing: 'true' });
      if (pageToken) q.set('pageToken', pageToken);
      const r = await google.call('GET', `${base}/${collectionPath}?${q}`);
      for (const doc of r.documents || []) {
        const p = doc.name.slice(prefix.length);
        if (doc.createTime) {
          await write({ path: p, data: fields(doc.fields, prefix) });
          const top = p.split('/').filter((_, i) => i % 2 === 0).join('/*/');
          counts[top] = (counts[top] || 0) + 1;
        }
        for (const sub of await collectionIds(p)) await walk(p + '/' + sub);
      }
      pageToken = r.nextPageToken;
    } while (pageToken);
  }
  for (const c of await collectionIds('')) await walk(c);
  return counts;
}

async function pullUsers(google, project) {
  const users = [];
  let nextPageToken;
  do {
    const q = new URLSearchParams({ maxResults: '1000' });
    if (nextPageToken) q.set('nextPageToken', nextPageToken);
    const r = await google.call('GET', `https://identitytoolkit.googleapis.com/v1/projects/${project}/accounts:batchGet?${q}`);
    for (const u of r.users || []) {
      // Same field names as `firebase auth:export --format=json`.
      users.push({ ...u, lastSignedInAt: u.lastSignedInAt ?? u.lastLoginAt });
    }
    nextPageToken = (r.users || []).length ? r.nextPageToken : null;
  } while (nextPageToken);
  return users;
}

// Password hash parameters (the same values as Firebase console > Authentication >
// Users > Password hash parameters) and the Google sign-in client.
async function pullAuthSettings(google, project) {
  const conf = await google.call('GET', `https://identitytoolkit.googleapis.com/admin/v2/projects/${project}/config`);
  const h = conf.signIn?.hashConfig || {};
  const scrypt = h.algorithm === 'SCRYPT' && h.signerKey ? {
    signerKey: h.signerKey, saltSeparator: h.saltSeparator || '', rounds: Number(h.rounds) || 8, memCost: Number(h.memoryCost) || 14,
  } : null;
  const idp = await google.call('GET', `https://identitytoolkit.googleapis.com/admin/v2/projects/${project}/defaultSupportedIdpConfigs/google.com`, undefined, { allow404: true });
  const googleClient = idp && idp.enabled !== false && idp.clientId && idp.clientSecret ? { clientId: idp.clientId, clientSecret: idp.clientSecret } : null;
  return { scrypt, hashAlgorithm: h.algorithm || null, google: googleClient, authorizedDomains: conf.authorizedDomains || [] };
}

module.exports = { parseServiceAccount, createGoogleClient, pullFirestore, pullUsers, pullAuthSettings, plain };
