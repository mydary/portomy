const fs = require('fs');
const path = require('path');
const { root, siteName } = require('./config');
const { e } = require('./helpers');

const NAV = [
  ['/', 'Home'],
  ['/about', 'About Me'],
  ['/projects', 'Projects'],
  ['/articles', 'Articles'],
  ['/contact', 'Contact'],
];

const version = (file) => {
  try { return Math.floor(fs.statSync(path.join(root, 'public', 'assets', 'css', file)).mtimeMs / 1000); } catch { return 1; }
};
const V_STYLE = version('style.css');
const V_ADMIN = version('admin.css');

function pageStart(title, active, bodyClass = 'page') {
  const links = NAV.map(([href, label]) =>
    `  <a href="${href}"${label === active ? ' class="active" aria-current="page"' : ''}>${label}</a>`).join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(title)} — ${e(siteName)}</title>
<meta name="description" content="Dary Ikhsan — Software Engineer and Data Scientist">
<link rel="stylesheet" href="/assets/css/style.css?v=${V_STYLE}">
</head>
<body class="${e(bodyClass)}">
<header class="band">
  <ul class="taglines"><li>Building Systems</li><li>Exploring Data</li><li>Creating Impact</li></ul>
</header>
<div class="shell">
<nav class="side" aria-label="Main">
${links}
</nav>
<main>
`;
}

const pageEnd = () => '</main>\n</div>\n</body>\n</html>\n';
const pageTitle = (text) => `<h1 class="title">${e(text)}</h1>`;

module.exports = { pageStart, pageEnd, pageTitle, V_ADMIN };
