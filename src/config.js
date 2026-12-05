const path = require('path');

module.exports = {
  root: path.join(__dirname, '..'),
  siteName: 'Dary Ikhsan',
  timezone: 'Asia/Jakarta',
  categories: ['Machine Learning', 'Data Analysis', 'NLP', 'Research', 'Technical Notes'],
  maxUpload: 2 * 1024 * 1024,
  get setupKey() { return process.env.SETUP_KEY || ''; },
};
