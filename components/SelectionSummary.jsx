import {useState} from 'react';
import {SHOWN} from '../lib/scenes';
import {selectionKey, selected} from '../lib/visit';
import {basinModels,lowBasinTap} from '../lib/suiteBathroom';
import {flushWardrobe} from '../lib/suiteWardrobe';
import OriginalSample from './OriginalSample';

const roomViews = [...new Set(SHOWN.map(v=>v.room))].map(id=>SHOWN.find(v=>v.room===id));
const roomName = view => view.room === 'sotao' ? 'Sótão' : view.title;
const base = id => id?.split('#')[0];

function makeSections(data, pending, products, index) {
  return roomViews.flatMap(view => {
    const room = data.rooms.find(r=>r.id===view.room);
    if (!room) return [];
    const rows = room.groups.flatMap(group => {
      const key = selectionKey(room.id, group.part);
      const item = index.get(key);
      const id = selected(room, group.part, pending);
      if (!item && !id && !pending[key]) return [];
      const label = key === 'sala/floor-dry' ? 'Pavimento · sala e cozinha' : item?.group.label || group.label;
      const product = products.get(base(id));
      return [{key, id, label, item, product, initial:products.get(group.originalId), draft:pending[key], previous:products.get(base(room.selection[group.part]))}];
    });
    const bowl = basinModels[base(selected(room,'basin',pending))];
    const warnings = [];
    if (room.id === 'wc-suite' && bowl && !bowl.inset && selected(room,'basin-tap',pending) === lowBasinTap)
      warnings.push('A torneira escolhida é baixa para o lavatório de pousar. A vista apresenta uma torneira alta de referência.');
    if (room.id === 'suite' && selected(room,'wardrobe',pending) === flushWardrobe)
      warnings.push('Roupeiro embutido à face da parede. Confirmar a profundidade do vão em obra.');
    if (!rows.length) return [];
    return [{view, rows, warnings}];
  });
}

export default function SelectionSummary({data,products,pending,index,navigate,save,saving,error,revert,onClose}) {
  const [onlyDrafts,setOnlyDrafts] = useState(false);
  const sections = makeSections(data,pending,products,index);
  const all = sections.flatMap(s=>s.rows), count = all.filter(r=>r.id).length;
  const changes = Object.keys(pending).length, filtered = onlyDrafts && !!changes;
  return <section className="sheet visit-summary" aria-label="Resumo da seleção">
    <div className="drawer-head">
      <div><small>Domaine XXV · Acabamentos</small><h2>Resumo da seleção</h2></div>
      <button className="x" onClick={onClose} aria-label="Fechar resumo">×</button>
    </div>
    <div className="summary-bar">
      <span role="status">{count} de {all.length} elementos escolhidos</span>
      {!!changes && <button aria-pressed={filtered} onClick={()=>setOnlyDrafts(!filtered)}>
        {filtered ? 'Mostrar todos' : changes+' por guardar'}</button>}
    </div>
    <div className={'summary-body'+(filtered?' only-drafts':'')}>
      {sections.map(({view,rows,warnings})=>{
        const chosen = rows.filter(r=>r.id).length;
        return <section key={view.id} className="room-summary" data-has-drafts={rows.some(r=>r.draft)} data-chosen={chosen}>
          <div className="room-caption">
            <h3>{roomName(view)}</h3>
            <span>{chosen} / {rows.length}</span>
          </div>
          {warnings.map(text=><p className="room-warning" key={text}>{text}</p>)}
          {rows.map(({key,id,product:p,initial,label,item,draft,previous})=>
            <div className="choice-row" key={key} data-draft={!!draft} data-chosen={!!id}>
              <button className="choice-edit" disabled={!item || saving} onClick={()=>navigate(item.view.id,item.group.key)}>
                {p?.sample ? <OriginalSample sample={p.sample}/> : p?.thumb ? <img alt="" src={p.thumb} onError={e=>{e.currentTarget.style.visibility='hidden';}}/> :
                  <span className="choice-empty" aria-hidden="true">{draft?'−':'+'}</span>}
                <span className="choice-info">
                  <span>{label}{draft && <em> · por guardar</em>}</span>
                  {id ? <><b>{p?.title || 'Escolha anterior'}</b>
                    {p && <small>{[p.id === initial?.id && 'Original',p.sample && 'Referência a confirmar',p.brand,p.ref && 'Ref. '+p.ref,p.format].filter(Boolean).join(' · ')}</small>}</>
                    : <small>{draft ? 'Remover '+(previous?.title || 'escolha') : initial ? 'Original · '+initial.title+' · por confirmar' : 'Por escolher'}</small>}
                  {draft && id && previous && <small>Anterior · {previous.title}</small>}
                </span>
                {item && <span className="choice-arrow" aria-hidden="true">↗</span>}
              </button>
              {draft && <button className="choice-revert" disabled={saving} onClick={()=>revert(key)} aria-label={'Desfazer alteração em '+label}>Desfazer</button>}
            </div>)}
        </section>;
      })}
      <p className="summary-note">As imagens são ilustrativas. Confirma as cores, medidas e compatibilidades com o fornecedor.</p>
    </div>
    {error && <p role="alert" className="err">{error}</p>}
    <div className="summary-actions">
      <span>{changes ? 'As alterações estão só neste separador até serem guardadas.' :
        count ? 'Todas as escolhas estão guardadas neste endereço.' : 'Escolhe um elemento para começar.'}</span>
      {changes ? <button className="btn" disabled={saving} onClick={save}>
        {saving?'A guardar…':changes===1?'Guardar 1 alteração':'Guardar '+changes+' alterações'}
      </button> : !!count && <button className="btn" onClick={()=>window.print()}>Imprimir ou guardar PDF</button>}
    </div>
  </section>;
}
