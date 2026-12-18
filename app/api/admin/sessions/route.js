import { store } from '../../../../lib/server/store.js';
import { defaultAllowed, selectionCount } from '../../../../lib/catalog.server.js';
import { isAdmin } from '../../../../lib/server/auth.js';
import { handle, json, fail, body } from '../../../../lib/server/http.js';
import { SLUG, RESERVED, slugify } from '../../../../lib/sessionAddress.js';

export const dynamic = 'force-dynamic';
const unauthorized = () => fail(401, 'Inicie sessão na área do consultor.');

export const GET = handle(async (request) => {
  if (!isAdmin(request)) return unauthorized();
  const [sessions, counts] = await Promise.all([store.listSessions(), store.openRequestCounts()]);
  return json({
    sessions: sessions.map((session) => ({
      slug: session.slug,
      name: session.name,
      updatedAt: session.updatedAt,
      chosen: selectionCount(session),
      openRequests: counts.get(session.slug) || 0,
    })),
  });
});

export const POST = handle(async (request) => {
  if (!isAdmin(request)) return unauthorized();
  const { name, slug } = await body(request, 2048);
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    name.trim().length > 80 ||
    /[\u0000-\u001f]/.test(name)
  ) {
    return fail(400, 'Indique um nome até 80 caracteres.');
  }
  if (slug !== undefined && (typeof slug !== 'string' || !slug.trim()))
    return fail(400, 'Endereço inválido.');
  const address = slugify(slug ?? name);
  if (!SLUG.test(address) || RESERVED.has(address)) return fail(400, 'Endereço inválido ou reservado.');
  const created = await store.createSession({
    slug: address,
    name: name.trim(),
    allowed: defaultAllowed(),
    selections: {},
  });
  return created ? json({ slug: address }, 201) : fail(409, 'Já existe uma sessão com esse endereço.');
});
