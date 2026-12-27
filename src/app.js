const { URL } = require('node:url');
const { createCatalogClient } = require('./services/catalogClient');
const { createCatalogRouter } = require('./routes/catalogRoutes');
const { sendJson, handleError } = require('./middleware/errorHandler');

function createApp(options = {}) {
  const catalogClient = options.catalogClient || createCatalogClient(options.clientConfig);
  const handleCatalogRoute = createCatalogRouter(catalogClient);

  return async function requestHandler(req, res) {
    try {
      const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

      if (req.method === 'GET' && parsedUrl.pathname === '/health') {
        sendJson(res, 200, {
          status: 'ok',
          service: 'axios-api-integration-service',
          timestamp: new Date().toISOString(),
        });
        return;
      }

      if (parsedUrl.pathname.startsWith('/api/catalog')) {
        const handled = await handleCatalogRoute(req, res, parsedUrl);
        if (handled) {
          return;
        }
      }

      sendJson(res, 404, {
        error: {
          status: 404,
          code: 'NOT_FOUND',
          message: `Route ${req.method} ${parsedUrl.pathname} not found`,
        },
      });
    } catch (error) {
      handleError(res, error);
    }
  };
}

module.exports = {
  createApp,
};
