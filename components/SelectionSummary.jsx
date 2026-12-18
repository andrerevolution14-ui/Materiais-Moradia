import { useState } from 'react';
import { selectionSummary } from '../lib/selectionSummary';
import OriginalSample from './OriginalSample';

function FinishSample({ product, removing }) {
  if (product?.sample) return <OriginalSample sample={product.sample} />;
  if (product?.thumb)
    return (
      <img
        key={product.thumb}
        alt=""
        src={product.thumb}
        loading="lazy"
        onError={(event) => {
          event.currentTarget.style.visibility = 'hidden';
        }}
      />
    );
  return (
    <span className="choice-empty" aria-hidden="true">
      {removing ? '−' : '+'}
    </span>
  );
}

function Comparison({ row }) {
  const { before, after, source, action, changedElsewhere } = row.comparison;
  return (
    <>
      <span className="finish-change">
        <span>
          <small>{source}</small>
          {before}
        </span>
        <span aria-hidden="true">→</span>
        <span>
          <small>{action}</small>
          <b>{after}</b>
        </span>
      </span>
      {!row.id && <small>Volta à vista original e fica por confirmar.</small>}
      {changedElsewhere && (
        <small className="conflict">
          Esta escolha mudou noutro dispositivo. Reveja o material antes de guardar.
        </small>
      )}
    </>
  );
}

function ChoiceRow({ row, navigate, revert, saving }) {
  const { key, id, item, product, initial, label, comparison, retired, original } = row;
  const details =
    product &&
    [
      original && !comparison && 'Original',
      product.sample && 'Referência a confirmar',
      product.brand,
      product.ref && 'Ref. ' + product.ref,
      product.format,
    ]
      .filter(Boolean)
      .join(' · ');
  return (
    <div className="choice-row" data-draft={!!comparison} data-chosen={!!id}>
      <button
        className="choice-edit"
        disabled={!item || saving}
        onClick={() => navigate(item.view.id, item.group.key)}
      >
        <FinishSample
          product={product ?? (comparison && !id ? initial : null)}
          removing={!!comparison && !id}
        />
        <span className="choice-info">
          <span>
            {label}
            {comparison && <em> · por guardar</em>}
          </span>
          {comparison ? (
            <Comparison row={row} />
          ) : id ? (
            <b>{product?.title || 'Escolha anterior'}</b>
          ) : (
            <small>
              {initial ? 'Original · ' + initial.title + ' · por confirmar' : 'Por escolher'}
            </small>
          )}
          {details && <small>{details}</small>}
          {retired && <small>Escolha guardada fora do catálogo atual. Sem simulação.</small>}
        </span>
        {item && (
          <span className="choice-arrow" aria-hidden="true">
            ↗
          </span>
        )}
      </button>
      {comparison && (
        <button
          className="choice-revert"
          disabled={saving}
          onClick={() => revert(key)}
          aria-label={'Desfazer alteração em ' + label}
        >
          Desfazer
        </button>
      )}
    </div>
  );
}

function Archive({ entries }) {
  return (
    <section className="room-summary">
      <div className="room-caption">
        <h3>Registos anteriores</h3>
        <span>{entries.length}</span>
      </div>
      <p className="room-warning">
        Estas referências continuam guardadas para consulta e já não estão disponíveis para novas
        escolhas.
      </p>
      {entries.map(({ room, label, title }) => (
        <div className="choice-row" key={[room, label, title].join('/')}>
          <div className="choice-info">
            <span>
              {room} · {label}
            </span>
            <b>{title}</b>
          </div>
        </div>
      ))}
    </section>
  );
}

const changesLabel = (count) => (count === 1 ? '1 alteração' : count + ' alterações');

export default function SelectionSummary({
  data,
  pending,
  index,
  navigate,
  save,
  saving,
  error,
  revert,
  onClose,
  onContinue,
  nextLabel,
}) {
  const [onlyDrafts, setOnlyDrafts] = useState(false);
  const filtered = onlyDrafts && Object.keys(pending).length > 0;
  const { sections, saved, changes, total } = selectionSummary(data.rooms, pending, index, filtered);
  const archived = data.archived ?? [];
  const canPrint = !changes && (saved > 0 || archived.length > 0);
  return (
    <section className="sheet visit-summary" aria-label="Resumo da seleção">
      <div className="drawer-head">
        <div>
          <small>Domaine XXV · Oliveirinha, Aveiro</small>
          <h2>Resumo da seleção</h2>
        </div>
        <button className="x" onClick={onClose} aria-label="Fechar resumo">
          ×
        </button>
      </div>
      <div className="summary-bar">
        <span role="status">
          {filtered
            ? changesLabel(changes) + ' por guardar'
            : saved + ' de ' + total + ' elementos guardados'}
        </span>
        {changes > 0 && (
          <button aria-pressed={filtered} onClick={() => setOnlyDrafts(!filtered)}>
            {filtered ? 'Ver tudo' : 'Rever alterações (' + changes + ')'}
          </button>
        )}
      </div>
      {changes > 0 && (
        <p className="summary-print-draft">Rascunho · {changesLabel(changes)} por guardar</p>
      )}
      <div className="summary-body" key={filtered ? 'changes' : 'all'}>
        {sections.map(({ room, title, rows, confirmed, notes }) => (
          <section
            key={room}
            className="room-summary"
            data-has-drafts={rows.some((row) => row.comparison)}
            data-chosen={confirmed}
          >
            <div className="room-caption">
              <h3>{title}</h3>
              <span>{filtered ? changesLabel(rows.length) : confirmed + ' / ' + rows.length}</span>
            </div>
            {notes.map((text) => (
              <p className="room-warning" key={text}>
                {text}
              </p>
            ))}
            {rows.map((row) => (
              <ChoiceRow key={row.key} row={row} navigate={navigate} revert={revert} saving={saving} />
            ))}
          </section>
        ))}
        {!filtered && archived.length > 0 && <Archive entries={archived} />}
        <p className="summary-note">
          A luz de cada divisão pode mudar a perceção da cor. Antes da decisão final, compare os
          acabamentos com as amostras físicas.
        </p>
      </div>
      {error && (
        <p role="alert" className="err">
          {error}
        </p>
      )}
      <div className="summary-actions">
        <span>
          {changes
            ? 'Reveja as alterações antes de as partilhar com o consultor.'
            : saved
              ? 'As suas escolhas estão guardadas nesta visita.'
              : 'Escolha um elemento para começar.'}
        </span>
        {!changes && saved > 0 && (
          <button className="btn next-section" onClick={onContinue}>
            {nextLabel} →
          </button>
        )}
        {changes > 0 && (
          <button className="btn" disabled={saving} onClick={save}>
            {saving ? 'A guardar…' : 'Guardar ' + changesLabel(changes)}
          </button>
        )}
        {canPrint && (
          <button className="btn" onClick={() => window.print()}>
            Imprimir ou guardar PDF
          </button>
        )}
      </div>
    </section>
  );
}
