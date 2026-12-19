'use strict';
// A software passkey for tests: makes the same registration and sign-in
// responses a phone or laptop sends (attestation "none", ES256 keys).
const crypto = require('node:crypto');

// Just enough CBOR for attestation objects and COSE keys.
function cbor(v) {
  const head = (major, n) => {
    if (n < 24) return Buffer.from([(major << 5) | n]);
    if (n < 256) return Buffer.from([(major << 5) | 24, n]);
    if (n < 65536) { const b = Buffer.alloc(3); b[0] = (major << 5) | 25; b.writeUInt16BE(n, 1); return b; }
    const b = Buffer.alloc(5); b[0] = (major << 5) | 26; b.writeUInt32BE(n, 1); return b;
  };
  if (Number.isInteger(v)) return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
  if (typeof v === 'string') { const b = Buffer.from(v); return Buffer.concat([head(3, b.length), b]); }
  if (v instanceof Map) return Buffer.concat([head(5, v.size), ...[...v].flatMap(([k, x]) => [cbor(k), cbor(x)])]);
  throw new Error('cbor: unsupported value');
}

const b64u = b => Buffer.from(b).toString('base64url');
const sha256 = b => crypto.createHash('sha256').update(b).digest();
const FLAGS = { UP: 0x01, UV: 0x04, BE: 0x08, BS: 0x10, AT: 0x40 };

function createAuthenticator({ aaguid = 'fbfc3007-154e-4ecc-8c0b-6e020557d7bd', synced = true, counter = 0 } = {}) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = publicKey.export({ format: 'jwk' });
  const credentialId = crypto.randomBytes(32);
  let signCount = counter;
  let userHandle = null;
  const cose = cbor(new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, 'base64url')], [-3, Buffer.from(jwk.y, 'base64url')]]));
  const flagsOf = ({ uv = true, extra = 0 }) => FLAGS.UP | (uv ? FLAGS.UV : 0) | (synced ? FLAGS.BE | FLAGS.BS : 0) | extra;
  const clientData = (type, challenge, origin) => Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));

  return {
    id: b64u(credentialId),
    get signCount() { return signCount; },
    set signCount(n) { signCount = n; },
    // navigator.credentials.create(), serialised the way browsers' toJSON() does.
    create(options, { origin, rpId = options.rp.id, uv = true } = {}) {
      userHandle = options.user.id;
      const count = Buffer.alloc(4); count.writeUInt32BE(signCount);
      const idLen = Buffer.alloc(2); idLen.writeUInt16BE(credentialId.length);
      const authData = Buffer.concat([sha256(rpId), Buffer.from([flagsOf({ uv, extra: FLAGS.AT })]), count,
        Buffer.from(aaguid.replace(/-/g, ''), 'hex'), idLen, credentialId, cose]);
      const attestationObject = cbor(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', authData]]));
      return {
        id: b64u(credentialId), rawId: b64u(credentialId), type: 'public-key', clientExtensionResults: {}, authenticatorAttachment: 'platform',
        response: { clientDataJSON: b64u(clientData('webauthn.create', options.challenge, origin)), attestationObject: b64u(attestationObject), transports: ['internal', 'hybrid'] },
      };
    },
    // navigator.credentials.get() for a discoverable passkey.
    get(options, { origin, rpId = options.rpId, uv = true, bump = true } = {}) {
      if (bump && counter > 0) signCount += 1;
      const count = Buffer.alloc(4); count.writeUInt32BE(signCount);
      const authData = Buffer.concat([sha256(rpId), Buffer.from([flagsOf({ uv })]), count]);
      const cd = clientData('webauthn.get', options.challenge, origin);
      const signature = crypto.sign('sha256', Buffer.concat([authData, sha256(cd)]), privateKey);
      return {
        id: b64u(credentialId), rawId: b64u(credentialId), type: 'public-key', clientExtensionResults: {}, authenticatorAttachment: 'platform',
        response: { clientDataJSON: b64u(cd), authenticatorData: b64u(authData), signature: b64u(signature), userHandle },
      };
    },
  };
}

module.exports = { createAuthenticator };
