// Sesi tanpa server (stateless): data sesi disimpan di cookie yang ditandatangani HMAC.
// Cocok untuk Vercel karena tiap request bisa dijalankan oleh instance berbeda.
const crypto = require('crypto');
const { safeEqual } = require('./helpers');

const MAX_AGE = 60 * 60 * 12; // detik

function secret() {
  const s = process.env.SESSION_SECRET;
  if (s) return s;
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET belum diatur di Environment Variables.');
  }
  return 'dev-only-secret-change-me';
}

const sign = (payload) => crypto.createHmac('sha256', secret()).update(payload).digest('base64url');

function readCookie(header, name) {
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return '';
}

function sessionMiddleware(req, res, next) {
  let data = {};
  const raw = readCookie(req.headers.cookie, 'sid');
  if (raw) {
    const [payload, sig] = raw.split('.');
    if (payload && sig && safeEqual(sign(payload), sig)) {
      try {
        const o = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
        if (o && o.exp > Date.now() / 1000 && o.d && typeof o.d === 'object') data = o.d;
      } catch { /* cookie rusak: abaikan */ }
    }
  }
  const before = JSON.stringify(data);
  req.session = data;

  const end = res.end;
  res.end = function (...args) {
    if (!res.headersSent) {
      const after = JSON.stringify(req.session);
      const empty = Object.keys(req.session).length === 0;
      if (after !== before || (!empty && req.session.admin_id)) {
        let cookie;
        if (empty) {
          cookie = 'sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0';
        } else {
          const payload = Buffer.from(JSON.stringify({ d: req.session, exp: Math.floor(Date.now() / 1000) + MAX_AGE })).toString('base64url');
          cookie = `sid=${payload}.${sign(payload)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE}`;
        }
        if (req.secure) cookie += '; Secure';
        res.append('Set-Cookie', cookie);
      }
    }
    return end.apply(this, args);
  };
  next();
}

const post = (req, key) => {
  const v = req.body && req.body[key];
  return typeof v === 'string' ? v.trim() : '';
};

function flash(req, msg) {
  if (msg !== undefined) { req.session.flash = msg; return null; }
  const m = req.session.flash || null;
  delete req.session.flash;
  return m;
}

function csrfField(req) {
  if (!req.session.csrf) req.session.csrf = crypto.randomBytes(32).toString('hex');
  return `<input type="hidden" name="csrf" value="${req.session.csrf}">`;
}

/** Mengembalikan false (dan mengirim 400) jika token tidak valid. */
function checkCsrf(req, res) {
  const token = req.session.csrf;
  const sent = post(req, 'csrf');
  if (!token || !sent || !safeEqual(token, sent)) {
    res.status(400).type('text/plain').send('Sesi formulir tidak valid. Muat ulang halaman lalu coba lagi.');
    return false;
  }
  return true;
}

module.exports = { sessionMiddleware, post, flash, csrfField, checkCsrf };
