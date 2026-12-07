// Upload to a self-hosted image host: endpoint validation, the uploader spec,
// request shaping and response parsing.
// Pure: no DOM, no fetch, no chrome.* — editor-upload.mjs performs the request.
//
// The core is a small "custom uploader" spec shaped like a ShareX .sxcu file
// (RequestURL, FileFormName, Arguments, Headers, URL, ErrorMessage). XBackBone
// is the first preset that produces one. Supporting ShareX later means adding
// a config type whose spec comes from an imported .sxcu; the request builder
// and response parser stay as they are.

export const UPLOAD_CONFIG_KEY = 'uploadConfig';

export const UPLOAD_TYPES = { xbackbone: 'XBackBone' };

// Shown verbatim to the user, so it has to say what to type instead.
export const ENDPOINT_ERROR =
  'Upload URL must start with https:// (http:// only for localhost or 127.0.0.1).';

// Every upload carries a token, so cleartext HTTP is only acceptable to a
// loopback address. Chrome match patterns cannot express an IPv6 literal host,
// so `[::1]` could never get the optional host permission it needs.
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1']);

export function isLoopbackHost(hostname) {
  return LOOPBACK_HOSTS.has(String(hostname || '').toLowerCase());
}

// Accept whatever the user pasted, with or without a trailing slash or the
// `/upload` route, and return the bare instance URL. Empty string if it is not
// usable: https anywhere, or http to loopback only.
export function normalizeEndpoint(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    // `https://*` parses, and its pattern `https://*/*` would be a grant over
    // every https site. A real hostname never contains one.
    if (u.hostname.includes('*')) return '';
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && isLoopbackHost(u.hostname))) {
      return '';
    }
    u.username = '';
    u.password = '';
    u.hash = '';
    u.search = '';
    u.pathname = u.pathname.replace(/\/+$/, '').replace(/\/upload$/, '');
    return u.toString().replace(/\/$/, '');
  } catch (err) {
    return '';
  }
}

// A Chrome match pattern cannot carry a port, so the pattern names the host
// and the fetch keeps the port. A grant covers every port on that host.
function matchPatternForUrl(u) {
  return `${u.protocol}//${u.hostname}/*`;
}

export function originPatternFor(endpoint) {
  const normalized = normalizeEndpoint(endpoint);
  return normalized ? matchPatternForUrl(new URL(normalized)) : '';
}

// The bare origin of a stored endpoint, even one we would no longer upload to,
// so a host we may still hold access to can be shown and released.
export function sanitizeStoredEndpoint(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    if (u.hostname.includes('*')) return '';
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.origin;
  } catch (err) {
    return '';
  }
}

export function originPatternForStored(raw) {
  const origin = sanitizeStoredEndpoint(raw);
  return origin ? matchPatternForUrl(new URL(origin)) : '';
}

// The stored config is {type, endpoint, token}. Anything else is treated as
// "nothing usable stored".
export function normalizeConfig(raw) {
  const type = raw && Object.hasOwn(UPLOAD_TYPES, raw.type) ? raw.type : 'xbackbone';
  return {
    type,
    endpoint: normalizeEndpoint(raw && raw.endpoint),
    token: String((raw && raw.token) || '').trim()
  };
}

export function isUploadConfigured(raw) {
  const config = normalizeConfig(raw);
  return Boolean(config.endpoint && config.token);
}

// XBackBone 3.x: POST <instance>/upload, multipart with the file in `upload`
// and the user's token in a `token` form field; JSON reply carries `url` on
// success and `message` on failure. This is the same spec XBackBone exports
// as a ShareX config from a user's profile page.
export function xbackboneSpec({ endpoint, token }) {
  return {
    name: 'XBackBone',
    requestUrl: `${endpoint}/upload`,
    method: 'POST',
    fileFormName: 'upload',
    arguments: { token },
    headers: {},
    url: '{json:url}',
    errorMessage: '{json:message}'
  };
}

export function specFromConfig(raw) {
  const config = normalizeConfig(raw);
  if (!config.endpoint) throw new Error(ENDPOINT_ERROR);
  if (!config.token) throw new Error('Upload token is missing.');
  switch (config.type) {
    case 'xbackbone':
      return xbackboneSpec(config);
    default:
      throw new Error(`Unknown upload service: ${config.type}`);
  }
}

// The request as plain data: the caller turns `fields` plus the file into a
// FormData. Arguments go before the file, as ShareX sends them.
export function buildUploadRequest(spec, filename) {
  return {
    url: spec.requestUrl,
    method: spec.method || 'POST',
    headers: { ...(spec.headers || {}) },
    fields: Object.entries(spec.arguments || {}).map(([k, v]) => [k, String(v)]),
    fileField: spec.fileFormName || 'file',
    filename: filename || 'snippy.png'
  };
}

function jsonPath(json, path) {
  let cur = json;
  for (const part of String(path).split('.')) {
    if (cur === null || cur === undefined) return undefined;
    // ShareX allows `files[0].url`; accept the bracket form alongside dots.
    const m = /^([^[\]]*)((?:\[\d+\])*)$/.exec(part);
    if (!m) return undefined;
    if (m[1]) cur = cur[m[1]];
    for (const idx of m[2].match(/\d+/g) || []) {
      if (cur === null || cur === undefined) return undefined;
      cur = cur[Number(idx)];
    }
  }
  return cur;
}

// Fill a ShareX-style template: `{json:path}` and `{response}` (current
// syntax) or `$json:path$` and `$response$` (pre-13 syntax).
export function resolveTemplate(template, responseText) {
  let parsed;
  let parsedOk = false;
  const json = () => {
    if (!parsedOk) {
      parsedOk = true;
      try { parsed = JSON.parse(responseText); } catch (err) { parsed = undefined; }
    }
    return parsed;
  };
  const sub = (kind, arg) => {
    if (kind === 'response') return responseText;
    if (kind === 'json') {
      const v = jsonPath(json(), arg);
      return v === undefined || v === null ? '' : String(v);
    }
    return '';
  };
  // One pass, so text substituted from the reply is never itself expanded.
  return String(template || '')
    .replace(
      /\{(json|response)(?::([^}]*))?\}|\$(json|response)(?::([^$]*))?\$/g,
      (_, k1, a1, k2, a2) => sub(k1 || k2, k1 ? a1 : a2)
    )
    .trim();
}

// Turn the server's answer into {url} or {error}. The error text is shown to
// the user as is, so the XBackBone statuses get a sentence that says what to
// fix.
export function parseUploadResponse(spec, status, responseText) {
  if (status >= 200 && status < 300) {
    const url = resolveTemplate(spec.url, responseText);
    if (/^https?:\/\//i.test(url)) return { url };
    const detail = resolveTemplate(spec.errorMessage, responseText);
    return { error: detail ? `No link in the reply: ${detail}` : 'The reply had no link in it.' };
  }
  const detail = resolveTemplate(spec.errorMessage, responseText);
  if (spec.name === 'XBackBone') {
    if (status === 404 && /token/i.test(detail)) return { error: 'XBackBone rejected the upload token.' };
    if (status === 404) return { error: 'No XBackBone upload route at that URL — check the instance URL.' };
    if (status === 401) return { error: 'That XBackBone account is disabled.' };
    if (status === 507) return { error: 'XBackBone disk quota exceeded.' };
    if (status === 503) return { error: 'XBackBone is in maintenance mode.' };
  }
  return { error: detail ? `HTTP ${status}: ${detail}` : `HTTP ${status}` };
}
