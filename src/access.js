const crypto = require('node:crypto');
function createGuard({ publicMode: PUBLIC, port: PORT, publicIp, password }) {
const expected = PUBLIC ? Buffer.from('Basic ' + Buffer.from('admin:' + password).toString('base64')) : null;
return function guard(req, res, next) {
  const host = req.headers.host || '';
  const allowed = PUBLIC ? [publicIp + ':' + PORT] : ['127.0.0.1:' + PORT, 'localhost:' + PORT];
  if (!allowed.includes(host) || (req.headers.origin && req.headers.origin !== (PUBLIC ? 'https://' : 'http://') + host)) {
    res.statusCode = 403; return res.end('Invalid host or origin');
  }
  if (PUBLIC) {
    const value = Buffer.from(req.headers.authorization || '');
    if (value.length !== expected.length || !crypto.timingSafeEqual(value, expected)) {
      res.statusCode = 401; res.setHeader('WWW-Authenticate', 'Basic realm="Donut Manager", charset="UTF-8"'); return res.end('Authentication required');
    }
  }
  res.setHeader('Cache-Control', 'no-store');
  next();
}
}
module.exports = createGuard;
