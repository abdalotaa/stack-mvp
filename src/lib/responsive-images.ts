import manifest from './image-manifest.json';

const assets: Record<string, { width: number; height: number; variants: { width: number; src: string }[] }> = manifest;

/** Only transforms known bundled assets, never remote inventory URLs or uploads. */
export function imageAttributes(source: string, sizes = '(max-width: 760px) 90vw, 640px') {
  const key = source.startsWith('assets/') ? `/${source}` : source;
  const asset = assets[key];
  if (!asset) return `src="${source}"`;
  const fallback = asset.variants.find(v => v.width >= 640) || asset.variants.at(-1)!;
  return `src="${fallback.src}" srcset="${asset.variants.map(v => `${v.src} ${v.width}w`).join(', ')}" sizes="${sizes}" width="${asset.width}" height="${asset.height}" decoding="async"`;
}

export function setResponsiveImage(image: HTMLImageElement, source: string, sizes = '(max-width: 760px) 90vw, 900px') {
  const asset = assets[source.startsWith('assets/') ? `/${source}` : source];
  image.removeAttribute('srcset');
  image.removeAttribute('sizes');
  if (!asset) { image.src = source; return; }
  image.sizes = sizes;
  image.srcset = asset.variants.map(v => `${v.src} ${v.width}w`).join(', ');
  image.width = asset.width;
  image.height = asset.height;
  image.decoding = 'async';
  image.src = (asset.variants.find(v => v.width >= 640) || asset.variants.at(-1)!).src;
}
