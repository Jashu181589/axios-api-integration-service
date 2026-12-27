function getClientConfig(overrides = {}) {
  const baseURL =
    overrides.baseURL ||
    process.env.UPSTREAM_BASE_URL ||
    'http://127.0.0.1:4000';

  const parsedTimeout = Number(
    overrides.timeout !== undefined
      ? overrides.timeout
      : process.env.UPSTREAM_TIMEOUT_MS
  );
  const timeout =
    Number.isFinite(parsedTimeout) && parsedTimeout > 0 ? parsedTimeout : 2000;

  return {
    baseURL,
    timeout,
  };
}

module.exports = {
  getClientConfig,
};
