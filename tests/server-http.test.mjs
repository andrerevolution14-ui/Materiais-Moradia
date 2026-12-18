import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { modelView } from '../lib/modelView.js';

// These handlers use only synthetic requests in this test process.
Object.assign(process.env, {
  DATABASE_URL: '',
  POSTGRES_URL: '',
  VERCEL: '',
  NODE_ENV: 'production',
  ADMIN_PASSWORD: randomUUID(),
  SESSION_SECRET: randomUUID(),
});
const { checkPassword, makeCookie, isAdmin, clearCookie } = await import('../lib/server/auth.js');
const { body, handle, json } = await import('../lib/server/http.js');
const { enforceBudget } = await import('../lib/server/rateLimit.js');
const origin = 'https://example.test';
const submit = (data, headers = {}) =>
  new Request(origin + '/check', {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json', ...headers },
    body: data,
  });
const parse = handle(async (request) => json(await body(request, 24)));

test('O limite de entrada conta bytes, mesmo sem Content-Length', async () => {
  assert.equal((await parse(submit('{"text":"ok"}'))).status, 200);
  assert.equal((await parse(submit('{"text":"áááááááá"}'))).status, 413);
  assert.equal((await parse(submit('{}', { 'content-length': '25' }))).status, 413);
  for (const payload of ['[]', 'null', '"abc"', '3', '{']) {
    const response = await parse(submit(payload));
    assert.equal(response.status, 400);
    assert.ok(response.headers.get('x-request-id'));
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
  }
  assert.equal((await parse(submit('{}', { 'content-type': 'text/plain' }))).status, 415);
});

test('As escritas do navegador exigem a origem da visita', async () => {
  for (const headers of [
    { origin: 'null' },
    { origin: 'https://other.test' },
    { origin: 'http://example.test' },
    { 'sec-fetch-site': 'cross-site' },
  ]) {
    assert.equal((await parse(submit('{}', headers))).status, 403);
  }
  assert.equal((await parse(submit('{}', { 'sec-fetch-site': 'same-origin' }))).status, 200);
});

test('As falhas de infraestrutura recebem uma referência sem expor o pedido ou a exceção', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  const data = randomUUID();
  const endpoint = handle(() => {
    throw Object.assign(new Error(data), { status: 503 });
  });
  const res = await endpoint(submit(JSON.stringify({ data })));
  const response = await res.text();
  const id = res.headers.get('x-request-id');
  assert.equal(res.status, 503);
  assert.ok(response.includes(id.slice(0, 8)));
  assert.equal(log.mock.calls.length, 1);
  const event = JSON.parse(log.mock.calls[0].arguments[0]);
  assert.equal(event.id, id);
  assert.ok(!response.includes(data) && !JSON.stringify(event).includes(data));
});

test('Sessão do consultor expira e uma rotação de credenciais invalida a assinatura', (t) => {
  const now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const previous = process.env.ADMIN_PASSWORD;
  assert.ok(checkPassword(previous));
  assert.ok(!checkPassword(''));
  const cookie = makeCookie();
  assert.notEqual(makeCookie(), cookie);
  for (const flag of ['Secure', 'SameSite=Strict', 'HttpOnly', 'Max-Age=43200'])
    assert.ok(cookie.includes(flag));
  assert.match(clearCookie(), /Max-Age=0/);
  const req = new Request(origin, { headers: { cookie: cookie.split(';')[0] } });
  assert.equal(isAdmin(req), true);
  process.env.ADMIN_PASSWORD = randomUUID();
  assert.equal(isAdmin(req), false);
  process.env.ADMIN_PASSWORD = previous;
  Date.now.mock.mockImplementation(() => now + 43200000);
  assert.equal(isAdmin(req), false);
});

test('Os limites de utilização são independentes para consulta e escrita e renovam-se', async () => {
  const request = new Request(origin + '/api/s/teste');
  for (let i = 0; i < 90; i++) assert.equal(await enforceBudget(request, 'visit', 120), 0);
  assert.equal(await enforceBudget(request, 'visit', 145), 35);
  assert.equal(await enforceBudget(request, 'edit', 145), 0);
  assert.equal(await enforceBudget(request, 'visit', 180), 0);
});

test('A vista 3D só aceita coordenadas finitas no domínio do modelo', () => {
  const opts = (value) => modelView(new URLSearchParams(value));
  assert.deepEqual(opts('cut=262&cam=1,2,3&look=0,0,0'), {
    cutY: 262,
    focus: { position: [1, 2, 3], target: [0, 0, 0] },
  });
  for (const query of [
    'm=outro.glb',
    'cam=1,2,3&look=1,2,3',
    'cut=NaN&cam=3,4',
    'cut=-1&cam=Infinity,1,1',
    'cam=0,,1',
  ]) {
    assert.deepEqual(opts(query), { cutY: null, focus: null });
  }
});

test('Um pedido pendente de uma versão anterior não regressa após uma reposição', async () => {
  const { requestDecision } = await import('../lib/changeRequests.js');
  const session = { slug: 'teste', generation: randomUUID() };
  const original = {
    slug: 'teste',
    text: 'Pedido de ensaio',
    room: 'cozinha',
    scene: 'cozinha',
    id: randomUUID(),
  };
  assert.deepEqual(requestDecision(session, { ...original, generation: randomUUID() }, original, 1), {
    error: 'stale',
  });
});

test('O limite de tentativas de acesso permite sempre terminar a sessão', async (t) => {
  const { POST } = await import('../app/api/admin/login/route.js');
  t.mock.method(Date, 'now', () => 147000);
  const post = (input) => POST(submit(JSON.stringify(input)));
  for (let i = 0; i < 10; i++) assert.equal((await post({ password: '' })).status, 401);
  const blocked = await post({ password: '' });
  assert.equal(blocked.status, 429);
  assert.equal((await blocked.json()).code, 'rate_limited');
  assert.equal(blocked.headers.get('retry-after'), '153');
  const end = await post({ logout: true });
  assert.equal(end.status, 200);
  assert.match(end.headers.get('set-cookie'), /Max-Age=0/);
});
