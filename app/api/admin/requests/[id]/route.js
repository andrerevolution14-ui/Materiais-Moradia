import { store } from '../../../../../lib/server/store.js';
import { isAdmin } from '../../../../../lib/server/auth.js';
import { body, fail, handle, json } from '../../../../../lib/server/http.js';

const states = new Set(['novo', 'em análise', 'aprovado', 'recusado']);
const requestId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export const PATCH = handle(async (request, { params }) => {
  if (!isAdmin(request)) return fail(401, 'Inicie sessão na área do consultor.');
  const { id } = await params;
  if (!requestId.test(id)) return fail(400, 'Identificador de pedido inválido.');
  const { status, adminNote } = await body(request, 16384);
  if (status === undefined && adminNote === undefined)
    return fail(400, 'Indique a alteração pretendida.');
  if (status !== undefined && !states.has(status)) return fail(400, 'Estado de pedido inválido.');
  if (
    adminNote !== undefined &&
    (typeof adminNote !== 'string' || adminNote.length > 2000 || adminNote.includes('\0'))
  ) {
    return fail(400, 'A nota deve ter até 2000 caracteres válidos.');
  }
  const updated = await store.updateRequest(id, { status, adminNote });
  return updated ? json(updated) : fail(404, 'Pedido não encontrado.');
});
