// Mengisi template Word (XML) dengan data proses. Tanpa React dan tanpa DOM, jadi bisa diuji.
// Penanda di template: ${nama} atau {{nama}}. Baris tabel yang memuat penanda item (mis. ${uraian}) diulang per baris tabel.
import { parseNumber } from "./angka.ts";
import { pasSatuHalaman } from "./satu-halaman.ts";
import { bacaTabel, gabungPotongan, kosong, totalGrup } from "./tabel.ts";

// Penanda di template -> nama variabel di form, urut prioritas. Penanda yang tidak terdaftar dicari dengan nama yang sama.
const SUMBER: Record<string, string[]> = {
  project_id: ["project_id", "projectId", "idProject", "kodeProject", "daftarProjectTerkait"],
  spk_id: ["spk_id", "no_spk", "nomorKontrakSPK", "nomorOrderProvider"],
  pr_id: ["pr_id", "no_pr", "nomorPR", "nomorPermintaanPembelian"],
  po_id: ["po_id", "no_po", "nomorPO"],
  no_invoice: ["no_invoice_retensi", "no_invoice", "nomorInvoice"],
  provider: ["provider", "provider_id"],
  vendor: ["vendor", "namaVendor", "vendor_id"],
  vendor_id: ["vendor", "namaVendor", "vendor_id"],
  gudang_id: ["gudang_id", "gudang", "gudangTujuan", "wilayahProject", "wilayahProjectPR02", "lokasiProject"],
  mata_uang: ["mata_uang", "mataUang"],
  dp_persen: ["dp_persen", "persenDp"],
  ppn_persen: ["ppn_persen", "ppnPersen"],
  term_of_payment: ["term_of_payment", "termOfPayment"],
  tanggal_po: ["tanggal_po", "tanggalPO"],
  // T-03V belum menyimpan tanggal PR; sampai ada, dipakai tanggal dokumen dibuat (dokumen.ts).
  tanggal_pr: ["tanggal_pr", "tanggalPR", "tanggal_cetak"],
  tanggal_kirim: ["tanggal_kirim", "deliveryDate", "estimasiTanggalKirim"],
  subtotal_po: ["subtotal_po", "subtotal", "totalNilaiPO"],
  nilai_ppn: ["nilai_ppn", "nilaiPpn"],
  nilai_dp: ["nilai_dp", "nilaiDp"],
  grand_total_po: ["grand_total_po", "grandTotal", "totalNilaiPO", "nilaiPO"],
  nilai_jual: ["nilai_jual", "nilaiJual", "nominalPenagihan", "nominalInvoice", "nilaiTagihan", "nilaiRetensi"],
  estimasi: ["estimasi", "estimasiTerima"],
  retensi_5_persen: ["retensi_5_persen", "nilaiRetensi"],
  tanggal_faktur: ["tanggal_faktur", "tanggalInvoice"],
  tanggal_invoice: ["tanggal_invoice", "tanggalInvoice"],
  tanggal_jatuh_tempo: ["tanggal_jatuh_tempo", "tanggalJatuhTempo"],
  pic: ["pic", "picPenagihan"],
};

const NOMINAL = new Set(["subtotal_po", "nilai_ppn", "nilai_dp", "grand_total_po", "nilai_jual", "dpp", "ppn", "pph", "estimasi", "retensi_5_persen", "harga_satuan", "subtotal", "qty", "total_volume"]);

const TABEL_ITEM = ["dokumenBOQVendor", "dokumenBOQ", "tabelRAB"];

// Penanda item -> isi baris tabel. Kunci kolom mengikuti preset BOQ (d, u, s, permintaan, unit_price, amount) dan RAB.
const ITEM: Record<string, (b: Record<string, any>, i: number) => any> = {
  no: (_, i) => i + 1,
  designator: (b) => b.d ?? b.designator,
  material_code: (b) => b.d ?? b.designator ?? b.kode,
  uraian: (b) => b.u ?? b.uraian ?? b.item,
  satuan: (b) => b.s ?? b.satuan,
  qty: (b) => jumlah(b),
  total_volume: (b) => jumlah(b),
  harga_satuan: (b) => b.unit_price ?? b.harga,
  subtotal: (b) => b.amount ?? b.subtotal,
  // Tabel PR per vendor menyimpan project pemilik baris di kolom prj (T-03V).
  keterangan: (b) => b.ket ?? b.keterangan ?? b.prj,
};

// Jumlah yang diminta Logistik; bila belum diisi, total volume dari BOQ.
const jumlah = (b: Record<string, any>): any => parseNumber(b.permintaan) || parseNumber(b.qty) || totalGrup(b) || undefined;

const aman = (s: any): string =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

const tulis = (nama: string, v: any): string => {
  if (kosong(v)) return "-";
  // Field tanggal di form yang sedang dibuka memberi objek Date; tulis seperti yang disimpan engine (dd-MM-yyyy).
  if (v instanceof Date) return isNaN(v.getTime()) ? "-" : [v.getDate(), v.getMonth() + 1].map((x) => String(x).padStart(2, "0")).join("-") + "-" + v.getFullYear();
  return NOMINAL.has(nama) && /^[-\d.,\s]+$/.test(String(v)) ? parseNumber(v).toLocaleString("id-ID", { maximumFractionDigits: 2 }) : String(v).trim();
};

export function barisItem(vars: Record<string, any>, namaTabel?: string): Record<string, any>[] {
  for (const n of namaTabel ? [namaTabel] : TABEL_ITEM) {
    const t = bacaTabel(gabungPotongan(vars, n));
    const isi = t?.r.filter((b) => [b.d, b.u, b.designator, b.uraian, b.item].some((v) => !kosong(v))) || [];
    if (isi.length) return isi;
  }
  return [];
}

/**
 * PO dicetak saat formnya masih diisi, sedangkan PPN, DP, dan total baru dihitung proses setelah task dikirim.
 * Hitung di sini dengan rumus yang sama (T-03V, Membuat PO) supaya dokumen tidak memuat total tanpa PPN.
 */
export function lengkapiPO(vars: Record<string, any>, items: Record<string, any>[]): Record<string, any> {
  if (kosong(vars.ppnPersen)) return vars;
  const dariTabel = items.reduce((t, b) => t + (parseNumber(b.unit_price) * parseNumber(b.permintaan) || parseNumber(b.amount)), 0);
  const subtotal = dariTabel > 0 ? dariTabel : parseNumber(vars.totalNilaiPO);
  if (!(subtotal > 0)) return vars;
  const bulat = (n: number) => Math.round(n * 100) / 100;
  const ppn = (subtotal * parseNumber(vars.ppnPersen)) / 100;
  const total = subtotal + ppn;
  return { ...vars, subtotal_po: bulat(subtotal), nilai_ppn: bulat(ppn), grand_total_po: bulat(total), nilai_dp: bulat((total * parseNumber(vars.persenDp)) / 100) };
}

/** Telkom meminta halaman Invoice di samping surat permohonan dan kwitansi, jadi memakai template sendiri. */
export const kodeTemplate = (kode: string, vars: Record<string, any>): string =>
  kode === "INVOICE" && /^\s*telkom/i.test(String(vars.provider ?? vars.provider_id ?? "")) ? "INVOICE_TELKOM" : kode;

/** Total halaman Invoice Telkom: nilai BAST + PPN, tanpa potongan PPh (contoh SP 4400032818 dan 4400048715). */
export function lengkapiInvoice(vars: Record<string, any>): Record<string, any> {
  if (kosong(vars.tagihanPokokTeks)) return vars;
  return { ...vars, totalDenganPpnTeks: tulis("subtotal", parseNumber(vars.tagihanPokokTeks) + parseNumber(vars.tagihanPpnTeks)) };
}

export interface HasilIsi {
  xml: string;
  /** Penanda yang tidak punya data; di dokumen ditulis "-". */
  kosong: string[];
  /** Formulir satu halaman yang isinya tetap tidak muat walau huruf tabelnya sudah dikecilkan. */
  meluap: boolean;
}

const PENANDA = /\$\{\s*([\w.-]+)\s*\}|\{\{\s*([\w.-]+)\s*\}\}/g;

export function isiXmlWord(asal: string, vars: Record<string, any>, items: Record<string, any>[]): HasilIsi {
  // Word kadang memecah satu penanda ke beberapa potongan teks; satukan dulu.
  let xml = asal.replace(/(?:\$(?:<[^>]+>)*\{|\{(?:<[^>]+>)*\{)(?:(?!\}).){0,600}?\}(?:(?:<[^>]+>)*\})?/gs, (m) => {
    const polos = m.replace(/<[^>]+>/g, "");
    return new RegExp(`^(?:${PENANDA.source})$`).test(polos) ? polos : m;
  });

  const hilang = new Set<string>();
  const isi = (teks: string, cari: (nama: string) => any) =>
    teks.replace(PENANDA, (_, a, b) => {
      const nama = a || b;
      const v = cari(nama);
      if (kosong(v)) hilang.add(nama);
      return aman(tulis(nama, v));
    });

  const umum = (nama: string) => (SUMBER[nama] || [nama]).map((n) => vars[n]).find((v) => !kosong(v));
  // Penanda di baris item yang bukan kolom tabel (mis. ${mata_uang} di harga PO) diambil dari data proses.
  const dariBaris = (b: Record<string, any>, i: number, n: string) => (ITEM[n] ? ITEM[n](b, i) : !kosong(b[n]) ? b[n] : umum(n));

  // Ulangi baris tabel yang memuat penanda item.
  let barisKosong = "";
  xml = xml.replace(/<w:tr[ >](?:(?!<w:tr[ >]|<\/w:tr>)[\s\S])*<\/w:tr>/g, (tr) => {
    const nama = [...tr.matchAll(PENANDA)].map((m) => m[1] || m[2]);
    // ${tabel.kolom}: baris diulang per baris tabel itu (mis. tabelAmandemenKHS), dan dihapus bila tabelnya kosong.
    const tabel = nama.find((n) => n.includes("."))?.split(".")[0];
    if (tabel) {
      const baris = (bacaTabel(gabungPotongan(vars, tabel))?.r || []).filter((b) => Object.entries(b).some(([k, v]) => !k.startsWith("_") && !kosong(v)));
      return baris.map((b, i) => isi(tr, (n) => (n === `${tabel}.no` ? i + 1 : n.startsWith(`${tabel}.`) ? b[n.slice(tabel.length + 1)] : umum(n)))).join("");
    }
    if (!nama.some((n) => ["uraian", "designator", "material_code"].includes(n))) return tr;
    const daftar = items.length ? items : [{}];
    barisKosong = tr.replace(PENANDA, "");
    return daftar.map((b, i) => isi(tr, (n) => dariBaris(b, i, n))).join("");
  });

  return { ...pasSatuHalaman(isi(xml, umum), barisKosong), kosong: [...hilang] };
}

/** Nomor untuk nama berkas, sesuai jenis dokumen. */
export function nomorDokumen(kode: string, vars: Record<string, any>): string {
  const urut: Record<string, string[]> = { PR: ["pr_id"], PO: ["po_id"], INVOICE: ["no_invoice"], SURAT_JALAN: ["sj_id"] };
  for (const p of [...(urut[kode] || []), "project_id"]) {
    const v = (SUMBER[p] || [p]).map((n) => vars[n]).find((x) => !kosong(x));
    if (v) return String(v).replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 60);
  }
  return "Tanpa-Nomor";
}

const JUDUL: Record<string, string> = {
  pr_id: "Nomor PR", tanggal_pr: "Tanggal PR", po_id: "Nomor PO", no_invoice: "Nomor Invoice", project_id: "Project ID", provider: "Provider", vendor: "Vendor", vendor_id: "Vendor",
  gudang_id: "Gudang tujuan", harga_satuan: "Harga satuan", subtotal: "Subtotal item", qty: "Jumlah item", total_volume: "Jumlah item", uraian: "Uraian item",
  sj_id: "Nomor surat jalan", proyekSJ: "Proyek", pekerjaanSJ: "Nama pekerjaan", lokasiSJ: "Lokasi", catatanCetakSJ: "Catatan", tanggalSJ: "Tanggal", namaPengambil: "Penerima",
  nomorKHS: "Nomor KHS", "tabelAmandemenKHS.tanggal": "Tanggal amandemen KHS", nomorSPK: "Nomor Surat Pesanan", tanggalSP: "Tanggal Surat Pesanan", nomorAmandemenSP: "Nomor amandemen SP",
  tanggalAmandemenSP: "Tanggal amandemen SP", nomorBAST: "Nomor BAST", tanggalBAST: "Tanggal BAST", alamatPenerimaTagihan: "Alamat penerima tagihan",
  designator: "Designator item", material_code: "Kode material", nilai_jual: "Nilai jual", dpp: "DPP", ppn: "PPN", pph: "PPh", grand_total_po: "Grand total",
};
export const judulPenanda = (n: string): string => JUDUL[n] || n.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
