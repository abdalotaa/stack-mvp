import type { ReactNode } from 'react';

// React renders the shell and the interaction module renders inside view mounts.
export default function StorefrontShell({ children }: { children?: ReactNode }) {
  return <>

  <a className="skip-link" href="#page">Saltar al contenido</a>
  <aside className="proposal-bar" aria-label="Seleccionar propuesta">
    <span className="review-label">STACK <span>/ Propuestas de landing</span></span>
    <div className="proposal-tabs" role="tablist" aria-label="Propuestas">
      <button role="tab" data-theme="premium">01 Premium</button>
      <button role="tab" data-theme="catalogo">02 Catálogo</button>
      <button role="tab" data-theme="circular">03 Circular</button>
      <button role="tab" data-theme="transparencia">04 Transparencia</button>
    </div>
    <span className="mock-label">MOCK · Datos ilustrativos</span>
  </aside>
  <header className="site-header">
    <a className="logo" href="#" aria-label="STACK inicio"><img className="stack-brand-logo" src="/assets/brand/vector/stack-horizontal-core-on-light.svg" width="190" height="61" alt="STACK" /><span className="stack-brand-tagline" aria-hidden="true"><img src="/assets/brand/vector/stack-tagline-on-light.svg" width="190" height="61" alt="" /></span></a>
    <nav aria-label="Principal"><a href="#equipos">Comprar un equipo</a><button data-sell>Vender mi equipo</button><a href="#trade-in">Trade In</a><a href="#proceso">Cómo funciona</a></nav>
    <div className="header-tools"><button className="icon-button" id="search-toggle" title="Buscar equipos" aria-label="Buscar equipos"><i data-lucide="search"></i></button><button className="header-quote" data-sell>Vender mi equipo</button><button className="icon-button mobile-menu" id="menu-toggle" title="Abrir menú" aria-label="Abrir menú" aria-expanded={false}><i data-lucide="menu"></i></button></div>
  </header>
  <main id="page">{children}</main>
  <main id="quote-page" hidden={true}></main>
  <main id="request-page" hidden={true}></main>
  <main id="product-page" hidden={true}></main>
  <main id="admin-page" hidden={true}></main>
  <main id="legal-page" hidden={true}></main>
  <footer className="site-footer">
    <div className="footer-inner">
      <div className="footer-main">
        <div className="footer-brand"><a className="footer-logo" href="#" aria-label="STACK inicio"><img className="stack-brand-logo" src="/assets/brand/vector/stack-horizontal-on-black.svg" width="190" height="61" alt="STACK · Tecnología Premium" /></a><p>Buenas historias.<br/>Mejores equipos.</p></div>
        <nav className="footer-nav" aria-label="Explorar STACK"><h3>Explora STACK</h3><a href="#equipos">Comprar un equipo</a><button data-sell>Vender mi equipo</button><a href="#trade-in">Trade-In</a><a href="#proceso">Cómo funciona</a></nav>
        <div className="footer-contact"><h3>Hablemos</h3><a className="footer-whatsapp" data-footer-whatsapp href="https://wa.me/525646746029" target="_blank" rel="noopener noreferrer"><span>WhatsApp<span className="footer-phone" data-footer-phone>56 4674 6029</span></span><i data-lucide="arrow-up-right"></i></a><a className="footer-social" href="https://www.facebook.com/p/STACK-Tecnolog%C3%ADa-premium-61588497751779/" target="_blank" rel="noopener noreferrer" aria-label="STACK en Facebook"><i data-lucide="facebook"></i><span>Encuéntranos en Facebook</span><i data-lucide="arrow-up-right"></i></a></div>
      </div>
      <div className="footer-bottom"><small>Concepto visual · Inventario, precios y condiciones de ejemplo.</small><a href="#privacidad">Privacidad y condiciones<i data-lucide="arrow-up-right"></i></a></div>
      <div className="footer-wordmark" aria-hidden="true">STACK<span className="footer-wordmark-dot"></span></div>
    </div>
  </footer>
  <nav className="mobile-bar" aria-label="Acciones rápidas"><button className="primary" data-sell>Vender mi equipo</button><a className="mobile-bar-whatsapp" data-mobile-whatsapp href="https://wa.me/525646746029" target="_blank" rel="noopener noreferrer"><i data-lucide="message-circle"></i><span>WhatsApp</span></a></nav>
  <a className="whatsapp-float" data-float-whatsapp href="https://wa.me/525646746029" target="_blank" rel="noopener noreferrer" aria-label="Chatear por WhatsApp con STACK" title="Chatear por WhatsApp"><i data-lucide="message-circle"></i></a>
  <dialog id="modal"><button className="icon-button close" aria-label="Cerrar"><i data-lucide="x"></i></button><div id="modal-content"></div></dialog>


  </>;
}
