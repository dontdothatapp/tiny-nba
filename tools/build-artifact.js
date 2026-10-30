// Builds the pages of the Tiny Hoops artifact into dist/artifact/: the game
// and the players review page, each one file with its code bundled in and
// three.js still loaded from the CDN. The sounds and their review page go up
// as they are in sounds/.
//
//   npm run artifact
//
// Publish dist/artifact/index.html as the artifact's page and
// dist/artifact/players/index.html as players/index.html.

import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = new URL('../', import.meta.url);
const OUT = new URL('../dist/artifact/', import.meta.url);
const THREE = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';

// The artifact adds its own charset and viewport tags.
const HEAD = `<title>Tiny Hoops</title>
<meta name="claude:viewport-fit-sides" content="cover">
<meta name="description" content="A tiny, weird basketball game for phone and desktop. Shots are slot machines.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fredoka:wght@400;500;600&family=Pixelify+Sans:wght@500;700&display=swap">`;

const read = (path) => readFileSync(new URL(path, ROOT), 'utf8');

// One minified module, with three.js pointed at the CDN (the pages have no
// import map).
async function bundle(options) {
  const { outputFiles } = await build({ bundle: true, format: 'esm', minify: true, external: ['three'], write: false, ...options });
  const js = outputFiles[0].text.replaceAll('from"three"', `from"${THREE}"`).trim();
  if (js.includes('"three"') || /<\/script/i.test(js)) throw new Error('The bundle still imports "three" or would end its script tag early');
  return js;
}

// The game: the stylesheet, the markup between the app markers in
// index.html, and src/main.js with everything it imports.
const index = read('index.html');
const START = '<!-- app:start -->';
const app = index.slice(index.indexOf(START) + START.length, index.indexOf('<!-- app:end -->')).trim();
const game = await bundle({ entryPoints: [fileURLToPath(new URL('src/main.js', ROOT))] });
const page = `${HEAD}\n<style>\n${read('style.css').trimEnd()}\n</style>\n${app}\n<script type="module">\n${game}\n</script>\n`;

// The players page: its inline module bundled in place, the import map gone.
let players = read('players/index.html');
const OPEN = '<script type="module">\n';
const m = players.match(/<script type="module">\n([\s\S]*?)<\/script>/);
const code = await bundle({ stdin: { contents: m[1], resolveDir: fileURLToPath(new URL('players/', ROOT)), loader: 'js' } });
const from = m.index + OPEN.length;
players = players.slice(0, from) + code + '\n' + players.slice(from + m[1].length);
players = players.replace(/<script type="importmap">[\s\S]*?<\/script>\n/, '');

mkdirSync(new URL('players/', OUT), { recursive: true });
writeFileSync(new URL('index.html', OUT), page);
writeFileSync(new URL('players/index.html', OUT), players);
console.log(`dist/artifact/index.html ${(page.length / 1024).toFixed(0)} KB, dist/artifact/players/index.html ${(players.length / 1024).toFixed(0)} KB`);
