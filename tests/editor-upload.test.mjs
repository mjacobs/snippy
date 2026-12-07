// Behavior of the Upload button and settings card with chrome.*, fetch and
// the clipboard stubbed: what gets stored, which host permissions are asked
// for and given back, and what request reaches the server.

import test from 'node:test';
import assert from 'node:assert/strict';

function makeElement() {
  const listeners = new Map();
  const classes = new Set();
  return {
    value: '', textContent: '', title: '', href: '', disabled: false, open: false,
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
      contains: (c) => classes.has(c)
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    async fire(type) {
      for (const fn of listeners.get(type) || []) await fn({});
    },
    focus() { this.focused = true; },
    scrollIntoView() {}
  };
}

function setup({ stored, grant = true } = {}) {
  const els = new Map();
  globalThis.document = {
    getElementById(id) {
      if (!els.has(id)) els.set(id, makeElement());
      return els.get(id);
    }
  };
  const store = new Map(stored ? [['uploadConfig', stored]] : []);
  const granted = new Set();
  const log = { requested: [], removed: [], fetches: [], clipboard: [], toasts: [] };
  globalThis.chrome = {
    storage: {
      local: {
        async get(key) { return store.has(key) ? { [key]: store.get(key) } : {}; },
        async set(obj) { for (const [k, v] of Object.entries(obj)) store.set(k, v); },
        async remove(key) { store.delete(key); }
      }
    },
    permissions: {
      async contains({ origins }) { return origins.every((o) => granted.has(o)); },
      async request({ origins }) {
        log.requested.push(...origins);
        if (grant) origins.forEach((o) => granted.add(o));
        return grant;
      },
      async remove({ origins }) {
        log.removed.push(...origins);
        origins.forEach((o) => granted.delete(o));
        return true;
      }
    }
  };
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { clipboard: { writeText: async (t) => { log.clipboard.push(t); } } }
  });
  globalThis.fetch = async (url, init) => {
    log.fetches.push({ url, init });
    return {
      status: 201,
      text: async () => JSON.stringify({ message: 'OK', url: 'https://xb.example.com/u/abc.png' })
    };
  };
  const state = { bgImage: { complete: true, naturalWidth: 10 }, activeTextarea: null };
  const canvas = { toBlob: (cb) => cb(new Blob(['png'], { type: 'image/png' })) };
  return { els, store, granted, log, state, canvas };
}

const { createUpload } = await import('../editor-upload.mjs');

async function start(env) {
  const api = createUpload({
    canvas: env.canvas,
    state: env.state,
    showToast: (m) => env.log.toasts.push(m),
    commitActiveText() {},
    withSelectionSuppressed: (fn) => fn()
  });
  await new Promise((r) => setTimeout(r, 0)); // let init() read storage
  return api;
}

test('clicking Upload before setup opens the settings card instead', async () => {
  const env = setup();
  await start(env);
  await env.els.get('btn-upload').fire('click');
  assert.equal(env.els.get('upload-settings').open, true);
  assert.equal(env.els.get('upload-endpoint-input').focused, true);
  assert.equal(env.log.fetches.length, 0);
});

test('saving stores the cleaned URL and token and asks for that one host', async () => {
  const env = setup();
  await start(env);
  env.els.get('upload-endpoint-input').value = 'https://xb.example.com/upload?x=1';
  env.els.get('upload-token-input').value = ' tok ';
  await env.els.get('btn-upload-save').fire('click');
  assert.deepEqual(env.store.get('uploadConfig'),
    { type: 'xbackbone', endpoint: 'https://xb.example.com', token: 'tok' });
  assert.deepEqual(env.log.requested, ['https://xb.example.com/*']);
  assert.equal(env.els.get('upload-token-input').value, '', 'token is not echoed back');
  assert.equal(env.els.get('btn-upload-clear').classList.contains('hidden'), false);
});

test('saving refuses plain http to a remote host and stores nothing', async () => {
  const env = setup();
  await start(env);
  env.els.get('upload-endpoint-input').value = 'http://xb.example.com';
  env.els.get('upload-token-input').value = 'tok';
  await env.els.get('btn-upload-save').fire('click');
  assert.equal(env.store.has('uploadConfig'), false);
  assert.deepEqual(env.log.requested, []);
});

test('a denied permission leaves the setting unsaved', async () => {
  const env = setup({ grant: false });
  await start(env);
  env.els.get('upload-endpoint-input').value = 'https://xb.example.com';
  env.els.get('upload-token-input').value = 'tok';
  await env.els.get('btn-upload-save').fire('click');
  assert.equal(env.store.has('uploadConfig'), false);
});

test('repointing releases the old host; Clear releases the current one', async () => {
  const env = setup({ stored: { type: 'xbackbone', endpoint: 'https://old.example.com', token: 'tok' } });
  env.granted.add('https://old.example.com/*');
  await start(env);
  env.els.get('upload-endpoint-input').value = 'https://new.example.com';
  await env.els.get('btn-upload-save').fire('click'); // blank token keeps the stored one
  assert.equal(env.store.get('uploadConfig').token, 'tok');
  assert.deepEqual(env.log.removed, ['https://old.example.com/*']);
  await env.els.get('btn-upload-clear').fire('click');
  assert.equal(env.store.has('uploadConfig'), false);
  assert.deepEqual(env.log.removed, ['https://old.example.com/*', 'https://new.example.com/*']);
});

test('an upload posts token and PNG to /upload and copies the link', async () => {
  const env = setup({ stored: { type: 'xbackbone', endpoint: 'https://xb.example.com', token: 'tok' } });
  env.granted.add('https://xb.example.com/*');
  const { upload } = await start(env);
  await upload();
  assert.equal(env.log.fetches.length, 1);
  const { url, init } = env.log.fetches[0];
  assert.equal(url, 'https://xb.example.com/upload');
  assert.equal(init.method, 'POST');
  assert.equal(init.credentials, 'omit');
  assert.equal(init.body.get('token'), 'tok');
  const file = init.body.get('upload');
  assert.equal(file.type, 'image/png');
  assert.match(file.name, /^snippy_\d+\.png$/);
  assert.deepEqual(env.log.clipboard, ['https://xb.example.com/u/abc.png']);
  assert.equal(env.els.get('upload-last-link').href, 'https://xb.example.com/u/abc.png');
  assert.match(env.log.toasts.at(-1), /link copied/);
});

test('a rejected token surfaces as a readable error', async () => {
  const env = setup({ stored: { type: 'xbackbone', endpoint: 'https://xb.example.com', token: 'bad' } });
  env.granted.add('https://xb.example.com/*');
  globalThis.fetch = async () => ({
    status: 404,
    text: async () => JSON.stringify({ message: 'Token specified not found.', version: '3.8.2' })
  });
  const { upload } = await start(env);
  await upload();
  assert.equal(env.log.toasts.at(-1), 'Upload failed: XBackBone rejected the upload token.');
  assert.deepEqual(env.log.clipboard, []);
  assert.equal(env.els.get('btn-upload').disabled, false, 'button re-enabled after failure');
});
