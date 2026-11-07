import Head from 'next/head';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PublicProduct } from '../types/inventory';
import StorefrontShell from './StorefrontShell';

export interface StorefrontProps { product?: PublicProduct | null; canonical?: string | null; demo?: boolean }

export default function Storefront({ product, canonical, demo = false }: StorefrontProps) {
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const reveal = useRef<(() => void) | undefined>(undefined);
  useLayoutEffect(() => {
    if (!loading) { reveal.current?.(); reveal.current = undefined; }
  }, [loading]);
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    setLoading(true);
    import('../runtime/mvp-runtime').then(({ initializeMVP }) => {
      if (!controller.signal.aborted) return initializeMVP({ demo, signal: controller.signal });
    }).then(present => {
      if (!controller.signal.aborted) { reveal.current = present; setLoading(false); }
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) { console.error('STACK initialization', error); setFailed(true); setLoading(false); }
    });
    return () => { controller.abort(); reveal.current = undefined; };
  }, [demo]);
  const title = product ? `${product.modelo} ${product.sku} | STACK` : 'STACK | Compra y vende tecnología';
  const description = product
    ? `${product.modelo} · Grado ${product.clasificacion} · ${product.estado}. Precio $${product.precio_publicacion} MXN.`
    : 'Cotiza tu equipo, agenda una visita y encuentra tecnología en STACK.';
  const structuredData = product && canonical ? {
    '@context': 'https://schema.org', '@type': 'Product', name: product.modelo,
    sku: product.sku, image: product.imagenes,
    offers: { '@type': 'Offer', price: product.precio_publicacion, priceCurrency: 'MXN',
      availability: product.estado === 'Stock' ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock', url: canonical },
  } : null;
  return <>
    <Head>
      <title>{title}</title><meta name="description" content={description} />
      {demo && <meta name="robots" content="noindex, nofollow" />}
      <meta name="theme-color" content="#ffffff" />
      <meta property="og:title" content={title} /><meta property="og:description" content={description} />
      <link rel="icon" href="/assets/favicon.svg" type="image/svg+xml" />
      {canonical && <link rel="canonical" href={canonical} />}
      {structuredData && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }} />}
    </Head>
    <div className="storefront-surface" data-loading={loading} inert={loading} aria-busy={loading}>
    <StorefrontShell>
      {product ? <article className="section-wrap"><h1>{product.modelo}</h1><p>{description}</p><p>{product.especificaciones?.resumen}</p><a href="/#equipos">Ver catálogo</a></article>
        : <div className="mx-auto max-w-5xl px-6 py-20" role="status"><p className="text-sm font-medium text-stack-blue">STACK</p><h1 className="mt-3 text-3xl font-semibold">Compra y vende tecnología.</h1><p className="mt-4 text-gray-600">Cargando catálogo…</p></div>}
    </StorefrontShell>
    </div>
    <div className={`storefront-loading${loading ? '' : ' is-ready'}`} role={loading ? 'status' : undefined} aria-hidden={!loading}>
      <span className="storefront-loading-brand"><img src="/assets/brand/vector/stack-horizontal-core-on-light.svg" width="190" height="61" alt="STACK" /></span>
      <span className="storefront-loading-descriptor">TECNOLOGÍA PREMIUM</span>
      <span className="storefront-loading-label">Cargando tu próxima historia…</span>
      <span className="storefront-skeleton" aria-hidden="true"><i className="sk-hero" /><i className="sk-row"><i /><i /><i /></i></span>
    </div>
    {failed && <div role="alert" className="fixed inset-x-4 bottom-4 z-50 rounded-xl bg-white p-6 shadow-lg"><p>No pudimos cargar STACK.</p><button className="mt-3 rounded-lg bg-stack-blue px-4 py-2 text-white" onClick={() => window.location.reload()}>Reintentar</button></div>}
  </>;
}
