const crypto = require('crypto');
const { timezone } = require('./config');

class UserError extends Error {}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' };
const e = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

const nl2br = (s) => String(s ?? '').replace(/\r\n|\n\r|\n|\r/g, (m) => '<br />' + m);

/** Hanya izinkan tautan http/https. */
const safeUrl = (url) => (/^https?:\/\//i.test(url) ? url : '');

const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

const strlen = (s) => [...String(s)].length;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** '2026-12-05 19:10:00' -> '05 Dec 2026' */
function formatDate(d) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d));
  return m ? `${m[3]} ${MONTHS[parseInt(m[2], 10) - 1]} ${m[1]}` : '';
}

/** Waktu sekarang 'Y-m-d H:i:s' di zona waktu situs. */
function nowStr() {
  return new Date().toLocaleString('sv-SE', { timeZone: timezone });
}

/** Gambar: URL penuh (Vercel Blob) atau nama file di /uploads. */
const imgSrc = (image) => (/^https?:\/\//i.test(image) ? image : '/uploads/' + encodeURIComponent(image));

const toInt = (v) => parseInt(v, 10) || 0;

const IMAGE_LINE = /^!\[([^\]]*)\]\(((?:https?:\/\/|\/uploads\/)[^\s)]+)\)$/;

/** Gambar hasil upload sendiri (Vercel Blob atau folder /uploads), bukan gambar dari situs lain. */
const isOwnUpload = (u) => u.startsWith('/uploads/') || /^https:\/\/[^/]+\.blob\.vercel-storage\.com\//i.test(u);

/** Daftar alamat gambar upload sendiri yang disisipkan di isi artikel (tanpa duplikat). */
function contentImages(text) {
  const found = new Set();
  for (const line of String(text).split(/\r\n|\n|\r/)) {
    const m = IMAGE_LINE.exec(line.trim());
    if (m && isOwnUpload(m[2])) found.add(m[2]);
  }
  return [...found];
}

/**
 * Format teks sederhana untuk isi artikel. Semua teks di-escape lebih dulu.
 * Didukung: ## judul, ### subjudul, - daftar, ```kode```, **tebal**, `kode`, [teks](https://...),
 * dan gambar pada baris sendiri: ![deskripsi](https://... atau /uploads/...)
 */
function renderContent(text) {
  const inline = (s) => {
    s = e(s);
    s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
    s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    return s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  };
  let html = '';
  let para = [];
  let list = [];
  let code = null;
  const flush = () => {
    if (para.length) { html += '<p>' + para.join('<br>') + '</p>'; para = []; }
    if (list.length) { html += '<ul><li>' + list.join('</li><li>') + '</li></ul>'; list = []; }
  };
  for (const line of String(text).split(/\r\n|\n|\r/)) {
    if (line.trim().startsWith('```')) {
      if (code === null) { flush(); code = []; }
      else { html += '<pre><code>' + e(code.join('\n')) + '</code></pre>'; code = null; }
      continue;
    }
    if (code !== null) { code.push(line); continue; }
    let m;
    if (line.trim() === '') flush();
    else if ((m = IMAGE_LINE.exec(line.trim()))) {
      flush();
      html += `<figure><img src="${e(m[2])}" alt="${e(m[1])}" loading="lazy"></figure>`;
    } else if ((m = /^(#{2,3})\s+(.*)$/.exec(line))) {
      flush();
      const h = m[1].length;
      html += `<h${h}>` + inline(m[2]) + `</h${h}>`;
    } else if ((m = /^[-*]\s+(.*)$/.exec(line))) {
      if (para.length) flush();
      list.push(inline(m[1]));
    } else {
      if (list.length) flush();
      para.push(inline(line));
    }
  }
  if (code !== null) html += '<pre><code>' + e(code.join('\n')) + '</code></pre>';
  flush();
  return html;
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

module.exports = { UserError, e, nl2br, safeUrl, isEmail, strlen, formatDate, nowStr, imgSrc, toInt, renderContent, contentImages, isOwnUpload, safeEqual };
