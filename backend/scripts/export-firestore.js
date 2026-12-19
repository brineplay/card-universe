'use strict';
// READ-ONLY export of every Firestore document to NDJSON, one {"path","data"} per line.
// Timestamps become {"__ts": ISO-8601}. Nothing in Firestore is changed.
//
// Run by the project owner on their own machine, with credentials that can read
// the production project (never commit them):
//   npm install --no-save firebase-admin
//   GOOGLE_APPLICATION_CREDENTIALS=/path/to/key.json \
//     node scripts/export-firestore.js --project card-universe-0 --out exports/firestore.ndjson
//
// Accounts are exported separately with the official Firebase CLI:
//   firebase auth:export exports/auth-users.json --format=json --project card-universe-0
const fs = require('node:fs');
const path = require('node:path');

function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  return i > 0 ? process.argv[i + 1] : fallback;
}

function plain(v, Timestamp) {
  if (v === null || typeof v !== 'object') return v;
  if (v instanceof Timestamp) return { __ts: v.toDate().toISOString() };
  if (Array.isArray(v)) return v.map(x => plain(x, Timestamp));
  if (typeof v.toDate === 'function' && typeof v.seconds === 'number') return { __ts: v.toDate().toISOString() };
  if (v.constructor && v.constructor.name === 'DocumentReference') return { __ref: v.path };
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x, Timestamp)]));
}

async function main() {
  const project = arg('project');
  const out = arg('out', 'exports/firestore.ndjson');
  if (!project) throw new Error('Pass --project <firebase project id>.');
  const { initializeApp, applicationDefault } = require('firebase-admin/app');
  const { getFirestore, Timestamp } = require('firebase-admin/firestore');
  initializeApp({ credential: applicationDefault(), projectId: project });
  const db = getFirestore();
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const file = fs.createWriteStream(out, { flags: 'wx', mode: 0o600 });
  const counts = {};

  async function walk(collection) {
    let last = null;
    for (;;) {
      let q = collection.orderBy('__name__').limit(500);
      if (last) q = q.startAfter(last);
      const snap = await q.get();
      if (snap.empty) break;
      for (const doc of snap.docs) {
        file.write(JSON.stringify({ path: doc.ref.path, data: plain(doc.data(), Timestamp) }) + '\n');
        const top = doc.ref.path.split('/').filter((_, i) => i % 2 === 0).join('/*/');
        counts[top] = (counts[top] || 0) + 1;
        for (const sub of await doc.ref.listCollections()) await walk(sub);
      }
      last = snap.docs[snap.docs.length - 1];
    }
  }

  // Also visit documents that exist only as parents of subcollections.
  for (const root of await db.listCollections()) {
    await walk(root);
    for (const ref of await root.listDocuments()) {
      const snap = await ref.get();
      if (!snap.exists) for (const sub of await ref.listCollections()) await walk(sub);
    }
  }
  await new Promise(r => file.end(r));
  console.log(JSON.stringify({ exportedAt: new Date().toISOString(), project, out, counts }, null, 2));
}

main().catch(e => { console.error(e.message); process.exit(1); });
