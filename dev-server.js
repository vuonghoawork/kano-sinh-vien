const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { exec } = require('child_process');

const PORT = 5500;
const ROOT = __dirname;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
};

function getLanIps() {
  const nets = os.networkInterfaces();
  const virtualPattern = /virtual|vmware|vbox|vethernet|hyper-v|wsl|docker|loopback|bluetooth|tailscale|zerotier|radmin|hamachi|vpn|tap|tun/i;
  const candidates = [];

  for (const [name, list] of Object.entries(nets)) {
    if (virtualPattern.test(name)) continue;
    for (const net of list || []) {
      if (net.family !== 'IPv4' || net.internal) continue;
      if (net.address.startsWith('169.254.')) continue; // APIPA link-local
      if (net.address === '192.168.56.1') continue; // VirtualBox Host-Only default
      let priority = 10;
      if (/wi-?fi|wlan|wireless/i.test(name)) priority = 1;
      else if (/ethernet|lan/i.test(name)) priority = 2;
      candidates.push({ name, address: net.address, priority });
    }
  }

  candidates.sort((a, b) => a.priority - b.priority);
  return candidates;
}

function openBrowser(url) {
  exec(`start "" "${url}"`);
}

const server = http.createServer((req, res) => {
  const cleanUrl = (req.url || '/').split('?')[0];
  let relPath = decodeURIComponent(cleanUrl === '/' ? '/index.html' : cleanUrl);
  const filePath = path.resolve(ROOT, '.' + relPath);

  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stat) => {
    const target = !err && stat.isDirectory() ? path.join(filePath, 'index.html') : filePath;
    fs.readFile(target, (readErr, data) => {
      if (readErr) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('404 Not Found');
        return;
      }
      const ext = path.extname(target).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': 'no-store',
        'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
      });
      res.end(data);
    });
  });
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.log(`Server da chay san tai http://localhost:${PORT} -> Dang mo trinh duyet...`);
    openBrowser(`http://localhost:${PORT}`);
    setTimeout(() => process.exit(0), 600);
  } else {
    console.error('Loi khoi dong server:', err.message);
    process.exit(1);
  }
});

server.listen(PORT, '0.0.0.0', () => {
  const lanIps = getLanIps();
  console.log('==================================================');
  console.log('  KANO SINH VIEN - LOCALHOST DEV SERVER');
  console.log('==================================================');
  console.log(`  May tinh : http://localhost:${PORT}`);
  if (lanIps.length > 0) {
    lanIps.forEach((item) => {
      console.log(`  Dien thoai (${item.name}): http://${item.address}:${PORT}`);
    });
  } else {
    console.log('  Dien thoai: Khong tim thay mang Wi-Fi/LAN dang ket noi.');
  }
  console.log('  Dong cua so nay hoac nhan Ctrl+C de tat server.');
  console.log('==================================================');
  openBrowser(`http://localhost:${PORT}`);
});
