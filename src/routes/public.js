const express = require('express');
const { all, get, run, settings } = require('../db');
const { categories } = require('../config');
const { e, nl2br, safeUrl, isEmail, strlen, formatDate, nowStr, imgSrc, toInt, renderContent } = require('../helpers');
const { post, flash, csrfField, checkCsrf } = require('../session');
const { pageStart, pageEnd, pageTitle } = require('../layout');

const router = express.Router();
const html = (res, body, status = 200) => res.status(status).type('html').send(body);

router.get('/', (req, res) => {
  html(res, pageStart('Home', 'Home', 'home') + `
<h1 class="sr-only">Dary Ikhsan — Software Engineer and Data Scientist</h1>
<img class="hero" src="/assets/img/object.png" width="1353" height="742" alt="Dary Ikhsan, Software Engineer and Data Scientist">
<div class="m-hero" aria-hidden="true">
  <img src="/assets/img/person.png" width="543" height="742" alt="">
  <div class="m-name">
    <span class="role">Software Engineer</span>
    <span class="big">DARY</span>
    <span class="big">IKHSAN</span>
    <span class="role end">Data Scientist</span>
  </div>
</div>
<blockquote class="quote"><span>“I design and develop digital solutions,</span> <span>transform data into insights, and explore</span> <span>intelligent systems through technology.”</span></blockquote>
` + pageEnd());
});

router.get('/about', (req, res) => {
  html(res, pageStart('About Me', 'About Me') + pageTitle('ABOUT ME') + `
<section class="about">
  <p class="lead">I am a technology enthusiast focused on software engineering and data science. I enjoy designing applications, building database-driven systems, exploring machine learning algorithms, and transforming raw data into meaningful insights.</p>
  <p>My approach combines engineering fundamentals, analytical thinking, and continuous experimentation to build practical technology solutions.</p>
</section>
` + pageEnd());
});

router.get('/projects', async (req, res) => {
  const projects = await all('SELECT * FROM projects ORDER BY created_at DESC, id DESC');
  let body = pageStart('Projects', 'Projects') + pageTitle('PROJECTS') + '\n';
  if (!projects.length) {
    body += '  <p class="empty">No projects published yet. Check back soon.</p>\n';
  } else {
    body += '<div class="grid">\n';
    for (const p of projects) {
      const tags = String(p.tech).split(',').map((t) => t.trim()).filter((t) => t.length).map((t) => `<li>${e(t)}</li>`).join('');
      body += `  <article class="card">
    ${p.image ? `<img src="${e(imgSrc(p.image))}" alt="${e(p.title)}" loading="lazy">` : ''}
    <div class="card-body">
      <h2>${e(p.title)}</h2>
      <p>${nl2br(e(p.description))}</p>
      <ul class="tags">
        ${tags}
      </ul>
      ${safeUrl(p.link) ? `<a class="more" href="${e(p.link)}" target="_blank" rel="noopener">View project</a>` : ''}
    </div>
  </article>\n`;
    }
    body += '</div>\n';
  }
  html(res, body + pageEnd());
});

router.get('/articles', async (req, res) => {
  let cat = typeof req.query.category === 'string' ? req.query.category : '';
  if (!categories.includes(cat)) cat = '';
  const articles = cat
    ? await all('SELECT * FROM articles WHERE published = 1 AND category = ? ORDER BY created_at DESC, id DESC', [cat])
    : await all('SELECT * FROM articles WHERE published = 1 ORDER BY created_at DESC, id DESC');
  let body = pageStart('Articles', 'Articles') + pageTitle('ARTICLES') + '\n<div class="filters">\n';
  body += `  <a href="/articles"${cat === '' ? ' class="active"' : ''}>All</a>\n`;
  for (const c of categories) {
    body += `  <a href="/articles?category=${encodeURIComponent(c)}"${cat === c ? ' class="active"' : ''}>${e(c)}</a>\n`;
  }
  body += '</div>\n';
  if (!articles.length) body += `  <p class="empty">No articles ${cat ? 'in ' + e(cat) : 'published'} yet.</p>\n`;
  body += '<div class="list">\n';
  for (const a of articles) {
    body += `  <a class="row" href="/article?id=${toInt(a.id)}">
    ${a.image ? `<img src="${e(imgSrc(a.image))}" alt="" loading="lazy">` : ''}
    <div>
      <p class="meta"><strong>${e(a.category)}</strong><span>${formatDate(a.created_at)}</span></p>
      <h2>${e(a.title)}</h2>
      <p>${e(a.summary)}</p>
    </div>
  </a>\n`;
  }
  html(res, body + '</div>\n' + pageEnd());
});

router.get('/article', async (req, res) => {
  const a = await get('SELECT * FROM articles WHERE id = ? AND published = 1', [toInt(req.query.id)]);
  let body = pageStart(a ? a.title : 'Article not found', 'Articles') + '\n<article class="post">\n';
  if (!a) {
    body += '  <h1>Article not found</h1>\n';
  } else {
    body += `  <p class="meta"><strong>${e(a.category)}</strong><span>${formatDate(a.created_at)}</span></p>
  <h1>${e(a.title)}</h1>
  ${a.image ? `<img class="cover" src="${e(imgSrc(a.image))}" alt="">` : ''}
  ${renderContent(a.content)}\n`;
  }
  body += '  <p><a class="more" href="/articles">Back to articles</a></p>\n</article>\n';
  html(res, body + pageEnd(), a ? 200 : 404);
});

async function contactPage(req, res, { errors = [], name = '', email = '', message = '' } = {}) {
  const s = await settings();
  const mail = s.email || ''; const phone = s.phone || ''; const city = s.city || '';
  const github = safeUrl(s.github || ''); const ig = safeUrl(s.instagram || '');
  let wa = phone.replace(/\D/g, '');
  if (wa.startsWith('0')) wa = '62' + wa.slice(1);
  const short = (u) => u.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/+$/, '');
  const link = (href, text) => `<a href="${e(href)}" target="_blank" rel="noopener">${e(text)}</a>`;

  let info = '';
  if (mail) info += `<dt>Email</dt><dd><a href="mailto:${e(mail)}">${e(mail)}</a></dd>`;
  if (phone) info += `<dt>Phone / WhatsApp</dt><dd>${link('https://wa.me/' + wa, phone)}</dd>`;
  if (github) info += `<dt>GitHub</dt><dd>${link(github, short(github))}</dd>`;
  if (ig) info += `<dt>Instagram</dt><dd>${link(ig, short(ig))}</dd>`;
  if (city) info += `<dt>Based in</dt><dd>${e(city)}</dd>`;
  if (!mail && !phone && !github && !ig && !city) info += '<dd>Contact details will be added soon. You can use the form.</dd>';

  const csrf = csrfField(req);
  const m = flash(req);
  html(res, pageStart('Contact', 'Contact') + pageTitle('CONTACT') + `
<div class="contact">
  <dl class="info">
    ${info}
  </dl>
  <form method="post" class="form">
    ${csrf}
    ${m ? `<p class="notice" role="status">${e(m)}</p>` : ''}
    ${errors.map((err) => `<p class="notice error" role="alert">${e(err)}</p>`).join('')}
    <label>Name<input name="name" required maxlength="100" value="${e(name)}"></label>
    <label>Email<input type="email" name="email" required maxlength="150" value="${e(email)}"></label>
    <label>Message<textarea name="message" rows="6" required maxlength="3000">${e(message)}</textarea></label>
    <input class="trap" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
    <button type="submit">Send message</button>
  </form>
</div>
` + pageEnd());
}

router.get('/contact', (req, res) => contactPage(req, res));

router.post('/contact', async (req, res) => {
  if (!checkCsrf(req, res)) return;
  const name = post(req, 'name'); const email = post(req, 'email'); const message = post(req, 'message');
  const errors = [];
  if (name === '' || strlen(name) > 100) errors.push('Please enter your name (max 100 characters).');
  if (!isEmail(email) || email.length > 150) errors.push('Please enter a valid email address.');
  if (message === '' || strlen(message) > 3000) errors.push('Please write a message (max 3000 characters).');
  if (Date.now() / 1000 - (req.session.last_message || 0) < 30) errors.push('Please wait a moment before sending another message.');

  if (errors.length) return contactPage(req, res, { errors, name, email, message });

  // "website" adalah jebakan untuk bot: manusia tidak melihat kolomnya
  if (post(req, 'website') === '') {
    await run('INSERT INTO messages (name, email, message, created_at) VALUES (?, ?, ?, ?)', [name, email, message, nowStr()]);
  }
  req.session.last_message = Math.floor(Date.now() / 1000);
  flash(req, 'Thank you! Your message has been sent.');
  res.redirect('/contact');
});

module.exports = router;
