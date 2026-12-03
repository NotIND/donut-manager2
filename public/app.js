const socket = io({transports:['polling']});
let state = { accounts: [], logs: [], settings: null, chats: {} };
const $ = id => document.getElementById(id);

async function api(url, method='GET', body) {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Dashboard-Request': '1' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function render() {
  const a = state.accounts || [];
  $('total').textContent = a.length;
  $('online').textContent = a.filter(x => x.status === 'ONLINE').length;
  $('starting').textContent = a.filter(x => ['CONNECTING','RECONNECT_WAIT'].includes(x.status)).length;
  const shown = a;
  const selected = new Set([...document.querySelectorAll('.selectBot:checked')].map(x=>x.value));
  const drafts = new Map([...document.querySelectorAll('.chatInput')].map(x=>[x.dataset.id,x.value]));
  const opened = new Set([...document.querySelectorAll('details.chat[open]')].map(x=>x.dataset.id));
  const focus = document.activeElement?.classList.contains('chatInput') ? {id:document.activeElement.dataset.id, start:document.activeElement.selectionStart, end:document.activeElement.selectionEnd} : null;
  $('accounts').innerHTML = shown.length ? shown.map(x => `
    <div class="accountCard"><div class="account">
      <div class="accountMain">
        <input type="checkbox" class="selectBot" value="${esc(x.id)}" ${selected.has(x.id)?'checked':''} aria-label="Select ${esc(x.name)}">
        <div><div class="accountName">${esc(x.name)}</div><div class="sub">${esc(x.edition.toUpperCase())} · ${esc(x.status || 'STOPPED')} · ${esc(x.email)}</div></div>
      </div>
      <div class="botActions">
        <button class="primary" data-start="${esc(x.id)}" ${['CONNECTING','ONLINE','RECONNECT_WAIT'].includes(x.status)?'disabled':''}>Start</button>
        <button data-stop="${esc(x.id)}" ${x.status==='STOPPED'?'disabled':''}>Stop</button>
        <button class="danger" data-delete="${esc(x.id)}" ${x.status!=='STOPPED'?'disabled':''}>Delete</button>
      </div>
    </div>
    <details class="chat" data-id="${esc(x.id)}" ${opened.has(x.id)?'open':''}>
      <summary>Chat &amp; commands</summary>
      <div class="chatHistory" data-id="${esc(x.id)}"></div>
      <form class="chatForm" data-id="${esc(x.id)}"><input class="chatInput" data-id="${esc(x.id)}" maxlength="256" placeholder="Message or /command" aria-label="Chat for ${esc(x.name)}" value="${esc(drafts.get(x.id)||'')}" ${x.status==='ONLINE'?'':'disabled'}><button class="primary" ${x.status==='ONLINE'?'':'disabled'}>Send</button></form>
    </details></div>`).join('') : '<p class="muted">No matching profiles.</p>';
  document.querySelectorAll('.chatHistory').forEach(el => renderChat(el.dataset.id));
  document.querySelectorAll('.chatForm').forEach(form => form.onsubmit = async e => {
    e.preventDefault(); const input = form.querySelector('input'); const message = input.value;
    if (!message.trim()) return;
    try { await api(`/api/bots/${form.dataset.id}/chat`,'POST',{message}); const current = [...document.querySelectorAll('.chatInput')].find(x=>x.dataset.id===form.dataset.id); if(current?.value===message) current.value=''; } catch(err) { alert(err.message); }
  });
  if (focus) { const input = [...document.querySelectorAll('.chatInput')].find(x=>x.dataset.id===focus.id); if(input && !input.disabled){input.focus();input.setSelectionRange(focus.start,focus.end);} }
  document.querySelectorAll('[data-start]').forEach(b => b.onclick = () => runAction(`/api/bots/${b.dataset.start}/start`,'POST'));
  document.querySelectorAll('[data-stop]').forEach(b => b.onclick = () => runAction(`/api/bots/${b.dataset.stop}/stop`,'POST'));
  document.querySelectorAll('[data-delete]').forEach(b => b.onclick = async () => {
    if (!confirm('Delete this profile and its saved profile entry? Authentication cache files are retained on disk.')) return;
    try { await api(`/api/accounts/${b.dataset.delete}`,'DELETE'); await refresh(); } catch(e) { alert(e.message); }
  });
  $('logs').innerHTML = (state.logs || []).slice(0,80).map(l => `<div class="log"><time>${esc(new Date(l.time).toLocaleTimeString())}</time> [${esc(l.id)}] ${esc(l.message)}</div>`).join('') || '<p class="muted">No activity yet.</p>';
}
function renderChat(id) {
  const el = [...document.querySelectorAll('.chatHistory')].find(x=>x.dataset.id===id);
  if (!el) return;
  const items = state.chats?.[id] || [];
  const nearBottom = el.scrollHeight-el.scrollTop-el.clientHeight < 45;
  el.innerHTML = items.map(m=>`<div class="chatLine ${m.kind==='outgoing'?'outgoing':''}"><time>${esc(new Date(m.time).toLocaleTimeString())}</time> ${m.kind==='outgoing'?'You: ':''}${esc(m.message)}</div>`).join('') || '<p class="muted">No messages yet.</p>';
  if(nearBottom) el.scrollTop=el.scrollHeight;
}
async function runAction(url, method) {
  try { await api(url, method); await refresh(); }
  catch(e) { alert(e.message); }
}
function loadSettings(s) {
  if (!s) return;
  $('javaHost').value = s.java.host;
  $('javaPort').value = s.java.port;
  $('javaVersion').value = s.java.version || '';
  $('autoReconnect').checked = !!s.autoReconnect;
}
async function refresh() {
  state = await api('/api/state');
  loadSettings(state.settings);
  render();
}
$('addForm').onsubmit = async e => {
  e.preventDefault();
  try {
    await api('/api/accounts','POST',{
      name:$('name').value, email:$('email').value
    });
    e.target.reset();
    await refresh();
    alert('Profile added. Press Start when your server settings are saved.');
  } catch(err) { alert(err.message); }
};
$('saveSettings').onclick = async () => {
  try {
    const result = await api('/api/settings','PUT',{
      java:{host:$('javaHost').value,port:$('javaPort').value,version:$('javaVersion').value},
      autoReconnect:$('autoReconnect').checked
    });
    loadSettings(result.settings);
    alert('Server settings saved.');
  } catch(e) { alert(e.message); }
};
$('startSelected').onclick = async () => {
  const ids = [...document.querySelectorAll('.selectBot:checked')].map(x=>x.value);
  if (!ids.length) return alert('Select at least one account first.');
  try {
    const result = await api('/api/bots/start-selected','POST',{ids});
    const failed = result.results.filter(x=>!x.ok);
    if (failed.length) alert(failed.map(x=>x.error).join('\n'));
    await refresh();
  } catch(e) { alert(e.message); }
};
$('stopAll').onclick = () => runAction('/api/bots/stop-all','POST');
$('clearLogs').onclick = () => { state.logs=[]; render(); };
socket.on('connect',()=>{$('connection').textContent='CONNECTED';});
socket.on('disconnect',()=>{$('connection').textContent='DISCONNECTED';});
socket.on('state',s=>{state={...state,...s};render();});
socket.on('log',l=>{state.logs=[l,...(state.logs||[])].slice(0,150);render();});
socket.on('chat',m=>{state.chats ||= {}; const history=state.chats[m.id] ||= []; history.push(m); if(history.length>200)history.shift();renderChat(m.id);});
refresh().catch(e=>{$('connection').textContent='API ERROR';alert(e.message);});
