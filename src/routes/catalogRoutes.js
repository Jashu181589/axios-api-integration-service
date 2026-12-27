const { sendJson } = require('../middleware/errorHandler');

function createCatalogRouter(catalogClient) {
  return async function handleCatalogRoute(req, res, parsedUrl) {
    const pathname = parsedUrl.pathname;

    if (req.method !== 'GET') {
      return false;
    }

    if (pathname === '/api/catalog') {
      const items = await catalogClient.listCatalog();
      sendJson(res, 200, {
        data: items,
        count: items.length,
      });
      return true;
    }

    if (pathname === '/api/catalog/search') {
      const query = (parsedUrl.searchParams.get('q') || '').trim();
      if (!query) {
        sendJson(res, 400, {
          error: {
            status: 400,
            code: 'INVALID_QUERY',
            message: 'Query parameter "q" is required and must be non-empty',
          },
        });
        return true;
      }

      const items = await catalogClient.searchCatalog(query);
      sendJson(res, 200, {
        query,
        data: items,
        count: items.length,
      });
      return true;
    }

    const itemMatch = pathname.match(/^\/api\/catalog\/([^/]+)$/);
    if (itemMatch) {
      const itemId = decodeURIComponent(itemMatch[1]);
      const item = await catalogClient.getCatalogItem(itemId);
      sendJson(res, 200, {
        data: item,
      });
      return true;
    }

    return false;
  };
}

module.exports = {
  createCatalogRouter,
};
