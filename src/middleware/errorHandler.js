function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function handleError(res, error) {
  const status = error && Number.isInteger(error.status) ? error.status : 500;
  const code = (error && error.code) || 'INTERNAL_SERVER_ERROR';
  const message =
    status >= 500 && !error.code
      ? 'Internal server error'
      : (error && error.message) || 'Request failed';

  sendJson(res, status, {
    error: {
      status,
      code,
      message,
    },
  });
}

module.exports = {
  sendJson,
  handleError,
};
