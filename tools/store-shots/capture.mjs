#!/usr/bin/env node
// Capture the Chrome Web Store screenshots and the small promo tile from the
// real extension, in headless Chrome.
//
//   node tools/store-shots/capture.mjs                 # everything, into store-assets/
//   node tools/store-shots/capture.mjs --only=promo    # just the promo tile
//   SHOTS_OUT=/some/dir node tools/store-shots/capture.mjs
//       # write there instead, plus two review-only shots: the AI Lens panel
//       # before a key is set, and the editor opened with nothing captured
//
// Writes:
//   screenshot-1.png      the selection overlay mid-drag on a demo page
//   screenshot-2.png      the editor holding that crop, annotated by real mouse
//                         input: a box, an arrow, a blur over the API key and
//                         three numbered callouts
//   promo-tile-small.png  store-assets/promo-tile-small.html at 440x280
//
// It runs ./build.sh, copies the staged build from dist/snippy to a temporary
// folder and adds the <all_urls> host permission to that copy only, so the
// service worker can inject the overlay the way a toolbar click would. The
// page being captured is demo.html, a fictional dashboard served locally.
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { launchChrome, sleep } from './cdp.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const REVIEW = Boolean(process.env.SHOTS_OUT);
const OUT = REVIEW ? resolve(process.env.SHOTS_OUT) : join(ROOT, 'store-assets');
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const want = (name) => !only || only === name;

await mkdir(OUT, { recursive: true });

// Build and stage a copy with host access for the capture.
const build = spawnSync('./build.sh', { cwd: ROOT, stdio: 'inherit' });
if (build.status !== 0) throw new Error('build.sh failed');
const EXT = await mkdtemp(join(tmpdir(), 'snippy-shots-ext-'));
await cp(join(ROOT, 'dist', 'snippy'), EXT, { recursive: true });
const manifest = JSON.parse(await readFile(join(EXT, 'manifest.json'), 'utf8'));
manifest.host_permissions = [...(manifest.host_permissions ?? []), '<all_urls>'];
await writeFile(join(EXT, 'manifest.json'), JSON.stringify(manifest, null, 2));

// "/" is the demo page; /store-assets, /fonts and /icons come from the repo for
// the promo tile.
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};
const demoHtml = await readFile(join(HERE, 'demo.html'));
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  if (path === '/') return res.end(demoHtml);
  const rel = normalize(decodeURIComponent(path)).replace(/^\/+/, '');
  if (/^(store-assets|fonts|icons)\//.test(rel) && !rel.includes('..')) {
    try {
      const body = await readFile(join(ROOT, rel));
      res.writeHead(200, { 'content-type': MIME[extname(rel)] ?? 'application/octet-stream' });
      return res.end(body);
    } catch {
      // fall through to 404
    }
  }
  res.writeHead(404).end();
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const ORIGIN = `http://127.0.0.1:${server.address().port}`;
const DEMO = `${ORIGIN}/`;

async function openAt(cdp, url, width = 1280, height = 800) {
  const { targetId } = await cdp.send('Target.createTarget', { url });
  const s = await cdp.attach(targetId);
  await s.waitForLoad(url.split('?')[0]);
  await s.bringToFront();
  await s.setViewport(width, height);
  await sleep(600);
  return s;
}
const mouse = (s, type, x, y, buttons = 1) =>
  s.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 });
async function drag(s, [x1, y1], [x2, y2], steps = 12) {
  await mouse(s, 'mouseMoved', x1, y1, 0);
  await mouse(s, 'mousePressed', x1, y1);
  for (let i = 1; i <= steps; i++) {
    await mouse(s, 'mouseMoved', x1 + ((x2 - x1) * i) / steps, y1 + ((y2 - y1) * i) / steps);
  }
  await mouse(s, 'mouseReleased', x2, y2, 0);
  await sleep(150);
}
const written = [];
async function shot(s, name) {
  await sleep(400);
  await writeFile(join(OUT, name), await s.screenshot());
  written.push(name);
}
const click = (s, sel) => s.evaluate((q) => document.querySelector(q).click(), sel);

const chrome = await launchChrome({ port: 9336, headless: true });
const { cdp } = chrome;
try {
  const id = await cdp.loadExtension(EXT);
  const base = `chrome-extension://${id}/`;

  if (want('screenshots')) {
    const page = await openAt(cdp, DEMO);
    const dataUrl = 'data:image/png;base64,' + (await page.screenshot()).toString('base64');

    // What the toolbar click does: hand the content script a capture of the tab.
    const sw = await cdp.attach(
      (
        await cdp.waitForTarget((t) => t.type === 'service_worker' && t.url.startsWith(base), {
          label: 'service worker',
        })
      ).targetId,
    );
    await sw.evaluate(
      async (demo, dataUrl) => {
        const tab = (await chrome.tabs.query({})).find((t) => (t.url || '').startsWith(demo));
        await chrome.scripting.insertCSS({ target: { tabId: tab.id }, files: ['content.css'] });
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
        await chrome.tabs.sendMessage(tab.id, { action: 'start_selection', dataUrl, mode: 'edit' });
      },
      DEMO,
      dataUrl,
    );
    await sleep(700);

    // Drag a selection, shoot mid-drag so the size label shows, release to crop.
    const from = [238, 92];
    const to = [1252, 556];
    await page.bringToFront();
    await mouse(page, 'mouseMoved', ...from, 0);
    await mouse(page, 'mousePressed', ...from);
    for (let i = 1; i <= 12; i++) {
      await mouse(page, 'mouseMoved', from[0] + ((to[0] - from[0]) * i) / 12, from[1] + ((to[1] - from[1]) * i) / 12);
    }
    await shot(page, 'screenshot-1.png');
    await mouse(page, 'mouseReleased', ...to, 0);

    const editor = await cdp.attachToUrl(`${base}editor.html?capture=`, { timeout: 20000 });
    await editor.waitForLoad(`${base}editor.html`);
    await editor.bringToFront();
    await editor.setViewport(1280, 800);
    await sleep(1500);
    const r = await editor.evaluate(() => {
      const b = document.getElementById('editor-canvas').getBoundingClientRect();
      return { x: b.x, y: b.y, w: b.width, h: b.height };
    });
    // Positions are fractions of the crop, aimed at demo.html's layout.
    const at = (fx, fy) => [r.x + r.w * fx, r.y + r.h * fy];
    await click(editor, '#tool-rect');
    await drag(editor, at(0.375, 0.42), at(0.505, 0.985));
    await click(editor, '#tool-arrow');
    await drag(editor, at(0.1, 0.62), at(0.365, 0.58));
    await click(editor, '#tool-blur');
    await drag(editor, at(0.605, 0.865), at(0.985, 0.975));
    await click(editor, '#tool-number');
    for (const p of [at(0.135, 0.1), at(0.96, 0.1), at(0.86, 0.4)]) {
      await mouse(editor, 'mousePressed', ...p);
      await mouse(editor, 'mouseReleased', ...p, 0);
      await sleep(120);
    }
    await click(editor, '#tool-select');
    await editor.evaluate(() => document.activeElement?.blur());
    await shot(editor, 'screenshot-2.png');

    if (REVIEW) {
      await click(editor, '#tool-ai-lens');
      await shot(editor, 'ai-lens-locked.png');
      const empty = await openAt(cdp, `${base}editor.html`);
      await sleep(1500);
      await shot(empty, 'editor-empty.png');
    }
  }

  if (want('promo')) {
    const tile = await openAt(cdp, `${ORIGIN}/store-assets/promo-tile-small.html`, 440, 280);
    await sleep(400);
    await shot(tile, 'promo-tile-small.png');
  }
} finally {
  await chrome.close?.();
  server.close();
  await rm(EXT, { recursive: true, force: true });
}
for (const name of written) console.log(`  ${join(OUT, name)}`);
process.exit(0);
