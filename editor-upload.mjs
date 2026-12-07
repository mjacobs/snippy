// Upload to a self-hosted image host (XBackBone today). The header button
// uploads the annotated PNG and copies the returned link; the "Upload" card in
// the right sidebar holds the instance URL and token.
// Request shaping lives in upload-api.mjs; this module is the DOM,
// chrome.storage, chrome.permissions and fetch half — the same split as AI Lens.

import {
  ENDPOINT_ERROR,
  UPLOAD_CONFIG_KEY,
  buildUploadRequest,
  isUploadConfigured,
  normalizeConfig,
  normalizeEndpoint,
  originPatternFor,
  originPatternForStored,
  parseUploadResponse,
  sanitizeStoredEndpoint,
  specFromConfig
} from './upload-api.mjs';

const NOT_CONFIGURED_TITLE = 'Upload — set up your XBackBone instance first';
const CONFIGURED_TITLE = 'Upload to XBackBone and copy the link';
const UNUSABLE_STATUS =
  'Saved upload URL is no longer usable — re-enter it, or Clear to forget the token.';

export function createUpload({ canvas, state, showToast, commitActiveText, withSelectionSuppressed }) {
  const btnUpload = document.getElementById('btn-upload');
  const card = document.getElementById('upload-settings');
  const endpointInput = document.getElementById('upload-endpoint-input');
  const tokenInput = document.getElementById('upload-token-input');
  const btnSave = document.getElementById('btn-upload-save');
  const btnClear = document.getElementById('btn-upload-clear');
  const statusText = document.getElementById('upload-status-text');
  const lastLink = document.getElementById('upload-last-link');

  let config = normalizeConfig(null);
  let uploading = false;
  // True while chrome.storage.local still holds any upload setting, usable or
  // not, so Clear is always there to remove a stored token.
  let anythingStored = false;
  // The host pattern Snippy may still hold access to. Tracked apart from the
  // endpoint because a stored endpoint we refuse to use is still a host the
  // user granted, and clearing must give it back.
  let heldOrigin = '';

  function hasLoadedScreenshot() {
    const img = state.bgImage;
    return Boolean(img && img.complete && img.naturalWidth > 0);
  }

  function syncUi() {
    const ready = isUploadConfigured(config);
    if (btnUpload) {
      btnUpload.disabled = uploading;
      btnUpload.title = ready ? CONFIGURED_TITLE : NOT_CONFIGURED_TITLE;
      btnUpload.classList.toggle('is-configured', ready);
    }
    if (statusText) {
      if (ready) statusText.textContent = `Connected: ${config.endpoint}`;
      else if (anythingStored) statusText.textContent = UNUSABLE_STATUS;
      else statusText.textContent = 'Not configured.';
    }
    if (btnClear) btnClear.classList.toggle('hidden', !anythingStored);
  }

  function showLastLink(url) {
    if (!lastLink) return;
    lastLink.href = url;
    lastLink.textContent = url;
    lastLink.classList.remove('hidden');
  }

  async function init() {
    let shownEndpoint = '';
    try {
      const stored = (await chrome.storage.local.get(UPLOAD_CONFIG_KEY))[UPLOAD_CONFIG_KEY];
      config = normalizeConfig(stored);
      anythingStored = Boolean(stored && (stored.endpoint || stored.token));
      heldOrigin = originPatternForStored(stored && stored.endpoint);
      shownEndpoint = config.endpoint || sanitizeStoredEndpoint(stored && stored.endpoint);
    } catch (err) {
      console.error('Failed to load upload config:', err);
    }
    if (endpointInput) endpointInput.value = shownEndpoint;
    if (tokenInput) tokenInput.value = ''; // never echo the stored secret
    syncUi();
  }

  // The instance can be any host, so access is an optional host permission
  // granted at runtime. Both callers run inside a click, as Chrome requires.
  async function ensureHostPermission(forEndpoint) {
    const denied = { ok: false, newlyGranted: false };
    const origins = [originPatternFor(forEndpoint)];
    if (!origins[0]) return denied;
    try {
      if (await chrome.permissions.contains({ origins })) return { ok: true, newlyGranted: false };
      const granted = await chrome.permissions.request({ origins });
      return { ok: Boolean(granted), newlyGranted: Boolean(granted) };
    } catch (err) {
      console.error('Upload host permission request failed:', err);
      return denied;
    }
  }

  // Best-effort: hand a host back once no setting points at it.
  async function dropHostPermission(originPattern, keepPattern = '') {
    if (!originPattern || originPattern === keepPattern) return;
    try {
      await chrome.permissions.remove({ origins: [originPattern] });
    } catch (err) {
      console.error('Releasing the old upload host permission failed:', err);
    }
  }

  function openSettings() {
    if (card) {
      card.open = true;
      if (card.scrollIntoView) card.scrollIntoView({ block: 'nearest' });
    }
    if (endpointInput) endpointInput.focus();
  }

  if (btnSave) {
    btnSave.addEventListener('click', async () => {
      const nextEndpoint = normalizeEndpoint(endpointInput ? endpointInput.value : '');
      // An empty token field keeps the stored token, so the URL can be fixed
      // without pasting the secret again.
      const nextToken = tokenInput && tokenInput.value.trim() ? tokenInput.value.trim() : config.token;
      if (!nextEndpoint) {
        showToast(ENDPOINT_ERROR);
        return;
      }
      if (!nextToken) {
        showToast('Enter your XBackBone upload token.');
        return;
      }
      const permission = await ensureHostPermission(nextEndpoint);
      if (!permission.ok) {
        showToast('Snippy needs permission to reach that host.');
        return;
      }
      const next = { type: 'xbackbone', endpoint: nextEndpoint, token: nextToken };
      try {
        await chrome.storage.local.set({ [UPLOAD_CONFIG_KEY]: next });
      } catch (err) {
        console.error('Failed to save upload config:', err);
        showToast('Error saving upload settings.');
        if (permission.newlyGranted) await dropHostPermission(originPatternFor(nextEndpoint));
        return;
      }
      const previousOrigin = heldOrigin;
      heldOrigin = originPatternFor(nextEndpoint);
      config = next;
      anythingStored = true;
      if (endpointInput) endpointInput.value = nextEndpoint;
      if (tokenInput) tokenInput.value = '';
      syncUi();
      showToast('Upload settings saved.');
      await dropHostPermission(previousOrigin, heldOrigin);
    });
  }

  if (btnClear) {
    btnClear.addEventListener('click', async () => {
      try {
        await chrome.storage.local.remove(UPLOAD_CONFIG_KEY);
      } catch (err) {
        console.error('Failed to clear upload config:', err);
        showToast('Error clearing upload settings.');
        return;
      }
      const previousOrigin = heldOrigin;
      config = normalizeConfig(null);
      anythingStored = false;
      heldOrigin = '';
      if (endpointInput) endpointInput.value = '';
      if (tokenInput) tokenInput.value = '';
      syncUi();
      showToast('Upload settings cleared.');
      await dropHostPermission(previousOrigin);
    });
  }

  // PNG of the annotated canvas, without the source-URL metadata the local
  // exports carry: an uploaded image is meant to be shared, and the page it
  // came from should not travel with it unasked.
  function exportPngBlob() {
    return new Promise((resolve) => {
      withSelectionSuppressed(() => canvas.toBlob(resolve, 'image/png'));
    });
  }

  async function upload() {
    if (uploading) return;
    if (!isUploadConfigured(config)) {
      showToast('Set up uploads first: add your XBackBone URL and token.');
      openSettings();
      return;
    }
    if (!hasLoadedScreenshot()) {
      showToast('Nothing to upload yet — the screenshot is still loading.');
      return;
    }
    if (state.activeTextarea) commitActiveText();

    let spec;
    try {
      spec = specFromConfig(config);
    } catch (err) {
      showToast(err.message);
      return;
    }

    uploading = true;
    syncUi();
    showToast('Uploading…');
    try {
      if (!(await ensureHostPermission(config.endpoint)).ok) {
        showToast('Snippy needs permission to reach that host.');
        return;
      }
      const blob = await exportPngBlob();
      if (!blob) throw new Error('could not export the image');

      const request = buildUploadRequest(spec, `snippy_${Date.now()}.png`);
      const form = new FormData();
      for (const [name, value] of request.fields) form.append(name, value);
      form.append(request.fileField, blob, request.filename);

      const response = await fetch(request.url, {
        method: request.method,
        headers: request.headers,
        body: form,
        credentials: 'omit'
      });
      const text = await response.text();
      const result = parseUploadResponse(spec, response.status, text);
      if (result.error) throw new Error(result.error);

      showLastLink(result.url);
      try {
        await navigator.clipboard.writeText(result.url);
        showToast('Uploaded — link copied to clipboard!');
      } catch (err) {
        console.error('Link copy failed:', err);
        showToast('Uploaded — the link is in the Upload panel (clipboard copy failed).');
      }
    } catch (err) {
      console.error('Upload failed:', err);
      showToast(`Upload failed: ${err.message || 'network error'}`);
    } finally {
      uploading = false;
      syncUi();
    }
  }

  if (btnUpload) btnUpload.addEventListener('click', upload);

  syncUi();
  init();

  return { upload };
}
