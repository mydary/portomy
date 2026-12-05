const path = require('path');
const express = require('express');
const { root } = require('./config');
const { sessionMiddleware } = require('./session');
const publicRoutes = require('./routes/public');
const adminRoutes = require('./routes/admin');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true); // di balik proxy Vercel: req.ip dan req.secure memakai header forwarded

app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN' });
  next();
});

// Tautan lama berakhiran .php diarahkan ke alamat baru
app.use((req, res, next) => {
  if (!/\.php$/i.test(req.path)) return next();
  let to = req.path.replace(/\.php$/i, '');
  if (to === '/index') to = '/';
  if (to === '/admin/index') to = '/admin';
  const qs = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
  res.redirect(301, to + qs);
});

// Di Vercel folder public/ dilayani CDN; baris ini untuk menjalankan di laptop.
app.use(express.static(path.join(root, 'public'), { index: false, dotfiles: 'ignore' }));

app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.use((req, res, next) => { req.body = req.body || {}; next(); });
app.use(sessionMiddleware);

app.use('/admin', adminRoutes);
app.use('/', publicRoutes);

app.use((req, res) => res.status(404).type('text/plain').send('Not found'));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return;
  res.status(500).type('text/plain').send('Terjadi kesalahan pada server.');
});

module.exports = app;
