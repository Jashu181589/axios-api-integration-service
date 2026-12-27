const axios = require('axios');
const { getClientConfig } = require('../config/clientConfig');

class UpstreamServiceError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'UpstreamServiceError';
    this.status = status;
    this.code = code;
    if (details !== undefined) {
      this.details = details;
    }
  }
}

function isValidCatalogItem(item) {
  return (
    Boolean(item) &&
    typeof item === 'object' &&
    !Array.isArray(item) &&
    typeof item.id === 'string' &&
    item.id.length > 0 &&
    typeof item.name === 'string' &&
    item.name.length > 0
  );
}

function validateCatalogListResponse(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.items)) {
    throw new UpstreamServiceError(
      502,
      'INVALID_UPSTREAM_RESPONSE',
      'Upstream catalog response must contain an items array'
    );
  }

  for (const item of data.items) {
    if (!isValidCatalogItem(item)) {
      throw new UpstreamServiceError(
        502,
        'INVALID_UPSTREAM_RESPONSE',
        'Upstream catalog item is missing required fields (id, name)'
      );
    }
  }

  return data.items;
}

function validateCatalogItemResponse(data) {
  const item = data && typeof data === 'object' && data.item ? data.item : data;
  if (!isValidCatalogItem(item)) {
    throw new UpstreamServiceError(
      502,
      'INVALID_UPSTREAM_RESPONSE',
      'Upstream item response is missing required fields (id, name)'
    );
  }
  return item;
}

function normalizeAxiosError(error) {
  if (error instanceof UpstreamServiceError) {
    return error;
  }

  if (
    error &&
    (error.code === 'ECONNABORTED' ||
      (typeof error.message === 'string' && /timeout/i.test(error.message)))
  ) {
    return new UpstreamServiceError(
      504,
      'UPSTREAM_TIMEOUT',
      'Upstream catalog request timed out'
    );
  }

  if (error && error.response) {
    const upstreamStatus = error.response.status;
    if (upstreamStatus === 404) {
      return new UpstreamServiceError(
        404,
        'ITEM_NOT_FOUND',
        'Catalog item not found in upstream service'
      );
    }
    if (upstreamStatus >= 400 && upstreamStatus < 500) {
      return new UpstreamServiceError(
        upstreamStatus,
        'UPSTREAM_CLIENT_ERROR',
        `Upstream service rejected request with status ${upstreamStatus}`
      );
    }
    return new UpstreamServiceError(
      502,
      'UPSTREAM_HTTP_ERROR',
      `Upstream service failed with status ${upstreamStatus}`
    );
  }

  return new UpstreamServiceError(
    502,
    'UPSTREAM_NETWORK_ERROR',
    'Failed to reach upstream catalog service'
  );
}

function createCatalogClient(overrides = {}) {
  const config = getClientConfig(overrides);
  const httpClient = axios.create({
    baseURL: config.baseURL,
    timeout: config.timeout,
    headers: {
      Accept: 'application/json',
      'User-Agent': 'axios-api-integration-service/1.0.0',
    },
  });

  async function listCatalog() {
    try {
      const response = await httpClient.get('/catalog');
      return validateCatalogListResponse(response.data);
    } catch (error) {
      throw normalizeAxiosError(error);
    }
  }

  async function getCatalogItem(id) {
    try {
      const response = await httpClient.get(`/catalog/${encodeURIComponent(id)}`);
      return validateCatalogItemResponse(response.data);
    } catch (error) {
      throw normalizeAxiosError(error);
    }
  }

  async function searchCatalog(query) {
    try {
      const response = await httpClient.get('/catalog/search', {
        params: { q: query },
      });
      return validateCatalogListResponse(response.data);
    } catch (error) {
      throw normalizeAxiosError(error);
    }
  }

  return {
    httpClient,
    listCatalog,
    getCatalogItem,
    searchCatalog,
  };
}

module.exports = {
  UpstreamServiceError,
  createCatalogClient,
};
