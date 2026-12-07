// Minimal Chrome DevTools Protocol client with no dependencies, used by
// capture.mjs to drive headless Chrome for the store screenshots. Adapted from
// Tabby's test/browser/cdp.mjs: launch Chrome, load an unpacked extension,
// attach to pages and service workers, evaluate, send input, screenshot.

import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Chrome binaries to try, in order, when none is given. */
const CHROME_CANDIDATES = [
  process.env.CHROME_BIN,
  '/usr/bin/google-chrome',
  '/usr/bin/chromium-browser',
  '/usr/bin/chromium',
].filter(Boolean);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Launch Chrome with the DevTools endpoint open; the caller installs the
 * extension afterwards with {@link Cdp.loadExtension}.
 *
 * Two flag notes, both learned the hard way on Chrome 152:
 * - `--load-extension` is dead (see loadExtension), and
 *   `--disable-extensions-except=<path>` is worse than useless: it makes even
 *   the CDP-installed extension's own pages fail with ERR_BLOCKED_BY_CLIENT.
 *   Neither is passed.
 * - The host-resolver rule points every hostname at the local demo site, so
 *   the staged tabs are real pages served from this repo and no capture ever
 *   reaches the public internet.
 *
 * Returns a handle with the connected {@link Cdp} client and a `close()`.
 */
export async function launchChrome({
  port = 9333,
  demoPort,
  headless = true,
  windowSize = '1280,800',
} = {}) {
  const binary = CHROME_CANDIDATES[0];
  if (!binary) throw new Error('no Chrome binary found (set CHROME_BIN)');
  const userDataDir = await mkdtemp(join(tmpdir(), 'snippy-store-shots-'));
  const args = [
    `--user-data-dir=${userDataDir}`,
    `--remote-debugging-port=${port}`,
    `--window-size=${windowSize}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-search-engine-choice-screen',
    '--no-service-autorun',
    '--password-store=basic',
    '--use-mock-keychain',
  ];
  if (demoPort) {
    // Every staged hostname (all fictional `.example` names) resolves to the
    // local demo site, so no capture ever touches a third-party server.
    args.push(`--host-resolver-rules=MAP * 127.0.0.1:${demoPort}`);
  }
  if (headless) args.push('--headless=new');
  args.push('about:blank');

  const child = spawn(binary, args, { stdio: 'ignore', detached: true });
  const cleanup = async () => {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      /* already gone */
    }
    await rm(userDataDir, { recursive: true, force: true });
  };

  let wsUrl = null;
  for (let i = 0; i < 100 && !wsUrl; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      wsUrl = (await res.json()).webSocketDebuggerUrl;
    } catch {
      await sleep(100);
    }
  }
  if (!wsUrl) {
    await cleanup();
    throw new Error('Chrome never opened its DevTools endpoint');
  }

  const cdp = await Cdp.connect(wsUrl);
  return {
    cdp,
    binary,
    async close() {
      cdp.close();
      await cleanup();
    },
  };
}

/**
 * One WebSocket to the browser endpoint, multiplexing every attached target
 * through flat sessions (`Target.attachToTarget({flatten:true})`). Commands
 * take an optional `sessionId`; without one they go to the browser itself.
 */
export class Cdp {
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });
    return new Cdp(ws);
  }

  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Set();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id != null) {
        const entry = this.pending.get(msg.id);
        if (!entry) return;
        this.pending.delete(msg.id);
        if (msg.error) entry.reject(new Error(JSON.stringify(msg.error)));
        else entry.resolve(msg.result);
        return;
      }
      for (const fn of this.listeners) fn(msg);
    });
  }

  send(method, params = {}, sessionId) {
    const id = this.nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(payload));
    });
  }

  on(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  close() {
    try {
      this.ws.close();
    } catch {
      /* ignore */
    }
  }

  /**
   * Install an unpacked extension and return its id.
   *
   * `--load-extension` is passed too, but modern Chrome (152 here) ignores it:
   * the switch is gated and the kill-switch feature that used to re-enable it
   * is gone. `Extensions.loadUnpacked` is the reliable path — the same one the
   * chrome-devtools-mcp `install_extension` tool uses (README.md step 3).
   */
  async loadExtension(path) {
    return (await this.send('Extensions.loadUnpacked', { path })).id;
  }

  async targets() {
    return (await this.send('Target.getTargets')).targetInfos;
  }

  /** Wait for the first target matching `predicate`, polling Target.getTargetInfos. */
  async waitForTarget(predicate, { timeout = 20000, label = 'target' } = {}) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const hit = (await this.targets()).find(predicate);
      if (hit) return hit;
      await sleep(150);
    }
    throw new Error(`timed out waiting for ${label}`);
  }

  /** Attach to a target and return a {@link Session}. */
  async attach(targetId) {
    const { sessionId } = await this.send('Target.attachToTarget', {
      targetId,
      flatten: true,
    });
    return new Session(this, sessionId, targetId);
  }

  /** Attach to the (single) page target whose URL starts with `prefix`. */
  async attachToUrl(prefix, opts = {}) {
    const info = await this.waitForTarget(
      (t) => t.type === 'page' && t.url.startsWith(prefix),
      { label: prefix, ...opts },
    );
    return this.attach(info.targetId);
  }
}

/** A flat CDP session bound to one target. */
export class Session {
  constructor(cdp, sessionId, targetId) {
    this.cdp = cdp;
    this.sessionId = sessionId;
    this.targetId = targetId;
  }

  send(method, params) {
    return this.cdp.send(method, params, this.sessionId);
  }

  /**
   * Evaluate `fn` (an async arrow, stringified) in the target and return its
   * resolved value. Extra `args` are JSON-serialized into the call — the same
   * "self-contained function body" contract verify-harness.mjs uses.
   */
  async evaluate(fn, ...args) {
    const expression = `(${fn.toString()})(...${JSON.stringify(args)})`;
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    });
    if (res.exceptionDetails) {
      throw new Error(
        `evaluate failed: ${
          res.exceptionDetails.exception?.description ??
          res.exceptionDetails.text
        }`,
      );
    }
    return res.result.value;
  }

  /**
   * Block until the target has actually committed `urlPrefix` and finished
   * loading. `Target.createTarget` resolves as soon as the tab exists, so an
   * immediate evaluate can land in the still-blank initial document — where
   * `chrome.*` is not the extension's.
   */
  async waitForLoad(urlPrefix, { timeout = 20000 } = {}) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      try {
        const ok = await this.evaluate(
          (prefix) =>
            location.href.startsWith(prefix) &&
            document.readyState === 'complete',
          urlPrefix,
        );
        if (ok) return;
      } catch {
        /* target still swapping documents */
      }
      await sleep(150);
    }
    throw new Error(`timed out loading ${urlPrefix}`);
  }

  /** Pin the rendered viewport to an exact pixel size, independent of the window. */
  async setViewport(width, height, deviceScaleFactor = 1) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor,
      mobile: false,
    });
  }

  /** Bring the tab to the front so the compositor actually paints it. */
  async bringToFront() {
    await this.send('Page.bringToFront');
  }

  /** Capture the viewport as PNG bytes. */
  async screenshot() {
    const { data } = await this.send('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: false,
      fromSurface: true,
    });
    return Buffer.from(data, 'base64');
  }
}

export { sleep };
