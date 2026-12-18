import { store } from '../../../../../lib/server/store.js';
import {
  viewFor,
  changeAvailability,
  roomById,
  historicChoice,
  partLabels,
} from '../../../../../lib/catalog.server.js';
import { isAdmin } from '../../../../../lib/server/auth.js';
import { handle, json, fail, body } from '../../../../../lib/server/http.js';
import { SLUG, RESERVED } from '../../../../../lib/sessionAddress.js';

export const dynamic = 'force-dynamic';

const missing = () => fail(404, 'Sessão não encontrada.');
const forSession = (action) =>
  handle(async (request, { params }) => {
    if (!isAdmin(request)) return fail(401, 'Inicie sessão na área do consultor.');
    const { slug } = await params;
    if (!SLUG.test(slug) || RESERVED.has(slug)) return missing();
    const session = await store.getSession(slug);
    return session ? action(request, session) : missing();
  });

export const GET = forSession(async (_request, session) => {
  const [requests, rows] = await Promise.all([
    store.listRequests(session.slug),
    store.listSelectionHistory(session.slug),
  ]);
  const history = rows.map(({ room, part, before, after, at }) => ({
    room: roomById.get(room)?.label || room,
    part: partLabels[part] || part,
    at,
    before: historicChoice(room, part, before),
    after: historicChoice(room, part, after),
  }));
  return json({ ...viewFor(session, { admin: true }), requests, history });
});

export const PATCH = forSession(async (request, session) => {
  const { slug } = session;
  const input = await body(request, 16384);
  const fields = Object.keys(input);
  if (input.action === 'reset-selections') {
    if (
      fields.some((field) => !['action', 'confirm', 'generation'].includes(field)) ||
      typeof input.generation !== 'string' ||
      input.confirm !== slug
    ) {
      return fail(400, 'Confirme a sessão a repor.');
    }
    const saved = await store.resetSelections(slug, input.generation);
    if (!saved) return fail(409, 'Esta sessão já mudou. Volte a abri-la antes de continuar.');
    return json({ slug: saved.slug, ok: true });
  }
  if (!fields.length || fields.some((field) => !['name', 'notes', 'allow'].includes(field))) {
    return fail(400, 'Indique os dados da sessão a alterar.');
  }
  const patch = {};
  if (Object.hasOwn(input, 'name')) {
    if (
      typeof input.name !== 'string' ||
      !input.name.trim() ||
      input.name.trim().length > 80 ||
      input.name.includes('\0')
    ) {
      return fail(400, 'Indique um nome até 80 caracteres.');
    }
    patch.name = input.name.trim();
  }
  if (Object.hasOwn(input, 'notes')) {
    if (typeof input.notes !== 'string' || input.notes.length > 2000 || input.notes.includes('\0')) {
      return fail(400, 'As notas podem ter até 2000 caracteres.');
    }
    patch.notes = input.notes;
  }
  if (Object.hasOwn(input, 'allow')) {
    patch.allowed = changeAvailability(session, input.allow);
    if (!patch.allowed) return fail(400, 'Material inválido para esta divisão.');
  }
  const saved = await store.updateSession(slug, patch, patch.allowed ? session.allowed : undefined);
  if (!saved && patch.allowed && (await store.getSession(slug))) {
    return fail(409, 'O catálogo foi alterado noutra janela. Atualize a página antes de continuar.');
  }
  return saved ? json({ ok: true }) : missing();
});

export const DELETE = forSession(async (_request, session) => {
  await store.deleteSession(session.slug);
  return json({ ok: true });
});
