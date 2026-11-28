import { Client, PASSWORD, localDay as d } from '../api/lib';
(async () => {
  const A = new Client('a'); A.email = 'sofia.martinez@qa.shecare.test'; await A.post('/auth/login', { email: A.email, password: PASSWORD });
  const show = (n: string, r: { status: number; body: any }) => console.log(n.padEnd(48), r.status, JSON.stringify(r.body?.error ?? r.body?.data ?? '').slice(0, 140));
  show('param pollution limit=1&limit=500', await A.get('/timeline?limit=1&limit=500'));
  show('param pollution types[]=', await A.get('/timeline?types[]=mood'));
  show('mass assign ownerUserId on create', await A.post('/mood-logs', { localDate: d(0), mood: 3, ownerUserId: '00000000-0000-4000-8000-000000000000' }));
  show('mass assign version/id on create', await A.post('/mood-logs', { localDate: d(0), mood: 3, id: '00000000-0000-4000-8000-000000000000' }));
  show('mass assign emailVerifiedAt via PATCH /me', await A.patch('/me', { emailVerifiedAt: null, roles: ['super_admin'] }));
  show('prototype pollution __proto__', await A.post('/mood-logs', JSON.parse('{"localDate":"' + d(0) + '","mood":3,"__proto__":{"isAdmin":true}}')));
  show('constructor.prototype pollution', await A.post('/mood-logs', { localDate: d(0), mood: 3, constructor: { prototype: { x: 1 } } }));
  show('huge limit', await A.get('/mood-logs?limit=100000'));
  show('negative limit', await A.get('/mood-logs?limit=-1'));
  show('NoSQL-ish operator in id', await A.get('/mood-logs/%7B%22%24ne%22%3A1%7D'));
  show('unicode/RTL in notes stored inertly', await A.post('/mood-logs', { localDate: d(0), mood: 3, notes: '‮gnp.exe <svg onload=alert(1)>' }));
  show('path traversal in file token', await A.req('GET', '/api/v1/files/..%2F..%2F..%2Fetc%2Fpasswd'));
})();
