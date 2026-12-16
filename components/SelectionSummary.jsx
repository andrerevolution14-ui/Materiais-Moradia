import {useState} from 'react';
import {SHOWN} from '../lib/scenes';
import {selectionKey, selected} from '../lib/visit';
import OriginalSample from './OriginalSample';
import {builtInWardrobe,wardrobeDescription,wardrobePreview} from '../lib/suiteWardrobe';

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
      const describe = value => {
        const p=products.get(base(value));
        if (!p || key!=='suite/wardrobe')return p;
        const src=wardrobePreview(p.id,builtInWardrobe(value));
        return {...p,title:wardrobeDescription(value),thumb:src,sample:p.sample && {src}};
      };
      return [{key, id, label, item, product:describe(id), retired:!!id && group.previousProduct?.id===base(id), initial:products.get(group.originalId), draft:pending[key], previous:describe(room.selection[group.part])}];
    });
    const warnings = [];
    if (room.id === 'suite' && builtInWardrobe(selected(room,'wardrobe',pending)))
      warnings.push('Roupeiro embutido em pladur branco, do chão ao teto. Confirmar as medidas do vão em obra.');
    if (!rows.length) return [];
    return [{view, rows, warnings}];
  });
}

export default function SelectionSummary({data,products,pending,index,navigate,save,saving,error,revert,onClose,onContinue,nextLabel}) {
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
      <span role="status">{count} de {all.length} elementos escolhidos{!!data.archived?.length && ' · '+data.archived.length+' anteriores'}</span>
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
          {rows.map(({key,id,product:p,initial,label,item,draft,previous,retired})=>
            <div className="choice-row" key={key} data-draft={!!draft} data-chosen={!!id}>
              <button className="choice-edit" disabled={!item || saving} onClick={()=>navigate(item.view.id,item.group.key)}>
                {p?.sample ? <OriginalSample sample={p.sample}/> : p?.thumb ? <img alt="" src={p.thumb} onError={e=>{e.currentTarget.style.visibility='hidden';}}/> :
                  <span className="choice-empty" aria-hidden="true">{draft?'−':'+'}</span>}
                <span className="choice-info">
                  <span>{label}{draft && <em> · por guardar</em>}</span>
                  {id ? <><b>{p?.title || 'Escolha anterior'}</b>
                    {p && <small>{[p.id === initial?.id && 'Original',p.sample && 'Referência a confirmar',p.brand,p.ref && 'Ref. '+p.ref,p.format].filter(Boolean).join(' · ')}</small>}</>
                    : <small>{draft ? 'Remover '+(previous?.title || 'escolha') : initial ? 'Original · '+initial.title+' · por confirmar' : 'Por escolher'}</small>}
                  {retired && <small>Escolha guardada fora do catálogo atual. Sem simulação.</small>}
                  {draft && id && previous && <small>Anterior · {previous.title}</small>}
                </span>
                {item && <span className="choice-arrow" aria-hidden="true">↗</span>}
              </button>
              {draft && <button className="choice-revert" disabled={saving} onClick={()=>revert(key)} aria-label={'Desfazer alteração em '+label}>Desfazer</button>}
            </div>)}
        </section>;
      })}
      {!filtered && !!data.archived?.length && <section className="room-summary">
        <div className="room-caption"><h3>Registos anteriores</h3><span>{data.archived.length}</span></div>
        <p className="room-warning">Estes elementos já não são editáveis. As referências anteriores continuam guardadas para consulta.</p>
        {data.archived.map(({room,label,title},i)=><div className="choice-row" key={i}>
          <div className="choice-info"><span>{room} · {label}</span><b>{title}</b></div>
        </div>)}
      </section>}
      <p className="summary-note">As imagens são ilustrativas. Confirma as cores, medidas e compatibilidades com o fornecedor.</p>
    </div>
    {error && <p role="alert" className="err">{error}</p>}
    <div className="summary-actions">
      <span>{changes ? 'Rascunho neste dispositivo. Guarda para atualizar a sessão partilhada.' :
        count ? 'Todas as escolhas estão guardadas neste endereço.' : 'Escolhe um elemento para começar.'}</span>
      {!changes && !!count && <button className="btn next-section" onClick={onContinue}>{nextLabel} →</button>}
      {changes ? <button className="btn" disabled={saving} onClick={save}>
        {saving?'A guardar…':changes===1?'Guardar 1 alteração':'Guardar '+changes+' alterações'}
      </button> : !!count && <button className="btn" onClick={()=>window.print()}>Imprimir ou guardar PDF</button>}
    </div>
  </section>;
}
