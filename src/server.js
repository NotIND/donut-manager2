const express = require('express');
const http = require('http');
const https = require('https');
const fs = require('fs');
const { Server } = require('socket.io');
const crypto = require('crypto');
const path = require('path');
const { readStore, writeStore } = require('./store');
const BotManager = require('./bots');

const PUBLIC = process.env.DASHBOARD_PUBLIC === '1';
const HOST = PUBLIC ? '0.0.0.0' : '127.0.0.1';
const PORT = Number(process.env.PORT || 3000);
const dataDir = path.join(__dirname, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
const app = express();
app.disable('x-powered-by');
let password;
if (PUBLIC) {
  const file = path.join(dataDir, 'dashboard-password');
  if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(24).toString('hex') + '\n', { mode: 0o600, flag: 'wx' });
  password = fs.readFileSync(file, 'utf8').trim();
  if (password.length < 24) throw new Error('Dashboard password must be at least 24 characters.');
}
const server = PUBLIC ? https.createServer({ key: fs.readFileSync(path.join(dataDir,'tls-key.pem')), cert: fs.readFileSync(path.join(dataDir,'tls-cert.pem')) }, app) : http.createServer(app);
const guard = require('./access')({ publicMode: PUBLIC, port: PORT, publicIp: process.env.PUBLIC_IP, password });
// Polling uses the browser's same-origin HTTP credentials; every Engine.IO request is checked.
const io = new Server(server, { transports: ['polling'] });
io.engine.use(guard);
const manager = new BotManager(io);
app.use(guard);
app.use((req,res,next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  if (!['GET','HEAD','OPTIONS'].includes(req.method) && req.headers['x-dashboard-request'] !== '1') return res.status(403).json({error:'Invalid request'});
  next();
});
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, '..', 'public')));

function cleanAccount(a) {
  return { id: a.id, name: a.name, edition: a.edition, email: a.email };
}

app.get('/api/state', (req, res) => {
  res.json(manager.snapshot());
});

app.put('/api/settings', (req, res) => {
  const store = readStore();
  const body = req.body || {};
  for (const edition of ['java']) {
    const item = body[edition] || {};
    const host = String(item.host || '').trim();
    const port = Number(item.port);
    if (!host || host.length > 253 || !Number.isInteger(port) || port < 1 || port > 65535) {
      return res.status(400).json({ error: `Enter a valid ${edition} hostname/IP and port.` });
    }
    store.settings[edition] = {
      ...store.settings[edition],
      host,
      port,
      version: String(item.version || '').trim().slice(0, 30)
    };
  }
  store.settings.autoReconnect = !!body.autoReconnect;
  writeStore(store);
  io.emit('settings:update', store.settings);
  res.json({ success: true, settings: store.settings });
});

app.post('/api/accounts', (req, res) => {
  const { name, email } = req.body || {};
  const edition = 'java';
  if (!name) {
    return res.status(400).json({ error: 'Enter an account name.' });
  }
  const store = readStore();
  const account = {
    id: crypto.randomUUID(),
    name: String(name).trim().slice(0, 32),
    edition,
    email: String(email || '').trim().slice(0, 254)
  };
  if (!account.name) return res.status(400).json({ error: 'Account name is required.' });
  if (!account.email) return res.status(400).json({ error: 'Enter the Microsoft account email used for this edition.' });
  store.accounts.push(account);
  writeStore(store);
  manager.emitState();
  res.json({ success: true, account: cleanAccount(account) });
});

app.delete('/api/accounts/:id', (req, res) => {
  if (manager.sessions.has(req.params.id)) return res.status(409).json({ error: 'Stop this bot before deleting its profile.' });
  const store = readStore();
  store.accounts = store.accounts.filter(a => a.id !== req.params.id);
  writeStore(store);
  manager.chats.delete(req.params.id);
  manager.emitState();
  res.json({ success: true });
});

app.post('/api/bots/:id/start', async (req, res) => {
  try {
    await manager.start(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/bots/:id/stop', (req, res) => {
  manager.stop(req.params.id);
  res.json({ success: true });
});

app.post('/api/bots/start-selected', async (req, res) => {
  const ids = Array.isArray(req.body.ids) ? req.body.ids.filter(id => typeof id === 'string') : [];
  res.json({ results: await manager.startMany(ids) });
});

app.post('/api/bots/:id/chat', (req, res) => {
  try { manager.send(req.params.id, req.body?.message); res.json({success:true}); }
  catch (err) { res.status(400).json({error:err.message}); }
});

app.post('/api/bots/stop-all', (req, res) => {
  manager.stopAll();
  res.json({ success: true });
});

app.get('/api/health', (req, res) => res.json({ ok: true, uptime: process.uptime() }));

io.on('connection', socket => socket.emit('state', manager.snapshot()));

server.listen(PORT, HOST, () => {
  console.log(`Donut Manager: ${PUBLIC ? 'https://' + process.env.PUBLIC_IP : 'http://127.0.0.1'}:${PORT}`);
  if (PUBLIC) console.log('Username: admin. Password: cat data/dashboard-password (keep private). Verify TLS fingerprint before login.');
  console.log('Use only on servers where automated clients are permitted.');
});

function shutdown() {
  manager.shutdown();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
