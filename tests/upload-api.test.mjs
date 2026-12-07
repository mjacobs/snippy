import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildUploadRequest,
  isUploadConfigured,
  normalizeConfig,
  normalizeEndpoint,
  originPatternFor,
  originPatternForStored,
  parseUploadResponse,
  resolveTemplate,
  specFromConfig,
  xbackboneSpec
} from '../upload-api.mjs';

test('normalizeEndpoint accepts https and loopback http, strips the noise', () => {
  assert.equal(normalizeEndpoint(' https://xb.example.com/ '), 'https://xb.example.com');
  assert.equal(normalizeEndpoint('https://xb.example.com/upload'), 'https://xb.example.com');
  assert.equal(normalizeEndpoint('https://u:p@xb.example.com/sub/?q=1#x'), 'https://xb.example.com/sub');
  assert.equal(normalizeEndpoint('http://localhost:8080/'), 'http://localhost:8080');
  assert.equal(normalizeEndpoint('http://127.0.0.1:8080'), 'http://127.0.0.1:8080');
  assert.equal(normalizeEndpoint('http://xb.example.com'), '');
  assert.equal(normalizeEndpoint('https://*/'), '');
  assert.equal(normalizeEndpoint('ftp://xb.example.com'), '');
  assert.equal(normalizeEndpoint('not a url'), '');
});

test('origin patterns name the host and drop the port', () => {
  assert.equal(originPatternFor('https://xb.example.com:8443/sub'), 'https://xb.example.com/*');
  assert.equal(originPatternFor('http://localhost:8080'), 'http://localhost/*');
  assert.equal(originPatternFor('http://xb.example.com'), '');
  // A stored plain-http host can still be released.
  assert.equal(originPatternForStored('http://xb.example.com/x'), 'http://xb.example.com/*');
});

test('config is usable only with an accepted URL and a token', () => {
  assert.equal(isUploadConfigured(null), false);
  assert.equal(isUploadConfigured({ endpoint: 'https://xb.example.com', token: '' }), false);
  assert.equal(isUploadConfigured({ endpoint: 'http://xb.example.com', token: 't' }), false);
  assert.equal(isUploadConfigured({ endpoint: 'https://xb.example.com', token: ' t ' }), true);
  assert.equal(normalizeConfig({ type: 'nope' }).type, 'xbackbone');
  assert.throws(() => specFromConfig({ endpoint: 'https://xb.example.com' }), /token/);
  assert.throws(() => specFromConfig({ token: 't' }), /https/);
});

test('the XBackBone spec matches its 3.x /upload contract', () => {
  const spec = specFromConfig({ type: 'xbackbone', endpoint: 'https://xb.example.com/', token: 'tok' });
  assert.deepEqual(spec, xbackboneSpec({ endpoint: 'https://xb.example.com', token: 'tok' }));
  const req = buildUploadRequest(spec, 'shot.png');
  assert.equal(req.url, 'https://xb.example.com/upload');
  assert.equal(req.method, 'POST');
  assert.deepEqual(req.fields, [['token', 'tok']]);
  assert.equal(req.fileField, 'upload');
  assert.equal(req.filename, 'shot.png');
});

test('resolveTemplate handles current and legacy ShareX syntax', () => {
  const body = JSON.stringify({ url: 'https://x/a.png', files: [{ link: 'https://x/b' }], n: null });
  assert.equal(resolveTemplate('{json:url}', body), 'https://x/a.png');
  assert.equal(resolveTemplate('$json:url$', body), 'https://x/a.png');
  assert.equal(resolveTemplate('{json:files[0].link}', body), 'https://x/b');
  assert.equal(resolveTemplate('{json:missing.deep}', body), '');
  assert.equal(resolveTemplate('{json:n}', body), '');
  assert.equal(resolveTemplate('{response}', 'plain'), 'plain');
  assert.equal(resolveTemplate('{json:url}', 'not json'), '');
  // Text from the reply is not expanded a second time.
  assert.equal(resolveTemplate('{response}', '$response$'), '$response$');
});

test('parseUploadResponse reads XBackBone replies', () => {
  const spec = xbackboneSpec({ endpoint: 'https://xb.example.com', token: 't' });
  const ok = JSON.stringify({ message: 'OK', version: '3.8.2', url: 'https://xb.example.com/u/abc.png' });
  assert.deepEqual(parseUploadResponse(spec, 201, ok), { url: 'https://xb.example.com/u/abc.png' });

  const msg = (m) => JSON.stringify({ message: m, version: '3.8.2' });
  assert.match(parseUploadResponse(spec, 404, msg('Token specified not found.')).error, /rejected the upload token/);
  assert.match(parseUploadResponse(spec, 404, '<html>').error, /check the instance URL/);
  assert.match(parseUploadResponse(spec, 401, msg('Account disabled.')).error, /disabled/);
  assert.match(parseUploadResponse(spec, 507, msg('quota')).error, /quota/);
  assert.match(parseUploadResponse(spec, 503, msg('maint')).error, /maintenance/);
  assert.equal(parseUploadResponse(spec, 400, msg('Request without file attached.')).error,
    'HTTP 400: Request without file attached.');
  assert.equal(parseUploadResponse(spec, 500, '').error, 'HTTP 500');
  // A 2xx reply without a link is still a failure.
  assert.match(parseUploadResponse(spec, 200, msg('weird')).error, /No link/);
});
