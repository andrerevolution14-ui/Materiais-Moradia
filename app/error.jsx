'use client';

export default function VisitError({ reset }) {
  return (
    <main className="center">
      <div role="alert">
        <a className="mark" href="/">
          DOMAINE <i>XXV</i>
        </a>
        <h1>Não foi possível abrir esta vista</h1>
        <p>Tente novamente. Se a dificuldade persistir, contacte o seu consultor.</p>
        <button className="btn" onClick={reset}>
          Tentar novamente
        </button>
      </div>
    </main>
  );
}
