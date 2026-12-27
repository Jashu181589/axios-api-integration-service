const { after, before, beforeEach, describe, it } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { URL } = require('node:url');
const { createApp } = require('../src/app');

const CATALOG = [
  { id: 'item-01', name: 'Mechanical Switch Tester', category: 'Tools', price: 24.5 },
  { id: 'item-02', name: ' braided USB-C Cable', category: 'Cables', price: 18.0 },
  { id: 'item-03', name: '4K DisplayPort Adapter', category: 'Adapters', price: 32.0 },
];

describe('Axios API Integration Service HTTP endpoints', () => {
  let upstreamServer;
  let apiServer;
  let apiBaseUrl;
  let upstreamMode = 'normal';

  before(async () => {
    upstreamServer = http.createServer((req, res) => {
      const parsed = new URL(req.url, 'http://127.0.0.1');

      if (upstreamMode === 'timeout') {
        setTimeout(() => {
          if (!res.writableEnded) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ items: CATALOG }));
          }
        }, 300);
        return;
      }

      if (upstreamMode === 'invalid') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ items: [{ bad: true }] }));
        return;
      }

      if (upstreamMode === 'error') {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ message: 'Service unavailable' }));
        return;
      }

      if (parsed.pathname === '/catalog') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ items: CATALOG }));
        return;
      }

      if (parsed.pathname === '/catalog/search') {
        const q = (parsed.searchParams.get('q') || '').toLowerCase();
        const matches = CATALOG.filter((entry) =>
          entry.name.toLowerCase().includes(q)
        );
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ items: matches }));
        return;
      }

      const match = parsed.pathname.match(/^\/catalog\/([^/]+)$/);
      if (match) {
        const found = CATALOG.find((entry) => entry.id === match[1]);
        if (!found) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ message: 'Not found' }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ item: found }));
        return;
      }

      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ message: 'Not found' }));
    });

    const upstreamBaseUrl = await new Promise((resolve) => {
      upstreamServer.listen(0, '127.0.0.1', () => {
        const { port } = upstreamServer.address();
        resolve(`http://127.0.0.1:${port}`);
      });
    });

    apiServer = http.createServer(
      createApp({
        clientConfig: {
          baseURL: upstreamBaseUrl,
          timeout: 80,
        },
      })
    );

    apiBaseUrl = await new Promise((resolve) => {
      apiServer.listen(0, '127.0.0.1', () => {
        const { port } = apiServer.address();
        resolve(`http://127.0.0.1:${port}`);
      });
    });
  });

  beforeEach(() => {
    upstreamMode = 'normal';
  });

  after(async () => {
    await new Promise((resolve) => apiServer.close(resolve));
    await new Promise((resolve) => upstreamServer.close(resolve));
  });

  async function getJson(path) {
    const response = await fetch(`${apiBaseUrl}${path}`);
    const body = await response.json();
    return { status: response.status, body };
  }

  it('GET /health returns service health status', async () => {
    const { status, body } = await getJson('/health');
    assert.equal(status, 200);
    assert.equal(body.status, 'ok');
    assert.equal(body.service, 'axios-api-integration-service');
  });

  it('GET /api/catalog returns all catalog items', async () => {
    const { status, body } = await getJson('/api/catalog');
    assert.equal(status, 200);
    assert.equal(body.count, 3);
    assert.equal(body.data.length, 3);
  });

  it('GET /api/catalog/:id returns a specific catalog item', async () => {
    const { status, body } = await getJson('/api/catalog/item-01');
    assert.equal(status, 200);
    assert.equal(body.data.id, 'item-01');
  });

  it('GET /api/catalog/:id returns 404 when upstream returns 404', async () => {
    const { status, body } = await getJson('/api/catalog/non-existent');
    assert.equal(status, 404);
    assert.equal(body.error.code, 'ITEM_NOT_FOUND');
  });

  it('GET /api/catalog/search?q= returns matching items', async () => {
    const { status, body } = await getJson('/api/catalog/search?q=Adapter');
    assert.equal(status, 200);
    assert.equal(body.query, 'Adapter');
    assert.equal(body.count, 1);
    assert.equal(body.data[0].id, 'item-03');
  });

  it('GET /api/catalog/search without q returns 400', async () => {
    const { status, body } = await getJson('/api/catalog/search');
    assert.equal(status, 400);
    assert.equal(body.error.code, 'INVALID_QUERY');
  });

  it('returns 504 when upstream request times out', async () => {
    upstreamMode = 'timeout';
    const { status, body } = await getJson('/api/catalog');
    assert.equal(status, 504);
    assert.equal(body.error.code, 'UPSTREAM_TIMEOUT');
  });

  it('returns 502 when upstream returns HTTP 503', async () => {
    upstreamMode = 'error';
    const { status, body } = await getJson('/api/catalog');
    assert.equal(status, 502);
    assert.equal(body.error.code, 'UPSTREAM_HTTP_ERROR');
  });

  it('returns 502 when upstream returns invalid item structure', async () => {
    upstreamMode = 'invalid';
    const { status, body } = await getJson('/api/catalog');
    assert.equal(status, 502);
    assert.equal(body.error.code, 'INVALID_UPSTREAM_RESPONSE');
  });

  it('returns 404 for unknown routes', async () => {
    const { status, body } = await getJson('/api/unknown');
    assert.equal(status, 404);
    assert.equal(body.error.code, 'NOT_FOUND');
  });
});
