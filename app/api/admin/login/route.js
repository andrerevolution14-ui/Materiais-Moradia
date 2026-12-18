import { adminConfigured, checkPassword, clearCookie, makeCookie } from '../../../../lib/server/auth.js';
import { body, checkLimit, fail, handle, json } from '../../../../lib/server/http.js';

export const POST = handle(async (request) => {
  const input = await body(request, 1024);
  if (input.logout === true) return json({}, 200, { 'Set-Cookie': clearCookie() });
  const rejected = await checkLimit(request, 'login');
  if (rejected) return rejected;
  if (!adminConfigured()) return fail(503, 'A área do consultor está temporariamente indisponível.');
  if (!checkPassword(input.password))
    return fail(401, 'Não foi possível iniciar sessão. Verifique a palavra-passe.');
  return json({}, 200, { 'Set-Cookie': makeCookie() });
});
