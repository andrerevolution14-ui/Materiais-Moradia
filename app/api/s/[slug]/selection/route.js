import { store } from '../../../../../lib/server/store.js';
import {
  archivedChoices,
  customerSelections,
  validateSelection,
} from '../../../../../lib/catalog.server.js';
import { sessionSlug } from '../../../../../lib/sessionAddress.js';
import { body, fail, handle, json } from '../../../../../lib/server/http.js';

export const dynamic = 'force-dynamic';
const missing = () => fail(404, 'Sessão não encontrada.');
const conflict = () =>
  fail(
    409,
    'Esta escolha mudou noutro dispositivo. Atualize a visita e confirme o material.',
    'selection_conflict',
  );
const reference = (value) =>
  value === null || (typeof value === 'string' && value.length <= 160 && !value.includes('\0'));

export const PUT = handle(
  async (request, { params }) => {
    const slug = sessionSlug((await params).slug);
    if (!slug) return missing();
    const input = await body(request, 4096);
    const { room, part, product, generation, before } = input;
    if (
      typeof room !== 'string' ||
      typeof part !== 'string' ||
      !reference(product) ||
      (before !== undefined && !reference(before))
    ) {
      return fail(400, 'Indique a divisão, o elemento e a escolha a guardar.');
    }

    const session = await store.getSession(slug);
    if (!session) return missing();
    if ((generation ?? '') !== (session.generation ?? '')) {
      return fail(
        409,
        'Esta visita foi renovada. Atualize a página antes de fazer novas escolhas.',
        'session_renewed',
      );
    }
    if (!validateSelection(session, room, part, product)) {
      return fail(400, 'Escolha indisponível. Atualize a página para ver os materiais atuais.');
    }

    // The visible selection can be an alias of a retired reference. Compare the
    // public value first, then lock against the actual stored value and catalogue.
    const current = customerSelections(session)[room]?.[part] ?? null;
    if (before !== undefined && current !== before && current !== product) return conflict();
    const updated = await store.setSelection(slug, room, part, product, session.generation ?? '', {
      previous: session.selections[room]?.[part] ?? null,
      allowed: session.allowed,
    });
    if (!updated) return conflict();
    const selections = customerSelections(updated);
    return json({ slug, selections, archived: archivedChoices(updated, selections) });
  },
  { budget: 'edit' },
);
