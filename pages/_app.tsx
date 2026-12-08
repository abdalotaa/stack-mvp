import type { AppProps } from 'next/app';
import { Montserrat } from 'next/font/google';
import '../src/styles/styles.css';
import '../src/styles/motion.css';
import '../src/styles/quote.css';
import '../src/styles/brands.css';
import '../src/styles/studio.css';
import '../src/styles/premium.css';
import '../src/styles/mvp.css';
import '../src/styles/dashboard.css';
import '../src/styles/globals.css';
import '../src/styles/footer.css';
import '../src/styles/landing-refinements.css';
import '../src/styles/not-found.css';
import '../src/styles/product-actions.css';
import '../src/styles/customer-experience.css';
import '../src/styles/brand-identity.css';
import '../src/styles/panel.css';
import '../src/styles/device-selector.css';
import '../src/styles/admin-auth.css';
import '../src/styles/offer-focus.css';
import '../src/styles/promotions.css';

// One family for the whole brand: the logo and the social pieces are set in Montserrat.
const brandFont = Montserrat({ subsets: ['latin'], display: 'swap' });

export default function App({ Component, pageProps }: AppProps) {
  return <><style jsx global>{`:root { --font-body: ${brandFont.style.fontFamily}; --font-heading: ${brandFont.style.fontFamily}; --font-panel: ${brandFont.style.fontFamily}; }`}</style><Component {...pageProps} /></>;
}
