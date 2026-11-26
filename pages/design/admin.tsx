import Head from 'next/head';
import AdminProposal from '../../src/design/admin/AdminProposal';

// Propuesta de rediseño del panel. Solo usa datos de ejemplo en memoria; el
// panel real sigue en /#admin y /demo#admin.
export default function DesignAdmin() {
  return <>
    <Head>
      <title>Propuesta de panel | STACK</title>
      <meta name="robots" content="noindex, nofollow" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <link rel="icon" href="/assets/favicon.svg" type="image/svg+xml" />
    </Head>
    <AdminProposal />
  </>;
}
