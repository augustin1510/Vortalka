// Halka Yarışı için oda ve web sunucusu. Kurulum: npm install ws  Çalıştırma: node sunucu.js
const http = require('http');
const { WebSocketServer } = require('ws');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 8080;
const MAX_PLAYERS = 32;
const FILE = path.join(__dirname, 'rekorlar.json');
const BOARD = /^(?:[0-9]|1[0-4])_[12]$/;
const okTime = v => Number.isFinite(v) && v > 5 && v < 3600;
let boards = {};
try { boards = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { /* ilk çalıştırma */ }
const top = b => ({ board: b, rows: (boards[b] || []).slice(0, 20) });

// her pilot adı için en iyi süre tutulur
function addScore({ b, n, t, l }) {
  if (!BOARD.test(b) || !okTime(t)) return false;
  const name = String(n || 'Pilot').slice(0, 14);
  const rows = boards[b] || (boards[b] = []);
  let row = rows.find(r => r.n === name);
  if (!row) rows.push(row = { n: name, t, l: 0 });
  row.t = Math.min(row.t, t);
  if (okTime(l)) row.l = row.l ? Math.min(row.l, l) : l;
  rows.sort((x, y) => x.t - y.t);
  rows.length = Math.min(rows.length, 100);
  fs.writeFile(FILE, JSON.stringify(boards), err => { if (err) console.error('rekor yazılamadı', err.message); });
  return true;
}

// Tarayıcıdan girildiğinde index.html dosyasını gönder
const server = http.createServer((req, res) => {
  if (req.url === '/' || req.url === '/index.html') {
    fs.readFile(path.join(__dirname, 'index.html'), (err, data) => {
      if (err) {
        res.writeHead(500);
        res.end('index.html okunamadı');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(data);
    });
  } else {
    res.writeHead(404);
    res.end('Bulunamadı');
  }
});

// WebSocket sunucusunu HTTP sunucusuna bağla
const wss = new WebSocketServer({ server, maxPayload: 2048 });
const players = new Map();
let nextId = 1, dirty = false;

wss.on('connection', ws => {
  if (players.size >= MAX_PLAYERS) return ws.close(1013, 'oda dolu');
  const me = { peer: 'p' + nextId++, presence: {} };
  players.set(ws, me);
  dirty = true;
  ws.on('message', data => {
    try {
      const msg = JSON.parse(data);
      if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return;
      if (msg._top !== undefined) {
        if (BOARD.test(msg._top)) ws.send(JSON.stringify(top(msg._top)));
        return;
      }
      if (msg._score) {
        if (addScore(msg._score)) ws.send(JSON.stringify(top(msg._score.b)));
        return;
      }
      // eski alanlar korunur, böylece "yarış başladı" bilgisi kaybolmaz
      Object.assign(me.presence, msg);
      dirty = true;
    } catch { /* bozuk mesaj yok sayılır */ }
  });
  ws.on('close', () => { players.delete(ws); dirty = true; });
  ws.on('error', () => ws.close());
});

// saniyede 15 kez herkese güncel listeyi yolla
setInterval(() => {
  if (!dirty) return;
  dirty = false;
  const list = [...players.values()];
  for (const [ws, me] of players) {
    if (ws.readyState !== 1) continue;
    ws.send(JSON.stringify({ peers: list.map(p => ({ ...p, kind: 'viewer', sameTab: p === me })) }));
  }
}, 66);

server.listen(PORT, () => {
  console.log('Halka sunucusu hazır, port ' + PORT);
});

