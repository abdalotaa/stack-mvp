import type { GetServerSideProps } from 'next';
import Storefront, { type StorefrontProps } from '../../src/components/Storefront';
import type { PublicProduct } from '../../src/types/inventory';
import { publicProduct, isLive } from '../../src/server/api';

export const getServerSideProps: GetServerSideProps<StorefrontProps> = async ({ params }) => {
  const slug = String(params?.slug || '');
  const product = await publicProduct(slug) as PublicProduct | null;
  if (isLive && !product) return { notFound: true };
  const origin = process.env.PUBLIC_ORIGIN;
  return { props: { product, canonical: origin ? `${origin.replace(/\/$/, '')}/equipos/${encodeURIComponent(slug)}` : null } };
};
export default Storefront;
