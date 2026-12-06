'use strict';
// Run against a temporary copy: node assets/bots-off-test.js [path-to-go-executable]
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process');
const root = path.join(__dirname, '..'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zs-bots-')), port = 4000;
const wait = ms => new Promise(r => setTimeout(r, ms));
async function run(cmd, args) {
  const proc = spawn(cmd, args, { cwd: dir, env: { ...process.env, NO_BROWSER: '1' } });
  let output = ''; proc.stdout.on('data', d => output += d); proc.stderr.on('data', d => output += d);
  let ws;
  try {
    for (let i = 0; !output.includes('Keep this window open'); i++) { if (i > 100 || proc.exitCode !== null) throw Error(output || 'server did not start'); await wait(100); }
    assert(output.includes('http://localhost:' + port + '\n'), 'test port unavailable');
    ws = new WebSocket('ws://localhost:' + port); const messages = [];
    ws.onmessage = e => messages.push(JSON.parse(e.data));
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    const send = async m => { ws.send(JSON.stringify(m)); await wait(100); };
    await send({ t: 'hello', name: 'test' });
    assert.strictEqual(messages.find(m => m.t === 'welcome').game.allowBots, false, 'server must report that bots are disabled');
    await send({ t: 'room', room: 0 });
    await send({ t: 'set', bots: true, diff: 'hard' });
    const lobby = messages.filter(m => m.t === 'lobby').pop();
    assert.strictEqual(lobby.settings.bots, false, 'host must not be able to enable bots');
    assert.strictEqual(lobby.settings.diff, 'normal', 'host must not be able to change bot difficulty');
    console.log('PASS ' + cmd);
  } finally { if (ws) ws.close(); proc.kill(); await new Promise(r => proc.exitCode !== null ? r() : proc.once('exit', r)); }
}
(async () => {
  try {
    fs.cpSync(path.join(root, 'assets'), path.join(dir, 'assets'), { recursive: true });
    for (const f of ['index.html', 'config.js']) fs.copyFileSync(path.join(root, f), path.join(dir, f));
    fs.writeFileSync(path.join(dir, '.env'), 'PORTS=' + port + '\nBOTS=off\nBOT_LEVEL=normal\n');
    await run(process.execPath, ['assets/server.js']);
    if (process.argv[2]) { const exe = path.join(dir, 'test-server.exe'); fs.copyFileSync(path.resolve(process.argv[2]), exe); await run(exe, []); }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
})().catch(e => { console.error(e); process.exitCode = 1; });
