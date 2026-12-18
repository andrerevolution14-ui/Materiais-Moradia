import { store } from '../../../../lib/server/store.js';
import { viewFor } from '../../../../lib/catalog.server.js';
import { publicRequest } from '../../../../lib/changeRequests.js';
import { sessionSlug } from '../../../../lib/sessionAddress.js';
import { handle, json, fail } from '../../../../lib/server/http.js';

export const dynamic = 'force-dynamic';
export const GET = handle(
  async (_request, { params }) => {
    const slug = sessionSlug((await params).slug);
    const session = slug && (await store.getSession(slug));
    if (!session) return fail(404, 'Sessão não encontrada.');
    const { generation, rooms, archived } = viewFor(session);
    const requests = (await store.listRequests(slug)).map(publicRequest);
    return json({ slug, generation, rooms, archived, requests });
  },
  { budget: 'visit' },
);
