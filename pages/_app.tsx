import type { AppProps } from 'next/app';
import { DM_Sans, Manrope } from 'next/font/google';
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

const bodyFont = DM_Sans({ subsets: ['latin'], display: 'swap' });
const headingFont = Manrope({ subsets: ['latin'], display: 'swap' });

export default function App({ Component, pageProps }: AppProps) {
  return <><style jsx global>{`:root { --font-body: ${bodyFont.style.fontFamily}; --font-heading: ${headingFont.style.fontFamily}; }`}</style><Component {...pageProps} /></>;
}
