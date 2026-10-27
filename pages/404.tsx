import Head from 'next/head';
import { useEffect, useState } from 'react';

const TARGET = 404;

// The 404 as a STACK quote: the lost page is the "equipment", and its estimated value counts up to $404.
export default function NotFound() {
  const [path, setPath] = useState('');
  const [value, setValue] = useState(TARGET);
  const [stamped, setStamped] = useState(true);

  useEffect(() => {
    setPath(location.pathname + location.search);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    setValue(0);
    setStamped(false);
    const start = performance.now() + 500;
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(Math.max((now - start) / 1400, 0), 1);
      setValue(Math.round(TARGET * (1 - Math.pow(1 - t, 4))));
      if (t < 1) frame = requestAnimationFrame(tick);
      else setStamped(true);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  return <>
    <Head><title>Página no disponible | STACK</title><meta name="robots" content="noindex, nofollow" /></Head>
    <main className="nf-page">
      <a className="nf-brand" href="/" aria-label="STACK inicio">STACK</a>

      <h1 className="nf-title">Esta página no está en el catálogo.</h1>
      <p className="nf-lede">Hicimos lo que mejor sabemos: la cotizamos. Esto fue lo que encontramos.</p>

      <article className="nf-quote" aria-label="Cotización de la página no encontrada">
        <header className="nf-quote-head">
          <span>Cotización de página</span>
          <span className="nf-folio">Folio 404</span>
        </header>

        <dl className="nf-rows">
          <div><dt>Página</dt><dd className="nf-path">{path || '/…'}</dd></div>
          <div><dt>Última ubicación</dt><dd>Catálogo STACK</dd></div>
          <div>
            <dt>Condición</dt>
            <dd className="nf-grades" aria-label="Sin clasificación">
              <b className="g-a">A</b><b className="g-b">B</b><b className="g-c">C</b>
              <span>Sin clasificar</span>
            </dd>
          </div>
          <div><dt>Disponibilidad</dt><dd className="nf-state"><i aria-hidden="true" />No encontrada</dd></div>
        </dl>

        <div className="nf-sep" aria-hidden="true" />

        <div className="nf-total">
          <span>Valor estimado</span>
          <strong aria-label="404 pesos">${value}<small> MXN</small></strong>
        </div>
        <p className="nf-note">Valor simbólico: aquí no hay nada que comprar. En el catálogo sí.</p>

        <span className={`nf-stamp${stamped ? ' is-in' : ''}`} aria-hidden="true">No encontrada</span>
      </article>

      <div className="nf-actions">
        <a className="primary" href="/#equipos">Comprar un equipo</a>
        <a className="secondary" href="/#cotizar/1">Vender mi equipo</a>
      </div>
      <a className="nf-home" href="/">Ir al inicio</a>
    </main>
  </>;
}
