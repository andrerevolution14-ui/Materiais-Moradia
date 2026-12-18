import { store } from '../../../../../lib/server/store.js';
import { SHOWN } from '../../../../../lib/scenes.js';
import { requestInput, publicRequest } from '../../../../../lib/changeRequests.js';
import { sessionSlug } from '../../../../../lib/sessionAddress.js';
import { handle, json, fail, body } from '../../../../../lib/server/http.js';
export const dynamic = 'force-dynamic';
export const POST = handle(
  async (request, { params }) => {
    const slug = sessionSlug((await params).slug);
    if (!slug) return fail(404, 'Sessão não encontrada.');
    const input = requestInput(await body(request, 16384), SHOWN);
    if (input.error) return fail(400, input.error);
    const saved = await store.addRequest(slug, input);
    switch (saved.error) {
      case 'missing':
        return fail(404, 'Sessão não encontrada.');
      case 'stale':
        return fail(
          409,
          'Esta visita foi renovada. Atualize a página antes de enviar o pedido.',
          'session_renewed',
        );
      case 'limit':
        return fail(429, 'Limite de pedidos atingido. Fale com o seu consultor.', 'request_limit');
      case 'conflict':
        return fail(
          409,
          'Pedido diferente do original. Reveja o texto e tente novamente.',
          'request_conflict',
        );
    }
    return json(publicRequest(saved), saved.created ? 201 : 200);
  },
  { budget: 'request' },
);
