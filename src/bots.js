const path = require('path');
const crypto = require('crypto');
const { readStore } = require('./store');

class BotManager {
  constructor(io, deps = {}) {
    this.io = io;
    this.createBot = deps.createBot || ((options) => require('mineflayer').createBot(options));
    this.delay = deps.delay || (() => crypto.randomInt(2000, 6001));
    this.schedule = deps.schedule || setTimeout;
    this.cancel = deps.cancel || clearTimeout;
    this.pause = deps.pause || (() => new Promise(resolve => setTimeout(resolve, 1500)));
    this.sessions = new Map();
    this.chats = new Map();
    this.logs = [];
    this.generation = 0;
  }
  log(id, message) {
    const item = { time: new Date().toISOString(), id, message: String(message).slice(0, 500) };
    this.logs.unshift(item); this.logs.length = Math.min(this.logs.length, 150);
    this.io.emit('log', item); console.log(`[${id}] ${item.message}`);
  }
  chat(id, kind, message) {
    const item = { id, kind, time: new Date().toISOString(), message: String(message).slice(0, 4096) };
    const history = this.chats.get(id) || [];
    history.push(item); if (history.length > 200) history.shift();
    this.chats.set(id, history); this.io.emit('chat', item);
  }
  publicSessions() {
    return readStore().accounts.map(a => {
      const s = this.sessions.get(a.id);
      return { ...a, status: s?.status || 'STOPPED', reconnecting: !!s?.reconnecting };
    });
  }
  snapshot() { return { accounts: this.publicSessions(), logs: this.logs, settings: readStore().settings, chats: Object.fromEntries(this.chats) }; }
  emitState() { this.io.emit('state', { accounts: this.publicSessions() }); }
  async start(id, reconnectAttempt = 0) {
    const store = readStore();
    const account = store.accounts.find(a => a.id === id);
    if (!account) throw new Error('Account profile not found.');
    if (this.sessions.has(id)) throw new Error('This account is already running or connecting.');
    const target = store.settings.java;
    if (!target?.host || !Number.isInteger(Number(target.port))) throw new Error('Configure a valid server first.');
    const s = { id, status: 'CONNECTING', client: null, reconnectTimer: null, reconnectAttempt, reconnecting: reconnectAttempt > 0, kicked: false, retryable: false, spawned: false };
    this.sessions.set(id, s); this.emitState();
    this.log(id, `Connecting to ${target.host}:${target.port} (java).`);
    const current = () => this.sessions.get(id) === s;
    try {
      const options = { host: target.host, port: Number(target.port), username: account.email, auth: 'microsoft', profilesFolder: path.join(__dirname, '..', 'data', 'auth', id, 'java'), hideErrors: true,
        onMsaCode: data => {
          if (!current()) return;
          // Device codes are shown in the host terminal only, never broadcast or stored.
          console.log(`[${id}] Microsoft sign-in: ${data.message || `${data.verification_uri || 'https://microsoft.com/devicelogin'} code: ${data.user_code || ''}`}`);
          this.log(id, 'Microsoft sign-in required. See the host terminal.');
        }
      };
      if (target.version) options.version = target.version;
      const c = this.createBot(options); s.client = c;
      c.once('login', () => { if (current()) this.log(id, 'Java login accepted.'); });
      c.once('spawn', () => {
        if (!current()) { try { c.quit(); } catch {} return; }
        s.status = 'ONLINE'; s.spawned = true; s.reconnecting = false; s.reconnectAttempt = 0;
        this.log(id, 'Java bot spawned and is online.'); this.emitState();
      });
      c.on('messagestr', (message) => { if (current()) this.chat(id, 'incoming', message); });
      c.on('kicked', reason => { if (current()) { s.kicked = true; this.log(id, `Kicked: ${safeReason(reason)}. Automatic reconnect disabled for this disconnect.`); } });
      c.on('error', err => {
        if (!current()) return;
        s.retryable = ['ECONNRESET','ECONNREFUSED','ETIMEDOUT','EPIPE','ENETUNREACH','EHOSTUNREACH','EAI_AGAIN'].includes(err.code);
        if (!s.retryable) s.kicked = true;
        this.log(id, `Error: ${String(err.message || err).slice(0, 300)}`);
        // Auth/protocol errors may not emit end; retire immediately.
        if (!s.retryable) { this.onClosed(s, 'Stopped after authentication or protocol error.'); try { c.quit(); } catch {} }
      });
      c.once('end', reason => this.onClosed(s, `Disconnected: ${safeReason(reason)}`, reason));
    } catch (err) { this.log(id, `Could not start: ${err.message}`); this.cleanup(s); throw err; }
  }
  onClosed(s, message, reason) {
    if (this.sessions.get(s.id) !== s || s.status === 'RECONNECT_WAIT') return;
    this.log(s.id, message); s.client = null;
    // Only transport failures; never automatically rejoin after a server kick, ban, or auth failure.
    const networkEnd = /^(socketClosed|end|timeout|ECONNRESET|ETIMEDOUT)$/i.test(String(reason || ''));
    if (!s.kicked && (s.retryable || (s.spawned && networkEnd)) && readStore().settings.autoReconnect && s.reconnectAttempt < 5) {
      s.status = 'RECONNECT_WAIT'; s.reconnecting = true;
      const delay = this.delay(); this.log(s.id, `Reconnect in ${(delay/1000).toFixed(2)} seconds.`); this.emitState();
      s.reconnectTimer = this.schedule(async () => {
        if (this.sessions.get(s.id) !== s) return;
        this.sessions.delete(s.id);
        if (!readStore().settings.autoReconnect) { this.emitState(); return; }
        try { await this.start(s.id, s.reconnectAttempt + 1); } catch (err) { this.log(s.id, `Reconnect failed: ${err.message}`); this.emitState(); }
      }, delay);
    } else this.cleanup(s);
  }
  cleanup(s) { if (s.reconnectTimer) this.cancel(s.reconnectTimer); if (this.sessions.get(s.id) === s) this.sessions.delete(s.id); this.emitState(); }
  send(id, message) {
    const s = this.sessions.get(id);
    if (!s || s.status !== 'ONLINE' || !s.client) throw new Error('This account is not online.');
    if (typeof message !== 'string' || !message.trim() || message.length > 256 || /[\r\n\x00-\x1f\x7f]/.test(message)) throw new Error('Enter one message or command of 1–256 characters.');
    s.client.chat(message); this.chat(id, 'outgoing', message);
  }
  stop(id) {
    const s = this.sessions.get(id); if (!s) return false;
    const client = s.client; s.client = null; this.cleanup(s);
    try { client?.quit('Stopped from dashboard'); } catch (err) { this.log(id, `Stop warning: ${err.message}`); }
    this.log(id, 'Stopped by user.'); return true;
  }
  async startMany(ids) {
    const results = []; const generation = this.generation;
    for (const id of new Set(ids)) {
      if (generation !== this.generation) break;
      try { await this.start(id); results.push({ id, ok: true }); }
      catch (err) { results.push({ id, ok: false, error: err.message }); }
      await this.pause();
    }
    return results;
  }
  stopAll() { this.generation++; for (const id of [...this.sessions.keys()]) this.stop(id); }
  shutdown() { this.stopAll(); }
}
function safeReason(value) { if (typeof value === 'string') return value; try { return JSON.stringify(value); } catch { return String(value); } }
module.exports = BotManager;
