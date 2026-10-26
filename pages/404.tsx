import Head from 'next/head';

export default function NotFound() {
  return <>
    <Head><title>Página no disponible | STACK</title><meta name="robots" content="noindex, nofollow" /></Head>
    <main className="not-found-page">
      <a className="not-found-brand" href="/" aria-label="STACK inicio">STACK</a>
      <p className="eyebrow">ENCONTREMOS OTRA OPCIÓN</p>
      <h1>No encontramos esta página.</h1>
      <p>El enlace puede haber cambiado o el equipo ya no estar disponible. Puedes explorar el catálogo para continuar.</p>
      <div><a className="primary" href="/#equipos">Ver catálogo</a><a className="secondary" href="/">Ir al inicio</a></div>
    </main>
  </>;
}
