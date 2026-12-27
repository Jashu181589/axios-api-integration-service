const { after, before, beforeEach, describe, it } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { URL } = require('node:url');
const { createCatalogClient, UpstreamServiceError } = require('../src/services/catalogClient');

const SAMPLE_ITEMS = [
  { id: 'cat-1', name: 'Ergonomic Keyboard', category: 'Peripherals', price: 129.99 },
  { id: 'cat-2', name: 'USB-C Docking Station', category: 'Accessories', price: 179.0 },
];

describe('catalogClient', () => {
  let mockServer;
  let mockBaseUrl;
  let mode = 'normal';

  before(async () => {
    mockServer = http.createServer((req, res) => {
      const parsed = new URL(req.url, 'http://127.0.0.1');

      if (mode === 'timeout') {
        setTimeout(() => {
          if (!res.writableEnded) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ items: SAMPLE_ITEMS }));
          }
        }, 300);
        return;
      }

      if (mode === 'server-error') {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ message: 'Internal upstream failure' }));
        return;
      }

      if (mode === 'invalid-json-shape') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ unexpected: 'payload' }));
        return;
      }

      if (parsed.pathname === '/catalog') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ items: SAMPLE_ITEMS }));
        return;
      }

      if (parsed.pathname === '/catalog/search') {
        const q = (parsed.searchParams.get('q') || '').toLowerCase();
        const filtered = SAMPLE_ITEMS.filter((item) =>
          item.name.toLowerCase().includes(q)
        );
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ items: filtered }));
        return;
      }

      const match = parsed.pathname.match(/^\/catalog\/([^/]+)$/);
      if (match) {
        const item = SAMPLE_ITEMS.find((entry) => entry.id === match[1]);
        if (!item) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ message: 'Not found' }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ item }));
        return;
      }

      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ message: 'Unknown route' }));
    });

    await new Promise((resolve) => {
      mockServer.listen(0, '127.0.0.1', () => {
        const { port } = mockServer.address();
        mockBaseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  beforeEach(() => {
    mode = 'normal';
  });

  after(async () => {
    await new Promise((resolve) => mockServer.close(resolve));
  });

  it('retrieves the full catalog from upstream', async () => {
    const client = createCatalogClient({ baseURL: mockBaseUrl, timeout: 1000 });
    const items = await client.listCatalog();
    assert.equal(items.length, 2);
    assert.equal(items[0].id, 'cat-1');
  });

  it('retrieves a single catalog item by id', async () => {
    const client = createCatalogClient({ baseURL: mockBaseUrl, timeout: 1000 });
    const item = await client.getCatalogItem('cat-2');
    assert.equal(item.id, 'cat-2');
    assert.equal(item.name, 'USB-C Docking Station');
  });

  it('forwards search query parameters to upstream', async () => {
    const client = createCatalogClient({ baseURL: mockBaseUrl, timeout: 1000 });
    const items = await client.searchCatalog('Keyboard');
    assert.equal(items.length, 1);
    assert.equal(items[0].id, 'cat-1');
  });

  it('normalizes Axios timeout errors to 504 UPSTREAM_TIMEOUT', async () => {
    mode = 'timeout';
    const client = createCatalogClient({ baseURL: mockBaseUrl, timeout: 50 });

    await assert.rejects(
      () => client.listCatalog(),
      (err) => {
        assert.ok(err instanceof UpstreamServiceError);
        assert.equal(err.status, 504);
        assert.equal(err.code, 'UPSTREAM_TIMEOUT');
        return true;
      }
    );
  });

  it('normalizes upstream 404 responses to 404 ITEM_NOT_FOUND', async () => {
    const client = createCatalogClient({ baseURL: mockBaseUrl, timeout: 1000 });

    await assert.rejects(
      () => client.getCatalogItem('cat-missing'),
      (err) => {
        assert.ok(err instanceof UpstreamServiceError);
        assert.equal(err.status, 404);
        assert.equal(err.code, 'ITEM_NOT_FOUND');
        return true;
      }
    );
  });

  it('normalizes upstream 500 responses to 502 UPSTREAM_HTTP_ERROR', async () => {
    mode = 'server-error';
    const client = createCatalogClient({ baseURL: mockBaseUrl, timeout: 1000 });

    await assert.rejects(
      () => client.listCatalog(),
      (err) => {
        assert.ok(err instanceof UpstreamServiceError);
        assert.equal(err.status, 502);
        assert.equal(err.code, 'UPSTREAM_HTTP_ERROR');
        return true;
      }
    );
  });

  it('rejects invalid upstream response payloads with 502 INVALID_UPSTREAM_RESPONSE', async () => {
    mode = 'invalid-json-shape';
    const client = createCatalogClient({ baseURL: mockBaseUrl, timeout: 1000 });

    await assert.rejects(
      () => client.listCatalog(),
      (err) => {
        assert.ok(err instanceof UpstreamServiceError);
        assert.equal(err.status, 502);
        assert.equal(err.code, 'INVALID_UPSTREAM_RESPONSE');
        return true;
      }
    );
  });

  it('normalizes network failures to 502 UPSTREAM_NETWORK_ERROR', async () => {
    const closedServer = http.createServer();
    const closedPort = await new Promise((resolve) => {
      closedServer.listen(0, '127.0.0.1', () => {
        const { port } = closedServer.address();
        closedServer.close(() => resolve(port));
      });
    });

    const client = createCatalogClient({
      baseURL: `http://127.0.0.1:${closedPort}`,
      timeout: 500,
    });

    await assert.rejects(
      () => client.listCatalog(),
      (err) => {
        assert.ok(err instanceof UpstreamServiceError);
        assert.equal(err.status, 502);
        assert.equal(err.code, 'UPSTREAM_NETWORK_ERROR');
        return true;
      }
    );
  });
});
