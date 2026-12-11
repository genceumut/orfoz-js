// Builds orfoz.min.js from orfoz.js and fails if it is 25 000 bytes or more.
// Debug-only code sits in `DEBUG:` labelled statements and is dropped here.
import { transform } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const LIMIT = 25000;
const fail = (msg) => {
  console.error(`build: ${msg}`);
  process.exit(1);
};

const src = readFileSync('orfoz.js', 'utf8');
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const inCode = (src.match(/const VERSION = '([^']+)'/) || [])[1];
if (inCode !== version) fail(`VERSION in orfoz.js is ${inCode}, package.json says ${version}`);
if (!src.includes(`orfoz.js v${version}`)) fail(`the header comment of orfoz.js does not say v${version}`);

// Internal state properties, shortened in the minified build. Only names that never
// meet a DOM or browser API object belong here.
const INTERNAL = `on armed photoDone photoT photoOut frozen card prev surfA inSight dirty bub
  sp st face tilt kick still mode surf breath bubT recoil aim reload dist
  hideAt alpha anim shake side spot fast dur wa cd fx fy mx my vx vy el ox oy rt ph big
  suspended root fill fire dlg bd btn`.split(/\s+/);

const { code } = await transform(src, {
  minify: true,
  target: 'es2020',
  charset: 'utf8',
  dropLabels: ['DEBUG'],
  mangleProps: new RegExp(`^(${INTERNAL.join('|')})$`),
  legalComments: 'none',
  banner: `/*! orfoz.js v${version} | MIT | github.com/genceumut/orfoz-js */`,
});
if (code.includes('SIGHT')) fail('debug code leaked into the minified build');

writeFileSync('orfoz.min.js', code);
const bytes = Buffer.byteLength(code);
console.log(`orfoz.min.js: ${bytes} bytes, ${gzipSync(code).length} gzipped (limit ${LIMIT})`);
if (bytes >= LIMIT) fail(`orfoz.min.js is ${bytes} bytes, over the ${LIMIT} byte budget`);
