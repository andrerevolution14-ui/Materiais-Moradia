'use client';
import { useEffect, useRef, useState } from 'react';
import { requestExamples, requestLimit, requestLocation } from '../lib/changeRequests';
import { SHOWN } from '../lib/scenes';

const Pencil = () => (
  <svg
    aria-hidden="true"
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M4 20l1-5L17 3a2.8 2.8 0 0 1 4 4L9 19l-5 1ZM15 5l4 4M13 20h8" />
  </svg>
);

const keyFor = (slug, room) => 'domaine:pedido:' + slug + ':' + room;
function readDraft(slug, room) {
  try {
    const draft = JSON.parse(sessionStorage.getItem(keyFor(slug, room)));
    if (typeof draft?.text === 'string') return draft;
  } catch {}
  return { text: '' };
}
function writeDraft(slug, room, draft) {
  try {
    if (draft.text) sessionStorage.setItem(keyFor(slug, room), JSON.stringify(draft));
    else sessionStorage.removeItem(keyFor(slug, room));
  } catch {} // The in-memory draft still works in private browsing.
}

export function RequestShortcut({ count, draft, onClick, compact = false }) {
  return (
    <button
      className={compact ? 'request-inline' : 'request-trigger'}
      onClick={onClick}
      aria-controls="room-requests"
      aria-expanded="false"
    >
      <Pencil />
      <span>{draft ? 'Continuar pedido' : 'Pedir alteração'}</span>
      {count > 0 && (
        <span className="request-number" aria-label={count === 1 ? '1 pedido' : count + ' pedidos'}>
          {count}
        </span>
      )}
      {compact && (
        <span className="request-forward" aria-hidden="true">
          ↗
        </span>
      )}
    </button>
  );
}

// Stay mounted across view and panel changes. A delayed response must update
// the draft it belongs to, even if the client has moved to another room.
export default function RoomRequests({ slug, scopeKey, scene, data, panel, onOpen, onClose, onSent }) {
  const room = scene.room;
  const [drafts, setDrafts] = useState({});
  const [sending, setSending] = useState({});
  const [feedback, setFeedback] = useState({});
  const [showAll, setShowAll] = useState(false);
  const pending = useRef(new Set());
  const draft = drafts[room] || { text: '' };
  const text = draft.text,
    length = text.trim().length;
  const open = panel === 'pedidos';
  const history = data.requests.filter((r) => r.room === room);
  const others = history.length < data.requests.length;
  const note = feedback[room];
  useEffect(() => {
    const initial = readDraft(scopeKey, room);
    setDrafts((prev) => (prev[room] ? prev : { ...prev, [room]: initial }));
  }, [scopeKey, room]);
  useEffect(() => {
    setShowAll(false);
    if (!open) setFeedback((prev) => (prev[room]?.success ? { ...prev, [room]: null } : prev));
  }, [room, open]);
  useEffect(() => {
    if (!open) return;
    const back = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', back);
    return () => document.removeEventListener('keydown', back);
  }, [open, onClose]);

  function update(value) {
    setDrafts((prev) => ({ ...prev, [room]: value }));
    writeDraft(scopeKey, room, value);
  }
  function message(value) {
    setFeedback((prev) => ({ ...prev, [room]: value }));
  }
  async function send(event) {
    event.preventDefault();
    if (length < 5 || pending.current.has(room)) return;
    pending.current.add(room);
    const submission = {
      text,
      scene: draft.scene || scene.id,
      id: draft.id || globalThis.crypto?.randomUUID?.(),
    };
    update(submission);
    setSending((prev) => ({ ...prev, [room]: true }));
    message(null);
    try {
      const response = await fetch('/api/s/' + slug + '/requests', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...submission, room, generation: data.generation }),
        signal: AbortSignal.timeout(20000),
      });
      const result = await response.json();
      if (!response.ok) {
        message({ text: result.error || 'Não foi possível enviar o pedido. Tente novamente.' });
        return;
      }
      if (!result.id || result.room !== room) throw new Error();
      onSent(result);
      update({ text: '' });
      message({ success: true, text: 'Pedido enviado. O seu consultor vai analisá-lo.' });
    } catch {
      message({ text: 'Não foi possível confirmar o envio. O seu texto foi mantido. Tente novamente.' });
    } finally {
      pending.current.delete(room);
      setSending((prev) => ({ ...prev, [room]: false }));
    }
  }

  if (!open)
    return panel === null ? (
      <RequestShortcut count={history.length} draft={length > 0} onClick={onOpen} />
    ) : null;
  const list = showAll ? data.requests : history;
  const title = requestLocation({ room, scene: scene.id }, data.rooms, SHOWN);
  return (
    <aside key={room} className="request-panel" id="room-requests" aria-labelledby="request-title">
      <header className="drawer-head">
        <div>
          <small>Pedido de alteração</small>
          <h2 id="request-title">{title}</h2>
        </div>
        <button className="x" onClick={onClose} aria-label="Fechar pedidos">
          ×
        </button>
      </header>
      <div className="request-scroll">
        <form onSubmit={send}>
          <label htmlFor="request-description">O que gostaria de alterar?</label>
          <textarea
            id="request-description"
            rows={5}
            value={text}
            readOnly={!!sending[room]}
            onChange={(event) => {
              update({ text: event.target.value });
              message(null);
            }}
            aria-describedby="request-help"
            maxLength={requestLimit}
            minLength={5}
            required
            placeholder={
              requestExamples[room] || 'Descreva a alteração que gostaria de fazer nesta divisão.'
            }
          />
          <div className="request-help" id="request-help">
            <span>
              {length > 0 && length < 5
                ? 'Escreva pelo menos 5 caracteres.'
                : length
                  ? 'Rascunho neste separador'
                  : 'O pedido segue para análise.'}
            </span>
            <span>
              {text.length} / {requestLimit}
            </span>
          </div>
          <button type="submit" className="btn request-submit" disabled={sending[room] || length < 5}>
            {sending[room] ? 'A enviar…' : 'Enviar pedido'} <span aria-hidden="true">→</span>
          </button>
          <div role="status" aria-live="polite">
            {note && <p className={note.success ? 'request-confirmed' : 'err'}>{note.text}</p>}
          </div>
        </form>
        <section className="request-history">
          <div className="request-history-head">
            <h3>
              {showAll ? 'Todos os pedidos' : 'Nesta divisão'} <span>{list.length}</span>
            </h3>
            {others && (
              <button aria-pressed={showAll} onClick={() => setShowAll((v) => !v)}>
                {showAll ? 'Só esta divisão' : 'Ver todos'}
              </button>
            )}
          </div>
          {list.length === 0 && <p className="muted">Ainda não enviou pedidos para esta divisão.</p>}
          {list.map((r) => (
            <article key={r.id}>
              <div className="request-meta">
                <span className="pill">{r.status === 'novo' ? 'Recebido' : r.status}</span>
                <time dateTime={r.createdAt}>
                  {new Date(r.createdAt).toLocaleString('pt-PT', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })}
                </time>
              </div>
              {(showAll || SHOWN.filter((v) => v.room === room).length > 1) && (
                <strong>{requestLocation(r, data.rooms, SHOWN)}</strong>
              )}
              <p className="request-text">{r.text}</p>
            </article>
          ))}
        </section>
      </div>
    </aside>
  );
}
