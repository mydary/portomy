# Portofolio Dary Ikhsan (Node.js + Express)

Versi Node.js dari project PHP + SQLite. UI (HTML/CSS), halaman, dan fitur admin sama:
Home, About, Projects, Articles (filter kategori), Contact (form + honeypot), dan panel `/admin`
(Projects, Articles, Contact, Pesan, Password, upload gambar, login dengan batas percobaan).

Tautan lama seperti `/projects.php` otomatis dialihkan ke `/projects`.

## Yang berubah karena Vercel (hanya penyimpanan)
| Sebelumnya | Sekarang | Kenapa |
|---|---|---|
| SQLite file `data/porto.sqlite` | Turso (libSQL, SQL/skema sama) | filesystem Vercel tidak permanen |
| Folder `uploads/` | Vercel Blob | sama |
| Sesi PHP | Cookie sesi bertanda tangan (`SESSION_SECRET`) | fungsi serverless tanpa memori bersama |
| `setup_key` di `config.php` | env `SETUP_KEY` | tidak ada file config di hosting |

Di laptop semuanya tetap lokal: tanpa env apa pun, database dibuat di `data/porto.sqlite` dan gambar disimpan di `public/uploads/`.

## Menjalankan di laptop
    npm install
    npm run dev
Buka http://localhost:3000. Buka `/admin/setup` untuk membuat akun admin (di localhost tanpa setup key).

## Deploy ke Vercel
1. **Database (Turso)**: buat database di https://turso.tech (atau lewat Vercel Marketplace), lalu catat URL (`libsql://...`) dan auth token.
2. **Push ke GitHub**, lalu di Vercel: *Add New → Project → Import* repo ini. Framework Preset: **Other**. Tidak perlu build command.
3. **Blob**: di project Vercel buka *Storage → Create → Blob*, hubungkan ke project. Ini menambah `BLOB_READ_WRITE_TOKEN` otomatis.
4. **Environment Variables** (Settings → Environment Variables):
   - `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`
   - `SESSION_SECRET` = teks acak panjang, mis. hasil `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
   - `SETUP_KEY` = teks acak sementara (untuk membuat akun admin pertama)
5. **Deploy**, lalu buka `https://domainmu/admin/setup`, masukkan setup key, buat akun admin.
6. Hapus `SETUP_KEY` dari Environment Variables dan **Redeploy**.

Skema tabel dibuat otomatis saat request pertama.

## Gambar di dalam artikel
Di editor artikel (`/admin/articles`) klik **Sisipkan gambar** di bawah kolom isi: pilih file, isi deskripsi (opsional), dan gambar masuk di posisi kursor sebagai baris `![deskripsi](alamat-gambar)`. Baris itu bisa dipindah atau diedit bebas di dalam teks. Gambar harus berada di baris sendiri. Saat gambar dihapus dari teks atau artikelnya dihapus, file-nya ikut dibersihkan (kecuali masih dipakai artikel lain).

## Catatan
- Batas upload 2 MB (JPG/PNG/WEBP, dicek dari isi file).
- Pesan form kontak disimpan di database dan dibaca di menu Pesan (tidak dikirim ke email).
- Foto Home: `public/assets/img/object.png`. Warna: variabel di awal `public/assets/css/style.css`.
- Sesi admin berlaku 12 jam sejak aktivitas terakhir.
