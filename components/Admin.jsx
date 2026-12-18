'use client';
import { useCallback, useEffect, useState } from 'react';
import { requestLocation } from '../lib/changeRequests';
import { SHOWN } from '../lib/scenes';
import OriginalSample from './OriginalSample';
import { wardrobeDescription } from '../lib/suiteWardrobe';
async function api(url, options = {}) {
  let response;
  try {
    response = await fetch(url, {
      cache: 'no-store',
      method: options.method,
      signal: AbortSignal.timeout(20000),
      headers: { 'content-type': 'application/json' },
      body: options.body && JSON.stringify(options.body),
    });
  } catch {
    throw new Error('Não foi possível contactar o serviço. Tente novamente.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    throw Object.assign(new Error(data?.error || 'Não foi possível concluir o pedido.'), {
      status: response.status,
    });
  }
  return data;
}
const eur = (n) => (n == null ? '—' : n.toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' }));

export default function Admin() {
  const [auth, setAuth] = useState(null),
    [sessions, setSessions] = useState([]),
    [open, setOpen] = useState(null),
    [err, setErr] = useState('');
  const load = useCallback(async () => {
    try {
      setSessions((await api('/api/admin/sessions')).sessions);
      setAuth(true);
      setErr('');
    } catch (e) {
      setAuth(false);
      setErr(e.status === 401 ? '' : e.message || 'Não foi possível obter as sessões.');
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  if (auth === null)
    return (
      <div className="page">
        <div className="wrap">
          <p className="muted">A carregar…</p>
        </div>
      </div>
    );
  if (!auth) return <Login onDone={load} err={err} />;
  return (
    <div className="page">
      <div className="bar">
        <a className="mark" href="/admin">
          DOMAINE <i>XXV</i>
        </a>
        <small
          className="muted"
          style={{ letterSpacing: '.2em', textTransform: 'uppercase', fontSize: 10 }}
        >
          Consultor
        </small>
        <span className="grow" />
        {open && (
          <button
            className="btn ghost"
            onClick={() => {
              setOpen(null);
              load();
            }}
          >
            ← Sessões
          </button>
        )}
        {err && (
          <span role="alert" className="err">
            {err}
          </span>
        )}
        <button
          className="btn ghost"
          onClick={async () => {
            try {
              await api('/api/admin/login', { method: 'POST', body: { logout: true } });
              setOpen(null);
              setSessions([]);
              setErr('');
              setAuth(false);
            } catch (error) {
              setErr(error.message);
            }
          }}
        >
          Sair
        </button>
      </div>
      <div className="wrap">
        {open ? <Detail slug={open} /> : <List sessions={sessions} onOpen={setOpen} reload={load} />}
      </div>
    </div>
  );
}
function Login({ onDone, err }) {
  const [pw, setPw] = useState(''),
    [e, setE] = useState(err),
    [busy, setBusy] = useState(false);
  return (
    <div className="login">
      <div className="login-art">
        <div>
          <small>Oliveirinha · Aveiro</small>
          <p>Moradias T3</p>
        </div>
      </div>
      <form
        className="login-form"
        onSubmit={async (ev) => {
          ev.preventDefault();
          setBusy(true);
          try {
            await api('/api/admin/login', { method: 'POST', body: { password: pw } });
            onDone();
          } catch (x) {
            setE(x.message);
          }
          setBusy(false);
        }}
      >
        <a className="mark" href="/">
          DOMAINE <i>XXV</i>
        </a>
        <div>
          <small className="eyebrow">Área do consultor</small>
          <h1>Bem-vindo</h1>
          <p className="muted">
            Crie sessões para os clientes, defina o catálogo de cada um e acompanhe os pedidos.
          </p>
        </div>
        <label className="field">
          <span>Palavra-passe</span>
          <input
            type="password"
            value={pw}
            onChange={(x) => setPw(x.target.value)}
            autoFocus
            autoComplete="current-password"
          />
        </label>
        {(e || err) && <p className="err">{e || err}</p>}
        <button className="btn big" disabled={busy || !pw}>
          {busy ? 'A entrar…' : 'Entrar'}
        </button>
        <small className="muted">Acesso reservado.</small>
      </form>
    </div>
  );
}
function List({ sessions, onOpen, reload }) {
  const [name, setName] = useState(''),
    [err, setErr] = useState('');
  return (
    <>
      <form
        className="box"
        onSubmit={async (e) => {
          e.preventDefault();
          setErr('');
          try {
            const r = await api('/api/admin/sessions', { method: 'POST', body: { name } });
            setName('');
            await reload();
            onOpen(r.slug);
          } catch (x) {
            setErr(x.message);
          }
        }}
      >
        <h2>Nova sessão de cliente</h2>
        <div className="row">
          <input
            type="text"
            style={{ flex: 1, minWidth: 200 }}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            placeholder="Nome do cliente"
            aria-label="Nome do cliente"
          />
          <button className="btn" disabled={!name.trim()}>
            Criar
          </button>
        </div>
        <p className="err">{err}</p>
      </form>
      <div className="list">
        {sessions.map((s) => (
          <div className="item" key={s.slug}>
            <div>
              <b>{s.name}</b>
              <div className="muted">
                /{s.slug} · {s.chosen} escolhas
                {s.openRequests ? (
                  <>
                    {' '}
                    ·{' '}
                    <span className="pill new">
                      {s.openRequests === 1 ? '1 pedido novo' : s.openRequests + ' pedidos novos'}
                    </span>
                  </>
                ) : null}
              </div>
            </div>
            <div className="row">
              <button
                className="btn ghost"
                onClick={() => navigator.clipboard?.writeText(`${location.origin}/${s.slug}`)}
              >
                Copiar link
              </button>
              <button className="btn" onClick={() => onOpen(s.slug)}>
                Abrir
              </button>
            </div>
          </div>
        ))}
        {!sessions.length && <p className="muted">Ainda não há sessões.</p>}
      </div>
    </>
  );
}
function Detail({ slug }) {
  const [d, setD] = useState(null),
    [room, setRoom] = useState(null),
    [err, setErr] = useState('');
  const load = useCallback(async () => {
    const j = await api(`/api/admin/sessions/${slug}`);
    setD(j);
    setRoom((r) => r || j.rooms[0]?.id);
  }, [slug]);
  useEffect(() => {
    load().catch((e) => setErr(e.message));
  }, [load]);
  const [resetting, setResetting] = useState(false);
  const [updating, setUpdating] = useState(false);
  if (!d) return <p className="err">{err || 'A carregar…'}</p>;
  const cur = d.rooms.find((r) => r.id === room) || d.rooms[0];
  const reset = async () => {
    if (
      resetting ||
      !confirm(
        `Repor os materiais originais de ${d.name} (/${slug}) em todas as divisões? As escolhas passam para o histórico e os rascunhos anteriores deixam de ser usados.`,
      )
    )
      return;
    setResetting(true);
    setErr('');
    try {
      await api('/api/admin/sessions/' + slug, {
        method: 'PATCH',
        body: { action: 'reset-selections', confirm: slug, generation: d.generation },
      });
      await load();
    } catch (error) {
      setErr(error.message);
    } finally {
      setResetting(false);
    }
  };
  const toggle = async (product, on) => {
    if (updating || resetting) return;
    setUpdating(true);
    setErr('');
    try {
      await api('/api/admin/sessions/' + slug, {
        method: 'PATCH',
        body: { allow: { room: cur.id, product, on } },
      });
      await load();
    } catch (error) {
      setErr(error.message);
    } finally {
      setUpdating(false);
    }
  };
  const remove = async () => {
    if (!confirm('Apagar esta sessão, os pedidos e o histórico de escolhas?')) return;
    setUpdating(true);
    setErr('');
    try {
      await api('/api/admin/sessions/' + slug, { method: 'DELETE' });
      location.reload();
    } catch (error) {
      setErr(error.message);
      setUpdating(false);
    }
  };
  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div>
          <h2 style={{ margin: 0, fontFamily: 'var(--serif)', fontWeight: 400 }}>{d.name}</h2>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            {typeof location !== 'undefined' && location.origin}/{slug}
          </p>
        </div>
        <button className="btn ghost" disabled={updating || resetting} onClick={remove}>
          Apagar
        </button>
      </div>
      <div className="row" style={{ marginTop: 14 }}>
        <button className="btn ghost" disabled={resetting || updating} onClick={reset}>
          {resetting ? 'A repor…' : 'Repor materiais originais'}
        </button>
        {err && (
          <p className="err" role="alert">
            {err}
          </p>
        )}
      </div>
      <details className="box" style={{ marginTop: 16 }}>
        <summary style={{ cursor: 'pointer' }}>Histórico de escolhas</summary>
        {!!d.archived?.length && (
          <>
            <h3>Registos de opções anteriores</h3>
            {d.archived.map((item, i) => (
              <p key={i}>
                {item.room} · {item.label} — {item.title}
              </p>
            ))}
          </>
        )}
        <p className="muted">
          {d.history?.length
            ? 'Últimas alterações confirmadas, até 250 registos. Horas de Lisboa.'
            : 'Ainda não há alterações registadas desde a ativação do histórico.'}
        </p>
        {d.history?.map((row, i) => (
          <article key={i} style={{ padding: '12px 0', borderTop: '1px solid var(--line)' }}>
            <small className="muted">
              {new Date(row.at).toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon' })}
            </small>
            <div>
              <b>
                {row.room} · {row.part}
              </b>
            </div>
            <div>
              {row.before} → {row.after}
            </div>
          </article>
        ))}
      </details>
      <ClientRequests data={d} reload={load} />
      <div className="tabs" style={{ margin: '20px 0' }}>
        {d.rooms.map((r) => (
          <button key={r.id} aria-pressed={r.id === cur.id} onClick={() => setRoom(r.id)}>
            {r.label}
          </button>
        ))}
      </div>
      <p className="muted">
        Catálogo do cliente: ative os materiais que ele pode ver. Os preços só aparecem aqui. Os
        materiais acima do plafond unitário aparecem marcados (extra de obra).
      </p>
      {cur.groups.map((g) => (
        <section className="group" key={g.part}>
          <h3>
            {g.label}
            <small>
              selecionado:{' '}
              {g.part === 'wardrobe' ? (
                wardrobeDescription(cur.selection[g.part]) || '—'
              ) : (
                <>
                  {g.products.find((p) => p.id === (cur.selection[g.part] || '').split('#')[0])?.title ||
                    g.previousProduct?.title ||
                    '—'}
                  {(cur.selection[g.part] || '').includes('#')
                    ? ` #${cur.selection[g.part].split('#')[1]}`
                    : ''}
                </>
              )}
            </small>
          </h3>
          <div className="grid">
            {g.products.map((p) =>
              p.sample ? (
                <div className="card" key={p.id}>
                  <OriginalSample sample={p.sample} />
                  <span>
                    <b>{p.title}</b>
                    <small>Original da visita</small>
                  </span>
                </div>
              ) : (
                <button
                  key={p.id}
                  className={`card${p.allowed ? '' : ' off'}`}
                  aria-pressed={p.allowed}
                  disabled={resetting || updating}
                  onClick={() => toggle(p.id, !p.allowed)}
                >
                  {p.thumb && <img src={p.thumb} alt="" loading="lazy" />}
                  <span>
                    <b>{p.title}</b>
                    <small>
                      {p.swatch
                        ? 'Cor da porta'
                        : [
                            p.brand,
                            p.price != null
                              ? eur(p.price) + (p.unit ? '/' + p.unit : '')
                              : 'Valor a confirmar',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                    </small>
                    {p.limit != null && (
                      <small
                        style={{ display: 'block', color: p.delta > 0 ? '#b3261e' : 'var(--muted)' }}
                      >
                        plafond {eur(p.limit)}
                        {p.delta > 0 ? ` · +${eur(p.delta)}` : ''}
                      </small>
                    )}
                    {p.extra && <em className="tag">acima do plafond</em>}
                    {p.available === false && <em className="tag">indisponível</em>}
                  </span>
                </button>
              ),
            )}
          </div>
        </section>
      ))}
    </>
  );
}
function ClientRequests({ data, reload }) {
  const [filter, setFilter] = useState('');
  const locations = [...new Set(data.requests.map((r) => r.room || 'general'))];
  const list = data.requests.filter((r) => !filter || (r.room || 'general') === filter);
  return (
    <section className="box admin-requests" style={{ marginTop: 16 }}>
      <div className="request-history-head">
        <h2>Pedidos de alteração ({list.length})</h2>
        {locations.length > 1 && (
          <select
            aria-label="Filtrar pedidos por divisão"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="">Todas as divisões</option>
            {locations.map((id) => (
              <option key={id} value={id}>
                {requestLocation({ room: id }, data.rooms, SHOWN)}
              </option>
            ))}
          </select>
        )}
      </div>
      {list.length ? (
        list.map((r) => <Req key={r.id} r={r} reload={reload} rooms={data.rooms} />)
      ) : (
        <p className="muted">Sem pedidos.</p>
      )}
    </section>
  );
}
function Req({ r, reload, rooms }) {
  const [note, setNote] = useState(r.adminNote || ''),
    [error, setError] = useState('');
  const set = async (patch) => {
    setError('');
    try {
      await api('/api/admin/requests/' + r.id, { method: 'PATCH', body: patch });
      await reload();
    } catch (e) {
      setError(e.message || 'Não foi possível guardar a alteração.');
    }
  };
  const scene = SHOWN.find((v) => v.room === r.room && v.id === r.scene);
  const title = requestLocation(r, rooms, SHOWN);
  return (
    <article>
      <div className="request-meta">
        <span className={'pill' + (r.status === 'novo' ? ' new' : '')}>{r.status}</span>
        <b>{title}</b>
        <time dateTime={r.createdAt}>
          {new Date(r.createdAt).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' })}
        </time>
        {scene && (
          <a
            href={'/' + encodeURIComponent(r.slug) + '?pedido=' + encodeURIComponent(scene.id)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Abrir vista ↗
          </a>
        )}
      </div>
      <p className="request-text">{r.text}</p>
      <div className="row">
        <select
          aria-label={'Estado do pedido · ' + title}
          value={r.status}
          onChange={(e) => set({ status: e.target.value })}
        >
          {['novo', 'em análise', 'aprovado', 'recusado'].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <input
          type="text"
          value={note}
          maxLength={2000}
          aria-label={'Nota interna · ' + title}
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => note !== r.adminNote && set({ adminNote: note })}
          placeholder="Nota interna"
        />
      </div>
      {error && (
        <p role="alert" className="err">
          {error}
        </p>
      )}
    </article>
  );
}
