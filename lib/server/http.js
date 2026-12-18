import { randomUUID } from 'node:crypto';
import { enforceBudget } from './rateLimit.js';

export function json(data, status = 200, headers = {}) {
  return Response.json(data, {
    status,
    headers: { ...headers, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}

const errorCodes = {
  400: 'invalid_input',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  409: 'conflict',
  413: 'payload_too_large',
  415: 'unsupported_media_type',
  429: 'rate_limited',
  500: 'internal_error',
  503: 'unavailable',
};

export function fail(status, message, code = errorCodes[status], headers) {
  return json({ error: message, code }, status, headers);
}

// Only this module creates errors whose messages are safe for the client.
class InputError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function body(request, limit = 65536) {
  const type = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') throw new InputError(415, 'Envie os dados em formato JSON.');
  const tooLarge = () => new InputError(413, 'O pedido excede o tamanho permitido.');
  if (Number(request.headers.get('content-length')) > limit) throw tooLarge();

  // Enforce the limit in bytes, including requests without Content-Length.
  const reader = request.body?.getReader();
  if (!reader) throw new InputError(400, 'O pedido está vazio.');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0,
    text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) {
        await reader.cancel().catch(() => {});
        throw tooLarge();
      }
      text += decoder.decode(value, { stream: true });
    }
    const value = JSON.parse(text + decoder.decode());
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch (error) {
    if (error instanceof InputError) throw error;
  } finally {
    reader.releaseLock();
  }
  throw new InputError(400, 'Não foi possível ler os dados enviados.');
}

function validOrigin(request) {
  if (['GET', 'HEAD'].includes(request.method)) return true;
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return false;
  const origin = request.headers.get('origin');
  if (origin === null) return true;
  try {
    const source = new URL(origin);
    const target = new URL(request.url);
    const host = request.headers.get('host') || target.host;
    const protocol = process.env.VERCEL ? 'https:' : target.protocol;
    return (
      source.origin === origin && source.host === host.toLowerCase() && source.protocol === protocol
    );
  } catch {
    return false;
  }
}

function errorResponse(error, request, id) {
  if (error instanceof InputError) return fail(error.status, error.message);
  const status = error?.status === 503 ? 503 : 500;
  // Never log a name, payload, credential, database error or raw URL.
  const scope =
    request.url && new URL(request.url).pathname.startsWith('/api/admin/') ? 'consultant' : 'visit';
  console.error(JSON.stringify({ event: 'api_failure', id, scope, method: request.method, status }));
  return fail(
    status,
    'Serviço temporariamente indisponível. Tente novamente. Referência ' + id.slice(0, 8) + '.',
  );
}

export async function checkLimit(request, kind) {
  const wait = await enforceBudget(request, kind);
  if (!wait) return null;
  return fail(429, 'Demasiados pedidos. Aguarde um momento e tente novamente.', 'rate_limited', {
    'Retry-After': String(wait),
  });
}

async function dispatch(handler, request, context, budget) {
  if (!validOrigin(request)) return fail(403, 'Origem não permitida.');
  if (budget) {
    const rejected = await checkLimit(request, budget);
    if (rejected) return rejected;
  }
  return handler(request, context);
}

export const handle =
  (handler, { budget } = {}) =>
  async (request, context) => {
    const id = randomUUID();
    const response = await dispatch(handler, request, context, budget).catch((error) =>
      errorResponse(error, request, id),
    );
    response.headers.set('X-Request-Id', id);
    return response;
  };
