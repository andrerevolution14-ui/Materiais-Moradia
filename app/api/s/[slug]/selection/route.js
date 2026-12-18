import {store} from '../../../../../lib/server/store';
import {activeSelections, validateSelection} from '../../../../../lib/catalog.server';
import {sessionSlug, handle, json, fail, body} from '../../../../../lib/server/http';
export const dynamic = 'force-dynamic';
export const PUT = handle(async (request, {params}) => {
  const slug=sessionSlug((await params).slug);
  if(!slug)return fail(404,'Sessão não encontrada.');
  const {room, part, product, generation} = await body(request);
  if(product===undefined)return fail(400,'Indique a opção ou confirme a remoção.');
  const session = await store.getSession(slug);
  if (!session) return fail(404, 'Sessão não encontrada.');
  if (typeof room !== 'string' || typeof part !== 'string' || (product !== null && typeof product !== 'string') || !validateSelection(session, room, part, product)) return fail(400, 'Escolha indisponível. Atualize a página para ver os materiais atuais.');
  const stale=()=>fail(409,'Esta visita foi renovada. Atualize a página antes de fazer novas escolhas.');
  if((generation??'')!==(session.generation??''))return stale();
  const updated = await store.setSelection(slug, room, part, product, session.generation??'');
  if(!updated)return stale();
  return json({slug:updated.slug,selections:activeSelections(updated.selections)});
});
