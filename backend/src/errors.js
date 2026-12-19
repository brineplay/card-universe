'use strict';

class HttpError extends Error {
  constructor(status, code, message, extra) {
    super(message);
    this.status = status;
    this.code = code;
    if (extra) this.extra = extra;
  }
}

// SQL functions raise 'cu/<code>: <message>'. Map those to HTTP responses.
const SQL_CODES = {
  'cu/unauthenticated': 401, 'cu/forbidden': 403, 'cu/conflict': 409, 'cu/used': 409,
  'cu/expired': 410, 'cu/mismatch': 400, 'cu/invalid': 400, 'cu/insufficient': 400,
  'cu/invalid-balance': 400, 'cu/too-large': 413, 'cu/invalid-save': 400, 'cu/would-reset': 409,
};

function fromDatabase(e) {
  const m = /^(cu\/[a-z-]+): (.*)$/s.exec(e && e.message || '');
  if (m && SQL_CODES[m[1]]) return new HttpError(SQL_CODES[m[1]], m[1], m[2]);
  if (e && e.code === '42501') return new HttpError(403, 'permission-denied', 'Access denied.');
  if (e && e.code === '23505') return new HttpError(409, 'cu/conflict', 'This record already exists.');
  return null;
}

module.exports = { HttpError, fromDatabase };
