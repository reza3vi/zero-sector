'use strict';
// Zero-dependency LAN server for the game: serves the game files over HTTP and
// relays WebSocket messages between players (lobby, teams, game events).
// Run:  start-server.bat, or  node assets/server.js      (the settings are in the .env file next to config.js)
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), os = require('os');

const ROOT = path.join(__dirname, '..');        // this file lives in assets/; index.html sits one level up

/* ---------- settings ---------- */
// Everything that can be set is in the .env file next to config.js: KEY=value lines, and a line starting with # is a comment.
// It is read once, when the server starts. Whatever is missing or makes no sense keeps the value the game always had.
const env = {};
try {
  for (let l of fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split('\n')) {
    l = l.trim();
    const i = l.indexOf('='), k = l.slice(0, i).trim();
    let v = l.slice(i + 1).trim();
    if (l[0] === '#' || i < 1 || !/^[A-Za-z_]\w*$/.test(k)) continue;
    if (v.length > 1 && (v[0] === '"' || v[0] === "'") && v.endsWith(v[0])) v = v.slice(1, -1);   // "quoted", to keep spaces at the ends
    env[k] = v;
  }
} catch (e) { /* no .env: every setting has its usual value */ }
const num = (k, min, max, usual) => /^-?\d+$/.test(env[k]) ? Math.max(min, Math.min(max, +env[k])) : usual;
const ROOMS = num('ROOMS', 1, 10, 3);           // separate games, each with its own lobby
const MAX_TEAM = num('TEAM_SIZE', 1, 10, 5);    // players in a team; a room holds two teams
const ROUNDS = num('ROUNDS', 1, 99, 9);         // rounds in a match
const BOTS = !/^(off|no|false|0)$/i.test(env.BOTS || ''), BOT_LEVEL = ['easy', 'normal', 'hard'].includes(env.BOT_LEVEL) ? env.BOT_LEVEL : 'normal';   // bots can be disabled for the entire server
const GAME = { allowBots: BOTS, teamSize: MAX_TEAM, rounds: ROUNDS, roundSeconds: num('ROUND_SECONDS', 20, 3600, 115), startMoney: num('START_MONEY', 0, 16000, 800) };   // every browser that connects is told these
const WATCH_KEY = env.WATCH_KEY || '';          // the observer's password ('' = anyone on the network may watch)
const PORTS = (env.PORTS || '').split(/[\s,]+/).filter(p => /^\d+$/.test(p)).map(Number).filter((p, i, a) => p > 0 && p < 65536 && a.indexOf(p) === i);   // the ports the server may use: the first free one is taken
if (!PORTS.length) PORTS.push(5000, 3000, 4000, 7000, 3333, 6060, 9090, 10080, 9000);
let PORT = PORTS[0];
const FILES = { '/': 'index.html', '/index.html': 'index.html', '/assets/game.js': 'assets/game.js', '/assets/three.min.js': 'assets/three.min.js',
  '/assets/fonts/vazirmatn.woff2': 'assets/fonts/vazirmatn.woff2', '/config.js': 'config.js', '/watch': 'index.html', '/admin': 'index.html' };   // only these are ever served (plus images in assets/brand, below)
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.woff2': 'font/woff2',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.gif': 'image/gif' };
const BRAND = /^\/assets\/brand\/([A-Za-z0-9._-]+\.(?:png|jpe?g|svg|webp|gif))$/i;   // billboard logo: any image file directly inside assets/brand
const DIFFS = ['easy', 'normal', 'hard'];

const clients = new Map();
let nextId = 1;
// One server, several rooms. A room is a game of its own, with its own host, teams, settings and match. A player first sees
// every room and who is in it, then picks one (and can come back out and pick another).
const rooms = Array.from({ length: ROOMS }, () => ({ hostId: null, phase: 'lobby', settings: { bots: BOTS, diff: BOT_LEVEL }, resultSaved: false, round: null }));

function addrs() {
  const out = [], ni = os.networkInterfaces();
  for (const k in ni) for (const a of ni[k]) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  const rank = a => a.startsWith('192.168.') ? 0 : a.startsWith('10.') ? 1 : 2;   // real LAN first, virtual adapters last
  return out.sort((a, b) => rank(a) - rank(b)).map(a => 'http://' + a + ':' + PORT);
}
const clean = s => String(s || '').replace(/[<>&"'`]/g, '').trim().slice(0, 14);

/* ---------- match results: kept on disk so they can be read any time, with or without the server ---------- */
// results/results.json is the data; results/results.html is a self-contained page rebuilt after every match (double-click to open).
const RES_DIR = path.join(ROOT, 'results'), RES_JSON = path.join(RES_DIR, 'results.json'), RES_HTML = path.join(RES_DIR, 'results.html');
let results = [];
try { const r = JSON.parse(fs.readFileSync(RES_JSON, 'utf8')); if (Array.isArray(r)) results = r; } catch (e) { /* no results yet */ }
const int = (v, max) => Math.max(0, Math.min(max, Math.floor(+v) || 0));
const fa = n => Number(n).toLocaleString('fa-IR');
function resultsPage() {
  const DIFF_FA = { easy: 'آسان', normal: 'معمولی', hard: 'سخت' }, wins = [0, 0];
  let draws = 0;for (const r of results) { if (r.win === 0 || r.win === 1) wins[r.win]++; else draws++; }
  const inRooms = [...new Set(results.map(r => r.room).filter(Boolean))].sort((a, b) => a - b), pick = inRooms.length > 1;   // the rooms with a match on the page; with more than one, the page can show one room at a time
  // One table per match, the same as the final ranking shown in the game: everyone in order of kills (then fewer deaths), names in
  // their team's colour, the first three starred gold / silver / bronze and the best player crowned. Players are saved in the
  // game's own order and the sort is stable, so ties fall exactly as they did on screen. Nobody is ranked on zero kills.
  // (&zwnj; keeps a name from being shaped as one word with the label that follows it.)
  const table = r => '<table><tr><th>#</th><th>بازیکن</th><th>کشته</th><th>هدشات</th><th>مرگ</th></tr>' +
    r.players.slice().sort((a, b) => b.k - a.k || a.d - b.d).map((p, i) => {
      const md = i < 3 && p.k > 0 ? i + 1 : 0;
      return '<tr class="' + (p.t ? 'tr' : 'tb') + (md ? ' r' + md : '') + '"><td>' + fa(i + 1) + '</td><td>' + (md === 1 ? '<i class="crown">👑</i>' : '') + (md ? '<i class="star">★</i>' : '') + '<span>' + p.n + '</span>' +
        (p.b ? ' <small>بات</small>' : '') + (md === 1 ? '&zwnj;<em>بهترین بازیکن</em>' : '') + '</td><td>' + fa(p.k) + '</td><td>' + fa(p.h) + '</td><td>' + fa(p.d) + '</td></tr>';
    }).join('') + '</table>';
  const cards = results.slice().reverse().map((r, i) => {
    const when = new Date(r.at).toLocaleString('fa-IR', { dateStyle: 'medium', timeStyle: 'short' });
    return '<div class="m ' + (r.win === 1 ? 'red' : r.win === 0 ? 'blue' : 'draw') + (i ? '' : ' new') + '" data-r="' + (r.room || '') + '"><div class="top"><span class="no">بازی ' + fa(results.length - i) + '</span>' + (r.room ? '<span class="rm">اتاق ' + fa(r.room) + '</span>' : '') + '<span>' + when + '</span><span>' + fa(r.rounds) + (r.of ? ' از ' + fa(r.of) : '') + ' راند · ' +
      fa(Math.floor(r.dur / 60)) + ' دقیقه · بات‌ها: ' + (DIFF_FA[r.diff] || '') + '</span></div>' +
      '<div class="score"><b class="b">آبی ' + fa(r.score[0]) + '</b> : <b class="r">' + fa(r.score[1]) + ' قرمز</b>&zwnj;<em>' + (r.win === 1 ? 'برنده: تیم قرمز' : r.win === 0 ? 'برنده: تیم آبی' : 'مساوی') + '</em></div>' +
      table(r) + '</div>';
  }).join('');
  return '<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>نتایج بازی‌ها — منطقه صفر</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>' +
    "@font-face{font-family:Vazirmatn;src:url(../assets/fonts/vazirmatn.woff2) format('woff2');font-weight:100 900}" +
    'body{margin:0;background:#0b0f14;color:#e9eef3;font-family:Vazirmatn,Tahoma,sans-serif}.wrap{max-width:880px;margin:0 auto;padding:28px 16px 60px}' +
    'h1{font-size:32px;margin:0 0 6px}h1 span{color:#ff5a45}.sum{opacity:.8;margin-bottom:22px}.sum b{color:#ffc94d}' +
    '.m{background:#121922;border-top:3px solid #4da3ff;margin:14px 0;padding:14px 18px}.m.red{border-color:#ff5a45}.m.draw{border-color:#ffc94d}' +
    '.top{display:flex;gap:18px;flex-wrap:wrap;font-size:13px;opacity:.75}.no{font-weight:800;opacity:1}' +
    '.score{font-size:30px;font-weight:900;margin:8px 0 2px}.score .b{color:#4da3ff}.score .r{color:#ff5a45}.score em{font-style:normal;font-size:14px;font-weight:400;margin-right:16px;color:#ffc94d}' +
    'table{width:100%;border-collapse:collapse;font-size:14px;margin-top:10px}th{text-align:right;font-weight:400;font-size:12px;opacity:.7;padding:4px 8px}td{padding:5px 8px;border-top:1px solid #1e2730}' +
    'th:first-child,td:first-child{width:30px;text-align:center;opacity:.55}th:nth-child(n+3),td:nth-child(n+3){width:64px;text-align:center}td:nth-child(3){font-weight:800}td:nth-child(4){color:#ff9a88}' +
    'tr.tb td:nth-child(2){color:#4da3ff}tr.tr td:nth-child(2){color:#ff5a45}small{opacity:.5;font-size:11px;color:#e9eef3}.none{opacity:.6;margin-top:30px}' +
    // which room a match was played in, and (when the page holds matches of more than one room) buttons to look at one room at a time
    '.rm{color:#ffc94d;font-weight:700}.pick{display:flex;gap:8px;flex-wrap:wrap;margin:-6px 0 18px}.pick button{font:inherit;font-size:13px;color:#e9eef3;background:#121922;border:1px solid #2a3542;padding:5px 16px;cursor:pointer}.pick button.on{border-color:#ffc94d;color:#ffc94d}' +
    // the podium: a gold / silver / bronze star by the first three, and the best player crowned on a gold row (it moves only on the latest match)
    '.star,.crown{font-style:normal;display:inline-block;margin-left:6px}.star{font-size:16px}.crown{font-size:17px}tr.r2 td,tr.r3 td{font-weight:700}' +
    'tr.r1 .star{color:#ffd34d;text-shadow:0 0 9px rgba(255,201,77,.95)}tr.r2 .star{color:#d5dde5;text-shadow:0 0 6px rgba(213,221,229,.5)}tr.r3 .star{color:#d58a48;text-shadow:0 0 6px rgba(213,138,72,.5)}' +
    'tr.r1 td{font-size:16px;font-weight:800;padding-top:8px;padding-bottom:8px;background-color:rgba(255,201,77,.15);border-top-color:rgba(255,201,77,.7)}tr.r1+tr td{border-top-color:rgba(255,201,77,.7)}' +
    'tr.r1 td:first-child{opacity:1}tr.r1.tb td:first-child{color:#4da3ff}tr.r1.tr td:first-child{color:#ff5a45}tr.r1 td:nth-child(2) span{color:#ffc94d}' +
    'tr.r1 em{font-style:normal;margin-right:10px;font-size:11px;font-weight:700;color:#111;background:#ffc94d;padding:1px 9px 2px;border-radius:9px;white-space:nowrap}' +
    '.new tr.r1 td{animation:gold 1.5s ease-in-out infinite}.new tr.r1 .crown{animation:crown 1.1s ease-in-out infinite}' +
    '.new tr.r1 td:nth-child(2) span{background:linear-gradient(90deg,#ffc94d 0%,#ffc94d 36%,#fffbe8 50%,#ffc94d 64%,#ffc94d 100%);background-size:220% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;animation:shine 1.7s linear infinite}' +
    '@keyframes gold{0%,100%{background-color:rgba(255,201,77,.09)}50%{background-color:rgba(255,201,77,.30)}}@keyframes shine{from{background-position:110% 0}to{background-position:-110% 0}}' +
    '@keyframes crown{0%,100%{transform:translateY(0) rotate(-8deg)}50%{transform:translateY(-4px) rotate(8deg)}}' +
    '</style></head><body><div class="wrap"><h1>منطقه <span>صفر</span> — نتایج بازی‌ها</h1><div class="sum">' + fa(results.length) + ' بازی · برد آبی: <b>' + fa(wins[0]) + '</b> · برد قرمز: <b>' + fa(wins[1]) + '</b>' + (draws ? ' · مساوی: <b>' + fa(draws) + '</b>' : '') + '</div>' +
    (pick ? '<div class="pick"><button class="on" data-r="">همه</button>' + inRooms.map(n => '<button data-r="' + n + '">اتاق ' + fa(n) + '</button>').join('') + '</div>' : '') +
    (cards || '<div class="none">هنوز هیچ بازی کاملی ثبت نشده است.</div>') + '</div>' +
    (pick ? "<script>document.querySelector('.pick').onclick=function(e){var b=e.target.closest('button'),r=b&&b.dataset.r;if(!b)return;document.querySelectorAll('.pick button').forEach(function(x){x.className=x===b?'on':''});" +
      "document.querySelectorAll('.m').forEach(function(m){m.style.display=!r||m.dataset.r===r?'':'none'})}</script>" : '') + '</body></html>';
}
function writeResults() {
  fs.mkdirSync(RES_DIR, { recursive: true });
  fs.writeFileSync(RES_JSON + '.tmp', JSON.stringify(results)); fs.renameSync(RES_JSON + '.tmp', RES_JSON);   // write-then-rename: a crash never leaves half a file
  fs.writeFileSync(RES_HTML, resultsPage());
}
function saveResult(m, room) {      // sent by the host when a match is won; everything in it is treated as untrusted
  const s = Array.isArray(m.score) ? [int(m.score[0], 99), int(m.score[1], 99)] : [0, 0];
  const players = (Array.isArray(m.players) ? m.players : []).slice(0, Math.max(12, 2 * MAX_TEAM)).filter(p => p && typeof p === 'object')
    .map(p => ({ n: clean(p.n) || '?', t: p.t === 1 ? 1 : 0, b: p.b ? 1 : 0, k: int(p.k, 999), h: int(p.h, 999), d: int(p.d, 999) }));
  results.push({ at: new Date().toISOString(), dur: int(m.dur, 86400), rounds: int(m.rounds, 99), of: ROUNDS, score: s, win: s[0] > s[1] ? 0 : s[1] > s[0] ? 1 : -1, diff: rooms[room].settings.diff, room: room + 1, players });
  if (results.length > 1000) results = results.slice(-1000);
  try { writeResults(); console.log('* room ' + (room + 1) + ': match saved: blue ' + s[0] + ' - ' + s[1] + ' red  (results/results.html)'); }
  catch (e) { console.error('Could not save the match result:', e.message); }
}

// The page on disk is rebuilt from the data every time the server starts, so it always follows the current layout and wording.
try { if (results.length) fs.writeFileSync(RES_HTML, resultsPage()); } catch (e) { /* cannot write there: the live /results page still works */ }

/* ---------- HTTP ---------- */
const server = http.createServer((req, res) => {
  const u = req.url.split('?')[0], bm = BRAND.exec(u), f = FILES[u] || (bm && !bm[1].includes('..') ? 'assets/brand/' + bm[1] : undefined);
  if (u === '/favicon.ico') { res.writeHead(204); res.end(); return; }
  if (u === '/watch/' || u === '/admin/') { const q = req.url.indexOf('?'); res.writeHead(302, { Location: u.slice(0, -1) + (q < 0 ? '' : req.url.slice(q)) }); res.end(); return; }   // relative file paths need the address without the slash
  if (u === '/results') { res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store' }); res.end(resultsPage()); return; }
  if (!f) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('not found'); return; }
  fs.readFile(path.join(ROOT, f), (e, d) => {
    if (e) { res.writeHead(e.code === 'ENOENT' ? 404 : 500); res.end(e.code === 'ENOENT' ? 'not found' : 'error'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(d);
  });
});

/* ---------- WebSocket (RFC 6455, text frames only) ---------- */
function frame(data, op) {
  const p = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8'), n = p.length;
  let h;
  if (n < 126) h = Buffer.from([0x80 | op, n]);
  else if (n < 65536) { h = Buffer.alloc(4); h[0] = 0x80 | op; h[1] = 126; h.writeUInt16BE(n, 2); }
  else { h = Buffer.alloc(10); h[0] = 0x80 | op; h[1] = 127; h.writeBigUInt64BE(BigInt(n), 2); }
  return Buffer.concat([h, p]);
}
function write(c, fr) { if (!c.sock.destroyed && c.sock.writable) c.sock.write(fr); }
function send(c, obj) { write(c, frame(JSON.stringify(obj), 1)); }
// droppable: position updates that are obsolete a moment later. A peer whose connection is backed up (slow Wi-Fi,
// frozen tab) simply misses them instead of piling up megabytes of stale data behind it.
function broadcast(room, obj, except, droppable) {   // to everyone in that room (-1: everyone who is in no room yet)
  const fr = frame(JSON.stringify(obj), 1);
  for (const c of clients.values()) {
    if (c === except || !c.ready || c.room !== room) continue;
    if (droppable && c.sock.writableLength > 262144) continue;
    write(c, fr);
  }
}

server.on('upgrade', (req, sock) => {
  const key = req.headers['sec-websocket-key'];
  if (!key || String(req.headers.upgrade).toLowerCase() !== 'websocket') { sock.destroy(); return; }
  const acc = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + acc + '\r\n\r\n');
  sock.setNoDelay(true);
  const c = { id: 'p' + (nextId++), sock, name: 'بازیکن', room: -1, team: -1, spec: false, ready: false, buf: Buffer.alloc(0), frag: null, last: Date.now(), gone: false };
  clients.set(c.id, c);
  sock.on('data', d => onData(c, d));
  sock.on('close', () => drop(c));
  sock.on('error', () => drop(c));
});

function onData(c, d) {
  c.last = Date.now();
  c.buf = c.buf.length ? Buffer.concat([c.buf, d]) : d;
  for (;;) {
    const b = c.buf;
    if (b.length < 2) return;
    const fin = b[0] & 0x80, op = b[0] & 0x0f, masked = b[1] & 0x80;
    let len = b[1] & 0x7f, off = 2;
    if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; }
    else if (len === 127) { if (b.length < 10) return; len = Number(b.readBigUInt64BE(2)); off = 10; }
    if (len > (1 << 20)) { c.sock.destroy(); return; }
    const mo = off;
    if (masked) off += 4;
    if (b.length < off + len) return;
    let p = b.subarray(off, off + len);
    if (masked) { const m = b.subarray(mo, mo + 4); p = Buffer.from(p); for (let i = 0; i < p.length; i++) p[i] ^= m[i & 3]; }
    c.buf = b.subarray(off + len);
    if (op === 8) { c.sock.end(); return; }
    if (op === 9) { write(c, frame(p, 10)); continue; }
    if (op === 10) continue;
    if (op === 1 || op === 0) {
      if (c.frag && c.frag.length + p.length > (1 << 20)) { c.sock.destroy(); return; }   // a message in pieces is held to the same megabyte as one in a single piece
      c.frag = c.frag ? Buffer.concat([c.frag, p]) : p;
      if (fin) { const s = c.frag.toString('utf8'); c.frag = null; onMsg(c, s); }
    }
  }
}

/* ---------- rooms / lobby / relay ---------- */
const count = (room, t) => { let n = 0; for (const c of clients.values()) if (c.ready && c.room === room && c.team === t) n++; return n; };
function roster(room) {             // who is in that room
  const players = [];
  for (const c of clients.values()) if (c.ready && c.room === room) players.push(c.spec ? { id: c.id, name: c.name, team: -1, spec: 1 } : { id: c.id, name: c.name, team: c.team });
  return players;
}
// Whoever is in no room yet is kept up to date on all of them: who is where, and which rooms have a match on.
function hall() { broadcast(-1, { t: 'rooms', rooms: rooms.map((R, i) => ({ phase: R.phase, players: roster(i) })), addrs: addrs() }); }
function lobby(room) {
  const R = rooms[room];
  broadcast(room, { t: 'lobby', room, players: roster(room), host: R.hostId, settings: R.settings, phase: R.phase, addrs: addrs() });
  hall();
}
function autoTeams(room) {
  for (const c of clients.values()) if (c.ready && c.room === room && !c.spec && c.team < 0) c.team = count(room, 0) <= count(room, 1) ? 0 : 1;
}
function leave(c) {                 // out of its room: it is changing rooms, or it has gone altogether
  const room = c.room, R = rooms[room];
  if (!R) return;
  c.room = -1; c.team = -1;
  if (R.hostId === c.id) { R.hostId = null; for (const o of clients.values()) if (o.ready && o.room === room && !o.spec) { R.hostId = o.id; break; } }
  if (!R.hostId) { R.phase = 'lobby'; R.round = null; }
  else if (R.round && R.round.in.has(c.id)) R.round.in.get(c.id).dead = true;
  lobby(room);
  broadcast(room, { t: 'left', id: c.id });
}

/* ---------- fair play ---------- */
// Every browser plays its own soldier, and the host's browser also runs the match and the bots: the game has no other referee.
// So the server does what it can with the messages that pass through it, and passes on only what could be true:
//  - only the host starts and ends rounds, moves the bots, and says that a bot (or someone who has left) died;
//  - a player speaks for their own soldier only: their shots, hits and death carry their own id;
//  - shots come no faster than the weapon fires and no more of them than its magazine holds without the pause a reload takes,
//    and every hit has to be paid for by a shot: a page that gives itself endless ammunition gains nothing by it;
//  - no hit does more than its weapon can; only a soldier alive in a round that is on can hit or be hit; and a soldier who has
//    taken more than anyone could survive (full health and full armour) is declared dead by the server, whatever their own
//    page says: a page that gives itself endless health gains little by it.
// What the server cannot see is where a soldier really is, what they can see, and what they paid for: a page changed by its
// user can still move too fast, look through walls or carry a weapon it did not buy. And the host is taken at their word.
//             as in game.js:  name on a hit, seconds between shots, magazine, seconds to reload, pellets in a shot, the most one hit does
const GUNS = { pistol: ['P9', .14, 12, 1.5, 1, 71], smg: ['Vex', .068, 32, 1.9, 1, 50], shotgun: ['Brute', .8, 6, 2.6, 9, 40], rifle: ['AR-K', .098, 30, 2.3, 1, 81],
  sniper: ['Lynx', 1.2, 5, 3, 1, 287], knife: ['چاقو', .45, 1e9, 0, 1, 221] };
const HOST_SAYS = ['round', 'live', 'rend', 'over', 'sync', 'b', 'bx'], OWN = ['shot', 'knife', 'hit', 'nade', 'boom', 'bhit'], MOST = 165;   // MOST: damage nobody survives (100 health; full armour takes 38% off a hit)
function fair(c, R, m) {            // may this game message be passed on? (it also keeps the books of the round)
  const k = m.k, host = c.id === R.hostId, rd = R.round, now = Date.now();
  if (k === 's') return true;
  if (HOST_SAYS.includes(k)) {
    if (!host) return false;
    if (k === 'round') R.round = { live: false, in: new Map((Array.isArray(m.r) ? m.r : []).filter(r => r && typeof r.id === 'string').map(r => [r.id, { hurt: 0, dead: false, guns: {} }])) };
    else if (rd && (k === 'live' || k === 'rend' || k === 'over')) rd.live = k === 'live';
    return true;
  }
  if (k === 'died') {
    const o = clients.get(m.v);
    if (m.v !== c.id && !(host && !(o && o.room === c.room))) return false;
    if (rd && rd.in.has(m.v)) rd.in.get(m.v).dead = true;
    return true;
  }
  const mine = m.o === c.id;
  if (!OWN.includes(k) || (!mine && !(host && typeof m.o === 'string' && !clients.has(m.o)))) return false;   // (the host speaks for its bots as well)
  if (k === 'nade' || k === 'boom') return true;
  if (k === 'bhit') return +m.d > 0 && +m.d <= GUNS.sniper[5];
  const me = rd && rd.in.get(m.o);
  if (!me || me.dead || !rd.live) return false;
  const key = k === 'hit' ? Object.keys(GUNS).find(g => GUNS[g][0] === m.c) : k === 'knife' ? 'knife' : m.w !== 'knife' ? m.w : '', G = typeof key === 'string' && Object.hasOwn(GUNS, key) && GUNS[key];
  if (!G) return false;
  const g = me.guns[key] || (me.guns[key] = { left: G[2], tok: 3, at: 0, owed: 0 });
  if (k === 'hit') {
    const v = rd.in.get(m.to), d = +m.d;
    if (!v || v.dead || !(d > 0 && d <= G[5]) || (mine && g.owed >= G[4])) return false;
    if (mine) g.owed++;
    v.hurt += d;
    return true;
  }
  if (!mine) return true;           // a bot's shot: the host's business
  if (now - g.at > G[3] * 700) g.left = G[2];                                             // a pause long enough to have reloaded
  g.tok = Math.min(3, 1 + .3 / G[1], g.tok + (now - g.at) / (G[1] * 1000)); g.at = now;   // (a few at once are let through: the network bunches messages)
  if (g.left < 1 || g.tok < 1) return false;
  g.left--; g.tok--; g.owed = Math.max(0, g.owed - G[4]);
  return true;
}
function onMsg(c, s) {
  let m;
  try { m = JSON.parse(s); } catch (e) { return; }
  if (!m || typeof m !== 'object') return;
  const now = Date.now(), R = rooms[c.room];    // R: the room this client is in, if it is in one
  if (now - (c.since || 0) >= 1000) { c.since = now; c.said = 0; }
  if (++c.said > 1000) { drop(c); return; }     // a flood: the busiest host there can be says a few hundred things a second
  switch (m.t) {
    case 'hello':
      if (c.ready) return;
      if (m.spec) {                           // observer (the /watch page, or the older /admin): watches only. Never in a team, never the host, and nothing it sends is relayed
        if (WATCH_KEY && String(m.key || '') !== WATCH_KEY) { send(c, { t: 'denied' }); c.sock.end(); return; }   // with a password set, the address is /watch?key=PASSWORD
        c.spec = true;
      }
      c.name = clean(m.name) || (c.spec ? 'ناظر' : 'بازیکن' + c.id.slice(1)); c.ready = true;
      send(c, { t: 'welcome', id: c.id, game: GAME });
      console.log('+ ' + c.id + (c.spec ? ' joined as observer (' : ' joined (') + clients.size + ' online)');
      hall(); break;                            // connected, but in no room yet: here is the list of them
    case 'room': {                              // into a room, or (anything that is not a room) back out to the list of rooms
      if (!c.ready) return;
      const to = Number.isInteger(m.room) && rooms[m.room] ? m.room : -1;
      if (to === c.room || (to >= 0 && !c.spec && roster(to).filter(p => !p.spec).length >= 2 * MAX_TEAM)) return;   // already there, or the room has its two full teams
      leave(c);
      if (to < 0) return;
      c.room = to;
      if (!rooms[to].hostId && !c.spec) rooms[to].hostId = c.id;   // the first player into a room is its host
      lobby(to); break;
    }
    case 'name': { const n = clean(m.name); if (n && c.ready) { c.name = n; if (R) lobby(c.room); } break; }
    case 'team': {
      if (!R || c.spec) return;
      const t = m.team === 0 || m.team === 1 ? m.team : -1;
      if (t >= 0 && c.team !== t && count(c.room, t) >= MAX_TEAM) return;
      c.team = t; lobby(c.room); break;
    }
    case 'set':
      if (!R || c.id !== R.hostId) return;
      if (BOTS && typeof m.bots === 'boolean') R.settings.bots = m.bots;
      if (BOTS && DIFFS.includes(m.diff)) R.settings.diff = m.diff;
      lobby(c.room); break;
    case 'phase':
      if (!R || c.id !== R.hostId) return;
      R.phase = m.phase === 'game' ? 'game' : 'lobby'; R.round = null;
      if (R.phase === 'game') { autoTeams(c.room); R.resultSaved = false; }
      lobby(c.room); break;
    case 'result':                              // one result per match, from the host, while the match is still on
      if (!R || c.id !== R.hostId || R.phase !== 'game' || R.resultSaved) return;
      R.resultSaved = true; saveResult(m, c.room); break;
    case 'snap': {                              // a watcher who arrives in the middle of a match asks the host where things stand
      const now = Date.now(), h = R && clients.get(R.hostId);
      if (!c.spec || !h || R.phase !== 'game' || now - (c.snapAt || 0) < 800) return;
      c.snapAt = now; send(h, { t: 'snapreq', id: c.id }); break;
    }
    case 'snapto': {                            // ...and the host's answer goes to that watcher only
      const d = clients.get(m.to);
      if (!R || c.id !== R.hostId || !d || !d.spec || d.room !== c.room) return;
      send(d, { t: 'g', k: 'snap', f: c.id, s: m.s }); break;
    }
    case 'g':                                   // game traffic: relay to everyone else in the room, tagged with the sender id
      if (!R || c.spec) return;
      if (!fair(c, R, m)) return;
      m.f = c.id; broadcast(c.room, m, c, m.k === 's' || m.k === 'b' || m.k === 'sync');
      if (m.k === 'hit' && clients.has(m.to)) {  // more than anyone survives, and their page has not said so: the server does
        const v = R.round.in.get(m.to);
        if (v.hurt >= MOST) { v.dead = true; broadcast(c.room, { t: 'g', k: 'died', v: m.to, a: m.o, h: m.h ? 1 : 0, c: clean(m.c), f: m.to }); }
      }
      break;
  }
}
function drop(c) {
  if (c.gone) return;
  c.gone = true; clients.delete(c.id);
  try { c.sock.destroy(); } catch (e) {}
  if (!c.ready) return;
  console.log('- ' + c.id + ' left (' + clients.size + ' online)');
  leave(c);
}
setInterval(() => {                             // keep-alive: ping everyone, drop silent peers
  const now = Date.now(), ping = frame('', 9);
  for (const c of clients.values()) { if (now - c.last > 30000) drop(c); else write(c, ping); }
}, 10000);

/* ---------- start ---------- */
// Windows (Hyper-V/WSL) often reserves whole port ranges, and other apps may hold a port: walk the list (PORTS) until one works.
let tries = 0;
server.on('error', e => {
  if ((e.code === 'EADDRINUSE' || e.code === 'EACCES') && ++tries < PORTS.length) { PORT = PORTS[tries]; server.listen(PORT); }
  else { console.error('Server error:', e.message); process.exit(1); }
});
server.on('listening', () => {
  const a = addrs();
  console.log('');
  console.log('  ZERO SECTOR - LAN server is running');
  console.log('  ------------------------------------');
  console.log('  On this PC open:      http://localhost:' + PORT);
  if (a.length) { console.log('  Other players open:   ' + a[0]); for (const x of a.slice(1)) console.log('                        ' + x + '   (alternative)'); }
  else console.log('  No network adapter found - only this PC can connect.');
  console.log('  Watch only (observer): ' + (a[0] || 'http://localhost:' + PORT) + '/watch' + (WATCH_KEY ? '?key=' + WATCH_KEY : ''));
  console.log('  Rooms: ' + ROOMS + '    Rounds in a match: ' + ROUNDS + '    (settings: the .env file)');
  console.log('');
  console.log('  Everyone must be on the same network. If others cannot connect,');
  console.log('  allow Node.js in the Windows Firewall prompt (Private networks).');
  console.log('  Keep this window open while playing. Ctrl+C to stop.');
  console.log('');
});
server.listen(PORT);   // no host given: listens on IPv4 and IPv6, so both localhost and the LAN address work
