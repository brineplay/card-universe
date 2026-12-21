// Card Universe account and data client for the PostgreSQL API (replaces the
// Firebase Auth and Firestore SDKs). Loaded on demand by cloud-sync.js.
//
// `A` keeps the small part of the Firebase Auth API the pages already use
// (onAuthStateChanged, signInWithEmailAndPassword, signInWithPopup, ...), so
// account, admin and party pages keep working with few changes.
const CFG = window.CARD_UNIVERSE_API || {};
const BASE = String(CFG.url || '').replace(/\/+$/, '');
const SESSION = 'cu-auth-session-v1';
const OAUTH = 'cu-oauth-pending-v1', OAUTH_RESULT = 'cu-oauth-result-v1';
if (!BASE) throw Error('No Card Universe API configured.');

function authError(code, message) { const e = Error(message || code); e.code = code; return e; }

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------
// Device clocks can be minutes off. Every API answer carries the server time,
// so timers and expiry checks use the server's clock instead of the device's.
let clockOffset = 0, clockRtt = Infinity, clockAt = 0;
function learnClock(res, sent) {
  const server = Number(res.headers.get('x-server-time')), got = Date.now(), rtt = got - sent;
  if (!(server > 0) || rtt < 0) return;
  // Prefer the fastest round trip; accept a slower one after a minute so a changed device clock is noticed.
  if (rtt <= clockRtt + 50 || got - clockAt > 60000) { clockOffset = server - (sent + got) / 2; clockRtt = rtt; clockAt = got; }
}
const serverNow = () => Date.now() + clockOffset;

// Account emails are written in the language the player chose in the app.
function appLang() { try { return (window.CardLocales && window.CardLocales.get()) || localStorage.getItem('card-universe-app-language') || 'en'; } catch (_) { return 'en'; } }
async function http(method, path, body, token, { keepalive = false } = {}) {
  let res;
  const sent = Date.now();
  // 7.4: a page's first load of each address shows the loading bar if it takes a while (ux-kit.js).
  const loading = method === 'GET' && !keepalive && window.CULoading ? window.CULoading.first(path) : null;
  try {
    res = await fetch(BASE + path, {
      method, keepalive, cache: 'no-store',
      headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}), ...(path.startsWith('/v1/auth/') ? { 'x-cu-lang': appLang() } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (e) { if (loading) loading(); throw authError('unavailable', 'Network error. Check your connection.'); }
  if (loading) loading();
  learnClock(res, sent);
  let data = null;
  try { data = await res.json(); } catch (_) {}
  if (!res.ok) {
    const e = authError((data && data.code) || (res.status >= 500 ? 'unavailable' : 'unknown'), (data && data.message) || 'Request failed.');
    e.status = res.status; throw e;
  }
  return data;
}

// ---------------------------------------------------------------------------
// Session: access token in memory and storage; rotating refresh token.
// ---------------------------------------------------------------------------
function readSession() { try { const s = JSON.parse(localStorage.getItem(SESSION) || 'null'); return s && typeof s.refreshToken === 'string' && s.user?.uid ? s : null; } catch (_) { return null; } }
function writeSession(s) { if (s) localStorage.setItem(SESSION, JSON.stringify(s)); else localStorage.removeItem(SESSION); }

const listeners = new Set();
let session = readSession(), ready = false, refreshing = null;
const auth = { app: {}, currentUser: null, async authStateReady() { await readyPromise; } };

function makeUser(u) {
  return { uid: u.uid, email: u.email || null, emailVerified: !!u.emailVerified, displayName: u.displayName || null, providerData: (u.providers || []).map(providerId => ({ providerId })) };
}
function setUser(u, notify = true) {
  const prev = auth.currentUser, prevUid = prev?.uid, prevVerified = prev?.emailVerified;
  if (u && prev && prev.uid === u.uid) { Object.assign(prev, makeUser(u)); }
  else auth.currentUser = u ? makeUser(u) : null;
  const now = auth.currentUser;
  if (notify && (prevUid !== now?.uid || (prev && now && prevVerified !== now.emailVerified))) emit();
}
function emit() { for (const fn of [...listeners]) { try { fn(auth.currentUser); } catch (e) { console.error(e); } } }

function adopt(s) {
  session = { refreshToken: s.refreshToken, accessToken: s.accessToken, expiresAt: s.expiresAt, user: s.user };
  writeSession(session);
  setUser(s.user);
}

function clearSession() { session = null; writeSession(null); setUser(null); }

// Serialize refreshes across tabs so one rotated token is never presented twice.
async function withLock(fn) {
  if (navigator.locks?.request) return navigator.locks.request('cu-auth-refresh', fn);
  return fn();
}

async function refresh(force = false) {
  if (refreshing) return refreshing;
  refreshing = withLock(async () => {
    const stored = readSession();
    if (!stored) { if (session) clearSession(); return null; }
    const fresh = stored.accessToken && stored.expiresAt - serverNow() > 60000;
    // Another tab may already have rotated the token while we waited for the lock.
    if (fresh && (!force || stored.refreshToken !== session?.refreshToken)) { adopt(stored); return stored; }
    try {
      const s = await http('POST', '/v1/auth/refresh', { refreshToken: stored.refreshToken });
      adopt(s); return s;
    } catch (e) {
      if (e.status === 401) { clearSession(); return null; }
      throw e; // offline: keep the saved session, like Firebase does
    }
  }).finally(() => { refreshing = null; });
  return refreshing;
}

async function token(force = false) {
  if (!session) return null;
  if (!force && session.accessToken && session.expiresAt - serverNow() > 60000) return session.accessToken;
  const s = await refresh(force);
  return s ? s.accessToken : null;
}

// Signed-in request with one transparent retry after a token refresh.
async function call(method, path, body, opts) {
  let t = await token();
  if (!t) throw authError('unauthenticated', 'Sign in first.');
  try { return await http(method, path, body, t, opts); }
  catch (e) {
    if (e.status !== 401) throw e;
    t = await token(true);
    if (!t) throw authError('unauthenticated', 'Sign in first.');
    return http(method, path, body, t, opts);
  }
}

// 7.4 support center: requests that work signed in or as a guest. The access
// token goes along when there is one; an expired one is renewed first.
async function send(method, path, body) {
  let t = null;
  try { t = await token(); } catch (_) { t = null; }
  return http(method, path, body, t || undefined);
}

window.addEventListener('storage', e => {
  if (e.key !== SESSION) return;
  const s = readSession();
  if (!s) { session = null; setUser(null); return; }
  session = s; setUser(s.user);
});

// ---------------------------------------------------------------------------
// Google sign-in: authorization code + PKCE in a popup, with a same-tab
// redirect fallback for browsers and installed apps that block popups.
// ---------------------------------------------------------------------------
let configPromise = null;
const config = () => configPromise || (configPromise = http('GET', '/v1/auth/config').catch(e => { configPromise = null; throw e; }));
const b64u = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomString = n => b64u(crypto.getRandomValues(new Uint8Array(n)));

async function googleUrl(state, verifier) {
  const c = await config();
  if (!c.google) throw authError('auth/operation-not-allowed', 'Google sign-in is not enabled.');
  const challenge = b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const q = new URLSearchParams({ client_id: c.googleClientId, redirect_uri: c.googleRedirectUri, response_type: 'code', scope: 'openid email profile', code_challenge: challenge, code_challenge_method: 'S256', state, prompt: 'select_account' });
  return 'https://accounts.google.com/o/oauth2/v2/auth?' + q;
}

async function finishGoogle(code, verifier) {
  const s = await http('POST', '/v1/auth/google', { code, codeVerifier: verifier });
  adopt(s);
  return { user: auth.currentUser };
}

function signInWithPopup(_auth, _provider) {
  const state = randomString(24), verifier = randomString(48);
  // Open synchronously inside the click so the browser allows the popup.
  const popup = window.open(new URL('oauth-callback.html#start', location.href).href, 'cu-google', 'width=480,height=640');
  if (!popup) {
    sessionStorage.setItem(OAUTH, JSON.stringify({ state, verifier, back: location.href }));
    return googleUrl(state, verifier).then(url => { location.assign(url); return new Promise(() => {}); });
  }
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (fn, v) => { if (done) return; done = true; clearInterval(timer); window.removeEventListener('message', onMessage); try { popup.close(); } catch (_) {} fn(v); };
    const onMessage = e => {
      if (e.origin !== location.origin || e.data?.type !== 'cu-oauth' || e.data.state !== state) return;
      if (e.data.error || !e.data.code) return finish(reject, authError('auth/popup-closed-by-user', 'Sign-in window closed. Try again, or use email.'));
      finishGoogle(e.data.code, verifier).then(v => finish(resolve, v), err => finish(reject, err));
    };
    window.addEventListener('message', onMessage);
    const timer = setInterval(() => { if (popup.closed && !done) finish(reject, authError('auth/popup-closed-by-user', 'Sign-in window closed. Try again, or use email.')); }, 600);
    googleUrl(state, verifier).then(url => { if (!done) popup.location.replace(url); }, err => finish(reject, err));
  });
}

// Completes a redirect-based Google sign-in when we return to the site.
async function completeRedirect() {
  let pending, result;
  try { pending = JSON.parse(sessionStorage.getItem(OAUTH) || 'null'); result = JSON.parse(sessionStorage.getItem(OAUTH_RESULT) || 'null'); } catch (_) {}
  if (!pending || !result) return;
  sessionStorage.removeItem(OAUTH); sessionStorage.removeItem(OAUTH_RESULT);
  if (result.state !== pending.state || !result.code) return;
  try { await finishGoogle(result.code, pending.verifier); } catch (e) { console.warn('Google sign-in failed', e.code || e.message); }
}

// ---------------------------------------------------------------------------
// Passkeys: Face ID, Touch ID, fingerprint, Windows Hello or the phone's screen
// lock instead of a password (WebAuthn). The server sends JSON options with
// base64url fields; they are converted by hand so older Safari and Chrome work.
// ---------------------------------------------------------------------------
const fromB64u = s => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4)), c => c.charCodeAt(0));
const hasWebAuthn = () => !!(window.PublicKeyCredential && navigator.credentials && window.isSecureContext);

function credentialJSON(c) {
  const r = c.response;
  const out = { id: c.id, rawId: b64u(c.rawId), type: c.type, clientExtensionResults: c.getClientExtensionResults?.() || {}, response: { clientDataJSON: b64u(r.clientDataJSON) } };
  if (c.authenticatorAttachment) out.authenticatorAttachment = c.authenticatorAttachment;
  if (r.attestationObject) {
    out.response.attestationObject = b64u(r.attestationObject);
    try { out.response.transports = r.getTransports?.() || []; } catch (_) { out.response.transports = []; }
  } else {
    out.response.authenticatorData = b64u(r.authenticatorData);
    out.response.signature = b64u(r.signature);
    if (r.userHandle && r.userHandle.byteLength) out.response.userHandle = b64u(r.userHandle);
  }
  return out;
}

function passkeyError(e) {
  if (e?.code) return e;
  if (e?.name === 'AbortError') return authError('auth/passkey-aborted', 'Passkey request stopped.');
  if (e?.name === 'NotAllowedError') return authError('auth/passkey-cancelled', 'Passkey request was cancelled or timed out.');
  if (e?.name === 'InvalidStateError') return authError('auth/passkey-exists', 'This device already has a passkey for your account.');
  if (e?.name === 'SecurityError') return authError('auth/passkey-wrong-site', 'Passkeys work only on the Card Universe website.');
  if (e?.name === 'NotSupportedError') return authError('auth/passkey-unsupported', 'This device or browser cannot use passkeys.');
  return authError('auth/passkey-failed', e?.message || 'Passkey request failed.');
}

async function passkeysSupported() {
  if (!hasWebAuthn()) return false;
  try { return !!(await config()).passkeys; } catch (_) { return false; }
}

// Passkeys offered in the email field's autofill list (iOS, Android, Chrome, Safari).
async function passkeyAutofill() {
  try { return hasWebAuthn() && !!(await PublicKeyCredential.isConditionalMediationAvailable?.()) && await passkeysSupported(); } catch (_) { return false; }
}

async function signInWithPasskey({ conditional = false, signal } = {}) {
  if (!hasWebAuthn()) throw authError('auth/passkey-unsupported', 'This device or browser cannot use passkeys.');
  const o = await http('POST', '/v1/auth/passkeys/signin/options', {});
  let cred;
  try {
    cred = await navigator.credentials.get({
      mediation: conditional ? 'conditional' : undefined, signal,
      publicKey: { challenge: fromB64u(o.challenge), rpId: o.rpId, timeout: o.timeout, userVerification: o.userVerification || 'required',
        allowCredentials: (o.allowCredentials || []).map(c => ({ ...c, id: fromB64u(c.id) })) },
    });
  } catch (e) { throw passkeyError(e); }
  if (!cred) throw authError('auth/passkey-cancelled', 'Passkey request was cancelled.');
  try { adopt(await http('POST', '/v1/auth/passkeys/signin', { response: credentialJSON(cred) })); }
  catch (e) {
    // Ask the password manager to forget a passkey whose account no longer has it.
    if (e.code === 'auth/passkey-not-found') window.PublicKeyCredential?.signalUnknownCredential?.({ rpId: o.rpId, credentialId: cred.id })?.catch?.(() => {});
    throw e;
  }
  return { user: auth.currentUser };
}

async function addPasskey() {
  if (!hasWebAuthn()) throw authError('auth/passkey-unsupported', 'This device or browser cannot use passkeys.');
  const o = await call('POST', '/v1/auth/passkeys/register/options', {});
  let cred;
  try {
    cred = await navigator.credentials.create({ publicKey: {
      ...o, challenge: fromB64u(o.challenge), user: { ...o.user, id: fromB64u(o.user.id) },
      excludeCredentials: (o.excludeCredentials || []).map(c => ({ ...c, id: fromB64u(c.id) })),
    } });
  } catch (e) { throw passkeyError(e); }
  if (!cred) throw authError('auth/passkey-cancelled', 'Passkey request was cancelled.');
  return (await call('POST', '/v1/auth/passkeys/register', { response: credentialJSON(cred) })).passkey;
}

const listPasskeys = () => call('GET', '/v1/auth/passkeys');
async function removePasskey(id) {
  const r = await call('POST', '/v1/auth/passkeys/' + encodeURIComponent(id) + '/remove', {});
  // Tell the device's password manager which passkeys still work, so the removed one disappears there too.
  if (r.rpId) window.PublicKeyCredential?.signalAllAcceptedCredentials?.({ rpId: r.rpId, userId: r.userHandle, allAcceptedCredentialIds: r.credentialIds })?.catch?.(() => {});
  return r;
}

// ---------------------------------------------------------------------------
// Firebase-Auth-shaped helpers used by the existing pages.
// ---------------------------------------------------------------------------
class GoogleAuthProvider {}
const A = {
  GoogleAuthProvider,
  onAuthStateChanged(_auth, cb) { listeners.add(cb); if (ready) queueMicrotask(() => listeners.has(cb) && cb(auth.currentUser)); return () => listeners.delete(cb); },
  async signInWithEmailAndPassword(_auth, email, password) { adopt(await http('POST', '/v1/auth/signin', { email, password })); return { user: auth.currentUser }; },
  async createUserWithEmailAndPassword(_auth, email, password) { adopt(await http('POST', '/v1/auth/signup', { email, password })); return { user: auth.currentUser }; },
  async sendEmailVerification() { await call('POST', '/v1/auth/verify/send', {}); },
  async sendPasswordResetEmail(_auth, email) { await http('POST', '/v1/auth/reset/send', { email }); },
  async confirmPasswordReset(_auth, code, password) { await http('POST', '/v1/auth/reset/confirm', { token: code, password }); },
  async applyActionCode(_auth, code) { await http('POST', '/v1/auth/verify/confirm', { token: code }); if (session) await refresh(true).catch(() => {}); },
  signInWithPopup,
  passkeysSupported, passkeyAutofill, signInWithPasskey, addPasskey, listPasskeys, removePasskey,
  // Whether the server offers Google sign-in (GOOGLE_SIGNIN on the API).
  async googleAvailable() { try { return !!(await config()).google; } catch (_) { return false; } },
  async signOut() { const s = readSession(); clearSession(); if (s) http('POST', '/v1/auth/signout', { refreshToken: s.refreshToken }).catch(() => {}); },
  async reload() { if (session) await refresh(true); },
  async getIdToken(_user, force) { return token(!!force); },
  async getIdTokenResult(_user, force) {
    const t = await token(!!force);
    if (!t) throw authError('unauthenticated', 'Sign in first.');
    return { token: t, claims: JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) };
  },
};

// ---------------------------------------------------------------------------
// Data API
// ---------------------------------------------------------------------------
const snapshot = d => ({ exists: () => !!d.exists, data: () => (d.exists ? d.data : undefined), metadata: { fromCache: false, hasPendingWrites: false } });

// One realtime stream per tab (fetch-based server-sent events, so the access
// token travels in a header). Change notices carry no data; watchers re-read.
// Public Arena topics ('arena', 'match:<id>') ride on the same stream: the
// stream reopens with ?topics= whenever the set of watched topics changes.
const events = (() => {
  const subs = new Set(), topics = new Map();
  let ctrl = null, running = false, backoff = 1000, openTopics = '', switching = false, wake = null, openPage = '';
  const pageContext = () => String(window.CUPresencePage || (location.pathname.split('/').pop() || 'index.html').replace(/\.html$/, '') || 'index').slice(0, 40);
  // Back online: reconnect at once instead of waiting out the backoff; gone offline: drop the dead stream now.
  window.addEventListener('online', () => { backoff = 1000; wake?.(); });
  window.addEventListener('offline', () => { if (running) ctrl?.abort(); });
  const topicList = () => [...topics.keys()].sort().slice(0, 4).join(',');
  function dispatch(ev) { for (const fn of [...subs]) { try { fn(ev); } catch (e) { console.error(e); } } }
  async function loop() {
    running = true;
    while (subs.size && auth.currentUser?.emailVerified) {
      ctrl = new AbortController();
      try {
        const t = await token();
        if (!t) break;
        openTopics = topicList();
        // 7.3: ?p= tells friends which page this tab shows (online status; see social-live.js).
        openPage = pageContext();
        const res = await fetch(BASE + '/v1/events?p=' + encodeURIComponent(openPage) + (openTopics ? '&topics=' + encodeURIComponent(openTopics) : ''), { headers: { authorization: 'Bearer ' + t }, signal: ctrl.signal, cache: 'no-store' });
        if (res.status === 401) { await token(true).catch(() => {}); continue; }
        if (!res.ok || !res.body) throw Error('stream ' + res.status);
        const reader = res.body.getReader(), dec = new TextDecoder();
        let buf = '';
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf('\n\n')) >= 0) {
            const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
            const name = /^event: (.+)$/m.exec(chunk)?.[1], data = /^data: (.*)$/m.exec(chunk)?.[1];
            if (!name) continue;
            if (name === 'ready' || name === 'resync') { backoff = 1000; dispatch({ t: 'resync' }); }
            else if (name === 'change') { try { dispatch(JSON.parse(data)); } catch (_) {} }
          }
        }
      } catch (e) { if (e.name === 'AbortError' && !subs.size) break; }
      if (switching) { switching = false; continue; }
      dispatch({ t: 'offline' });
      if (!subs.size) break;
      await new Promise(r => { wake = r; setTimeout(r, backoff); });
      wake = null;
      backoff = Math.min(backoff * 2, 30000);
    }
    running = false;
  }
  return {
    subscribe(fn) { subs.add(fn); if (!running) loop(); return () => { subs.delete(fn); if (!subs.size) ctrl?.abort(); }; },
    restart() { ctrl?.abort(); if (!running && subs.size) loop(); },
    // The page now shows something else (a party game was picked): reopen the stream with the new ?p=.
    context() { if (running && pageContext() !== openPage) { switching = true; ctrl?.abort(); } },
    // Count a watcher of a public topic; returns its release function.
    topic(name) {
      topics.set(name, (topics.get(name) || 0) + 1);
      const changed = () => { if (running && topicList() !== openTopics) { switching = true; ctrl?.abort(); } };
      changed();
      return () => { const n = (topics.get(name) || 1) - 1; if (n > 0) topics.set(name, n); else topics.delete(name); setTimeout(changed, 0); };
    },
  };
})();

// Firestore-onSnapshot replacement: read now, then again whenever the server
// says this document changed (plus a slow safety poll and on reconnect).
function watch(path, match, onNext, onError, topic) {
  let alive = true, inflight = false, again = false;
  const release = topic ? events.topic(topic) : null;
  async function load() {
    if (!alive) return;
    if (inflight) { again = true; return; }
    inflight = true;
    try { const d = await call('GET', path); if (alive) onNext(snapshot(d)); }
    catch (e) { if (alive && onError) onError(e); }
    finally { inflight = false; if (again && alive) { again = false; load(); } }
  }
  const off = events.subscribe(ev => { if (ev.t === 'resync' || match(ev)) load(); });
  const poll = setInterval(() => { if (document.visibilityState !== 'hidden') load(); }, 30000);
  const online = () => load();
  window.addEventListener('online', online);
  load();
  return () => { alive = false; off(); release?.(); clearInterval(poll); window.removeEventListener('online', online); };
}

const api = {
  base: BASE,
  now: serverNow,
  call, send, events, watch,
  getSave: () => call('GET', '/v1/save'),
  putSave: (items, expectedRevision, opts) => call('PUT', '/v1/save', { items, expectedRevision }, opts),
  patchSave: (set, remove, expectedRevision, opts) => call('POST', '/v1/save/patch', { set, remove, expectedRevision }, opts),
  getConfig: () => http('GET', '/v1/config'),
  putConfig: v => call('PUT', '/v1/config', v),
  createGiftLink: (room, seat, name) => call('POST', '/v1/gift-links', { room, seat, name }),
  getGiftLink: id => call('GET', '/v1/gift-links/' + encodeURIComponent(id)),
  sendGift: op => call('POST', '/v1/gifts', op),
  claimGift: (id, expectedRevision) => call('POST', '/v1/gifts/' + encodeURIComponent(id) + '/claim', { expectedRevision }),
  pendingGifts: () => call('GET', '/v1/gifts/pending'),
  giftStatus: id => call('GET', '/v1/gifts/' + encodeURIComponent(id)),
  openBox: (box, id, expectedRevision) => call('POST', '/v1/boxes/open', { box, id, expectedRevision }),
  // 7.5.1 offline openings: sealed draws to keep on the device, and confirming an opening made offline.
  boxDraws: () => call('POST', '/v1/boxes/draws', {}),
  confirmBox: (o) => call('POST', '/v1/boxes/offline', o),
  arena: (op, data) => call('POST', '/v1/arena', { op, data }),
  arenaHistory: () => call('GET', '/v1/arena/history'),
  arenaChat: (room, text) => call('POST', '/v1/arena/chat/' + encodeURIComponent(room), { text }),
  arenaEmote: (id, emote) => call('POST', '/v1/arena/emote/' + encodeURIComponent(id), { emote }),
  arenaProfile: tag => call('GET', '/v1/arena/profile/' + encodeURIComponent(tag)),
  // 7.6 moderation (administrators only): remove one Arena chat message.
  arenaChatRemove: id => call('POST', '/v1/arena/chat-remove/' + encodeURIComponent(id), {}),
  findPlayers: q => call('GET', '/v1/arena/players?q=' + encodeURIComponent(q)),
  sendMessage: (tag, text) => call('POST', '/v1/dm/' + encodeURIComponent(tag), { text }),
};

// ---------------------------------------------------------------------------
// Start-up: restore the saved session before anyone sees a signed-out state.
// ---------------------------------------------------------------------------
const readyPromise = (async () => {
  await completeRedirect();
  if (session) {
    setUser(session.user, false);
    try { await refresh(false); } catch (_) { /* offline: keep the saved session */ }
  }
  ready = true;
  emit();
})();

export { A, auth, api, authError };
