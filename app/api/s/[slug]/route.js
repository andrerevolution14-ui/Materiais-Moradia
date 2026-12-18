import {store} from '../../../../lib/server/store';
import {viewFor} from '../../../../lib/catalog.server';
import {publicRequest} from '../../../../lib/changeRequests';
import {sessionSlug, handle, json, fail} from '../../../../lib/server/http';
export const dynamic = 'force-dynamic';
export const GET = handle(async (_r, {params}) => {
  const slug=sessionSlug((await params).slug);
  const session=slug && await store.getSession(slug);
  if (!session) return fail(404, 'Sessão não encontrada.');
  const requests = (await store.listRequests(session.slug)).map(publicRequest);
  return json({...viewFor(session), requests});
});
