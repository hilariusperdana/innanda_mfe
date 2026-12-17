// Menjaga formulir satu halaman (surat jalan) tetap satu halaman, di Word maupun di cetak. Word tidak bisa mengecilkan isi sendiri,
// jadi tinggi dokumen diperkirakan dari XML-nya. Urutannya: baris kosong dikurangi, tinggi baris dirapatkan, lalu huruf tabel dikecilkan.
// Satuan: twip (1/20 pt); `sz` = ukuran huruf Word dalam setengah pt. Tanpa DOM, jadi bisa diuji.

const HURUF_TERKECIL = 12; // 6 pt
const CADANGAN = 110; // sekitar 2 mm, untuk selisih perhitungan Word dan browser
const GARIS = 15;

const angka = (xml: string, pola: RegExp): number => Number(pola.exec(xml)?.[1]) || 0;
const jumlahkan = (n: number[]): number => n.reduce((a, b) => a + b, 0);

// Lebar huruf dalam em: yang terbesar antara Bahnschrift dan Arial (huruf pengganti), supaya perkiraannya tidak kurang.
const LEBAR: [RegExp, number][] = [
  [/[\s.,:;'|!Iijl]/, 0.29], [/[ft()]/, 0.34], [/["/[\]]/, 0.38], [/[r*]/, 0.43], [/-/, 0.48], [/[cvxyzskJ]/, 0.52], [/[FTZL#+=]/, 0.62], [/[ABEKPSVXY&]/, 0.67],
  [/[CDHNRU]/, 0.72], [/[GOQw]/, 0.78], [/[mM%]/, 0.89], [/[W@\u2e80-\uffff]/, 1.02],
];
const lebarTeks = (teks: string): number => jumlahkan([...teks].map((c) => LEBAR.find(([pola]) => pola.test(c))?.[1] ?? 0.57));

/** Jumlah baris setelah teks dibungkus. Kata yang lebih lebar dari kolom dipotong per huruf, seperti di Word dan browser. */
function jumlahBaris(teks: string, lebar: number): number {
  let baris = 1;
  let terpakai = 0;
  for (const kata of teks.match(/\s*[^\s-]*-?/g) || []) {
    if (terpakai + lebarTeks(kata) <= lebar) terpakai += lebarTeks(kata);
    else {
      const w = lebarTeks(kata.trimStart());
      if (terpakai) baris += 1;
      const penuh = Math.max(0, Math.ceil(w / Math.max(1, lebar - 1)) - 1);
      baris += penuh;
      terpakai = w - penuh * (lebar - 1);
    }
  }
  return baris;
}

function tinggiParagraf(p: string, lebar: number): number {
  const jarak = angka(p, /w:before="(\d+)"/) + angka(p, /w:after="(\d+)"/);
  if (p.includes('w:lineRule="exact"')) return jarak + angka(p, /w:line="(\d+)"/);
  const sz = Math.max(0, ...[...p.matchAll(/<w:sz w:val="(\d+)"/g)].map((m) => Number(m[1]))) || 20;
  const teks = [...p.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1].replace(/&\w+;/g, "&")).join("");
  const gambar = p.includes("<wp:inline") ? angka(p, /<wp:extent cx="\d+" cy="(\d+)"/) / 635 + sz * 3 : 0;
  return jarak + Math.max(gambar, jumlahBaris(teks, lebar / (sz * 10)) * sz * 12);
}

const PARAGRAF = /<w:p[ >][\s\S]*?<\/w:p>/g;
const BARIS = /<w:tr[ >][\s\S]*?<\/w:tr>/g;

/** Tinggi baris tabel menurut isinya, belum termasuk tinggi minimal (trHeight). */
const tinggiIsi = (tr: string, tepi: number): number =>
  Math.max(0, ...[...tr.matchAll(/<w:tc>[\s\S]*?<\/w:tc>/g)].map(([tc]) => jumlahkan((tc.match(PARAGRAF) || []).map((p) => tinggiParagraf(p, angka(tc, /<w:tcW [^>]*w:w="(\d+)"/) - tepi)))));
const tinggiMinimal = (tr: string): number => angka(tr, /<w:trHeight [^>]*w:val="(\d+)"/);
const tepiSel = (tbl: string): number => jumlahkan([...(/<w:tblCellMar>[\s\S]*?<\/w:tblCellMar>/.exec(tbl)?.[0] || "").matchAll(/<w:(?:left|right) w:w="(\d+)"/g)].map((m) => Number(m[1])));

const tinggiBlok = (xml: string, lebar: number): number =>
  jumlahkan([...xml.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>|<w:p[ >][\s\S]*?<\/w:p>/g)].map(([b]) =>
    b.startsWith("<w:tbl>") ? jumlahkan((b.match(BARIS) || []).map((tr) => Math.max(tinggiMinimal(tr), tinggiIsi(tr, tepiSel(b))) + GARIS)) : tinggiParagraf(b, lebar)
  ));

/**
 * Berlaku untuk tabel yang teks alternatifnya di Word berisi "satu-halaman; baris:25" (25 = jumlah baris formulir, sisanya baris kosong).
 * `meluap` = isinya tetap tidak muat pada ukuran huruf terkecil; tidak ada data yang dihilangkan.
 */
export function pasSatuHalaman(xml: string, barisKosong: string): { xml: string; meluap: boolean } {
  const tanda = /<w:tblDescription w:val="satu-halaman; baris:(\d+)"/.exec(xml);
  if (!tanda) return { xml, meluap: false };
  const awal = xml.lastIndexOf("<w:tbl>", tanda.index);
  const akhir = xml.indexOf("</w:tbl>", awal) + "</w:tbl>".length;
  const tabel = xml.slice(awal, akhir);
  const semua = tabel.match(BARIS) || [];
  const judul = semua.filter((tr) => tr.includes("<w:tblHeader/>"));
  const isi = semua.slice(judul.length);
  const tepi = tepiSel(tabel);

  const bagian = /<w:sectPr[\s\S]*<\/w:sectPr>/.exec(xml)?.[0] || "";
  const ukuran = (nama: string) => angka(bagian, new RegExp(`<w:pg(?:Sz|Mar) [^>]*w:${nama}="(\\d+)"`));
  const lebar = ukuran("w") - ukuran("left") - ukuran("right");
  const luar = tinggiBlok(xml.slice(xml.indexOf("<w:body>"), awal), lebar) + tinggiBlok(xml.slice(akhir, xml.lastIndexOf("<w:sectPr")), lebar);
  const sisa = ukuran("h") - ukuran("top") - ukuran("bottom") - luar - jumlahkan(judul.map((tr) => Math.max(tinggiMinimal(tr), tinggiIsi(tr, tepi)) + GARIS)) - GARIS * 2 - CADANGAN;

  const normal = { sz: angka(barisKosong, /<w:sz w:val="(\d+)"/), jarak: angka(barisKosong, /w:before="(\d+)"/), tinggi: tinggiMinimal(barisKosong) };
  const ubah = (tr: string, sz: number, jarak: number, tinggi: number) =>
    tr.replace(/(<w:sz w:val=")\d+/g, `$1${sz}`).replace(/(w:(?:before|after)=")\d+/g, `$1${jarak}`).replace(/(<w:trHeight [^>]*w:val=")\d+/, `$1${tinggi}`);
  const total = (alami: number[], minimal: number) => jumlahkan(alami.map((t) => Math.max(t, minimal) + GARIS));

  let hasil: string[] | null = null;
  for (let sz = normal.sz; sz >= HURUF_TERKECIL && !hasil; sz -= 1) {
    for (const jarak of [normal.jarak, normal.jarak / 4, 0]) {
      const alami = isi.map((tr) => tinggiIsi(ubah(tr, sz, jarak, 0), tepi));
      if (total(alami, 0) > sisa) continue;
      let tinggi = normal.tinggi;
      while (total(alami, tinggi) > sisa) tinggi -= 5;
      const kosong = Math.min(Number(tanda[1]) - isi.length, Math.floor((sisa - total(alami, tinggi)) / (normal.tinggi + GARIS)));
      hasil = [...isi.map((tr) => ubah(tr, sz, jarak, tinggi)), ...Array(Math.max(0, kosong)).fill(barisKosong)];
      break;
    }
  }
  const baru = hasil || isi.map((tr) => ubah(tr, HURUF_TERKECIL, 0, 0));
  const mulaiIsi = tabel.indexOf(isi[0]);
  return { xml: xml.slice(0, awal) + tabel.slice(0, mulaiIsi) + baru.join("") + "</w:tbl>" + xml.slice(akhir), meluap: !hasil };
}
