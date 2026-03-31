import { HttpsProxyAgent } from 'https-proxy-agent';
import { SocksProxyAgent } from 'socks-proxy-agent';
import http from 'http';
import https from 'https';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROXY_FILE = path.join(__dirname, 'data', 'proxy.json');

export function saveProxy(proxy) {
  const dir = path.dirname(PROXY_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(PROXY_FILE, JSON.stringify(proxy, null, 2));
}

export function loadProxy() {
  try {
    if (fs.existsSync(PROXY_FILE)) return JSON.parse(fs.readFileSync(PROXY_FILE, 'utf-8'));
  } catch {}
  return null;
}

export function clearProxy() {
  if (fs.existsSync(PROXY_FILE)) fs.unlinkSync(PROXY_FILE);
}

export function parseProxyUrl(proxyStr) {
  try {
    if (!proxyStr.includes('://')) proxyStr = 'http://' + proxyStr;
    const url = new URL(proxyStr);
    return {
      protocol: url.protocol.replace(':', ''),
      host: url.hostname,
      port: parseInt(url.port) || 8080,
      username: url.username || '',
      password: url.password || '',
      full: proxyStr
    };
  } catch { return null; }
}

// ===== فحص HTTP =====
export async function verifyHTTPProxy(proxyStr) {
  const parsed = parseProxyUrl(proxyStr);
  if (!parsed) return { ok: false, error: 'رابط البروكسي غير صحيح' };

  return new Promise((resolve) => {
    const timeout = setTimeout(() => resolve({ ok: false, error: 'انتهت مدة الاتصال' }), 10000);
    const options = {
      host: parsed.host, port: parsed.port,
      method: 'CONNECT', path: 'api.ipify.org:443', headers: {}
    };
    if (parsed.username) {
      const auth = Buffer.from(`${parsed.username}:${parsed.password}`).toString('base64');
      options.headers['Proxy-Authorization'] = `Basic ${auth}`;
    }
    const req = http.request(options);
    req.setTimeout(8000);
    req.on('connect', (res, socket) => {
      clearTimeout(timeout);
      socket.destroy();
      resolve(res.statusCode === 200
        ? { ok: true, parsed, msg: `✅ HTTP Proxy يعمل! (${parsed.host}:${parsed.port})` }
        : { ok: false, error: `كود الخطأ: ${res.statusCode}` });
    });
    req.on('error', (err) => { clearTimeout(timeout); resolve({ ok: false, error: err.message }); });
    req.on('timeout', () => { clearTimeout(timeout); req.destroy(); resolve({ ok: false, error: 'انتهت مدة الاتصال' }); });
    req.end();
  });
}

// ===== فحص SOCKS5 =====
export async function verifySOCKS5Proxy(proxyStr) {
  const parsed = parseProxyUrl(proxyStr);
  if (!parsed) return { ok: false, error: 'رابط البروكسي غير صحيح' };

  return new Promise((resolve) => {
    const timeout = setTimeout(() => resolve({ ok: false, error: 'انتهت مدة الاتصال' }), 12000);
    try {
      const agent = new SocksProxyAgent(proxyStr);
      const req = https.request({
        host: 'api.ipify.org',
        path: '/?format=json',
        method: 'GET',
        agent,
        timeout: 10000
      }, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          clearTimeout(timeout);
          try {
            const json = JSON.parse(data);
            resolve({ ok: true, parsed, msg: `✅ SOCKS5 يعمل!\n🌐 IP الظاهر: ${json.ip}` });
          } catch {
            resolve({ ok: true, parsed, msg: `✅ SOCKS5 يعمل! (${parsed.host}:${parsed.port})` });
          }
        });
      });
      req.on('error', (err) => { clearTimeout(timeout); resolve({ ok: false, error: err.message }); });
      req.on('timeout', () => { clearTimeout(timeout); req.destroy(); resolve({ ok: false, error: 'انتهت مدة الاتصال' }); });
      req.end();
    } catch (err) {
      clearTimeout(timeout);
      resolve({ ok: false, error: err.message });
    }
  });
}

// ===== فحص تلقائي =====
export async function verifyProxy(proxyStr) {
  const parsed = parseProxyUrl(proxyStr);
  if (!parsed) return { ok: false, error: 'رابط البروكسي غير صحيح' };
  if (parsed.protocol === 'socks5' || parsed.protocol === 'socks4') {
    return verifySOCKS5Proxy(proxyStr);
  }
  return verifyHTTPProxy(proxyStr);
}

export function getProxyAgent(proxyInfo) {
  if (!proxyInfo) return null;
  const { protocol, full } = proxyInfo;
  if (protocol === 'socks4' || protocol === 'socks5') return new SocksProxyAgent(full);
  return new HttpsProxyAgent(full);
                     }
