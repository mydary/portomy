// Upload gambar: Vercel Blob bila BLOB_READ_WRITE_TOKEN ada, jika tidak simpan di public/uploads (untuk laptop).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { root, maxUpload } = require('./config');
const { UserError } = require('./helpers');

const LOCAL_DIR = path.join(root, 'public', 'uploads');
const TYPES = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

/** Deteksi jenis gambar dari isi file (bukan dari nama/ekstensi yang dikirim browser). */
function sniff(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return '';
}

/** Simpan gambar upload. Mengembalikan nilai untuk kolom image, '' jika tidak ada, atau melempar UserError. */
async function saveUpload(file) {
  if (!file) return '';
  if (file.size > maxUpload) throw new UserError('Upload gagal. Ukuran gambar maksimal 2 MB.');
  const ext = sniff(file.buffer);
  if (!ext) throw new UserError('Gambar harus JPG, PNG, atau WEBP.');
  const name = crypto.randomBytes(12).toString('hex') + '.' + ext;

  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const { put } = await import('@vercel/blob');
    const r = await put('uploads/' + name, file.buffer, { access: 'public', contentType: TYPES[ext], addRandomSuffix: false });
    return r.url;
  }
  if (process.env.VERCEL) throw new UserError('Penyimpanan gambar belum dikonfigurasi (hubungkan Vercel Blob ke project).');
  try {
    fs.mkdirSync(LOCAL_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOCAL_DIR, name), file.buffer);
  } catch {
    throw new UserError('Folder uploads tidak bisa ditulisi.');
  }
  return name;
}

async function deleteUpload(name) {
  if (!name) return;
  try {
    if (/^https?:\/\//i.test(name)) {
      if (process.env.BLOB_READ_WRITE_TOKEN) {
        const { del } = await import('@vercel/blob');
        await del(name);
      }
    } else {
      fs.unlinkSync(path.join(LOCAL_DIR, path.basename(name)));
    }
  } catch { /* file sudah tidak ada: abaikan */ }
}

module.exports = { saveUpload, deleteUpload };
