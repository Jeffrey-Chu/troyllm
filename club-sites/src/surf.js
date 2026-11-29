import { db, makeAuth, friendlyError } from './common.js';
import { doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';

const A = makeAuth('surf');
const ref = (...p) => doc(db, 'sites', 'surf', ...p);
const cut = (s, n) => String(s ?? '').trim().slice(0, n);

// Writes {kind}Meta/{uid} and {kind}s/{uid}_{n} in one batch. Rules: 1 per 2 min, 20 per account per kind.
async function send(kind, fields) {
  let u = A.user;
  if (!u) u = (await A.signIn()).user;
  const meta = await getDoc(ref(`${kind}Meta`, u.uid));
  const count = (meta.exists() ? meta.data().count : 0) + 1;
  if (count > 20) throw Object.assign(new Error('limit'), { code: 'limit' });
  if (meta.exists() && Date.now() - meta.data().last.toMillis() < 120e3) throw Object.assign(new Error('wait'), { code: 'wait' });
  const batch = writeBatch(db);
  batch.set(ref(`${kind}Meta`, u.uid), { count, last: serverTimestamp() });
  batch.set(ref(`${kind}s`, `${u.uid}_${count}`), { uid: u.uid, email: u.email, ...fields, status: 'new', at: serverTimestamp() });
  await batch.commit();
  return { id: `${kind === 'rental' ? 'R' : 'M'}-${count}-${u.uid.slice(0, 4).toUpperCase()}`, email: u.email };
}

window.SURF = {
  ...A,
  signIn: A.signIn,
  signOut: A.signOut,
  onUser: A.onUser,
  friendlyError,
  sendMessage: ({ name, topic, spot, body }) => send('message', {
    name: cut(name, 80), topic: cut(topic, 20), spot: cut(spot, 40), body: cut(body, 1500),
  }),
  sendRental: ({ name, phone, board, date, days, height, level, note }) => send('rental', {
    name: cut(name, 80), phone: cut(phone, 20), board: cut(board, 40), date: cut(date, 10),
    days: Math.max(1, Math.min(7, Math.round(Number(days) || 1))), height: cut(height, 12), level: cut(level, 20), note: cut(note, 600),
  }),
};
