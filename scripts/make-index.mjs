/* Builds public/app/index.html from the Body Map single file (body-map.html): adds the server connection before the app's scripts.
   Usage: node scripts/make-index.mjs path/to/body-map.html */
import fs from 'node:fs';
const src = process.argv[2] || 'body-map.html';
let html = fs.readFileSync(src, 'utf8');
const tag = '<script src="/elva-backend.js"></script>\n';
if (!html.includes('/elva-backend.js')) {
  const i = html.indexOf('<script');
  if (i < 0) throw new Error('No <script> found in ' + src);
  html = html.slice(0, i) + tag + html.slice(i);
}
if (!/<!doctype html>/i.test(html)) html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"></head><body>\n' + html + '\n</body></html>';
html = html.replace(/https:\/\/[a-z0-9-]+\.netlify\.app\/#build-body-map/g, '/#build-body-map');
fs.mkdirSync('public/app',{recursive:true}); fs.writeFileSync('public/app/index.html', html);
console.log('public/app/index.html written (' + html.length + ' bytes)');
