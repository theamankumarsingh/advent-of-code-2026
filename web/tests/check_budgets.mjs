#!/usr/bin/env node
// Budget gate for the static site. Reads only web/dist (run after `npm run build`).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(WEB, 'dist');
const errors = [];
let checks = 0;

const fail = (msg) => errors.push(msg);
const ok = (label, value) => {
  checks++;
  console.log(`  ok  ${label} (${value})`);
};
const kb = (bytes) => `${(bytes / 1024).toFixed(2)} KB`;
const gzSize = (file) => zlib.gzipSync(fs.readFileSync(file), { level: 9 }).length;
const bytesOf = (text) => Buffer.byteLength(text, 'utf8');

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

if (!fs.existsSync(DIST)) {
  console.error('Missing web/dist — run `npm run build` before the budget gate.');
  process.exit(1);
}

const allFiles = walk(DIST);
const rel = (f) => path.relative(DIST, f).split(path.sep).join('/');
const htmlFiles = allFiles.filter((f) => f.endsWith('.html'));
const cssFiles = allFiles.filter((f) => f.endsWith('.css'));
const fontFiles = allFiles.filter((f) => /\.(woff2?|ttf|otf)$/i.test(f));
const jsFiles = allFiles.filter((f) => f.endsWith('.js'));
const indexHtml = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');

const scriptTags = (html) =>
  [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].map((m) => ({
    attrs: m[1],
    body: m[2],
  }));
const linkTags = (html) =>
  [...html.matchAll(/<link\b([^>]*?)\/?>/gi)].map((m) => m[1]);
const attr = (tag, name) =>
  (tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, 'i')) || [])[1] ?? '';

/* ---------- Homepage JavaScript ---------- */
const executableInline = scriptTags(indexHtml).filter(({ attrs }) => {
  const type = attr(attrs, 'type').toLowerCase();
  return !['application/ld+json', 'application/json'].includes(type);
});
const externalHomeScripts = scriptTags(indexHtml).filter(({ attrs }) => attr(attrs, 'src'));
const homeJsGz =
  executableInline.reduce((sum, s) => sum + zlib.gzipSync(bytesOf(s.body), { level: 9 }).length, 0) +
  externalHomeScripts.reduce((sum, s) => {
    const src = attr(s.attrs, 'src').replace(/^\/advent-of-code-2026\//, '');
    const file = path.join(DIST, src);
    return sum + (fs.existsSync(file) ? gzSize(file) : 0);
  }, 0);
if (homeJsGz !== 0) fail(`Homepage executable JavaScript is ${homeJsGz} bytes gz; must be 0`);
else ok('Homepage JavaScript', '0 bytes gz');

/* ---------- Shared CSS ---------- */
if (cssFiles.length !== 1) {
  fail(`Expected exactly one shared CSS file; found ${cssFiles.length}: ${cssFiles.map(rel).join(', ')}`);
} else {
  const cssGz = gzSize(cssFiles[0]);
  if (cssGz > 12 * 1024) fail(`Shared CSS is ${kb(cssGz)} gz; budget is 12 KB`);
  else ok('Shared CSS (1 stylesheet, gzipped)', kb(cssGz));
  const cssName = path.basename(cssFiles[0]);
  const pagesMissingCss = htmlFiles.filter(
    (f) => !fs.readFileSync(f, 'utf8').includes(cssName),
  );
  if (pagesMissingCss.length) {
    fail(`Pages without shared stylesheet: ${pagesMissingCss.map(rel).join(', ')}`);
  }
  for (const f of htmlFiles) {
    const html = fs.readFileSync(f, 'utf8');
    if (/<style\b/i.test(html)) fail(`${rel(f)} contains an inline <style> block`);
    if (/@import\b/i.test(html)) fail(`${rel(f)} contains a CSS @import`);
  }
}

/* ---------- Fonts ---------- */
const fontBytes = fontFiles.reduce((sum, f) => sum + fs.statSync(f).size, 0);
if (fontFiles.length !== 1) fail(`Expected exactly one font file; found ${fontFiles.length}`);
else if (fontBytes > 40 * 1024) fail(`Font is ${kb(fontBytes)}; budget is 40 KB`);
else ok('Self-hosted font (1 file)', kb(fontBytes));

const fontPreload = linkTags(indexHtml).find(
  (tag) => /rel\s*=\s*["']preload["']/i.test(tag) && /as\s*=\s*["']font["']/i.test(tag),
);
if (!fontPreload) fail('Homepage is missing a <link rel="preload" as="font"> tag');
else {
  const href = attr(fontPreload, 'href');
  const file = path.join(DIST, href.replace(/^\/advent-of-code-2026\//, ''));
  if (!fs.existsSync(file)) fail(`Preloaded font does not exist: ${href}`);
  else if (fontFiles.length === 1) ok('Font preload resolves to emitted woff2', href);
}

/* ---------- Transfer budgets ---------- */
const linkedLocalAssets = (html, pageFile) => {
  const assets = new Set([pageFile]);
  const addUrl = (url) => {
    if (!url || /^(https?:|data:|mailto:|#)/i.test(url)) return;
    const clean = url.split('#')[0].split('?')[0];
    if (!clean) return;
    let file;
    if (clean.startsWith('/advent-of-code-2026/')) {
      file = path.join(DIST, clean.replace('/advent-of-code-2026/', ''));
    } else if (clean.startsWith('/')) {
      file = path.join(DIST, clean.slice(1));
    } else {
      file = path.resolve(path.dirname(pageFile), clean);
    }
    if (fs.existsSync(file) && fs.statSync(file).isFile()) assets.add(file);
  };
  for (const tag of linkTags(html)) {
    const relAttr = attr(tag, 'rel');
    if (/(stylesheet|icon|preload|modulepreload)/i.test(relAttr)) addUrl(attr(tag, 'href'));
  }
  for (const tag of scriptTags(html)) addUrl(attr(tag.attrs, 'src'));
  for (const m of html.matchAll(/<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) addUrl(m[1]);
  return [...assets];
};
const transferGz = (file, html) => {
  const assets = linkedLocalAssets(html, file);
  return assets.reduce((sum, asset) => sum + gzSize(asset), 0);
};

const homeTransfer = transferGz(path.join(DIST, 'index.html'), indexHtml);
if (homeTransfer > 120 * 1024) fail(`Homepage transfer is ${kb(homeTransfer)} gz; budget is 120 KB`);
else ok('Homepage transfer (gzipped)', kb(homeTransfer));

const dayTransfers = [];
for (let day = 1; day <= 12; day++) {
  const file = path.join(DIST, 'days', String(day), 'index.html');
  if (!fs.existsSync(file)) {
    fail(`Missing day page: days/${day}/index.html`);
    continue;
  }
  const html = fs.readFileSync(file, 'utf8');
  const size = transferGz(file, html);
  dayTransfers.push({ day, size });
  if (size > 100 * 1024) fail(`Day ${day} transfer is ${kb(size)} gz; budget is 100 KB`);
}
if (dayTransfers.length === 12) {
  const max = dayTransfers.reduce((a, b) => (b.size > a.size ? b : a));
  ok('Max day page transfer (gzipped)', `${kb(max.size)} (Day ${max.day})`);
}

/* ---------- Extra JavaScript / browser runner ---------- */
let strayJsGz = 0;
let strayCount = 0;
for (const file of htmlFiles) {
  const html = fs.readFileSync(file, 'utf8');
  const relative = rel(file);
  for (const script of scriptTags(html)) {
    const type = attr(script.attrs, 'type').toLowerCase();
    if (type !== 'module' || attr(script.attrs, 'src')) continue;
    // The copy-button enhancement is the only allowed inline module.
    if (script.body.includes('data-copy-target')) continue;
    strayCount++;
    strayJsGz += zlib.gzipSync(script.body, { level: 9 }).length;
    fail(`Unexpected inline module script on ${relative}`);
  }
}
const runnerJsFiles = jsFiles.filter((f) => rel(f) === 'scripts/runner.js');
for (const f of jsFiles) {
  if (rel(f) !== 'scripts/runner.js') {
    strayCount++;
    strayJsGz += gzSize(f);
    fail(`Unexpected JavaScript asset: ${rel(f)}`);
  }
}
if (strayJsGz > 8 * 1024) fail(`Stray JavaScript is ${kb(strayJsGz)} gz; budget is 8 KB`);
else ok(`Widget/extraneous JS total (${strayCount} scripts, gzipped)`, kb(strayJsGz));

if (runnerJsFiles.length !== 1) {
  fail(`Expected exactly one browser runner script scripts/runner.js; found ${runnerJsFiles.length}`);
} else {
  const runnerGz = gzSize(runnerJsFiles[0]);
  if (runnerGz > 12 * 1024) fail(`Browser runner JS is ${kb(runnerGz)} gz; budget is 12 KB`);
  else ok('Browser runner JS (gzipped)', kb(runnerGz));
}

const homeWidgetMarkers = ['day2-rotor', 'day7-explorer', 'day8-seed', 'viz-card'].filter((marker) =>
  indexHtml.includes(marker),
);
if (homeWidgetMarkers.length) fail(`Homepage contains removed visualizer markup: ${homeWidgetMarkers.join(', ')}`);

/* ---------- Third-party runtime requests ---------- */
const RED_FLAGS = [
  /fonts\.googleapis\.com/i,
  /fonts\.gstatic\.com/i,
  /googletagmanager\.com/i,
  /google-analytics\.com/i,
  /cdn\.jsdelivr\.net/i,
  /unpkg\.com/i,
  /cdnjs\.cloudflare\.com/i,
  /plausible\.io/i,
  /matomo/i,
];
for (const f of allFiles) {
  if (!/\.(html|css|js)$/i.test(f)) continue;
  const content = fs.readFileSync(f, 'utf8');
  for (const flag of RED_FLAGS) {
    if (flag.test(content)) fail(`${rel(f)} matches forbidden third-party pattern ${flag}`);
  }
  if (f.endsWith('.css')) {
    for (const m of content.matchAll(/url\(\s*["']?(https?:)?\/\//gi)) {
      fail(`${rel(f)} loads a remote asset: ${m[0]}`);
    }
    for (const m of content.matchAll(/@import\s+(?:url\()?["']?(https?:)?\/\//gi)) {
      fail(`${rel(f)} imports remote CSS: ${m[0]}`);
    }
  }
  if (f.endsWith('.html')) {
    const tagsToCheck = [...content.matchAll(/<(script|link|img|source|video|audio|iframe|object|embed)\b[^>]*>/gi)];
    for (const m of tagsToCheck) {
      const tag = m[0];
      const name = m[1].toLowerCase();
      const urlAttrs = ['src', 'href', 'data', 'poster'];
      for (const a of urlAttrs) {
        const u = attr(tag, a);
        if (!u) continue;
        if (name === 'link' && !/stylesheet|preload|icon|modulepreload|manifest/i.test(attr(tag, 'rel'))) continue;
        if (/^(https?:)?\/\//i.test(u)) fail(`${rel(f)} loads remote <${name} ${a}="${u}">`);
      }
    }
  }
  if (f.endsWith('.js') || f.endsWith('.html')) {
    for (const pat of [/\bfetch\s*\(/, /\bXMLHttpRequest\b/, /\bWebSocket\b/, /\bEventSource\b/]) {
      if (pat.test(content)) {
        // Inline widget data means there is no reason to use network APIs.
        if (f.endsWith('.js') || scriptTags(content).some(({ body }) => pat.test(body))) {
          fail(`${rel(f)} contains runtime network API ${pat}`);
        }
      }
    }
  }
}
checks++;
console.log('  ok  Third-party runtime requests (0 found)');

/* ---------- Total site ---------- */
const totalBytes = allFiles.reduce((sum, f) => sum + fs.statSync(f).size, 0);
if (totalBytes > 2 * 1024 * 1024) fail(`Total site is ${kb(totalBytes)}; budget is 2 MB`);
else ok('Total deployed site (uncompressed)', kb(totalBytes));

/* ---------- Required public assets ---------- */
for (const asset of ['favicon.svg', 'og-image.png', '.nojekyll']) {
  if (!fs.existsSync(path.join(DIST, asset))) fail(`Missing public asset in dist: ${asset}`);
}

if (errors.length) {
  console.error(`\nFAIL budget gate — ${errors.length} issue(s):`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}
console.log(`\nPASS budget gate: ${checks} checks across ${allFiles.length} deployed files`);
