// Fake Firebase SDK served in place of gstatic modules. Store lives in Node via window.__fs.
const path = require('path');
const APP = `export const getApps=()=>window.__fbApps||(window.__fbApps=[]);export const getApp=()=>getApps()[0];export function initializeApp(c){const a={c};getApps().push(a);return a}`;
const AUTH = `
const listeners=[];
function cur(){try{const u=JSON.parse(localStorage.getItem('mock-user')||'null');return u?{uid:u.uid,email:u.email||u.uid+'@x.test',emailVerified:true,displayName:null}:null}catch(e){return null}}
const auth={currentUser:cur(),authStateReady:async()=>{}};
window.__mockAuth=auth;
window.__mockSignIn=(uid)=>{localStorage.setItem('mock-user',JSON.stringify({uid}));auth.currentUser=cur();listeners.forEach(f=>f(auth.currentUser))};
window.__mockSignOut=()=>{localStorage.removeItem('mock-user');auth.currentUser=null;listeners.forEach(f=>f(null))};
export const browserLocalPersistence={},indexedDBLocalPersistence={},browserPopupRedirectResolver={};
export function initializeAuth(){return auth}export function getAuth(){return auth}
export function onAuthStateChanged(a,cb){listeners.push(cb);setTimeout(()=>cb(auth.currentUser),0);return()=>{}}
export async function signOut(){window.__mockSignOut()}
export async function reload(){}export async function getIdToken(){return 't'}
export async function getIdTokenResult(u){return {claims:{email:u.email,email_verified:true}}}
export class GoogleAuthProvider{}
export async function signInWithEmailAndPassword(){}export async function createUserWithEmailAndPassword(){}export async function sendEmailVerification(){}export async function sendPasswordResetEmail(){}export async function signInWithPopup(){}
`;
const FS = `
const off=()=>{if(window.__offline){const e=Error('offline');e.code='unavailable';throw e}};
const clone=x=>x==null?x:JSON.parse(JSON.stringify(x));
function snap(path,r){return {id:path.split('/').pop(),exists:()=>!!r.exists,data:()=>r.exists?clone(r.data):undefined,metadata:{fromCache:false,hasPendingWrites:false},_v:r.v}}
export function getFirestore(){return {}}
export function doc(db,col,id){return {path:col+'/'+id}}
export function serverTimestamp(){return '__TS__'}
export async function getDocFromServer(ref){off();const r=await window.__fs('get',ref.path);off();return snap(ref.path,r)}
export async function setDoc(ref,data){off();await window.__fs('commit',{reads:{},writes:[{path:ref.path,data,kind:'set'}]})}
export async function runTransaction(db,fn){
 for(let i=0;i<5;i++){off();const reads={},writes=[];
  const tx={get:async ref=>{off();const r=await window.__fs('get',ref.path);reads[ref.path]=r.v;return snap(ref.path,r)},set:(ref,data)=>{writes.push({path:ref.path,data:clone(data),kind:'set'});return tx},update:(ref,data)=>{writes.push({path:ref.path,data:clone(data),kind:'update'});return tx}};
  const res=await fn(tx);off();
  const ok=await window.__fs('commit',{reads,writes});
  if(ok)return res;
 }
 const e=Error('contention');e.code='aborted';throw e;
}
export function onSnapshot(ref,opts,next,err){let last=-1,stop=false;
 (async function loop(){while(!stop){try{if(!window.__offline){const r=await window.__fs('get',ref.path);if(r.v!==last){last=r.v;next(snap(ref.path,r))}}}catch(e){}await new Promise(r=>setTimeout(r,300))}})();
 return()=>{stop=true}}
export function collection(db,c){return {c}}export function where(...a){return a}export function limit(n){return n}export function query(...a){return a}
export async function getDocsFromServer(){off();return {docs:[]}}
`;
function makeStore() {
  const docs = new Map(); // path -> {v, data}
  let clock = 1;
  return {
    docs,
    handler: async (op, p) => {
      if (op === 'get') { const d = docs.get(p); return d ? { exists: true, data: d.data, v: d.v } : { exists: false, v: 0 }; }
      if (op === 'commit') {
        for (const [path, v] of Object.entries(p.reads)) { const d = docs.get(path); if ((d ? d.v : 0) !== v) return false; }
        for (const w of p.writes) {
          const data = JSON.parse(JSON.stringify(w.data, (k, v) => v === '__TS__' ? 'ts' + Date.now() : v));
          const old = docs.get(w.path);
          docs.set(w.path, { v: ++clock, data: w.kind === 'update' ? Object.assign({}, old && old.data, data) : data });
        }
        return true;
      }
    }
  };
}
async function device(browser, store, BASE, label) {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 }, serviceWorkers: 'block' });
  await ctx.exposeFunction('__fs', store.handler);
  await ctx.route('**/*', route => {
    const u = route.request().url();
    if (u.includes('firebase-app.js')) return route.fulfill({ status: 200, contentType: 'application/javascript', body: APP });
    if (u.includes('firebase-auth.js')) return route.fulfill({ status: 200, contentType: 'application/javascript', body: AUTH });
    if (u.includes('firebase-firestore.js')) return route.fulfill({ status: 200, contentType: 'application/javascript', body: FS });
    if (u.startsWith(BASE) || u.startsWith('data:') || u.startsWith('blob:')) return route.continue();
    return route.abort();
  });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(label + ': ' + e.message));
  return { ctx, page };
}
module.exports = { makeStore, device };
