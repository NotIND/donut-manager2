const fs = require('fs');
const path = require('path');

const DATA_FILE = path.join(__dirname, '..', 'data', 'accounts.json');

const defaults = {
  accounts: [],
  settings: {
    java: { host: '127.0.0.1', port: 25565, version: '' },
    autoReconnect: true
  }
};

function readStore() {
  try {
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    return {
      accounts: Array.isArray(parsed.accounts) ? parsed.accounts.filter(a => a.edition === 'java') : [],
      settings: {
        ...defaults.settings,
        autoReconnect: parsed.settings?.autoReconnect !== false,
        java: { ...defaults.settings.java, ...((parsed.settings || {}).java || {}) },
      }
    };
  } catch {
    return structuredClone(defaults);
  }
}

function writeStore(data) {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  const temp = DATA_FILE + '.tmp';
  fs.writeFileSync(temp, JSON.stringify(data, null, 2), { mode: 0o600 });
  fs.renameSync(temp, DATA_FILE);
  try { fs.chmodSync(DATA_FILE, 0o600); } catch {}
}

module.exports = { readStore, writeStore };
