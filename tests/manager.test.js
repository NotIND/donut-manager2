const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
// Copy modules to a temporary directory so real profile files are never modified.
const dir = fs.mkdtempSync(path.join(os.tmpdir(),'donut-test-'));
fs.mkdirSync(path.join(dir,'src'));
for(const name of ['bots.js','store.js','access.js']) fs.copyFileSync(path.join(__dirname,'..','src',name),path.join(dir,'src',name));
const BotManager = require(path.join(dir,'src/bots.js'));
const {readStore,writeStore} = require(path.join(dir,'src/store.js'));
const createGuard = require(path.join(dir,'src/access.js'));
after(()=>fs.rmSync(dir,{recursive:true,force:true}));
function setup() {
  const profiles = Array.from({length:12},(_,i)=>({id:`id${i}`,edition:'java',name:`Test ${i}`,email:`test${i}@example.invalid`}));
  writeStore({accounts:profiles,settings:{java:{host:'127.0.0.1',port:25565,version:''},autoReconnect:true}});
  const clients = [], timers = [], events = [];
  const m = new BotManager({emit:(...args)=>events.push(args)},{createBot:()=>{ const c = new EventEmitter(); c.sent=[];c.chat=x=>c.sent.push(x);c.quit=()=>c.emit('end','socketClosed');clients.push(c);return c;},delay:()=>4321,schedule:(fn,ms)=>{ const t={fn,ms,cancelled:false};timers.push(t);return t;},cancel:t=>t.cancelled=true});
  return {m,clients,timers,events,profiles};
}
test('12 profiles stored and listed with no five-account cap',()=>{const {m}=setup();assert.equal(readStore().accounts.length,12);assert.equal(m.publicSessions().length,12);});
test('chat is separated, outgoing commands are sent to the correct client, offline and invalid rejected',async()=>{const {m,clients}=setup();await m.start('id0');await m.start('id1');clients.forEach(c=>c.emit('spawn'));clients[0].emit('messagestr','hello zero');clients[1].emit('messagestr','hello one');m.send('id1','/help');assert.deepEqual(clients[1].sent,['/help']);assert.deepEqual(clients[0].sent,[]);assert.deepEqual(m.chats.get('id0').map(x=>x.message),['hello zero']);assert.deepEqual(m.chats.get('id1').map(x=>x.message),['hello one','/help']);assert.throws(()=>m.send('id2','x'));assert.throws(()=>m.send('id1','a\nb'));assert.throws(()=>m.send('id1','x'.repeat(257)));m.stopAll();});
test('chat memory bounded per account',async()=>{const {m,clients}=setup();await m.start('id0');clients[0].emit('spawn');for(let i=0;i<220;i++)clients[0].emit('messagestr',String(i));assert.equal(m.chats.get('id0').length,200);assert.equal(m.chats.get('id0')[0].message,'20');m.stopAll();});
test('transport disconnect schedules reconnect in range and successful spawn resets retries',async()=>{const {m,clients,timers}=setup();await m.start('id0');clients[0].emit('spawn');clients[0].emit('end','socketClosed');assert.equal(m.sessions.get('id0').status,'RECONNECT_WAIT');assert.equal(timers[0].ms,4321);await timers[0].fn();assert.equal(clients.length,2);clients[1].emit('spawn');assert.equal(m.sessions.get('id0').reconnectAttempt,0);m.stopAll();});
test('default random delay remains inside 2–6 seconds',()=>{const m=new BotManager({emit(){}});for(let i=0;i<1000;i++){const delay=m.delay();assert.ok(delay>=2000 && delay<=6000);}});
test('manual stop cancels pending retry; kick and authentication error do not retry',async()=>{const {m,clients,timers}=setup();await m.start('id0');clients[0].emit('spawn');clients[0].emit('end','socketClosed');m.stop('id0');assert.equal(timers[0].cancelled,true);await timers[0].fn();assert.equal(clients.length,1);await m.start('id1');clients[1].emit('spawn');clients[1].emit('kicked','server kick');clients[1].emit('end','socketClosed');await m.start('id2');clients[2].emit('error',new Error('Unauthorized'));assert.equal(timers.length,1);assert.equal(m.sessions.size,0);});
test('disabled reconnect and five consecutive retry cap',async()=>{const {m,clients,timers}=setup();await m.start('id0',5);clients[0].emit('error',Object.assign(new Error('reset'),{code:'ECONNRESET'}));clients[0].emit('end','socketClosed');assert.equal(timers.length,0);const s=readStore();s.settings.autoReconnect=false;writeStore(s);await m.start('id1');clients[1].emit('spawn');clients[1].emit('end','socketClosed');assert.equal(timers.length,0);});
test('Stop all cancels queued bulk work',async()=>{const {m,clients,profiles}=setup();const promise=m.startMany(profiles.map(p=>p.id));await new Promise(r=>setTimeout(r,10));m.stopAll();await promise;assert.equal(clients.length,1);assert.equal(m.sessions.size,0);});
function check(guard,headers){const res={statusCode:200,headers:{},setHeader(k,v){this.headers[k]=v},end(){}};let passed=false;guard({headers},res,()=>passed=true);return {passed,status:res.statusCode,headers:res.headers};}
test('public access rejects absent or wrong credentials, wrong origin and host; accepts correct credentials',()=>{const pw='a'.repeat(48);const g=createGuard({publicMode:true,port:3000,publicIp:'192.0.2.1',password:pw});const host='192.0.2.1:3000';const authorization='Basic '+Buffer.from('admin:'+pw).toString('base64');assert.equal(check(g,{host}).status,401);assert.equal(check(g,{host,authorization:'Basic wrong'}).status,401);assert.equal(check(g,{host,authorization,origin:'https://evil.invalid'}).status,403);assert.equal(check(g,{host:'evil.invalid',authorization}).status,403);assert.equal(check(g,{host,authorization,origin:'https://'+host}).passed,true);});
test('local access allows loopback and rejects DNS rebinding and cross origin',()=>{const g=createGuard({publicMode:false,port:3000});assert.equal(check(g,{host:'127.0.0.1:3000'}).passed,true);assert.equal(check(g,{host:'localhost:3000',origin:'http://evil.invalid'}).status,403);assert.equal(check(g,{host:'evil.invalid:3000'}).status,403);});

test('bulk start launches all twelve selected profiles',async()=>{const {m,clients,profiles}=setup();m.pause=async()=>{};const results=await m.startMany(profiles.map(p=>p.id));assert.equal(results.length,12);assert.ok(results.every(x=>x.ok));assert.equal(clients.length,12);m.stopAll();});
