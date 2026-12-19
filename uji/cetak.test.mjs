import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import PizZip from "pizzip";
import { bahanCetak, cetakDokumen } from "../src/shared/cetak.ts";
import { DATA, dataSuratJalan, isiTemplate, jendelaTiruan } from "./bantuan-cetak.mjs";

const jeda = (ms) => new Promise((r) => setTimeout(r, ms));
const acuan = (kode) => readFileSync(new URL(`./acuan/${kode}.html`, import.meta.url), "utf8").replace(/\r\n/g, "\n").trim(); // checkout Windows bisa menulis CRLF

function cetak(kode, vars, namaTabel) {
  const { zip, xml } = isiTemplate(kode, vars, namaTabel);
  const j = jendelaTiruan();
  cetakDokumen(xml, `${kode}_contoh.docx`, bahanCetak(zip, xml));
  return { ...j, zip, xml, doc: j.window.document };
}
const suratJalan = (n, ubah) => cetak("SURAT_JALAN", dataSuratJalan(n, ubah), "tabelSJ");
const tabelBarang = (doc) => doc.querySelector("thead").closest("table");

// uji/acuan/*.html dibuat dari cetakDokumen sebelum ada tampilan yang mengikuti Word, lalu ditambah aturan kertas A4 portrait (@page). Perbarui hanya bila template itu memang diganti.
for (const kode of Object.keys(DATA)) {
  test(`cetak ${kode} tidak berubah`, () => assert.equal(cetak(kode, DATA[kode]).html(), acuan(kode)));
}

test("cetak surat jalan: ukuran halaman, kop, watermark, dan penutup mengikuti template", () => {
  const { doc } = suratJalan(2);
  const css = doc.querySelector("style").textContent;
  const [, lebar, tinggi] = /@page\{size:([\d.]+)pt ([\d.]+)pt/.exec(css).map(Number);
  assert.deepEqual([lebar, tinggi].map((x) => Math.round((x / 72) * 25.4)), [210, 297]);
  assert.match(css, /print-color-adjust:exact/);
  const [logo, watermark] = doc.images;
  assert.equal(doc.images.length, 2);
  assert.ok([logo, watermark].every((g) => g.src.startsWith("data:image/png;base64,")));
  assert.equal(logo.style.position, "");
  assert.deepEqual([watermark.style.position, watermark.style.zIndex, watermark.style.left], ["absolute", "-1", "50%"]);
  const penutup = doc.querySelector(".tempel");
  for (const t of ["CATATAN :", "Barang diterima lengkap.", "17 Desember 2026", "PENERIMA", "Budi Contoh", "PEMBERI", "Febri", "MENGETAHUI", "Anwar"]) assert.ok(penutup.textContent.includes(t), t);
  // Nama berdiri tepat di bawah jabatannya, di atas titik-titik.
  const [jabatan, nama] = [...penutup.querySelectorAll("table")].at(-1).rows;
  const isi = (tr) => [...tr.cells].map((c) => c.textContent.trim()).filter((t) => t && t !== "(" && t !== ")");
  assert.deepEqual([isi(jabatan), isi(nama)], [["PENERIMA", "PEMBERI", "MENGETAHUI"], ["Budi Contoh", "Febri", "Anwar"]]);
  assert.ok(!doc.body.textContent.includes("${"));
});

test("cetak surat jalan: judul tabel berulang, garis dan latar sel, teks tidak dibaca sebagai HTML", () => {
  const { doc } = suratJalan(2, { proyekSJ: "<img src=x onerror=alert(1)> & Rekan" });
  const t = tabelBarang(doc);
  assert.deepEqual([...t.tHead.rows[0].cells].map((c) => c.textContent), ["NO", "NAMA BARANG", "SATUAN", "JUMLAH", "KETERANGAN"]);
  assert.equal(t.tHead.rows[0].cells[0].style.backgroundColor, "rgb(208, 208, 208)");
  assert.deepEqual([...t.tBodies[0].rows[1].cells].map((c) => c.textContent), ["2", "Kabel udara <2> & aksesori", "Meter", "101", "Haspel 2"]);
  const [pertama, , , , terakhir] = t.tBodies[0].rows[0].cells;
  assert.equal(pertama.style.borderLeft + terakhir.style.borderRight, "", "tanpa garis luar kiri dan kanan");
  assert.match(pertama.style.borderRight, /solid/);
  assert.match([...t.rows].at(-1).cells[0].style.borderBottom, /double/);
  assert.equal(doc.images.length, 2);
  assert.ok(doc.body.textContent.includes("<img src=x onerror=alert(1)> & Rekan"));
});

test("surat jalan satu halaman: baris kosong berkurang, lalu baris dirapatkan, lalu huruf dikecilkan", () => {
  const panjang = (n) => ({ tabelSJ: JSON.stringify({ r: Array.from({ length: n }, (_, i) => ({ u: `Barang ${i + 1} ${"tiang besi galvanis lengkap dengan klem ".repeat(5)}`, s: "Batang", qty: 1, ket: "Diambil dari gudang contoh, kondisi baru" })) }) });
  const ukur = (n, ubah) => {
    const { xml, meluap } = isiTemplate("SURAT_JALAN", dataSuratJalan(n, ubah), "tabelSJ");
    const tabel = xml.slice(xml.lastIndexOf("<w:tbl>", xml.indexOf("satu-halaman")));
    const baris = tabel.slice(0, tabel.indexOf("</w:tbl>")).match(/<w:tr[ >][\s\S]*?<\/w:tr>/g).slice(1);
    const angka = (pola) => Number(pola.exec(baris[0])[1]);
    return { meluap, baris: baris.length, terisi: baris.filter((b) => /<w:t[ >][^<]/.test(b)).length, tinggi: angka(/<w:trHeight [^>]*w:val="(\d+)"/), huruf: angka(/<w:sz w:val="(\d+)"/) };
  };
  const [sedikit, pas, rapat, kecil] = [2, 25, 35, 60].map((n) => ukur(n));
  assert.deepEqual([sedikit.baris, sedikit.terisi], [25, 2]);
  assert.deepEqual({ ...pas, terisi: 2 }, sedikit, "sampai 25 barang tampilannya sama");
  assert.ok(rapat.baris === 35 && rapat.tinggi < pas.tinggi && rapat.huruf === pas.huruf);
  assert.ok(kecil.baris === 60 && kecil.huruf < pas.huruf && kecil.huruf >= 12);
  const sepuluh = ukur(10, panjang(10));
  assert.ok(sepuluh.baris < 25 && sepuluh.terisi === 10 && sepuluh.huruf === pas.huruf, "teks panjang mengurangi baris kosong dulu");
  // Batas satu halaman untuk barang yang namanya satu baris. Lewat dari itu semua data tetap ditulis dan form memberi peringatan.
  assert.deepEqual([ukur(71).meluap, ukur(72).meluap, ukur(90).terisi], [false, true, 90]);
});

test("print() menunggu semua gambar termuat", async () => {
  const { doc, catatan } = suratJalan(1);
  const gambar = [...doc.images];
  assert.ok(gambar.every((g) => typeof g.onload === "function"), "gambar di jsdom tidak pernah termuat sendiri");
  gambar[0].onload();
  await jeda(300);
  assert.equal(catatan.cetak, 0);
  gambar[1].onload();
  await jeda(300);
  assert.equal(catatan.cetak, 1);
});

test("berkas Word: semua template A4 portrait; surat jalan satu penanda per teks dan di bawah 120 KB", () => {
  for (const kode of [...Object.keys(DATA), "SURAT_JALAN"]) {
    const ukuran = /<w:pgSz [^>]*>/.exec(isiTemplate(kode, {}).xml)[0];
    assert.ok(ukuran.includes('w:w="11906"') && ukuran.includes('w:h="16838"') && !ukuran.includes("landscape"), `${kode}: ${ukuran}`);
  }
  const berkas = readFileSync(new URL("../templates/SURAT_JALAN.docx", import.meta.url));
  assert.ok(berkas.length < 120 * 1024);
  const asal = new PizZip(berkas).file("word/document.xml").asText();
  const teks = [...asal.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]);
  assert.ok(teks.every((t) => (t.match(/\$\{/g) || []).length <= 1));
  const penanda = [...asal.matchAll(/\$\{([^}]+)\}/g)].map((m) => m[1]).sort();
  assert.deepEqual(penanda, ["catatanCetakSJ", "keterangan", "lokasiSJ", "namaPengambil", "no", "pekerjaanSJ", "proyekSJ", "qty", "satuan", "sj_id", "tanggalSJ", "uraian"]);
});

test("cetak INVOICE: surat permohonan lalu kwitansi di halaman baru, nomor dan nilai tagihan terisi", () => {
  const { doc, xml } = cetak("INVOICE", DATA.INVOICE);
  const baru = [...doc.querySelectorAll("p")].filter((p) => p.style.breakBefore === "page");
  assert.equal(baru.length, 1);
  const teks = doc.body.textContent;
  for (const t of ["Permohonan Pembayaran", "001/IIN-PP/XII/2026", "KWITANSI", "001/IIN-KWT/XII/2026", "108.204.811", "SERATUS DELAPAN JUTA", "PT Provider Contoh"]) assert.ok(teks.includes(t), t);
  assert.ok(teks.indexOf("Permohonan Pembayaran") < teks.indexOf("KWITANSI"));
  assert.doesNotMatch(xml, /\$\{/);
});
