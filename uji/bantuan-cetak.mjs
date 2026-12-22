// Alat bantu uji cetak: mengisi template di templates/ dengan data rekaan, lalu menjalankan cetakDokumen di DOM tiruan (jsdom).
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import PizZip from "pizzip";
import { barisItem, isiXmlWord } from "../src/shared/isi-dokumen.ts";

const barang = (n) => Array.from({ length: n }, (_, i) => ({ d: `KBL-${i + 1}`, u: `Kabel udara <${i + 1}> & aksesori`, s: "Meter", _g: [100 + i], permintaan: 100 + i, unit_price: 12500, amount: 12500 * (100 + i), ket: `Haspel ${i + 1}` }));
export const DATA = {
  PR: { pr_id: "PR-001", tanggal_cetak: "22 Desember 2026", deskripsiPR: "Material kekurangan stok dua project", project_id: "PRJ-001", daftarProjectTerkait: "PRJ-001, PRJ-002", vendor: "CV Contoh & Rekan", latarBelakangPR: "Kekurangan stok <project> & refill", usiaPemakaian: 7, satuanUsiaPemakaian: "Tahun", placeOfDelivery: "Gudang Contoh, Jl. Contoh No. 2", namaPICPenerima: "PIC Contoh", teleponPICPenerima: "081200000000", dokumenBOQ: JSON.stringify({ g: ["A"], r: barang(3) }) },
  PO: { po_id: "PO-001", pr_id: "PR-001", tanggalPO: "17-12-2026", vendor: "CV Contoh", placeOfDelivery: "Gudang Contoh, Jl. Contoh No. 2", namaPICPenerima: "PIC Contoh", teleponPICPenerima: "081200000000", totalNilaiPO: 3787500, nilaiPpn: 416625, grandTotal: "4204125", mataUang: "IDR", ppnPersen: "11", persenDp: "30", nilaiDp: 1261237.5, termOfPayment: "30 hari setelah barang diterima", deliveryDate: "29-12-2026", dokumenBOQVendor: JSON.stringify({ g: ["A"], r: barang(3) }) },
  INVOICE: {
    no_invoice: "001/IIN-INV/XII/2026", nomorKwitansi: "001/IIN-KWT/XII/2026", noSuratPermohonan: "001/IIN-PP/XII/2026", nomorPO: "PO-001", namaProject: "Cluster Contoh RW 01", wilayahProject: "Bekasi",
    penerimaTagihan: "PT Provider Contoh", alamatPenerimaTagihan: "Jl. Contoh No. 1, Jakarta", keteranganPekerjaanInvoice: "[ Invoice 100% dari PO-001 ]", tanggalInvoice: "17-12-2026",
    tagihanPokokTeks: "99.866.000", tagihanPpnTeks: "10.985.260", tagihanPphTeks: "2.646.449", tarifPph: "2,65%", nilaiTagihanTeks: "108.204.811",
    terbilangTagihan: "SERATUS DELAPAN JUTA DUA RATUS EMPAT RIBU DELAPAN RATUS SEBELAS RUPIAH",
  },
};
export const dataSuratJalan = (n, ubah = {}) => ({
  sj_id: "SJ-20261217-7343", proyekSJ: "Cluster Pondok Indah RW 03", pekerjaanSJ: "Pemasangan tiang dan kabel udara", lokasiSJ: "Jakarta Selatan", catatanCetakSJ: "Barang diterima lengkap.",
  tanggalSJ: "17 Desember 2026", namaPengambil: "Budi Contoh", tabelSJ: JSON.stringify({ r: barang(n) }), ...ubah,
});

export function isiTemplate(kode, vars, namaTabel) {
  const zip = new PizZip(readFileSync(new URL(`../templates/${kode}.docx`, import.meta.url)));
  return { zip, ...isiXmlWord(zip.file("word/document.xml").asText(), vars, barisItem(vars, namaTabel)) };
}

/** Menjalankan fungsi cetak di jendela tiruan; `cetak` mencatat kapan print() dipanggil. */
export function jendelaTiruan() {
  const { window } = new JSDOM("");
  const catatan = { cetak: 0 };
  window.focus = () => {};
  window.print = () => { catatan.cetak += 1; };
  globalThis.DOMParser = window.DOMParser;
  globalThis.window = { open: () => window };
  return { window, catatan, html: () => window.document.documentElement.outerHTML };
}
