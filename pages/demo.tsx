import Storefront from '../src/components/Storefront';

// The explicit demo never reads or writes Supabase. Existing browser test data
// remains in its original localStorage namespace.
export default function Demo() {
  return <Storefront demo />;
}
