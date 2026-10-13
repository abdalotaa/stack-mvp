const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');

// Keep the supplied originals; the storefront uses these reproducible derivatives.
(async () => {
  const root = path.join(__dirname, '../public/assets');
  const output = path.join(root, 'optimized');
  await fs.mkdir(output, { recursive: true });
  const manifest = {};
  let before = 0, after = 0;
  for (const name of await fs.readdir(root)) {
    if (!/\.(png|jpe?g)$/i.test(name)) continue;
    const source = path.join(root, name);
    const metadata = await sharp(source).metadata();
    const stem = path.parse(name).name;
    const widths = [320, 640, 1280].filter(w => w < metadata.width);
    widths.push(Math.min(metadata.width, 1280));
    const variants = [];
    for (const width of [...new Set(widths)]) {
      const file = `${stem}-${width}.webp`;
      const result = await sharp(source).rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 82 }).toFile(path.join(output, file));
      variants.push({ width, src: `/assets/optimized/${file}` });
      if (width === Math.min(metadata.width, 1280)) after += result.size;
    }
    before += (await fs.stat(source)).size;
    manifest[`/assets/${name}`] = { width: metadata.width, height: metadata.height, variants };
  }
  await fs.writeFile(path.join(__dirname, '../src/lib/image-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.log(JSON.stringify({ originalBytes: before, largestDerivativeBytes: after, reductionPercent: Math.round((1 - after / before) * 100) }));
})();
