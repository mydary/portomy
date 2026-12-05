const express = require('express');
const multer = require('multer');
const bcrypt = require('bcryptjs');
const { all, get, run, val } = require('../db');
const { categories, maxUpload, setupKey } = require('../config');
const { UserError, e, nl2br, safeUrl, isEmail, nowStr, imgSrc, toInt, safeEqual, contentImages, isOwnUpload } = require('../helpers');
const { post, flash, csrfField, checkCsrf } = require('../session');
const { saveUpload, deleteUpload } = require('../uploads');
const { V_ADMIN } = require('../layout');

const router = express.Router();
const html = (res, body, status = 200) => res.status(status).type('html').send(body);

router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

// ---------- penjaga: login -> parse upload -> CSRF ----------
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: maxUpload, files: 1 } });

const requireLogin = (req, res, next) => {
  if (!req.session.admin_id) return res.redirect('/admin/login');
  next();
};

const parseUpload = (req, res, next) => {
  upload.single('image')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE' || err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
      flash(req, 'Upload terlalu besar. Maksimal 2 MB.');
      return res.redirect(req.originalUrl);
    }
    next(err);
  });
};

const csrfGuard = (req, res, next) => {
  if (req.method === 'POST' && !checkCsrf(req, res)) return;
  next();
};

const guard = [requireLogin, parseUpload, csrfGuard];
router.use(['/projects', '/articles', '/contact', '/messages', '/password', '/logout'], guard);

// ---------- upload gambar untuk isi artikel (dipanggil dari editor lewat fetch, balasan JSON) ----------
router.post('/upload', requireLogin, (req, res, next) => {
  upload.single('image')(req, res, (err) => {
    if (!err) return next();
    const tooBig = err.code === 'LIMIT_FILE_SIZE';
    res.status(400).json({ error: tooBig ? 'Ukuran gambar maksimal 2 MB.' : 'Upload gagal.' });
  });
}, async (req, res) => {
  const token = req.session.csrf;
  const sent = post(req, 'csrf');
  if (!token || !sent || !safeEqual(token, sent)) return res.status(400).json({ error: 'Sesi formulir tidak valid. Muat ulang halaman.' });
  try {
    if (!req.file) throw new UserError('Pilih file gambar terlebih dahulu.');
    res.json({ url: imgSrc(await saveUpload(req.file)) });
  } catch (ex) {
    if (!(ex instanceof UserError)) throw ex;
    res.status(400).json({ error: ex.message });
  }
});

/** Hapus file gambar isi artikel yang tidak dipakai lagi (kecuali masih dipakai artikel/project lain). */
async function pruneImages(urls, exceptArticleId) {
  for (const u of urls.filter(isOwnUpload)) {
    const inArticles = toInt(await val('SELECT COUNT(*) FROM articles WHERE id != ? AND (content LIKE ? OR image = ?)', [exceptArticleId, '%' + u + '%', u]));
    const inProjects = toInt(await val('SELECT COUNT(*) FROM projects WHERE image = ?', [u]));
    if (!inArticles && !inProjects) await deleteUpload(u);
  }
}

// ---------- kerangka halaman admin ----------
async function adminStart(req, title, nav = true) {
  const unread = nav ? toInt(await val('SELECT COUNT(*) FROM messages WHERE is_read = 0')) : 0;
  const csrf = csrfField(req);
  const m = flash(req);
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${e(title)} — Admin</title>
<link rel="stylesheet" href="/assets/css/style.css">
<link rel="stylesheet" href="/assets/css/admin.css?v=${V_ADMIN}">
</head>
<body class="admin">
${nav ? `<header class="top">
  <strong>Admin</strong>
  <nav>
    <a href="/admin/projects">Projects</a>
    <a href="/admin/articles">Articles</a>
    <a href="/admin/contact">Contact</a>
    <a href="/admin/messages">Pesan${unread ? ` (${unread})` : ''}</a>
    <a href="/admin/password">Password</a>
    <a href="/" target="_blank">Lihat situs</a>
  </nav>
  <form method="post" action="/admin/logout">${csrf}<button>Keluar</button></form>
</header>
` : ''}<main>
<h1>${e(title)}</h1>
${m ? `<p class="notice" role="status">${e(m)}</p>` : ''}`;
}
const adminEnd = () => '</main>\n</body>\n</html>\n';
const notice = (error) => (error ? `<p class="notice error">${e(error)}</p>` : '');

// ---------- login / setup / logout ----------
router.get('/', requireLogin, (req, res) => res.redirect('/admin/projects'));

router.all('/login', async (req, res) => {
  if (!toInt(await val('SELECT COUNT(*) FROM admins'))) return res.redirect('/admin/setup');
  if (req.session.admin_id) return res.redirect('/admin/projects');

  let error = '';
  if (req.method === 'POST') {
    if (!checkCsrf(req, res)) return;
    const ip = req.ip || '';
    await run('DELETE FROM login_attempts WHERE at < ?', [Math.floor(Date.now() / 1000) - 900]);
    if (toInt(await val('SELECT COUNT(*) FROM login_attempts WHERE ip = ?', [ip])) >= 5) {
      error = 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.';
    } else {
      const u = await get('SELECT * FROM admins WHERE username = ?', [post(req, 'username')]);
      const pass = typeof req.body.password === 'string' ? req.body.password : '';
      if (u && (await bcrypt.compare(pass, u.password))) {
        req.session.admin_id = u.id;
        await run('DELETE FROM login_attempts WHERE ip = ?', [ip]);
        return res.redirect('/admin/projects');
      }
      await run('INSERT INTO login_attempts (ip, at) VALUES (?, ?)', [ip, Math.floor(Date.now() / 1000)]);
      error = 'Username atau password salah.';
    }
  }
  html(res, (await adminStart(req, 'Login admin', false)) + `
<form method="post" class="form narrow">
  ${csrfField(req)}
  ${notice(error)}
  <label>Username<input name="username" required autocomplete="username"></label>
  <label>Password<input type="password" name="password" required autocomplete="current-password"></label>
  <button>Masuk</button>
</form>
` + adminEnd());
});

router.all('/setup', async (req, res) => {
  if (toInt(await val('SELECT COUNT(*) FROM admins')) > 0) return res.redirect('/admin/login');

  const isLocal = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress || '')
    && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host || '');
  const key = setupKey;
  let error = '';

  if (!isLocal && key === '') {
    return html(res, (await adminStart(req, 'Setup dikunci', false))
      + '<p>Untuk membuat akun admin di hosting, isi environment variable <code>SETUP_KEY</code> di Vercel (Settings → Environment Variables), deploy ulang, lalu muat ulang halaman ini.</p>'
      + adminEnd());
  }

  if (req.method === 'POST') {
    if (!checkCsrf(req, res)) return;
    const user = post(req, 'username');
    const pass = typeof req.body.password === 'string' ? req.body.password : '';
    if (!isLocal && !safeEqual(key, post(req, 'setup_key'))) error = 'Setup key salah.';
    else if (user === '' || Buffer.byteLength(pass) < 8) error = 'Isi username dan password minimal 8 karakter.';
    else {
      await run('INSERT INTO admins (username, password) VALUES (?, ?)', [user, await bcrypt.hash(pass, 10)]);
      flash(req, 'Akun admin dibuat. Silakan masuk.');
      return res.redirect('/admin/login');
    }
  }
  html(res, (await adminStart(req, 'Buat akun admin', false)) + `
<form method="post" class="form narrow">
  ${csrfField(req)}
  ${notice(error)}
  <label>Username<input name="username" required></label>
  <label>Password (min. 8 karakter)<input type="password" name="password" required minlength="8"></label>
  ${!isLocal ? '<label>Setup key<input type="password" name="setup_key" required></label>' : ''}
  <button>Buat akun</button>
</form>
` + adminEnd());
});

router.all('/logout', (req, res) => {
  if (req.method === 'POST') req.session = {};
  res.redirect('/admin/login');
});

// Skrip tombol "Sisipkan gambar" di editor artikel (tanpa backtick/${} agar aman di dalam template string)
const INSERT_IMG_SCRIPT = `
(function () {
  var btn = document.getElementById('insertImg'), file = document.getElementById('insertImgFile'),
      msg = document.getElementById('insertImgMsg'), ta = document.getElementById('content'),
      form = btn.closest('form'), max = 2 * 1024 * 1024, idle = msg.textContent;
  btn.addEventListener('click', function () { file.click(); });
  file.addEventListener('change', function () {
    var f = file.files[0];
    if (!f) return;
    if (f.size > max) { msg.textContent = 'Ukuran gambar maksimal 2 MB.'; file.value = ''; return; }
    var alt = window.prompt('Deskripsi gambar (opsional, untuk aksesibilitas):', '');
    if (alt === null) { file.value = ''; return; }
    alt = alt.replace(/[\\[\\]]+/g, ' ').replace(/\\s+/g, ' ').trim();
    var fd = new FormData();
    fd.append('csrf', form.elements.csrf.value);
    fd.append('image', f);
    btn.disabled = true; msg.textContent = 'Mengunggah...';
    fetch('/admin/upload', { method: 'POST', body: fd, credentials: 'same-origin' })
      .then(function (r) {
        if ((r.headers.get('content-type') || '').indexOf('json') < 0) throw new Error('Sesi berakhir atau terjadi kesalahan. Muat ulang halaman.');
        return r.json();
      })
      .then(function (d) {
        if (!d.url) throw new Error(d.error || 'Upload gagal.');
        var s = ta.selectionStart, e = ta.selectionEnd, v = ta.value, before = v.slice(0, s), after = v.slice(e);
        var pre = (before === '' || /\\n\\n$/.test(before)) ? '' : (/\\n$/.test(before) ? '\\n' : '\\n\\n');
        var post = (after === '' || /^\\n\\n/.test(after)) ? '' : (/^\\n/.test(after) ? '\\n' : '\\n\\n');
        var snippet = '![' + alt + '](' + d.url + ')';
        ta.value = before + pre + snippet + post + after;
        var pos = (before + pre + snippet).length;
        ta.focus(); ta.setSelectionRange(pos, pos);
        msg.textContent = 'Gambar disisipkan.';
      })
      .catch(function (err) { msg.textContent = err.message; })
      .then(function () { btn.disabled = false; file.value = ''; });
  });
})();
`;

// ---------- komponen bersama ----------
const itemRow = (info, editHref, id, confirmText, csrf) => `<div class="item">
  <div>${info}</div>
  <div class="actions" style="flex:none;min-width:0">
    <a href="${editHref}">Edit</a>
    <form method="post" onsubmit="return confirm('${confirmText}')">
      ${csrf}<input type="hidden" name="action" value="delete"><input type="hidden" name="id" value="${toInt(id)}">
      <button class="danger">Hapus</button>
    </form>
  </div>
</div>
`;

// ---------- projects ----------
router.all('/projects', async (req, res) => {
  const id = toInt(req.query.id);
  const item = id ? await get('SELECT * FROM projects WHERE id = ?', [id]) : null;
  const data = item ? { ...item } : { title: '', description: '', tech: '', link: '', image: '' };
  let error = '';

  if (req.method === 'POST') {
    if (post(req, 'action') === 'delete') {
      const old = await val('SELECT image FROM projects WHERE id = ?', [toInt(post(req, 'id'))]);
      await run('DELETE FROM projects WHERE id = ?', [toInt(post(req, 'id'))]);
      await deleteUpload(String(old || ''));
      flash(req, 'Project dihapus.');
      return res.redirect('/admin/projects');
    }
    for (const k of ['title', 'description', 'tech', 'link']) data[k] = post(req, k);
    try {
      if (data.title === '' || data.description === '') throw new UserError('Judul dan deskripsi wajib diisi.');
      if (data.link !== '' && !safeUrl(data.link)) throw new UserError('Link harus diawali http:// atau https://');
      const added = await saveUpload(req.file);
      const values = [data.title, data.description, data.tech, data.link, added || data.image];
      if (item) {
        await run('UPDATE projects SET title=?, description=?, tech=?, link=?, image=? WHERE id=?', [...values, id]);
        if (added) await deleteUpload(item.image);
      } else {
        await run('INSERT INTO projects (title, description, tech, link, image, created_at) VALUES (?,?,?,?,?,?)', [...values, nowStr()]);
      }
      flash(req, 'Project disimpan.');
      return res.redirect('/admin/projects');
    } catch (ex) {
      if (!(ex instanceof UserError)) throw ex;
      error = ex.message;
    }
  }

  let body = await adminStart(req, item ? 'Edit project' : 'Projects');
  body += `
<form method="post" enctype="multipart/form-data" class="form">
  ${csrfField(req)}
  ${notice(error)}
  <label>Judul<input name="title" required value="${e(data.title)}"></label>
  <label>Deskripsi<textarea name="description" rows="5" required>${e(data.description)}</textarea></label>
  <label>Tech <small>Pisahkan dengan koma, contoh: Python, PHP, SQLite</small><input name="tech" value="${e(data.tech)}"></label>
  <label>Link (opsional)<input type="url" name="link" value="${e(data.link)}" placeholder="https://github.com/..."></label>
  ${data.image ? `<img src="${e(imgSrc(data.image))}" alt="Gambar saat ini">` : ''}
  <label>Gambar <small>JPG/PNG/WEBP, maks. 2 MB</small><input type="file" name="image" accept="image/jpeg,image/png,image/webp"></label>
  <button>${item ? 'Simpan perubahan' : 'Tambah project'}</button>
  ${item ? ' <a href="/admin/projects" style="color:var(--white)">Batal</a>' : ''}
</form>
<h2>Daftar project</h2>
`;
  const rows = await all('SELECT * FROM projects ORDER BY created_at DESC, id DESC');
  if (!rows.length) body += '<p>Belum ada project.</p>\n';
  const csrf = csrfField(req);
  for (const r of rows) {
    body += itemRow(`<strong>${e(r.title)}</strong><br>${e(r.tech)}`, `/admin/projects?id=${toInt(r.id)}`, r.id, 'Hapus project ini?', csrf);
  }
  html(res, body + adminEnd());
});

// ---------- articles ----------
router.all('/articles', async (req, res) => {
  const id = toInt(req.query.id);
  const item = id ? await get('SELECT * FROM articles WHERE id = ?', [id]) : null;
  const data = item ? { ...item } : { title: '', category: categories[0], summary: '', content: '', image: '', published: 1 };
  let error = '';

  if (req.method === 'POST') {
    if (post(req, 'action') === 'delete') {
      const delId = toInt(post(req, 'id'));
      const old = await get('SELECT image, content FROM articles WHERE id = ?', [delId]);
      await run('DELETE FROM articles WHERE id = ?', [delId]);
      if (old) {
        await deleteUpload(String(old.image || ''));
        await pruneImages(contentImages(old.content), delId);
      }
      flash(req, 'Artikel dihapus.');
      return res.redirect('/admin/articles');
    }
    for (const k of ['title', 'category', 'summary', 'content']) data[k] = post(req, k);
    data.published = req.body.published !== undefined ? 1 : 0;
    try {
      if (data.title === '' || data.summary === '' || data.content === '') throw new UserError('Judul, ringkasan, dan isi wajib diisi.');
      if (!categories.includes(data.category)) throw new UserError('Kategori tidak valid.');
      const added = await saveUpload(req.file);
      const values = [data.title, data.category, data.summary, data.content, added || data.image, data.published];
      if (item) {
        await run('UPDATE articles SET title=?, category=?, summary=?, content=?, image=?, published=? WHERE id=?', [...values, id]);
        if (added) await deleteUpload(item.image);
        const keep = new Set(contentImages(data.content));
        await pruneImages(contentImages(item.content).filter((u) => !keep.has(u)), id);
      } else {
        await run('INSERT INTO articles (title, category, summary, content, image, published, created_at) VALUES (?,?,?,?,?,?,?)', [...values, nowStr()]);
      }
      flash(req, 'Artikel disimpan.');
      return res.redirect('/admin/articles');
    } catch (ex) {
      if (!(ex instanceof UserError)) throw ex;
      error = ex.message;
    }
  }

  let body = await adminStart(req, item ? 'Edit artikel' : 'Articles');
  body += `
<form method="post" enctype="multipart/form-data" class="form">
  ${csrfField(req)}
  ${notice(error)}
  <label>Judul<input name="title" required value="${e(data.title)}"></label>
  <label>Kategori<select name="category">
    ${categories.map((c) => `<option${data.category === c ? ' selected' : ''}>${e(c)}</option>`).join('')}
  </select></label>
  <label>Ringkasan<textarea name="summary" rows="2" required>${e(data.summary)}</textarea></label>
  <label>Isi artikel <small>Format: ## Judul, - daftar, **tebal**, \`kode\`, \`\`\`blok kode\`\`\`, [teks](https://...), dan ![deskripsi](alamat-gambar) di baris sendiri</small><textarea id="content" name="content" rows="16" required>${e(data.content)}</textarea></label>
  <div class="insert-img">
    <button type="button" id="insertImg">Sisipkan gambar</button>
    <input type="file" id="insertImgFile" accept="image/jpeg,image/png,image/webp" hidden>
    <span id="insertImgMsg" role="status">JPG/PNG/WEBP, maks. 2 MB. Gambar masuk di posisi kursor.</span>
  </div>
  ${data.image ? `<img src="${e(imgSrc(data.image))}" alt="Sampul saat ini">` : ''}
  <label>Gambar sampul (opsional) <small>JPG/PNG/WEBP, maks. 2 MB</small><input type="file" name="image" accept="image/jpeg,image/png,image/webp"></label>
  <label class="check"><input type="checkbox" name="published"${data.published ? ' checked' : ''}> Publikasikan</label>
  <button>${item ? 'Simpan perubahan' : 'Tambah artikel'}</button>
  ${item ? ' <a href="/admin/articles" style="color:var(--white)">Batal</a>' : ''}
</form>
<script>${INSERT_IMG_SCRIPT}</script>
<h2>Daftar artikel</h2>
`;
  const rows = await all('SELECT * FROM articles ORDER BY created_at DESC, id DESC');
  if (!rows.length) body += '<p>Belum ada artikel.</p>\n';
  const csrf = csrfField(req);
  for (const r of rows) {
    body += itemRow(`<strong>${e(r.title)}</strong><br>${e(r.category)} · ${r.published ? 'Terbit' : 'Draf'}`, `/admin/articles?id=${toInt(r.id)}`, r.id, 'Hapus artikel ini?', csrf);
  }
  html(res, body + adminEnd());
});

// ---------- contact ----------
const CONTACT_FIELDS = {
  email: ['Email', 'email', 'nama@email.com'],
  phone: ['No. Telp / WhatsApp', 'text', '08xxxxxxxxxx'],
  github: ['Link GitHub', 'url', 'https://github.com/username'],
  instagram: ['Link Instagram', 'url', 'https://instagram.com/username'],
  city: ['Domisili (nama kota)', 'text', 'Nama kota'],
};

router.all('/contact', async (req, res) => {
  const values = {};
  for (const k of Object.keys(CONTACT_FIELDS)) values[k] = String((await val('SELECT value FROM settings WHERE name = ?', [k])) ?? '');
  let error = '';

  if (req.method === 'POST') {
    for (const k of Object.keys(CONTACT_FIELDS)) values[k] = post(req, k);
    if (values.email !== '' && !isEmail(values.email)) error = 'Format email tidak valid.';
    for (const k of ['github', 'instagram']) {
      if (values[k] !== '' && !safeUrl(values[k])) error = 'Link harus diawali http:// atau https://';
    }
    if (!error) {
      for (const [k, v] of Object.entries(values)) await run('REPLACE INTO settings (name, value) VALUES (?, ?)', [k, v]);
      flash(req, 'Kontak disimpan.');
      return res.redirect('/admin/contact');
    }
  }
  html(res, (await adminStart(req, 'Contact')) + `
<form method="post" class="form">
  ${csrfField(req)}
  ${notice(error)}
  ${Object.entries(CONTACT_FIELDS).map(([k, [label, type, hint]]) =>
    `<label>${e(label)}<input type="${type}" name="${k}" value="${e(values[k])}" placeholder="${e(hint)}"></label>`).join('\n  ')}
  <button>Simpan</button>
</form>
` + adminEnd());
});

// ---------- messages ----------
router.all('/messages', async (req, res) => {
  if (req.method === 'POST') {
    const id = toInt(post(req, 'id'));
    if (post(req, 'action') === 'delete') await run('DELETE FROM messages WHERE id = ?', [id]);
    else await run('UPDATE messages SET is_read = 1 WHERE id = ?', [id]);
    return res.redirect('/admin/messages');
  }
  let body = await adminStart(req, 'Pesan masuk');
  const rows = await all('SELECT * FROM messages ORDER BY id DESC');
  if (!rows.length) body += '<p>Belum ada pesan.</p>';
  const csrf = csrfField(req);
  for (const r of rows) {
    body += `
<div class="item">
  <div>
    <strong>${e(r.name)}</strong> · <a href="mailto:${e(r.email)}">${e(r.email)}</a>
    ${r.is_read ? '' : ' · <strong>Baru</strong>'}<br>
    <small>${e(r.created_at)}</small>
    <p>${nl2br(e(r.message))}</p>
  </div>
  <form method="post" class="actions" style="flex:none;min-width:0">
    ${csrf}<input type="hidden" name="id" value="${toInt(r.id)}">
    ${!r.is_read ? '<button name="action" value="read">Tandai dibaca</button>' : ''}
    <button class="danger" name="action" value="delete" onclick="return confirm('Hapus pesan ini?')">Hapus</button>
  </form>
</div>
`;
  }
  html(res, body + adminEnd());
});

// ---------- password ----------
router.all('/password', async (req, res) => {
  let error = '';
  if (req.method === 'POST') {
    const old = typeof req.body.old === 'string' ? req.body.old : '';
    const next = typeof req.body.new === 'string' ? req.body.new : '';
    const hash = String((await val('SELECT password FROM admins WHERE id = ?', [req.session.admin_id])) ?? '');
    if (!hash || !(await bcrypt.compare(old, hash))) error = 'Password lama salah.';
    else if (Buffer.byteLength(next) < 8) error = 'Password baru minimal 8 karakter.';
    else {
      await run('UPDATE admins SET password = ? WHERE id = ?', [await bcrypt.hash(next, 10), req.session.admin_id]);
      flash(req, 'Password diganti.');
      return res.redirect('/admin/password');
    }
  }
  html(res, (await adminStart(req, 'Ganti password')) + `
<form method="post" class="form">
  ${csrfField(req)}
  ${notice(error)}
  <label>Password lama<input type="password" name="old" required></label>
  <label>Password baru<input type="password" name="new" required minlength="8"></label>
  <button>Simpan</button>
</form>
` + adminEnd());
});

module.exports = router;
