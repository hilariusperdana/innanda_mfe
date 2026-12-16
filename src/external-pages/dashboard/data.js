// Urutan kolom diambil dari SQL, karena objek JSON dari server tidak menjamin urutannya.
export function aliasSelect(sql = '') {
  const bagian = [];
  let dalam = 0, i = 0, mulai = -1;
  const kata = (k) => sql.slice(i, i + k.length).toUpperCase() === k && !/\w/.test(sql[i - 1] || ' ') && !/\w/.test(sql[i + k.length] || ' ');
  while (i < sql.length) {
    const c = sql[i];
    if (c === "'" || c === '"') {
      i += 1;
      while (i < sql.length) { if (sql[i] === c) { if (sql[i + 1] === c) i += 1; else break; } i += 1; }
    } else if (c === '(' || c === '[') dalam += 1;
    else if (c === ')' || c === ']') dalam -= 1;
    else if (dalam === 0) {
      if (mulai < 0 && kata('SELECT')) { i += 6; mulai = i; continue; }
      if (mulai >= 0 && c === ',') { bagian.push(sql.slice(mulai, i)); mulai = i + 1; }
      if (mulai >= 0 && kata('FROM')) { bagian.push(sql.slice(mulai, i)); break; }
    }
    i += 1;
  }
  return bagian.map((b) => {
    const t = b.trim();
    const m = t.match(/"((?:[^"]|"")+)"$/) || t.match(/([A-Za-z_]\w*)$/);
    return m ? m[1].replace(/""/g, '"') : null;
  }).filter(Boolean);
}

export function urutanKolom(sql, baris) {
  const ada = Object.keys(baris[0] || {});
  const urut = aliasSelect(sql).filter((a) => ada.includes(a));
  return [...urut, ...ada.filter((k) => !urut.includes(k))];
}

const KOSONG = /^(belum ada data|tidak ada data|tidak ada)(:\s*0)?$/i;

// Query boleh mengirim satu baris keterangan saat datanya kosong.
export function keteranganKosong(baris, kolom) {
  if (!baris.length) return { judul: 'Belum ada data', pesan: '' };
  const pertama = String(baris[0][kolom[0]] ?? '').trim();
  if (baris.length > 1 || !KOSONG.test(pertama)) return null;
  const kedua = baris[0][kolom[1]];
  return { judul: pertama.replace(/:\s*0$/, ''), pesan: typeof kedua === 'string' && !/^[\d.,]+$/.test(kedua) ? kedua : '' };
}

export const keAngka = (v) => {
  if (typeof v === 'number') return v;
  const n = Number(v);
  return v === null || v === '' || Number.isNaN(n) ? null : n;
};

export function angka(n, desimal) {
  if (n === null || n === undefined) return '-';
  const maks = desimal ?? (Number.isInteger(n) ? 0 : 1);
  return new Intl.NumberFormat('id-ID', { minimumFractionDigits: desimal ?? 0, maximumFractionDigits: maks }).format(n);
}

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
// Label "Nama: 1.234" dipisah, karena angkanya ditampilkan sendiri di ujung batang.
export const namaLabel = (v) => String(v ?? '-').replace(/:\s*[\d.,]+(\s*jt)?$/i, '').trim() || '-';
export const adalahBulan = (v) => /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
export const namaBulan = (v) => `${BULAN[Number(v.slice(5)) - 1]} ${v.slice(0, 4)}`;

const ANGKA_ID = /^-?\d{1,3}(\.\d{3})*(,\d+)?$|^-?\d+([.,]\d+)?$/;
const TANGGAL = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/;

export function kunciUrut(v) {
  if (v === null || v === undefined || v === '' || v === '-') return null;
  if (typeof v === 'number') return v;
  const s = String(v).trim();
  const t = s.match(TANGGAL);
  if (t) return new Date(+t[3], +t[2] - 1, +t[1], +(t[4] || 0), +(t[5] || 0)).getTime();
  if (ANGKA_ID.test(s)) return Number(/^-?\d{1,3}(\.\d{3})+(,\d+)?$|,/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s);
  return s.toLowerCase();
}

export const kolomAngka = (baris, kolom) => {
  let ada = false;
  for (const b of baris) {
    const v = b[kolom];
    if (v === null || v === undefined || v === '' || v === '-') continue;
    if (typeof v !== 'number' && !ANGKA_ID.test(String(v).trim())) return false;
    ada = true;
  }
  return ada;
};

export function unduhCsv(judul, kolom, baris) {
  const sel = (v) => {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[=+@\t\r]/.test(s) || (/^-./.test(s) && !ANGKA_ID.test(s))) s = `'${s}`; // cegah rumus di Excel
    return `"${s.replace(/"/g, '""')}"`;
  };
  const isi = [kolom.map((k) => sel(k.trim())), ...baris.map((b) => kolom.map((k) => sel(b[k])))].map((r) => r.join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['﻿' + isi], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = `${judul.replace(/[^\w\- ]+/g, '').trim() || 'data'}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
