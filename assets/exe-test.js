'use strict';
// Checks that the portable exe (exe-server.go) answers exactly as assets/server.js does. Each is started in turn on a
// throwaway copy in the temp folder and the same visit is played against it: every page and file, a thousand old results,
// rooms with their lobbies, matches with a watcher, saved results, WebSocket frames made by hand. Then the two records are
// compared. On the way it checks, on each server by itself, what the rooms promise (who sees what, who gets in) and that the
// settings are the ones its .env gives.
// Run it after build-exe.bat:   node assets/exe-test.js      (port 4000; set PORT for another)
// Nothing in the project folder is written, and the results/ of the real game are never read.
const fs = require('fs'), path = require('path'), os = require('os'), net = require('net'), crypto = require('crypto'), { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..'), EXE = path.join(ROOT, 'dist', 'ZeroSector.exe'), PORT = +process.env.PORT || 4000, URL = 'http://localhost:' + PORT;
const TMP = path.join(os.tmpdir(), 'zs-exe-test'), STEP = 120;   // one fixed folder, so Windows Firewall asks about the copied exe once and not on every run
const wait = ms => new Promise(r => setTimeout(r, ms)), sha = d => crypto.createHash('sha1').update(d).digest('hex');
// the two servers may write the keys of a message in a different order: compare them sorted
const sorted = v => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v;

const PATHS = ['/', '/index.html', '/?a=1', '/watch', '/admin', '/watch?key=x', '/watch/', '/admin/?key=x&y=1', '/config.js', '/assets/game.js', '/assets/three.min.js',
  '/assets/fonts/vazirmatn.woff2', '/assets/brand/logo.png', '/assets/brand/none.png', '/assets/brand/a..png', '/assets/brand/logo.txt', '/assets/brand/', '/favicon.ico',
  '/results', '/results/', '/nope', '/assets/server.js', '/assets/fonts/OFL.txt', '/.env', '/watch-key.txt', '/results/results.json', '/config.js/', '/%69ndex.html'];

// The .env both servers are given: no setting has its usual value, and it is written the awkward ways a hand-edited file may be
// (a byte-order mark, Windows line ends, spaces, quotes, a setting given twice, a number far too big, lines that are no setting).
const SIZE = 4, KEY = 'secret key', ENV = '﻿# settings for this test\r\nROOMS=9\r\n  ROOMS = 4 \r\nTEAM_SIZE=' + SIZE + '\r\nROUNDS=7\r\nROUND_SECONDS="90"\r\nSTART_MONEY=999999\r\n' +
  'BOTS=On\r\nBOT_LEVEL=\'hard\'\r\nWATCH_KEY= ' + KEY + ' \r\nPORTS=' + PORT + ', 4001 99999 x\r\nnot a setting\r\n=nothing\r\n9LIVES=1\r\n#ROUNDS=3\r\n';

function oldResults() {          // 1000 made-up matches about 32 hours apart: every Persian month, four new years, a leap year, every hour of the day
  let seed = 7;
  const rnd = n => (seed = seed * 48271 % 2147483647) % n, names = ['علی', 'سارا', 'Reza', 'بات ۱', 'مریم', '?'], out = [];
  for (let i = 0; i < 1000; i++) {
    const score = [rnd(6), rnd(6)], players = [];
    for (let j = rnd(11); j >= 0; j--) players.push({ n: names[rnd(names.length)], t: rnd(2), b: rnd(2), k: rnd(4) * rnd(5), h: rnd(9), d: rnd(4) });
    const r = { at: new Date(Date.UTC(2024, 1, 20, 3, 17) + i * 1899 * 60000).toISOString(), dur: rnd(87000), rounds: 1 + rnd(5), of: 5, score,
      win: score[0] > score[1] ? 0 : score[1] > score[0] ? 1 : -1, diff: ['easy', 'normal', 'hard', 'other'][rnd(4)], room: 1 + rnd(3), players };
    if (i % 7 === 0) delete r.of;                    // matches saved before "of" was kept
    if (i % 5 === 0) delete r.room;                  // ...and before there were rooms
    out.push(r);
  }
  return JSON.stringify(out);
}

// a WebSocket frame as a browser sends it (masked), or bare
function frame(op, fin, text, bare) {
  const p = Buffer.from(text), m = Buffer.from([7, 200, 31, 90]), n = p.length, mask = bare ? 0 : 128;
  const head = n < 126 ? Buffer.from([(fin ? 128 : 0) | op, mask | n]) : Buffer.from([(fin ? 128 : 0) | op, mask | 126, n >> 8, n & 255]);
  return bare ? Buffer.concat([head, p]) : Buffer.concat([head, m, p.map((b, i) => b ^ m[i & 3])]);
}
// A WebSocket client made by hand: it can send what a browser never would (a ping, one message in pieces, a bad greeting).
function rawClient(greeting) {
  const sock = net.connect(PORT, '127.0.0.1'), got = [];
  let buf = Buffer.alloc(0), head = null;
  sock.on('error', () => {}); sock.on('close', () => got.push('CLOSED'));
  sock.on('data', d => {
    buf = Buffer.concat([buf, d]);
    if (head === null) { const e = buf.indexOf('\r\n\r\n'); if (e < 0) return; head = buf.subarray(0, e).toString(); got.push(head); buf = buf.subarray(e + 4); }
    for (;;) {
      if (buf.length < 2) return;
      let n = buf[1] & 127, off = 2;
      if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); off = 4; } else if (n === 127) { if (buf.length < 10) return; n = Number(buf.readBigUInt64BE(2)); off = 10; }
      if (buf.length < off + n) return;
      const first = buf[0], p = buf.subarray(off, off + n);
      buf = buf.subarray(off + n);
      got.push(first === 0x81 ? sorted(JSON.parse(p.toString())) : { first, hex: p.toString('hex') });
    }
  });
  sock.write(greeting);
  return { got, sock, say: async b => { sock.write(b); await wait(STEP); } };
}
const GREET = 'GET / HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\n';

async function play(dir, cmd, args) {
  const rec = { http: {}, ws: {} }, kid = spawn(cmd, args, { cwd: dir, env: { ...process.env, NO_BROWSER: '1' } });   // its settings are in the .env put next to it
  let out = '';
  kid.stdout.on('data', d => out += d); kid.stderr.on('data', d => out += d);
  const gone = new Promise(r => kid.on('exit', r)), open = [];
  const disk = f => fs.readFileSync(path.join(dir, 'results', f), 'utf8');
  // the three matches saved during the visit carry the time of the visit: blank it out (on the three newest cards) before comparing
  const noDates = html => { for (let i = 0; i < 3; i++) html = html.replace(/(<span class="no">[^<]*<\/span>(?:<span class="rm">[^<]*<\/span>)?<span>)[^<]+/, '$1'); return html; };
  try {
    for (let i = 0; !out.includes('Keep this window open'); i++) { if (i > 150 || kid.exitCode !== null) throw new Error('the server did not start:\n' + out); await wait(100); }
    if (!out.includes(URL + '\n')) throw new Error('port ' + PORT + ' is taken: stop what is using it, or set PORT to a free one');

    for (const p of PATHS) {
      const r = await fetch(URL + p, { redirect: 'manual' }), b = Buffer.from(await r.arrayBuffer());
      rec.http[p] = [r.status, r.headers.get('content-type'), r.headers.get('cache-control'), r.headers.get('location'), b.length, sha(b)];
    }
    rec.pageOnDisk = sha(disk('results.html'));       // written when the server starts

    const join = async (hello, room) => {             // connect and say hello; with a room, walk into it too
      const ws = new WebSocket('ws://localhost:' + PORT), got = [];
      ws.onmessage = e => got.push(sorted(JSON.parse(e.data))); ws.onclose = () => got.push('CLOSED');
      await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('WebSocket did not connect')); });
      const say = async o => { ws.send(typeof o === 'string' ? o : JSON.stringify(o)); await wait(STEP); };
      open.push(ws); await say(hello); if (room !== undefined) await say({ t: 'room', room });
      return { got, ws, say, id: () => got.find(m => m.t === 'welcome').id, last: t => got.filter(m => m.t === t).pop() };
    };
    const say = async list => { for (const [who, m] of list) await who.say(m); }, rule = rec.rules = {};

    // by hand: a ping, then "hello" as a watcher in three pieces, cut once more in the middle of a frame; then into the first room
    const raw = rawClient(GREET + 'Upgrade: WebSocket\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n');
    await wait(STEP); await raw.say(frame(9, 1, 'hi'));
    const hello = Buffer.concat([frame(1, 0, '{"t":"hel'), frame(0, 0, 'lo","spec":1,'), frame(0, 1, '"key":"' + KEY + '","name":"دستی"}')]);
    await raw.say(hello.subarray(0, 9)); await raw.say(hello.subarray(9));
    await raw.say(frame(10, 1, 'pong nobody asked for')); await raw.say(frame(2, 1, 'binary: ignored')); await raw.say(frame(1, 1, '{"t":"name","name":"بی‌ماسک"}', true));
    await raw.say(frame(1, 1, '{"t":"room","room":0}'));
    const noKey = rawClient(GREET + 'Upgrade: websocket\r\n\r\n'), notWs = rawClient(GREET + 'Upgrade: h2c\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n');

    // three rooms: a, b, c and the watcher w in the first, x and y in the second, nobody in the third; "hallway" never picks one
    const hallway = await join({ t: 'hello', name: 'سالن' }), rooms = () => hallway.last('rooms').rooms, ids = r => rooms()[r].players.map(p => p.id).join(' ');
    const a = await join({ t: 'hello', name: 'علی' }, 0), b = await join({ t: 'hello', name: ' <b>Sara</b> & "co"  ' }, 0), c = await join({ t: 'hello' }, 0), w = await join({ t: 'hello', spec: 1, key: KEY, name: 'x'.repeat(30) }, 0);
    const x = await join({ t: 'hello', name: 'ایکس' }, 1), y = await join({ t: 'hello', name: 'ایگرگ' }, 1), rawId = raw.got.find(m => m.t === 'welcome').id;
    rule['the settings are the ones in .env'] = JSON.stringify(a.got.find(m => m.t === 'welcome').game) === '{"allowBots":true,"roundSeconds":90,"rounds":7,"startMoney":16000,"teamSize":' + SIZE + '}' && JSON.stringify(x.got.find(m => m.t === 'lobby').settings) === '{"bots":true,"diff":"hard"}';
    rule['whoever has picked no room is shown every room and who is in it'] = rooms().length === 4 && ids(0) === [rawId, a.id(), b.id(), c.id(), w.id()].join(' ') && ids(1) === x.id() + ' ' + y.id() && ids(2) === '' && ids(3) === '';
    rule['the first player into a room is its host (a watcher never is)'] = a.last('lobby').host === a.id() && a.last('lobby').room === 0 && x.last('lobby').host === x.id() && x.last('lobby').room === 1;
    const seen = hallway.got.length;
    await say([[hallway, { t: 'room', room: 7 }], [hallway, { t: 'room', room: '1' }], [hallway, { t: 'room', room: 0.5 }], [hallway, { t: 'team', team: 0 }], [hallway, { t: 'phase', phase: 'game' }], [hallway, { t: 'g', k: 'lost' }], [hallway, { t: 'name', name: 'هنوز سالن' }]]);
    rule['there is no way into a room that does not exist, and nothing to do outside one'] = hallway.got.length === seen;

    // the second room sets itself up and starts, by itself
    await say([[y, { t: 'set', bots: false }], [x, { t: 'set', bots: false, diff: 'easy' }], [x, { t: 'phase', phase: 'game' }], [x, { t: 'g', k: 's', note: 'second room only' }], [x, { t: 'snapto', to: w.id(), s: 1 }],
      [x, { t: 'result', score: [2, 5], rounds: 7, dur: 300, players: [{ n: 'ایکس', t: 1, k: 3 }] }]]);
    rule['each room has its own match'] = rooms().map(r => r.phase).join() === 'lobby,game,lobby,lobby';

    // the first room: the visit this test always made
    const result = { t: 'result', score: [3, '2', 7], dur: 754.9, rounds: 5.2, players: [{ n: 'علی', t: 0, k: 7, h: 2, d: 3 }, { n: '<i>بات</i>', t: 1, b: 1, k: 7, h: 0, d: 1 }, null, 5, 'text', [],
      { n: '', t: 1, b: 0, k: -4, h: 1e9, d: '6' }, { t: '1', k: 0.9, b: 'yes' }, { n: 12, k: 2, d: 9 }, { n: 'سارا', t: 1, k: 2, d: 9 }, { n: 'ten' }, { n: 'eleven' }, { n: 'thirteenth: cut off' }] };
    await say([
      [a, { t: 'hello', name: 'twice' }], [a, { t: 'team', team: 0 }], [b, { t: 'team', team: 1 }], [c, { t: 'team', team: 7 }], [w, { t: 'team', team: 0 }], [b, { t: 'team', team: '1' }], [b, { t: 'team', team: 1 }],
      [b, { t: 'name', name: 'سارا' }], [b, { t: 'name', name: ' `<>` ' }], [c, { t: 'name', name: 12345 }],
      [b, { t: 'set', bots: true }], [a, { t: 'set', bots: true, diff: 'normal' }], [a, { t: 'set', bots: 'yes', diff: 'insane' }],
      [b, { t: 'phase', phase: 'game' }], [w, { t: 'snap' }], [a, { t: 'phase', phase: 'game' }],
      [b, { t: 'g', k: 's', x: 1.5, y: -2, n: 'ب', deep: { a: [1, 2, null, true, 'x"y\\z</b>'] }, f: 'forged' }], [a, { t: 'g', k: 's', tag: 'big', d: 'x'.repeat(300) }], [a, { t: 'g', k: 's', tag: 'huge', d: 'y'.repeat(70000) }],
      [w, { t: 'g', k: 'from a watcher' }], [w, { t: 'snap' }], [a, { t: 'snapto', to: w.id(), s: { round: 2, list: [1, 2] } }], [b, { t: 'snapto', to: w.id(), s: 1 }], [a, { t: 'snapto', to: b.id(), s: 1 }], [a, { t: 'snapto', to: w.id() }],
      [a, 'not json'], [a, '[1,2]'], [a, 'null'], [a, '{"t":5}'], [a, '"hello"'],
      [b, { t: 'result', score: [9, 9], players: [] }], [a, result], [a, { t: 'result', score: [1, 0], players: [] }],
    ]);
    rule['each room has its own settings, and only its host changes them'] = JSON.stringify(a.last('lobby').settings) === '{"bots":true,"diff":"normal"}' && JSON.stringify(x.last('lobby').settings) === '{"bots":false,"diff":"easy"}';
    rule['what is said in a room stays in it'] = y.got.some(m => m.note === 'second room only') && !y.got.some(m => m.tag === 'big') && b.got.some(m => m.tag === 'big') && !b.got.some(m => m.note === 'second room only') && !w.got.some(m => m.s === 1);

    // fair play: what a page may say about the game. In this room a is the host; b and c only play.
    const roster = [{ id: a.id(), team: 0, name: 'علی', slot: 0 }, { id: b.id(), team: 1, name: 'سارا', slot: 0 }, { id: c.id(), team: 0, name: 'سی', slot: 1 }, { id: 'b10', team: 1, name: 'گرگ', bot: 1, slot: 1 }];
    const heard = (who, k) => who.got.filter(m => m.t === 'g' && m.k === k).length, shot = w => ({ t: 'g', k: 'shot', o: b.id(), w, m: [0, 1, 0], e: [1, 1, 1] });
    const hit = (d, by) => ({ t: 'g', k: 'hit', to: a.id(), o: b.id(), d, h: 0, c: by }), botHit = { t: 'g', k: 'hit', to: c.id(), o: 'b10', d: 80, h: 1, c: 'AR-K' };
    await say([[b, { t: 'g', k: 'round', n: 1, of: 7, r: roster, sc: [0, 0] }], [b, { t: 'g', k: 'rend', w: 1, sc: [5, 0] }], [c, { t: 'g', k: 'over' }], [b, { t: 'g', k: 'died', v: a.id(), a: b.id() }], [b, { t: 'g', k: 'made up' }]]);
    rule['only the host runs the match, and nobody can say that somebody else died'] = heard(a, 'round') + heard(a, 'rend') + heard(a, 'over') + heard(a, 'died') + heard(a, 'made up') === 0;
    await say([[a, { t: 'g', k: 'round', n: 1, of: 7, r: roster, sc: [0, 0] }], [b, hit(27, 'P9')], [a, { t: 'g', k: 'live' }]]);
    rule['nobody is hit before the round is on'] = heard(b, 'round') === 1 && heard(b, 'live') === 1 && heard(a, 'hit') === 0;
    await say([[b, hit(27, 'P9')], [b, shot('pistol')]]);                     // the hit first, then the shot: the order the game sends them in
    rule['a shot and its hit are passed on'] = heard(a, 'hit') === 1 && heard(a, 'shot') === 1;
    await say([[b, hit(500, 'P9')], [b, hit(27, 'laser')], [b, Object.assign(hit(27, 'P9'), { o: c.id() })], [b, hit(27, 'P9')], [b, hit(27, 'P9')]]);
    rule['a hit stronger than its weapon, from no weapon, in another name, or with no shot to pay for it, is not'] = heard(a, 'hit') === 2;
    for (let i = 0; i < 13; i++) { await b.say(shot('pistol')); await wait(40); }
    rule['no more shots than the magazine holds'] = heard(a, 'shot') === 12;
    await wait(1300); await say([[b, shot('pistol')]]);
    rule['after the pause a reload takes, shots are passed on again'] = heard(a, 'shot') === 13;
    await say([[b, shot('sniper')], [b, shot('sniper')]]);
    rule['no faster than the weapon fires'] = heard(a, 'shot') === 14;
    await say([[a, botHit], [a, botHit]]);
    const notYet = heard(c, 'died');
    await say([[a, botHit]]);
    rule['a soldier who has taken more than anyone survives is declared dead by the server'] = notYet === 0 && heard(c, 'died') === 1 && heard(a, 'died') === 1 && c.got.filter(m => m.k === 'died').pop().v === c.id();
    await say([[c, { t: 'g', k: 'hit', to: b.id(), o: c.id(), d: 27, h: 0, c: 'P9' }], [a, botHit], [a, { t: 'g', k: 'died', v: b.id(), a: a.id() }], [a, { t: 'g', k: 'died', v: 'b10', a: a.id() }]]);
    rule['the dead neither hit nor are hit; the host may say that a bot died, but not a player'] = heard(b, 'hit') === 3 && heard(b, 'died') === 2;

    // changing rooms
    await say([[y, { t: 'room', room: -1 }]]);
    rule['out of a room: back to the list, and the room is told'] = y.got[y.got.length - 1].t === 'rooms' && x.got[x.got.length - 1].t === 'left' && x.last('lobby').players.length === 1 && ids(1) === x.id();
    await say([[y, { t: 'room', room: 2 }], [y, { t: 'room', room: 2 }], [y, { t: 'phase', phase: 'game' }]]);
    rule['into an empty room: host there'] = y.last('lobby').room === 2 && y.last('lobby').host === y.id() && rooms()[2].phase === 'game';
    await say([[y, { t: 'room', room: 1 }]]);            // straight from one room into another, leaving a started match with nobody in it
    rule['straight from one room into another; the room left empty has no match on'] = y.last('lobby').room === 1 && y.last('lobby').host === x.id() && ids(2) === '' && rooms()[2].phase === 'lobby';

    // two full teams fill a room
    const crowd = [];
    for (let i = 0; i < 2 * SIZE; i++) crowd.push(await join({ t: 'hello', name: 'z' + i }, 2));
    const late = await join({ t: 'hello', name: 'دیر' }, 2), eye = await join({ t: 'hello', spec: 1, key: KEY }, 2), last = crowd[crowd.length - 1];
    rule['a room holds two full teams: one player more stays outside, a watcher still gets in'] = !late.last('lobby') && !!late.last('rooms') && eye.last('lobby').room === 2 && rooms()[2].players.filter(p => !p.spec).length === 2 * SIZE;
    for (const z of crowd.slice(0, SIZE + 2)) await z.say({ t: 'team', team: 0 });               // two more than a team holds ask to be in it
    rule['a team takes no more players than its size'] = last.last('lobby').players.filter(p => p.team === 0).length === SIZE;
    await say([[crowd[0], { t: 'phase', phase: 'game' }]]);
    const teams = last.last('lobby').players.filter(p => !p.spec).map(p => p.team);
    rule['starting a match puts whoever picked no team into one: both teams come out full'] = teams.filter(t => t === 0).length === SIZE && teams.filter(t => t === 1).length === SIZE;

    const wrong = await join({ t: 'hello', spec: 1, key: 'wrong' }), none = await join({ t: 'hello', spec: true }), right = await join({ t: 'hello', spec: 1, key: KEY, name: 'کلید' }, 0);
    rule['watching needs the password that .env sets'] = wrong.got[0].t === 'denied' && none.got[0].t === 'denied' && right.last('lobby').room === 0;

    const aGot = a.got.slice(); a.ws.close(); await wait(STEP);
    rule['when a host leaves, the next player in that room becomes host and the match goes on'] = b.last('lobby').host === b.id() && b.last('lobby').phase === 'game' && rooms()[1].phase === 'game';
    for (const m of [{ t: 'phase', phase: 'lobby' }, { t: 'phase', phase: 'game' }, { t: 'result', score: [0, 0], players: [] }]) await b.say(m);
    const bGot = b.got.slice(), cGot = c.got.slice(); b.ws.close(); await wait(STEP); c.ws.close(); await wait(STEP);
    rule['a room with no player left has no match on'] = w.last('lobby').phase === 'lobby' && w.last('lobby').host === null;
    for (let i = 0; i < 110 && !raw.got.some(m => m.first === 0x89); i++) await wait(100);     // the server pings everyone every ten seconds
    const others = { w, hallway, x, y, crowdFirst: crowd[0], crowdLast: last, late, eye, wrong, none, right };
    for (const k in others) rec.ws[k] = others[k].got.slice();
    await raw.say(Buffer.from([0x81, 255, 0, 0, 0, 0, 0, 32, 0, 0]));                           // a frame announced as 2 MB: the server hangs up

    rec.ping = raw.got.some(m => m.first === 0x89 && m.hex === '');
    Object.assign(rec.ws, { raw: raw.got.filter(m => m.first !== 0x89), noKey: noKey.got, notWs: notWs.got, a: aGot, b: bGot, c: cGot });
    const saved = JSON.parse(disk('results.json')), stamps = saved.slice(-3).map(r => r.at);
    rule['a saved match says which room it was played in, and out of how many rounds'] = saved.slice(-3).map(r => r.room).join() === '2,1,1' && saved.slice(-3).every(r => r.of === 7);
    for (const r of saved.slice(-3)) r.at = '';
    rec.stamps = stamps.every(s => /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(s) && Math.abs(Date.now() - new Date(s)) < 120000);
    rec.savedData = JSON.stringify(saved); rec.savedPage = noDates(disk('results.html')); rec.livePage = noDates(await (await fetch(URL + '/results')).text());
    rec.log = out.split('\n').filter(l => /^[-+*] /.test(l));
    rec.counts = saved.length + ' results kept, ' + Object.values(rec.ws).reduce((n, g) => n + g.length, 0) + ' messages received by ' + Object.keys(rec.ws).length + ' clients';
  } finally { for (const ws of open) try { ws.close(); } catch (e) {} kid.kill(); await gone; }
  return rec;
}

(async () => {
  if (!fs.existsSync(EXE)) { console.error('dist/ZeroSector.exe is not there: run build-exe.bat first.'); process.exit(1); }
  fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10 });
  const A = path.join(TMP, 'js'), B = path.join(TMP, 'exe'), old = oldResults();
  for (const d of [A, B]) { fs.mkdirSync(path.join(d, 'results'), { recursive: true }); fs.writeFileSync(path.join(d, 'results', 'results.json'), old); fs.writeFileSync(path.join(d, '.env'), ENV); }
  for (const f of ['index.html', 'config.js', 'assets']) fs.cpSync(path.join(ROOT, f), path.join(A, f), { recursive: true });
  fs.copyFileSync(EXE, path.join(B, 'ZeroSector.exe'));
  let bad = 0;
  try {
    const js = await play(A, process.execPath, ['assets/server.js']), exe = await play(B, path.join(B, 'ZeroSector.exe'), []);
    const check = (name, x, y) => {
      const s = JSON.stringify(x), t = JSON.stringify(y);
      if (s === t) return console.log('  same    ' + name);
      let i = 0; while (s[i] === t[i]) i++;
      bad++; console.log('  DIFFERS ' + name + '\n            server.js: ' + s.slice(Math.max(0, i - 60), i + 100) + '\n            exe:       ' + t.slice(Math.max(0, i - 60), i + 100));
    };
    for (const p of PATHS) check('GET ' + p, js.http[p], exe.http[p]);
    for (const k of Object.keys(js.ws)) check('WebSocket: ' + k, js.ws[k], exe.ws[k]);
    for (const k of ['pageOnDisk', 'savedData', 'savedPage', 'livePage', 'log']) check(k, js[k], exe[k]);
    for (const [name, r] of [['server.js', js], ['exe', exe]]) {
      if (!r.ping || !r.stamps) { bad++; console.log('  WRONG   ' + name + ': ' + (r.ping ? 'time of the saved matches' : 'no keep-alive ping within eleven seconds')); }
      for (const k in r.rules) { if (!r.rules[k]) bad++; console.log((r.rules[k] ? '  holds   ' : '  BROKEN  ') + name + ': ' + k); }
      console.log('  ' + name + ': ' + r.counts);
    }
  } finally { fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10 }); }
  console.log(bad ? '\nFAILED: ' + bad + ' difference(s). If the game changed since the exe was built, run build-exe.bat again.' : '\nOK: the exe answers exactly as server.js does.');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error('FAILED: ' + e.message); process.exit(1); });
