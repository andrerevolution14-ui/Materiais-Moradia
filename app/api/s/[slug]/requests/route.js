import {store} from '../../../../../lib/server/store';
import {SHOWN} from '../../../../../lib/scenes';
import {requestInput,publicRequest,sameRequest} from '../../../../../lib/changeRequests';
import {sessionSlug, handle, json, fail, body} from '../../../../../lib/server/http';
export const dynamic = 'force-dynamic';
export const POST = handle(async (request, {params}) => {
  const slug=sessionSlug((await params).slug);
  if(!slug)return fail(404,'Sessão não encontrada.');
  const input=requestInput(await body(request, 16384),SHOWN);
  if(input.error)return fail(400,input.error);
  if (!(await store.getSession(slug))) return fail(404, 'Sessão não encontrada.');
  const history=await store.listRequests(slug);
  const previous=input.id && history.find(r=>r.id===input.id);
  if(!previous && history.length>=50)return fail(429,'Limite de pedidos atingido. Fale com o seu consultor.');
  const saved=previous||await store.addRequest(slug,input);
  if(!sameRequest(saved,input))return fail(409,'Pedido diferente do original. Reveja o texto e tente novamente.');
  return json(publicRequest(saved),previous?200:201);
});
