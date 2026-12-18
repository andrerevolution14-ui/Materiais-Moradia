'use client';
import {useState} from 'react';
import {sessionPath} from '../lib/visit';

/* Entrada: o cliente escreve o endereço pessoal que recebeu do consultor. */
export default function Home() {
  const [code, setCode] = useState('');
  const path = sessionPath(code);
  const go = e => { e.preventDefault(); if (path) location.href = path; };
  return <div className="login">
    <div className="login-art"><div><small>Oliveirinha · Aveiro</small><p>A sua casa, ao seu gosto.</p></div></div>
    <form className="login-form" onSubmit={go}>
      <a className="mark" href="/">DOMAINE <i>XXV</i></a>
      <div><small className="eyebrow">Acabamentos</small><h1>Escolha os materiais da sua moradia</h1>
        <p className="muted">Percorra a casa em 360° e compare os acabamentos em cada divisão. Guarde cada escolha ou confirme o conjunto no resumo.</p></div>
      <label className="field"><span>Nome ou endereço da visita</span><input type="text" value={code} onChange={e => setCode(e.target.value)} placeholder="Introduza o nome ou cole o link" autoCapitalize="none" spellCheck={false} autoCorrect="off" autoComplete="off"/></label>
      {code.trim() && !path && <p role="alert">Verifique o endereço ou introduza apenas o código da visita.</p>}
      <button className="btn big" disabled={!path}>Entrar</button>
      <small className="muted">Não tem endereço? Peça-o ao seu consultor. · <a href="/admin">Área do consultor</a></small>
    </form>
  </div>;
}
