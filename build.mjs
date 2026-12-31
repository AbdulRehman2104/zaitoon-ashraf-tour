// Packs everything in src/ into ONE offline HTML file.   Usage:  node build.mjs [output.html]
import { readFileSync as rd, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const root = dirname(fileURLToPath(import.meta.url)), src = p => join(root, 'src', p);
const out = process.argv[2] || join(root, 'Zaitoon-Ashraf-Tour.html');
const text = p => rd(src(p), 'utf8');
const uri = p => `data:image/${p.endsWith('.png') ? 'png' : 'jpeg'};base64,${rd(src(p)).toString('base64')}`;

let data = text('js/tour-data.js');
const used = [...data.matchAll(/image:\s*"photos\/([^"]+)\.js"/g)].map(m => m[1]);
for (const n of used) if (!existsSync(src(`photos/${n}.jpg`))) throw new Error(`Missing photo: src/photos/${n}.jpg`);
data = data.replace(/"((?:thumbs|img)\/[^"]+\.(?:jpg|png))"/g, (_, p) => `"${uri(p)}"`);
// The first photo and the program come first, so the home screen shows at once; the other photos follow behind it.
const photos = used.map(n => `(window.TOUR_PHOTOS = window.TOUR_PHOTOS || {})["photos/${n}.js"] = "${uri(`photos/${n}.jpg`)}";`);

// Full-size photos: src/hd/<place>/<row><column>.jpg. They come last in the file; the light photo of the place is shown until they are read.
const sharp = existsSync(src('hd')) ? readdirSync(src('hd')).filter(n => used.includes(n)) : [];
const hd = sharp.map(n => {
  const files = readdirSync(src(`hd/${n}`)).sort();
  if (files.length !== 32) throw new Error(`src/hd/${n} should have 32 pieces, it has ${files.length}`);
  return `  <script type="text/plain" id="hd-${n}">${files.map(f => rd(src(`hd/${n}/${f}`)).toString('base64')).join(',')}</script>`;
}).join('\n');

const css = ['css/fonts.css', 'css/base.css', 'css/tour3d.css'].map(p => `  <style>\n${text(p)}</style>`).join('\n');
const js = [`window.TOUR_PACKED = true;${sharp.length ? ' window.TOUR_HD = { cols: 8, rows: 4, w: 1488, h: 992 };' : ''}`, photos[0], text('js/viewer.js'), data, text('js/tour.js'), text('js/building.js'), text('js/kiosk.js'), ...photos.slice(1)].map(c => `  <script>\n${c}\n</script>`).join('\n');
const html = text('index.html').replace('  <!-- build:css -->', () => css).replace('  <!-- build:js -->', () => js + (hd ? '\n' + hd : ''));
const online = html.replace(/http:\/\/www\.w3\.org\/\S+/g, '').match(/(?:src|href)=["']https?:[^"']+|url\(https?:[^)]+/g);
if (online) throw new Error('Online links found, the tour would not work offline: ' + online.join(', '));
writeFileSync(out, html);
console.log(`${out}  ${(html.length / 1048576).toFixed(1)} MB, ${used.length} photos, ${sharp.length} of them full size`);
