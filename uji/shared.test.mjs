import test from "node:test";
import assert from "node:assert/strict";
import { parseNumber } from "../src/shared/angka.ts";
import { barisDiLuarDaftar, cariKode, isiDariData, isiDariMaster, kolomTampil, kunciOtomatis, petaIsiData, samakanKolom, samakanWilayah, saringPilihan, susunPilihan } from "../src/shared/tabel.ts";
import { bacaTabel, cocokkanPreset, computeRow, createEmptyRow, evalFormula, gabungPotongan, isiDariExcel, periksaTabel, potongIsi, totalGrup, variabelPotongan } from "../src/shared/tabel.ts";
import { barisItem, isiXmlWord, lengkapiPO, nomorDokumen } from "../src/shared/isi-dokumen.ts";

test("parseNumber membaca penulisan angka Indonesia", () => {
  const kasus = { "1.250.000": 1250000, "12.500": 12500, "12.500,50": 12500.5, "1,250,000": 1250000, "1,250.75": 1250.75, "12,5": 12.5, "2.5": 2.5, "0.125": 0.125, "Rp 5.000,-": 5000, "Rp. 1.250.000": 1250000, "-Rp 2.000": -2000, "(1.250)": -1250, "-3,5": -3.5, "950": 950, "12 pcs": 12, "-": 0, "": 0, "abc": 0 };
  for (const [teks, n] of Object.entries(kasus)) assert.equal(parseNumber(teks), n, teks);
  assert.equal(parseNumber(1.25), 1.25);
  assert.equal(parseNumber(null), 0);
  assert.equal(parseNumber(NaN), 0);
});

const BOQ = { columns: [{ key: "d", label: "DESIGNATOR", type: "text", required: true }, { key: "u", label: "URAIAN", type: "text", required: true }, { key: "s", label: "SATUAN", type: "select", options: ["Pcs"] }], dynamicGroup: { groupLabel: "Volume", defaultColumns: ["A"] } };
const PO = { columns: [...BOQ.columns.map((c) => ({ ...c, readOnly: true })), { key: "permintaan", label: "Permintaan", type: "number", readOnly: true }, { key: "vendor", label: "Vendor", type: "select", options: ["V1"] }, { key: "unit_price", label: "Harga", type: "number" }, { key: "amount", label: "Amount", type: "formula", formula: "permintaan * unit_price" }], dynamicGroup: BOQ.dynamicGroup };

test("rumus, status, dan total grup", () => {
  assert.equal(evalFormula("(a + b) * 2 - c / 4", { a: 1, b: 2, c: 8 }, 0), 4);
  assert.equal(evalFormula("SUM_GROUP * 3", {}, 5), 15);
  assert.equal(evalFormula("a / 0", { a: 1 }, 0), 0);
  const b = computeRow({ sj: 10, op: "8" }, [{ key: "sj", type: "number" }, { key: "op", type: "number" }, { key: "sl", type: "formula", formula: "sj - op" }, { key: "st", type: "status", statusField: "sl" }], 0);
  assert.equal(b.sl, 2);
  assert.equal(b.st, "Tidak Sesuai");
});

test("pilihan yang belum diisi tidak diam-diam memakai pilihan pertama", () => {
  assert.equal(createEmptyRow([{ key: "v", type: "select", options: ["V1"], required: true }], 0).v, "");
  assert.equal(createEmptyRow([{ key: "v", type: "select", options: ["V1"], optionsMaster: "x:y" }], 0).v, "");
  assert.equal(createEmptyRow([{ key: "s", type: "select", options: ["Pcs"] }], 0).s, "Pcs");
  assert.equal("vendor" in computeRow({ d: "X" }, PO.columns, 1), false);
});

test("tabel wajib: kosong dan kolom wajib kosong ditolak, kolom terkunci dilewati", () => {
  assert.match(periksaTabel([], BOQ.columns, BOQ, true), /Minimal 1 baris/);
  assert.match(periksaTabel([{ d: "X", u: "" }], BOQ.columns, BOQ, true), /\(URAIAN\)/);
  assert.equal(periksaTabel([{ d: "X", u: "Y" }], BOQ.columns, BOQ, true), null);
  assert.equal(periksaTabel([{ d: "", u: "" }], PO.columns, PO, true), null);
  assert.equal(periksaTabel([], BOQ.columns, BOQ, false), null);
});

test("isi panjang dipotong lalu disatukan kembali utuh", () => {
  const payload = { g: ["A"], r: Array.from({ length: 120 }, (_, i) => ({ d: `KBL-${i}`, u: "Kabel udara 24 core dan aksesori", s: "Pcs", _g: [i] })) };
  const { chunks, serialized } = potongIsi(payload);
  assert.ok(chunks.length > 1 && chunks.every((c) => c.length <= 3600));
  const vars = { t: chunks[0], t_chunks: chunks.length, ...Object.fromEntries(chunks.slice(1).map((c, i) => [`t_${i + 2}`, c])), filePO_1: "x" };
  assert.equal(gabungPotongan(vars, "t"), serialized);
  assert.equal(bacaTabel(gabungPotongan(vars, "t")).r.length, 120);
  assert.deepEqual(Object.keys(vars).filter((k) => variabelPotongan(k, vars)), ["t_chunks", ...chunks.slice(1).map((_, i) => `t_${i + 2}`)]);
});

test("bacaTabel mengenali format lama dan baru, menolak yang bukan tabel", () => {
  assert.equal(totalGrup(bacaTabel('{"g":["A","B"],"r":[{"d":"x","_g":[2,3]}]}').r[0]), 5);
  const lama = bacaTabel('{"l":["A","B"],"r":[{"d":"x","u":"y","s":"Pcs","v":[4,1]}]}');
  assert.deepEqual(lama.g, ["A", "B"]);
  assert.equal(totalGrup(lama.r[0]), 5);
  assert.equal(bacaTabel('["a","b"]'), null);
  assert.equal(bacaTabel("[Admin] catatan"), null);
  assert.equal(bacaTabel('{"r":[]}'), null);
});

test("preset dicocokkan dari kunci kolom tabel", () => {
  const presets = { boq: BOQ, po: PO };
  assert.equal(cocokkanPreset(bacaTabel('{"g":["A"],"r":[{"d":"x","u":"y","s":"Pcs","_g":[1]}]}'), presets), BOQ);
  assert.equal(cocokkanPreset(bacaTabel('{"g":["A"],"r":[{"d":"x","permintaan":1,"_g":[1]}]}'), presets), PO);
  assert.equal(cocokkanPreset(bacaTabel('{"r":[{"lain":"x"}]}'), presets), null);
});

test("Excel hanya mengisi kolom terbuka, baris lain dan kolom terkunci utuh", () => {
  const rows = [{ d: "OTB 24", u: "Kotak", _g: [3], vendor: "" }, { d: "KBL", u: "Kabel", _g: [9], vendor: "" }, { d: "KBL", u: "Kabel", _g: [1], vendor: "" }];
  const h = isiDariExcel(rows, [{ d: "kbl ", u: "KABEL", vendor: "V1" }, { d: "KBL", u: "Kabel", vendor: "V2" }, { d: "ASING", u: "?", vendor: "V9" }], ["d", "u"], ["vendor"]);
  assert.deepEqual(h.rows.map((r) => r.vendor), ["", "V1", "V2"]);
  assert.deepEqual(h.rows[1], { d: "KBL", u: "Kabel", _g: [9], vendor: "V1" });
  assert.equal(h.diperbarui, 2);
  assert.deepEqual(h.tidakCocok, ["ASING / ?"]);
});

const GUDANG = {
  columns: [
    { key: "n", label: "Nomor Material", type: "select", required: true, optionsMaster: "Master-Material:kode", labelMaster: "uraian", isiMaster: { m: "uraian", u: "satuan" } },
    { key: "m", label: "Nama Material", type: "text", required: true },
    { key: "u", label: "Satuan", type: "select", options: ["Meter"] },
    { key: "g", label: "Lokasi Gudang", type: "select", required: true, optionsMaster: "Master-Gudang:nama", isiMaster: { gid: "id" } },
    { key: "sis", label: "Stok Sistem", type: "number" },
    { key: "fis", label: "Stok Fisik", type: "number" },
  ],
  isiData: { question_id: 870, kunci: { n: "material_code", g: "nama_gudang" }, isi: { sis: "qty_stok" } },
};
const MASTER = {
  n: susunPilihan([{ kode: "MAT-10", uraian: "Tiang", satuan: "Batang" }, { kode: "MAT-2", uraian: "Kabel", satuan: "Meter" }, { kode: "mat-2 ", uraian: "Kembar", satuan: "Pcs" }, { kode: "MAT-3", uraian: "Lama", status_aktif: false }, { kode: "MAT-4", active: false }, { kode: "MAT-5", status: "Nonaktif" }, { kode: "" }], "kode", "uraian"),
  g: susunPilihan([{ nama: "Gudang Utara", id: "G1" }], "nama"),
};

test("pilihan master: nonaktif dilewati, kode kembar diambil satu, urut angka, teks memuat label", () => {
  assert.deepEqual(MASTER.n.opsi.map((o) => o.teks), ["MAT-2 · Kabel", "MAT-10 · Tiang"]);
  assert.deepEqual(MASTER.g.opsi.map((o) => o.teks), ["Gudang Utara"]);
  assert.equal(cariKode(" mat-10 ", MASTER.n, "kode"), "MAT-10");
  assert.equal(cariKode("MAT-2 · Kabel", MASTER.n, "kode"), "MAT-2");
  assert.equal(cariKode("MAT-3", MASTER.n, "kode"), null);
  assert.equal(cariKode("MAT", undefined, "kode"), null);
});

test("kolom otomatis: terisi dari master, dikosongkan bersama pilihannya, yang tersimpan tidak ditimpa saat termuat", () => {
  const isi = isiDariMaster({ n: "MAT-10", g: "gudang utara", m: "", u: "Pcs" }, GUDANG.columns, MASTER);
  assert.deepEqual([isi.m, isi.u, isi.gid], ["Tiang", "Batang", "G1"]);
  const ganti = isiDariMaster({ n: "", m: "Tiang", u: "Batang", g: "Gudang Utara", gid: "G1" }, GUDANG.columns, MASTER, { kolom: "n" });
  assert.deepEqual([ganti.m, ganti.u, ganti.gid], ["", "", "G1"]);
  assert.equal(isiDariMaster({ n: "ASING", m: "Tiang" }, GUDANG.columns, MASTER, { kolom: "n" }).m, "");
  const termuat = isiDariMaster({ n: "MAT-10", m: "Nama lama", u: "" }, GUDANG.columns, MASTER, { hanyaKosong: true });
  assert.deepEqual([termuat.m, termuat.u], ["Nama lama", "Batang"]);
  const lama = { n: "ASING", m: "Nama lama" };
  assert.equal(isiDariMaster(lama, GUDANG.columns, MASTER, { hanyaKosong: true }), lama, "tidak berubah = objek yang sama");
  assert.deepEqual([...kunciOtomatis(GUDANG.columns, GUDANG)].sort(), ["gid", "m", "sis", "u"]);
  assert.equal(createEmptyRow(GUDANG.columns, 0).u, "", "kolom otomatis tidak memakai pilihan pertama");
  assert.equal(periksaTabel([{ n: "MAT-2", m: "", g: "Gudang Utara" }], GUDANG.columns, GUDANG, true), null, "kolom otomatis tidak menahan pengiriman");
  assert.match(periksaTabel([{ n: "", g: "Gudang Utara" }], GUDANG.columns, GUDANG, true), /\(Nomor Material\)/);
});

test("isiData: dicocokkan tanpa beda huruf besar dan spasi, tidak ketemu menjadi 0, kolom terkunci utuh", () => {
  const peta = petaIsiData([{ material_code: "MAT-2", nama_gudang: "GUDANG UTARA ", qty_stok: "1080.5" }, { material_code: "MAT-2", nama_gudang: "Gudang Utara", qty_stok: 10 }, { material_code: "", nama_gudang: "x", qty_stok: 9 }], GUDANG.isiData);
  const isi = (b, terkunci) => isiDariData(b, GUDANG.isiData, peta, terkunci).sis;
  assert.equal(isi({ n: "mat-2", g: "gudang utara" }), 1090.5);
  assert.equal(isi({ n: "MAT-10", g: "Gudang Utara", sis: 7 }), 0);
  assert.equal(isi({ n: "MAT-2", g: "" }), 0);
  assert.equal(isi({ n: "MAT-2", g: "Gudang Utara", sis: 7 }, ["sis"]), 7);
});

test("pilihan di luar daftar ditandai; nilai lama dari server tetap boleh", () => {
  const n = GUDANG.columns[0];
  const rows = [{ n: "mat-2" }, { n: "ASING" }, { n: "" }, { n: "PRJ-1-001", m: "Kabel provider" }];
  assert.deepEqual(barisDiLuarDaftar(rows, n, MASTER.n), [2, 4]);
  assert.deepEqual(barisDiLuarDaftar(rows, n, MASTER.n, new Set(["asing", "prj-1-001"])), [2], "nilai lama tanpa nama material berarti salah ketik yang tersimpan");
  assert.deepEqual(barisDiLuarDaftar(rows, n, undefined), [], "master belum termuat: jangan menahan");
});

test("kolom disembunyikan: selalu, atau selama semua barisnya kosong", () => {
  const kunci = (cfg, rows) => kolomTampil(BOQ.columns, cfg, rows).map((c) => c.key).join("");
  assert.equal(kunci({ sembunyikanKolom: ["d"] }, [{ d: "X" }]), "us");
  assert.equal(kunci({ sembunyikanKolomKosong: ["d"] }, [{ d: "" }, { d: "-" }]), "us");
  assert.equal(kunci({ sembunyikanKolomKosong: ["d"] }, [{ d: "" }, { d: "X" }]), "dus");
});

test("riwayat mengenali tabel yang memuat kunci otomatis di luar kolom", () => {
  assert.equal(cocokkanPreset(bacaTabel('{"r":[{"n":"MAT-2","m":"Kabel","u":"Meter","g":"Gudang Utara","gid":"G1","sis":1,"fis":2}]}'), { boq: BOQ, gudang: GUDANG }), GUDANG);
});

const teks = (xml) => xml.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");

test("dokumen: baris item diulang, nama variabel form dikenali, kosong ditulis strip", () => {
  const xml = "<w:p><w:t>${po_</w:t></w:r><w:r><w:t>id}</w:t></w:p><w:p><w:t>{{vendor}} ${grand_total_po} ${tanggal_po}</w:t></w:p><w:tbl><w:tr><w:tc>No</w:tc></w:tr><w:tr ><w:tc>${no}</w:tc><w:tc>${uraian}</w:tc><w:tc>${qty}</w:tc><w:tc>${subtotal}</w:tc></w:tr></w:tbl>";
  const vars = { po_id: "PO/001", vendor: "CV A & B", grandTotal: "1250000", dokumenBOQVendor: JSON.stringify({ g: ["A"], r: [{ d: "OTB", u: "Kotak <24>", s: "Pcs", _g: [3], permintaan: 2, unit_price: 500, amount: 1000 }, { d: "KBL", u: "Kabel", s: "Meter", _g: [450] }, { d: "", u: "" }] }) };
  const h = isiXmlWord(xml, vars, barisItem(vars));
  const t = teks(h.xml);
  assert.match(t, /\|PO\/001\|/);
  assert.match(t, /CV A &amp; B 1\.250\.000 -/);
  assert.match(t, /\|1\|Kotak &lt;24&gt;\|2\|1\.000\|2\|Kabel\|450\|-\|/);
  assert.equal((h.xml.match(/<w:tr/g) || []).length, 3);
  assert.deepEqual(h.kosong.sort(), ["subtotal", "tanggal_po"]);
  assert.ok(!/DEMO|DUMMY/i.test(h.xml));
  assert.equal(nomorDokumen("PO", vars), "PO_001");
  assert.equal(nomorDokumen("INVOICE", {}), "Tanpa-Nomor");
  assert.equal(nomorDokumen("SURAT_JALAN", { sj_id: "SJ-20261217-7343", project_id: "PRJ-001" }), "SJ-20261217-7343");
});

test("master kedua ikut ditawarkan dengan nama kolom master utama", () => {
  const lama = samakanKolom([{ material_code: "LAMA-1", nama_material: "Tiang lama", active: true }, { material_code: "LAMA-2", active: false }, { material_code: "MAT-2", nama_material: "Kembar" }], "material_code", "kode", "nama_material", "uraian");
  const p = susunPilihan([{ kode: "MAT-2", uraian: "Kabel" }, ...lama], "kode", "uraian");
  assert.deepEqual(p.opsi.map((o) => o.teks), ["LAMA-1 · Tiang lama", "MAT-2 · Kabel"]);
  assert.equal(cariKode("lama-1", p, "kode"), "LAMA-1");
});

test("dokumen: tanggal dari form (objek Date) ditulis dd-MM-yyyy, teks tanggal dari engine tetap", () => {
  const xml = "<w:p><w:t>Tangerang, ${tanggal_invoice}</w:t></w:p><w:p><w:t>${tanggal_po}</w:t></w:p>";
  const h = isiXmlWord(xml, { tanggalInvoice: new Date(2026, 11, 9), tanggalPO: "17-12-2026" }, []);
  assert.match(h.xml, /Tangerang, 09-12-2026/);
  assert.match(h.xml, /17-12-2026/);
  assert.deepEqual(h.kosong, []);
});

test("dokumen PR/PO: penanda umum di baris item, keterangan dari project baris, tanggal PR cadangan", () => {
  const xml = "<w:p><w:t>${tanggal_pr}</w:t></w:p><w:tbl><w:tr ><w:tc>${uraian}</w:tc><w:tc>${mata_uang} ${harga_satuan}</w:tc><w:tc>${keterangan}</w:tc></w:tr></w:tbl>";
  const vars = { mataUang: "USD", tanggal_cetak: "22 Desember 2026", dokumenBOQVendor: JSON.stringify({ r: [{ u: "Tiang", unit_price: 1500, prj: "PRJ-1" }, { u: "Kabel", unit_price: 20, ket: "Haspel 3", prj: "PRJ-2" }] }) };
  const t = teks(isiXmlWord(xml, vars, barisItem(vars)).xml);
  assert.match(t, /22 Desember 2026/);
  assert.match(t, /\|Tiang\|USD 1\.500\|PRJ-1\|Kabel\|USD 20\|Haspel 3\|/);
  assert.match(teks(isiXmlWord(xml, { ...vars, tanggalPR: "21-12-2026" }, barisItem(vars)).xml), /21-12-2026/);
});

test("saringPilihan: gudang di provinsi project, cadangan semua gudang", () => {
  const p = susunPilihan([
    { nama_gudang: "Gudang BSD (HO)", gudang_id: "G1", provinsi: "Banten" },
    { nama_gudang: "Gudang Tangerang Proyek", gudang_id: "G5", provinsi: "Banten" },
    { nama_gudang: "Gudang Sidoarjo", gudang_id: "G2", provinsi: "Jawa Timur" },
    { nama_gudang: "Gudang Malang", gudang_id: "G9", provinsi: "Jawa Timur", active: false },
    { nama_gudang: "Gudang Bali", gudang_id: "G4", provinsi: "Bali" },
  ], "nama_gudang");
  const banten = saringPilihan(p, "provinsi", "Banten");
  assert.deepEqual(banten.opsi.map((o) => o.nilai), ["Gudang BSD (HO)", "Gudang Tangerang Proyek"]);
  assert.equal(banten.rekaman.size, 2);
  assert.equal(cariKode("gudang sidoarjo", banten, "nama_gudang"), null, "gudang provinsi lain tidak bisa diketik");
  assert.deepEqual(saringPilihan(p, "provinsi", "Prov. JAWA  TIMUR").opsi.map((o) => o.nilai), ["Gudang Sidoarjo"], "nonaktif tetap tersaring keluar");
  assert.equal(saringPilihan(p, "provinsi", "DKI Jakarta"), p, "tanpa gudang aktif di provinsi: semua pilihan");
  assert.equal(saringPilihan(p, "provinsi", ""), p);
  assert.equal(saringPilihan(p, "provinsi", undefined), p);
  assert.equal(saringPilihan(p, "", "Banten"), p);
  assert.equal(saringPilihan(undefined, "provinsi", "Banten"), undefined);
  assert.equal(samakanWilayah("Provinsi Jawa Timur"), "jawatimur");
  const baris = [{ g1: "Gudang Sidoarjo" }, { g1: "Gudang BSD (HO)" }];
  assert.deepEqual(barisDiLuarDaftar(baris, { key: "g1", label: "Gudang", type: "select", optionsMaster: "M:nama_gudang" }, banten, new Set()), [1], "pilihan di luar provinsi ditandai");
});

test("dokumen PO: PPN, DP, dan total dihitung dari isian form yang belum dikirim", () => {
  const item = (permintaan, unit_price) => ({ u: "Kabel", permintaan, unit_price, amount: permintaan * unit_price });
  const h = lengkapiPO({ ppnPersen: "11", persenDp: "30", totalNilaiPO: 1100000, nilaiPpn: 5, grandTotal: 7 }, [item(10, 10000), item(4, 250000)]);
  assert.deepEqual([h.subtotal_po, h.nilai_ppn, h.grand_total_po, h.nilai_dp], [1100000, 121000, 1221000, 366300]);
  const nol = lengkapiPO({ ppnPersen: "0", persenDp: 0 }, [item(1, 500)]);
  assert.deepEqual([nol.nilai_ppn, nol.grand_total_po, nol.nilai_dp], [0, 500, 0]);
  assert.equal(lengkapiPO({ ppnPersen: "11", totalNilaiPO: "2.000.000" }, []).grand_total_po, 2220000);
  const asal = { grandTotal: "1250000" };
  assert.equal(lengkapiPO(asal, [item(1, 500)]), asal);
  assert.match(isiXmlWord("<w:p>${subtotal_po} ${nilai_ppn} ${grand_total_po}</w:p>", h, []).xml, /1\.100\.000 121\.000 1\.221\.000/);
});
