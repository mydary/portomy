// Menjalankan di laptop:  npm run dev  ->  http://localhost:3000
const app = require('./src/app');
const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`http://localhost:${port}`));
