import type { AppProps } from 'next/app';
import '../src/styles/styles.css';
import '../src/styles/motion.css';
import '../src/styles/quote.css';
import '../src/styles/brands.css';
import '../src/styles/studio.css';
import '../src/styles/premium.css';
import '../src/styles/mvp.css';
import '../src/styles/dashboard.css';
import '../src/styles/globals.css';

export default function App({ Component, pageProps }: AppProps) {
  return <Component {...pageProps} />;
}
