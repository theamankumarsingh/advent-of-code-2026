#!/usr/bin/env node
// Static site checks: links, content honesty, assets, workflow, and accessibility.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.resolve(WEB, '..');
const DIST = path.join(WEB, 'dist');
const BASE = '/advent-of-code-2026/';
const errors = [];
let checks = 0;

const ok = (label, detail = '') => {
  checks++;
  console.log(`  ok  ${label}${detail ? ` (${detail})` : ''}`);
};
const fail = (msg) => errors.push(msg);

if (!fs.existsSync(DIST)) {
  console.error('Missing web/dist — run `npm run build` first.');
  process.exit(1);
}

const read = (file) => fs.readFileSync(file, 'utf8');
const rel = (file) => path.relative(DIST, file).split(path.sep).join('/');
const decode = (text) =>
  text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(Number(num)));
const stripTags = (html) =>
  decode(
    html
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  )
      .replace(/\s+/g, ' ')
      .trim();
const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return m ? (m[1] ?? m[2] ?? m[3] ?? '') : '';
};
const tags = (html, name) =>
  [...html.matchAll(new RegExp(`<${name}\\b([^>]*)>`, 'gi'))].map((m) => ({
    attrs: m[1],
    full: m[0],
  }));
const idsOf = (html) =>
  new Set([...html.matchAll(/\bid\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]));

const manifest = JSON.parse(read(path.join(WEB, 'src', 'data', 'solutions.json')));
const questions = JSON.parse(read(path.join(WEB, 'src', 'data', 'questions.json')));
const questionByDay = new Map(questions.days.map((q) => [q.day, q]));

/* ---------- Required files ---------- */
const requiredPages = [
  'index.html',
  '404.html',
  ...Array.from({ length: 12 }, (_, i) => `days/${i + 1}/index.html`),
];
for (const page of requiredPages) {
  if (!fs.existsSync(path.join(DIST, page))) fail(`Missing page ${page}`);
  else checks++;
}
console.log(`  ok  All required pages exist (${requiredPages.length} pages)`);

const allHtmlFiles = [];
(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith('.html')) allHtmlFiles.push(full);
  }
})(DIST);

const htmlByRel = new Map(allHtmlFiles.map((f) => [rel(f), read(f)]));

/* ---------- Internal links, assets and fragments ---------- */
function resolveLocal(url, fromFile) {
  if (!url || /^(https?:|mailto:|tel:|data:|javascript:)/i.test(url)) return null;
  if (url.startsWith('#')) {
    return { targetFile: fromFile, fragment: url.slice(1) };
  }
  const [beforeHash, fragment = ''] = url.split('#');
  const clean = beforeHash.split('?')[0];
  if (!clean) return { targetFile: fromFile, fragment };
  let pathname;
  if (clean.startsWith(BASE)) pathname = clean.slice(BASE.length);
  else if (clean.startsWith('/')) {
    fail(`Local URL does not use base ${BASE}: ${url} in ${rel(fromFile)}`);
    return null;
  } else {
    pathname = path.relative(DIST, path.resolve(path.dirname(fromFile), clean)).split(path.sep).join('/');
  }
  pathname = decodeURIComponent(pathname);
  let target = path.join(DIST, pathname);
  if (pathname === '' || pathname.endsWith('/')) target = path.join(target, 'index.html');
  if (!fs.existsSync(target)) return { missing: url, from: rel(fromFile) };
  return { targetFile: target, fragment };
}

const idCache = new Map();
const idSetFor = (file) => {
  if (!idCache.has(file)) idCache.set(file, idsOf(read(file)));
  return idCache.get(file);
};

let linkCount = 0;
for (const file of allHtmlFiles) {
  const html = read(file);
  const page = rel(file);
  const hrefTags = [
    ...tags(html, 'a'),
    ...tags(html, 'link'),
  ];
  for (const { attrs } of hrefTags) {
    const href = attr(attrs, 'href');
    if (!href) continue;
    linkCount++;
    const resolved = resolveLocal(href, file);
    if (!resolved) continue;
    if (resolved.missing) {
      fail(`Broken local link ${resolved.missing} in ${resolved.from}`);
      continue;
    }
    if (resolved.fragment) {
      if (!resolved.targetFile.endsWith('.html')) {
        fail(`Fragment on non-HTML target ${href} in ${page}`);
      } else if (!idSetFor(resolved.targetFile).has(resolved.fragment)) {
        fail(`Missing fragment #${resolved.fragment} for ${href} in ${page}`);
      }
    }
  }
  for (const name of ['script', 'img', 'source']) {
    for (const { attrs } of tags(html, name)) {
      const src = attr(attrs, 'src');
      if (!src) continue;
      linkCount++;
      const resolved = resolveLocal(src, file);
      if (resolved?.missing) fail(`Broken asset ${resolved.missing} in ${resolved.from}`);
    }
  }
  for (const { attrs } of tags(html, 'meta')) {
    if (attr(attrs, 'property') === 'og:image') {
      const url = attr(attrs, 'content');
      if (!url.startsWith('https://theamankumarsingh.github.io/advent-of-code-2026/')) {
        fail(`Unexpected og:image URL in ${page}: ${url}`);
      }
    }
  }
}
ok('Internal links, assets and fragments resolve', `${linkCount} URLs checked`);

/* ---------- Homepage content ---------- */
const home = htmlByRel.get('index.html');
const homeText = stripTags(home);
for (let day = 1; day <= 12; day++) {
  if (!home.includes(`href="${BASE}days/${day}/"`)) {
    fail(`Homepage missing link to Day ${day} page`);
  }
  if (!new RegExp(`class="[^"]*day-art--${day}[^"]*door__art`).test(home)) {
    fail(`Homepage Day ${day} door missing header art background`);
  }
  const expectedTitle = questionByDay.get(day)?.title ?? manifest.days[day - 1].title;
  if (!homeText.includes(expectedTitle)) {
    fail(`Homepage missing official Day ${day} title: ${expectedTitle}`);
  }
}
for (const status of ['open', 'cracked', 'sealed']) {
  const expectedCount = manifest.days.filter((d) => d.status === status).length;
  const actual = [...home.matchAll(new RegExp(`class="[^"]*\\bdoor--${status}\\b[^"]*"`, 'g'))].length;
  if (actual !== expectedCount) {
    fail(`Homepage ${status} doors: found ${actual}, expected ${expectedCount}`);
  }
}
const repo = manifest.repo;
for (const needle of [
  `${repo.daysComplete}<span class="stat__den">/${repo.totalDays}</span>`,
  `${repo.starsEarned}<span class="stat__den">/${repo.starsPossible}</span>`,
  `>${repo.scriptsCount}<`,
]) {
  if (!home.includes(needle)) fail(`Homepage missing expected content: ${needle}`);
}
for (const removed of [
  'Selected work',
  'At the workbench',
  'Three quiet notes',
  'Behind the scenes',
  'Open the calendar',
  'Static HTML, zero homepage JavaScript',
  'Filters use radio buttons',
  'Cracked open',
  'preview-network',
  'View on GitHub',
]) {
  if (homeText.includes(removed) || home.includes(removed)) {
    fail(`Homepage still contains removed content: ${removed}`);
  }
}
if (!homeText.includes('Partially open')) fail('Homepage missing Partially open wording');
for (const inputId of ['filter-all', 'filter-open', 'filter-cracked', 'filter-sealed']) {
  if (!home.includes(`id="${inputId}"`)) fail(`Homepage filter input missing: ${inputId}`);
  if (!home.includes(`for="${inputId}"`)) fail(`Homepage filter label missing: ${inputId}`);
}
if (!home.includes('id="snow-toggle"') || !home.includes('for="snow-toggle"')) {
  fail('Homepage snow toggle input/label missing');
}
if (home.includes('<code>5/12</code>')) fail('Homepage uses placeholder progress instead of real figures');
if (!home.includes('class="calendar-grid"') || !home.includes('hero-scene')) {
  fail('Homepage missing calendar or hero scene');
}
if (!home.includes('class="hero-scene__steam"')) fail('Homepage missing animated hero scene details');
const brandMatch = home.match(/<a class="brand"[\s\S]*?<\/a>/);
if (!brandMatch) fail('Homepage missing header brand');
else if (!brandMatch[0].includes('>Advent of Code<') || brandMatch[0].includes('Field Notes')) {
  fail('Header brand should say Advent of Code, not Field Notes');
}
if (!home.includes('class="github-icon"')) fail('Header GitHub link missing its logo');
if (home.includes('class="hero__actions"')) fail('Homepage hero should not have the redundant GitHub button');
ok('Homepage content, 12 doors, official titles, filters and snow toggle');

/* ---------- Manifest / data honesty ---------- */
const expectedLabels = { open: 'Door open', cracked: 'Partially open', sealed: 'Still sealed' };
for (const day of manifest.days) {
  if (day.statusLabel !== expectedLabels[day.status]) {
    fail(`Day ${day.day}: statusLabel=${day.statusLabel} expected ${expectedLabels[day.status]}`);
  }
  const q = questionByDay.get(day.day);
  if (!q) fail(`questions.json missing Day ${day.day}`);
  else if (q.title !== day.title) {
    fail(`Day ${day.day}: manifest title "${day.title}" != questions title "${q.title}"`);
  }
  for (const script of day.scripts) {
    if (script.verification.status !== 'verified') {
      fail(`Solved Day ${day.day} Part ${script.part} is not verified`);
    }
  }
}
ok('Manifest has verified answers, official titles, and consistent status labels');

/* ---------- Day pages ---------- */
for (const day of manifest.days) {
  const n = day.day;
  const page = `days/${n}/index.html`;
  const html = htmlByRel.get(page);
  const text = stripTags(html);
  const question = questionByDay.get(n);
  if (!html.includes(`<title>Day ${n} — ${day.title} ·`)) {
    fail(`${page}: title missing day/official title`);
  }
  if (!new RegExp(`<h1[^>]*>\\s*Day ${n}: ${day.title}\\s*</h1>`).test(html)) {
    fail(`${page}: missing h1 Day ${n}: ${day.title}`);
  }
  if (!html.includes(`class="day-art day-art--${n}"`)) fail(`${page}: missing header graphic`);
  if (!html.includes(`status-badge--${day.status}`) || !text.includes(day.statusLabel)) {
    fail(`${page}: status badge missing ${day.statusLabel}`);
  }
  if (!html.includes('class="day-nav"')) fail(`${page}: missing prev/next nav`);
  if (!html.includes('Input shape')) fail(`${page}: missing input shape section`);
  if (html.includes('<dt>Runtime</dt>')) fail(`${page}: still shows runtime in hero`);
  for (const forbidden of [
    'Verified at',
    'Last touched',
    'Verified at commit',
    'Verified output',
    'Ran in ',
    'VERIFIED',
    'class="stamp',
    'part-card__time',
  ]) {
    if (text.includes(forbidden) || html.includes(forbidden)) {
      fail(`${page}: still shows removed metadata: ${forbidden}`);
    }
  }
  if (n > 1 && !html.includes(`href="${BASE}days/${n - 1}/"`)) {
    fail(`${page}: missing previous day link`);
  }
  if (n < 12 && !html.includes(`href="${BASE}days/${n + 1}/"`)) {
    fail(`${page}: missing next day link`);
  }
  if (day.input.exists && day.input.path) {
    const expectedInputUrl = `https://github.com/theamankumarsingh/advent-of-code-2026/blob/main/${day.input.path
      .split('/')
      .map((part) => encodeURIComponent(part))
      .join('/')}`;
    if (!html.includes(`href="${expectedInputUrl}"`)) {
      fail(`${page}: missing link to input file ${day.input.path}`);
    }
  }

  const partMatches = [...html.matchAll(/<section class="day-part" id="part-(\d+)"/g)];
  if (partMatches.length !== question.parts.length) {
    fail(`${page}: found ${partMatches.length} part sections, expected ${question.parts.length}`);
  }
  for (let pi = 0; pi < partMatches.length; pi += 1) {
    const partNumber = Number(partMatches[pi][1]);
    const start = partMatches[pi].index;
    const end = pi + 1 < partMatches.length
      ? partMatches[pi + 1].index
      : html.indexOf('<section class="section-tight"', start);
    const partHtml = html.slice(start, end > start ? end : html.length);
    const partText = stripTags(partHtml);
    const qPart = question.parts.find((part) => part.part === partNumber);
    const script = day.scripts.find((item) => item.part === partNumber);

    if (!partHtml.includes('Problem statement')) {
      fail(`${page}: Part ${partNumber} missing Problem statement`);
    }
    const firstParagraph = qPart?.blocks.find((block) => block.type === 'p')?.text ?? '';
    const excerpt = firstParagraph.replace(/\s+/g, ' ').slice(0, 48);
    if (excerpt && !partText.includes(excerpt)) {
      fail(`${page}: Part ${partNumber} official problem text missing (${excerpt})`);
    }
    const iProblem = partHtml.indexOf('>Problem statement</h3>');
    const iApproach = partHtml.indexOf('>Approach</h3>');
    if (!partHtml.includes('Approach')) fail(`${page}: Part ${partNumber} missing Approach`);
    if (iProblem < 0 || iApproach < 0 || iProblem > iApproach) {
      fail(`${page}: Part ${partNumber} should show Problem statement before Approach`);
    }
    if (script) {
      if (!partHtml.includes('>Code &amp; output</h3>')) {
        fail(`${page}: Part ${partNumber} missing Code & output heading`);
      }
      const iCode = partHtml.indexOf('>Code &amp; output</h3>');
      if (iCode < iApproach) fail(`${page}: Part ${partNumber} should show Code after Approach`);
      if (!partHtml.includes('class="code-panel"')) fail(`${page}: Part ${partNumber} missing code panel`);
      if (!partHtml.includes(script.filename)) fail(`${page}: Part ${partNumber} missing filename ${script.filename}`);
      if (!partHtml.includes(script.githubUrl)) fail(`${page}: Part ${partNumber} missing solution file link`);
      if (!partHtml.includes('class="output-panel"')) fail(`${page}: Part ${partNumber} missing output panel`);
      if (!partText.includes(script.verification.output)) {
        fail(`${page}: Part ${partNumber} missing output ${script.verification.output}`);
      }
      if (!partHtml.includes(`data-run-script="${script.filename}"`)) {
        fail(`${page}: runner button missing for ${script.filename}`);
      }
      if (!partHtml.includes('class="complexity-card"') || !partText.includes('Complexity analysis')) {
        fail(`${page}: Part ${partNumber} missing complexity analysis`);
      }
    } else {
      if (!partHtml.includes('Still sealed')) fail(`${page}: Part ${partNumber} should be marked Still sealed`);
      if (!partHtml.includes('>Code &amp; output</h3>')) {
        fail(`${page}: Part ${partNumber} missing Code & output heading`);
      }
      if (partHtml.includes('class="code-panel"') || partHtml.includes('class="output-panel"')) {
        fail(`${page}: Part ${partNumber} sealed section must not show code or output`);
      }
    }
  }

  if (day.status === 'sealed') {
    if (!text.includes(`Nothing has been written for Day ${n} yet`)) {
      fail(`${page}: sealed page lacks honest sealed explanation`);
    }
    if (html.includes('class="code-panel') || html.includes('class="output-panel"')) {
      fail(`${page}: sealed page must not show code or output`);
    }
    if (!html.includes('sealed-day-card')) fail(`${page}: missing sealed-day card`);
    if (!html.includes('This door is still sealed, so there is no input file to measure yet.')) {
      fail(`${page}: sealed page missing no-input note`);
    }
    if (html.includes('id="day-run-data"') || html.includes('scripts/runner.js')) {
      fail(`${page}: sealed page should not load browser runner`);
    }
  } else {
    if (!html.includes(`id="day-run-data"`) || !html.includes('scripts/runner.js')) {
      fail(`${page}: missing browser runner data or script`);
    }
    if (!html.includes('class="run-btn"') || !html.includes('data-run-output')) {
      fail(`${page}: missing Run & time controls`);
    }
    for (const script of day.scripts) {
      if (!html.includes(`data-run-script="${script.filename}"`)) {
        fail(`${page}: runner button missing for ${script.filename}`);
      }
    }
    const partCards = [...html.matchAll(/<article class="part-card(?:\s|")/g)].length;
    if (partCards !== 2) fail(`${page}: expected 2 part cards, found ${partCards}`);
    const scriptCount = day.scripts.length;
    const codePanels = [...html.matchAll(/class="code-panel"/g)].length;
    if (codePanels !== scriptCount) {
      fail(`${page}: ${codePanels} code panels for ${scriptCount} solved scripts`);
    }
    if (!html.includes('Solution file')) fail(`${page}: missing solution file link label`);
    if (scriptCount < 2 && !text.includes('Still sealed')) {
      fail(`${page}: partial day must mark Part 2 still sealed`);
    }
    if (!html.includes('data-copy-target') && !html.includes('class="copy-btn"')) {
      fail(`${page}: missing copy button markup`);
    }
  }

  if (html.includes('class="viz-card"') || /id="(day2-rotor|day7-explorer|day8-seed)"/.test(html)) {
    fail(`${page}: visualizer sections should be removed for consistent day-page format`);
  }
}

// Specific day content checks.
const d2 = htmlByRel.get('days/2/index.html');
if (!/higher|rises|not lower/i.test(stripTags(d2))) {
  fail('Day 2 explanation must honestly note the grouped total is higher');
}
const d3 = htmlByRel.get('days/3/index.html');
if (!d3.includes('1284') || !d3.includes('class="output-panel"')) {
  fail('Day 3 page missing cached Part 2 result 1284 output');
}
ok('All 12 day pages, consistent per-part format, honest sealed/partial states, code and outputs');

/* ---------- 404 ---------- */
const nf = htmlByRel.get('404.html');
if (!nf.includes('This door fell off the calendar.')) fail('404 page missing headline');
if (!nf.includes(`href="${BASE}"`) || !nf.includes(`href="${BASE}#calendar"`)) {
  fail('404 page missing home/calendar links');
}
if (!nf.includes('for="snow-toggle"')) fail('404 snowman should toggle snow');
ok('404 page content');

/* ---------- Workflow ---------- */
const workflowPath = path.join(ROOT, '.github', 'workflows', 'deploy-site.yml');
if (!fs.existsSync(workflowPath)) fail('Missing .github/workflows/deploy-site.yml');
else {
  const wf = read(workflowPath);
  for (const needle of [
    'actions/deploy-pages@v4',
    'actions/upload-pages-artifact@v3',
    'actions/configure-pages@v5',
    'uv sync --frozen',
    'web/scripts/build-data.py',
    'npm ci',
    'npm run build',
    'npm test',
  ]) {
    if (!wf.includes(needle)) fail(`deploy-site.yml missing: ${needle}`);
  }
  if (/verify-slow|include-slow|force-slow/.test(wf)) {
    fail('deploy-site.yml still contains slow-verification workflow logic');
  }
}
if (!fs.existsSync(path.join(ROOT, '.github', 'workflows', 'update-readme.yml'))) {
  fail('Existing update-readme.yml is missing');
}
ok('GitHub Pages workflow and untouched README workflow');

/* ---------- Public assets ---------- */
const png = fs.readFileSync(path.join(DIST, 'og-image.png'));
const pngOk =
  png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) &&
  png.readUInt32BE(16) === 1200 &&
  png.readUInt32BE(20) === 630;
if (!pngOk) fail('og-image.png must be a 1200×630 PNG');
if (!fs.existsSync(path.join(DIST, 'favicon.svg'))) fail('Missing favicon.svg');
ok('favicon and 1200×630 OG image present');

/* ---------- Accessibility (static checks) ---------- */
for (const [page, html] of htmlByRel) {
  if (!/<html[^>]*\blang=["']en["']/i.test(html)) fail(`${page}: missing lang="en"`);
  if (!/<meta[^>]*name=["']viewport["']/i.test(html)) fail(`${page}: missing viewport meta`);
  if (!html.includes('class="skip-link"') || !html.includes('href="#main"')) {
    fail(`${page}: missing skip link`);
  }
  if ((html.match(/<main\b/g) || []).length !== 1) fail(`${page}: should have exactly one <main>`);
  if ((html.match(/<h1\b/g) || []).length !== 1) fail(`${page}: should have exactly one <h1>`);

  const headings = [...html.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi)].map((m) => ({
    level: Number(m[1]),
    text: stripTags(m[2]),
  }));
  let prev = 0;
  for (const h of headings) {
    if (!h.text) fail(`${page}: empty heading h${h.level}`);
    if (prev && h.level > prev + 1) {
      fail(`${page}: heading level jumps from h${prev} to h${h.level} ("${h.text}")`);
    }
    prev = h.level;
  }
  if (!headings.length || headings[0].level !== 1) fail(`${page}: first heading should be h1`);

  const pageIds = new Map();
  for (const m of html.matchAll(/\bid\s*=\s*["']([^"']+)["']/gi)) {
    pageIds.set(m[1], (pageIds.get(m[1]) || 0) + 1);
  }
  for (const [id, count] of pageIds) {
    if (count > 1) fail(`${page}: duplicate id "${id}"`);
  }

  // Every SVG must be hidden from AT or expose an accessible name.
  for (const { attrs, full } of tags(html, 'svg')) {
    const hidden = attr(attrs, 'aria-hidden') === 'true';
    const labelledby = attr(attrs, 'aria-labelledby').split(/\s+/).filter(Boolean);
    const hasLabel =
      attr(attrs, 'aria-label').trim().length > 0 ||
      (labelledby.length > 0 && labelledby.every((id) => pageIds.has(id)));
    if (!hidden && !hasLabel) fail(`${page}: svg lacks aria-hidden or accessible name (${full.slice(0, 80)})`);
  }
  if (!/aria-hidden="true"/.test(html)) fail(`${page}: decorative SVGs not marked aria-hidden`);

  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    if (!/\balt\s*=/.test(m[0])) fail(`${page}: img missing alt`);
  }
  for (const m of html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)) {
    const type = attr(m[1], 'type');
    if (!type) fail(`${page}: button missing type attribute: ${stripTags(m[2]).slice(0, 30)}`);
    const name = stripTags(m[2]) || attr(m[1], 'aria-label');
    if (!name.trim()) fail(`${page}: button has no accessible name`);
  }
  for (const { attrs } of tags(html, 'input')) {
    const type = attr(attrs, 'type') || 'text';
    const id = attr(attrs, 'id');
    const hasLabel =
      attr(attrs, 'aria-label').trim().length > 0 ||
      (id && new RegExp(`<label[^>]*\\bfor=["']${id}["']`, 'i').test(html)) ||
      attr(attrs, 'aria-labelledby').trim().length > 0;
    if (['checkbox', 'radio', 'text', 'search', 'email'].includes(type) && !hasLabel) {
      fail(`${page}: input (${type}#${id || '?'}) has no label`);
    }
  }
  for (const { attrs } of tags(html, 'a')) {
    const text = stripTags(
      html.slice(html.indexOf(attrs) + attrs.length).slice(0, 600),
    );
    if (!attr(attrs, 'aria-label').trim() && !attr(attrs, 'title').trim()) {
      // Fall back to regex on the full anchor content below.
      const anchor = html.match(new RegExp(`<a\\b[^>]*${attrs.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^>]*>([\\s\\S]*?)<\\/a>`, 'i'));
      const anchorText = anchor ? stripTags(anchor[1]) : text;
      if (!anchorText) fail(`${page}: anchor has no accessible text (${attr(attrs, 'href')})`);
    }
    if (/^javascript:/i.test(attr(attrs, 'href'))) fail(`${page}: javascript: href`);
  }
  for (const m of html.matchAll(/\saria-(?:labelledby|describedby)\s*=\s*["']([^"']+)["']/gi)) {
    for (const ref of m[1].split(/\s+/)) {
      if (ref && !pageIds.has(ref)) fail(`${page}: aria reference #${ref} does not exist`);
    }
  }
  for (const m of html.matchAll(/<label\b[^>]*\bfor\s*=\s*["']([^"']+)["']/gi)) {
    if (!pageIds.has(m[1])) fail(`${page}: label for missing id #${m[1]}`);
  }
  if (/\son[a-z]+\s*=/i.test(html)) fail(`${page}: inline event handler found`);
  for (const m of html.matchAll(/\btabindex\s*=\s*["'](-?\d+)["']/gi)) {
    if (Number(m[1]) > 0) fail(`${page}: positive tabindex found`);
  }
  if (!/<header\b/.test(html) || !/<nav\b[^>]*aria-label=/.test(html) || !/<footer\b/.test(html)) {
    fail(`${page}: missing header/nav/footer landmarks`);
  }
  const brand = html.match(/<a class="brand"[\s\S]*?<\/a>/);
  if (!brand) fail(`${page}: missing header brand`);
  else if (!brand[0].includes('>Advent of Code<') || brand[0].includes('Field Notes')) {
    fail(`${page}: header brand should say Advent of Code, not Field Notes`);
  }
  const navMatch = html.match(/<nav class="site-nav"[^>]*>([\s\S]*?)<\/nav>/);
  if (!navMatch) fail(`${page}: missing primary site nav`);
  else {
    const navHtml = navMatch[1];
    if (navHtml.includes('behind-the-scenes') || navHtml.includes('#calendar')) {
      fail(`${page}: primary nav still links to Calendar or Behind the scenes`);
    }
    if (!navHtml.includes('github.com/theamankumarsingh/advent-of-code-2026')) {
      fail(`${page}: primary nav missing GitHub link`);
    }
  }
  const footerMatch = html.match(/<footer\b[\s\S]*?<\/footer>/i);
  if (!footerMatch) fail(`${page}: missing footer`);
  else {
    const footerText = stripTags(footerMatch[0]);
    if (!footerText.endsWith('Made with ❤️ by agents :)')) {
      fail(`${page}: footer must end with exact "Made with ❤️ by agents :)"`);
    }
    if (/Built with Astro|Behind the scenes|Find your way|No tracking cookies/i.test(footerText)) {
      fail(`${page}: footer still contains removed content`);
    }
    if (!footerMatch[0].includes('for="snow-toggle"')) {
      fail(`${page}: footer snowman should toggle snow`);
    }
  }
}
ok('Markup accessibility: headings, labels, buttons, SVGs, landmarks, IDs', `${allHtmlFiles.length} pages`);

// CSS-level accessibility and no-JS checks.
const cssFile = fs
  .readdirSync(path.join(DIST, '_astro'))
  .find((f) => f.endsWith('.css'));
const css = cssFile ? read(path.join(DIST, '_astro', cssFile)) : '';
for (const [needle, label] of [
  [':focus-visible', 'visible focus styles'],
  ['prefers-reduced-motion', 'reduced-motion styles'],
  ['@supports selector(:has(*))', 'guarded :has() filter styles'],
  ['snow-toggle:checked', 'no-JS snow toggle'],
  ['rotateY(180deg)', 'CSS door flip'],
  ['white-space:pre-wrap', 'wrapped code lines'],
  ['overflow-wrap:anywhere', 'fixed-width code wrapping'],
]) {
  if (!css.includes(needle)) fail(`CSS missing ${label}`);
}
if (/outline\s*:\s*none/i.test(css)) fail('CSS removes focus outlines');

// Contrast of key design-token pairs (WCAG AA 4.5:1 for normal text).
const tokens = new Map(
  [...css.matchAll(/--([a-z0-9-]+)\s*:\s*(#[0-9a-f]{3,8})/gi)].map((m) => [m[1], m[2]]),
);
const luminance = (hex) => {
  const h = hex.slice(1);
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h.slice(0, 6);
  const rgb = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
  const lin = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
};
const contrast = (a, b) => {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};
const pairs = [
  ['ink', 'paper'],
  ['ink', 'paper-2'],
  ['ink', 'cream'],
  ['muted', 'paper'],
  ['muted', 'paper-2'],
  ['pine', 'paper'],
  ['pine', 'cream'],
  ['berry', 'paper'],
  ['berry', 'cream'],
  ['brass-deep', 'paper'],
  ['paper', 'pine'],
  ['cream', 'pine'],
];
let worst = Infinity;
for (const [fg, bg] of pairs) {
  if (!tokens.has(fg) || !tokens.has(bg)) continue;
  const ratio = contrast(tokens.get(fg), tokens.get(bg));
  worst = Math.min(worst, ratio);
  if (ratio < 4.5) fail(`Contrast ${fg} on ${bg} is ${ratio.toFixed(2)}:1 (need 4.5)`);
}
if (['ink', 'paper', 'pine', 'berry', 'brass-deep'].some((t) => !tokens.has(t))) {
  fail('Design tokens missing from built CSS');
}
ok('CSS focus, reduced-motion, filter fallback and token contrast', `worst ${worst.toFixed(1)}:1`);

/* ---------- Summary ---------- */
if (errors.length) {
  console.error(`\nFAIL site checks — ${errors.length} issue(s):`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}
console.log(`\nPASS site checks: ${checks} check groups passed`);
