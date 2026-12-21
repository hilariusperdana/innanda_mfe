// Aturan isi tabel MFE: hitungan kolom, potongan variabel, dan pencocokan hasil unggah Excel. Tanpa React, jadi bisa diuji.
import type { DynamicColumnDef, DynamicTableConfig, IsiDataRule, TableStatePayload } from "./types/tabel.ts";
import { parseNumber } from "./angka.ts";

export const CHUNK_SIZE = 3600; // di bawah batas VARCHAR(4000) variabel Camunda
export const MAX_CHUNKS = 10;

/**
 * Safe arithmetic evaluator for simple formulas like "sj - op", "qty * harga", "(a + b) * c".
 * Supports +, -, *, /, parentheses, numbers, and column keys. No eval().
 */
export function evalFormula(expr: string, row: Record<string, any>, groupSum: number): number {
  if (!expr) return 0;
  if (expr.trim() === "SUM_GROUP") return groupSum;

  const tokens = expr.match(/[+\-*/()]|[^\s+\-*/()]+/g) || [];
  let pos = 0;
  function parseExpr(): number {
    let val = parseTerm();
    while (pos < tokens.length && (tokens[pos] === "+" || tokens[pos] === "-")) {
      const op = tokens[pos++];
      const rhs = parseTerm();
      val = op === "+" ? val + rhs : val - rhs;
    }
    return val;
  }
  function parseTerm(): number {
    let val = parseFactor();
    while (pos < tokens.length && (tokens[pos] === "*" || tokens[pos] === "/")) {
      const op = tokens[pos++];
      const rhs = parseFactor();
      val = op === "*" ? val * rhs : rhs !== 0 ? val / rhs : 0;
    }
    return val;
  }
  function parseFactor(): number {
    if (pos >= tokens.length) return 0;
    const t = tokens[pos];
    if (t === "-") {
      pos++;
      return -parseFactor();
    }
    if (t === "(") {
      pos++;
      const v = parseExpr();
      if (tokens[pos] === ")") pos++;
      return v;
    }
    pos++;
    if (t === "SUM_GROUP" || t === "_gt") return groupSum;
    const num = Number(t);
    if (!Number.isNaN(num)) return num;
    return parseNumber(row[t]);
  }

  const res = parseExpr();
  return Number.isFinite(res) ? Math.round(res * 10000) / 10000 : 0;
}

export function computeRow(row: Record<string, any>, columns: DynamicColumnDef[], groupLen: number): Record<string, any> {
  const next: Record<string, any> = { ...row };
  let groupSum = 0;
  if (groupLen > 0) {
    const arr = Array.isArray(next._g) ? next._g.slice(0, groupLen) : [];
    while (arr.length < groupLen) arr.push(0);
    next._g = arr.map(parseNumber);
    groupSum = next._g.reduce((a: number, b: number) => a + b, 0);
  }
  for (const col of columns) {
    if (col.type === "number") next[col.key] = parseNumber(next[col.key]);
    else if (col.type === "formula") next[col.key] = evalFormula(col.formula || "", next, groupSum);
  }
  for (const col of columns) {
    if (col.type === "status") {
      next[col.key] = parseNumber(next[col.statusField || ""]) === 0 ? col.matchText || "Sesuai" : col.mismatchText || "Tidak Sesuai";
    }
  }
  return next;
}

/** Baris baru. Pilihan yang wajib diisi dibiarkan kosong supaya pengguna memilih sendiri. */
export function createEmptyRow(columns: DynamicColumnDef[], groupLen: number): Record<string, any> {
  const r: Record<string, any> = {};
  const otomatis = kunciOtomatis(columns);
  for (const col of columns) {
    if (col.type === "number" || col.type === "formula") r[col.key] = 0;
    else if (col.type === "select" && !otomatis.has(col.key)) r[col.key] = col.required || col.optionsMaster ? "" : col.options?.[0] ?? "";
    else r[col.key] = "";
  }
  if (groupLen > 0) r._g = Array.from({ length: groupLen }, () => 0);
  return computeRow(r, columns, groupLen);
}

export const kolomTerkunci = (col: DynamicColumnDef, config: DynamicTableConfig): boolean =>
  Boolean(col.readOnly) || Boolean(config.readOnlyColumns?.includes(col.key));

export const kosong = (v: any): boolean => v === undefined || v === null || String(v).trim() === "";

// ---------- Kolom otomatis: terisi dari Master Data (`isiMaster`) atau dari question (`isiData`) ----------

/** Kunci baris yang diisi sistem. Tampil terkunci, tetapi bukan "kolom dari tahap sebelumnya". */
export const kunciOtomatis = (columns: DynamicColumnDef[], config: DynamicTableConfig = {}): Set<string> =>
  new Set([...columns.flatMap((c) => (c.type === "select" ? Object.keys(c.isiMaster || {}) : [])), ...Object.keys(config.isiData?.isi || {})]);

/** Kolom yang tampil: `sembunyikanKolom` selalu hilang, `sembunyikanKolomKosong` hilang selama semua barisnya kosong. */
export function kolomTampil(columns: DynamicColumnDef[], config: DynamicTableConfig, rows: Record<string, any>[]): DynamicColumnDef[] {
  const hilang = new Set(config.sembunyikanKolom || []);
  for (const k of config.sembunyikanKolomKosong || []) if (rows.every((r) => kosong(r[k]) || String(r[k]).trim() === "-")) hilang.add(k);
  return hilang.size ? columns.filter((c) => !hilang.has(c.key)) : columns;
}

const samakan = (v: any): string => String(v ?? "").trim().toLowerCase();

export interface PilihanMaster {
  /** Urut menurut kode. `teks` = "kode · label" bila kolom memakai `labelMaster`. */
  opsi: { nilai: string; label: string; teks: string }[];
  /** Rekaman master per kode (tanpa membedakan huruf besar dan spasi tepi). */
  rekaman: Map<string, Record<string, any>>;
}

/** Menyusun pilihan dari rekaman master: baris nonaktif dilewati, kode kembar diambil satu. */
export function susunPilihan(daftar: Record<string, any>[], kolom: string, labelKolom?: string): PilihanMaster {
  const hasil: PilihanMaster = { opsi: [], rekaman: new Map() };
  for (const data of daftar) {
    if (data.active === false || data.status_aktif === false || data.status === "Nonaktif") continue;
    const nilai = String(data[kolom] ?? "").trim();
    if (!nilai || hasil.rekaman.has(samakan(nilai))) continue;
    const label = labelKolom ? String(data[labelKolom] ?? "").trim() : "";
    hasil.rekaman.set(samakan(nilai), data);
    hasil.opsi.push({ nilai, label, teks: label && label !== nilai ? `${nilai} · ${label}` : nilai });
  }
  hasil.opsi.sort((a, b) => a.nilai.localeCompare(b.nilai, "id", { numeric: true }));
  return hasil;
}

/** Wilayah disamakan tanpa awalan "Provinsi", huruf besar, spasi, dan tanda baca ("Prov. Jawa Timur" = "jawa timur"). */
export const samakanWilayah = (v: any): string => String(v ?? "").trim().toLowerCase().replace(/^(provinsi|prov\.?)\s+/, "").replace(/[^a-z0-9]/g, "");

/** Pilihan yang rekamannya punya `kolom` = `nilai`. Nilai kosong, kolom kosong, atau tidak ada yang cocok: pilihan apa adanya. */
export function saringPilihan(pilihan: PilihanMaster | undefined, kolom: string | undefined, nilai: any): PilihanMaster | undefined {
  const cari = samakanWilayah(nilai);
  if (!pilihan || !kolom || !cari) return pilihan;
  const rekaman = new Map([...pilihan.rekaman].filter(([, data]) => samakanWilayah(data?.[kolom]) === cari));
  if (!rekaman.size) return pilihan;
  return { opsi: pilihan.opsi.filter((o) => rekaman.has(samakan(o.nilai))), rekaman };
}

/** Rekaman master kedua disusun ulang memakai nama kolom master utama. */
export const samakanKolom = (daftar: Record<string, any>[], dari: string, ke: string, labelDari?: string, labelKe?: string): Record<string, any>[] =>
  daftar.map((d) => ({ active: d.active, status: d.status, status_aktif: d.status_aktif, [ke]: d[dari], ...(labelDari && labelKe ? { [labelKe]: d[labelDari] } : {}) }));

/** Kode persis seperti di master untuk teks yang diketik atau dibaca dari Excel ("mat-0187" atau "MAT-0187 · ONT"), atau null. */
export function cariKode(teks: any, pilihan: PilihanMaster | undefined, kolom: string): string | null {
  const t = samakan(teks);
  if (!t || !pilihan) return null;
  const ada = pilihan.rekaman.get(t);
  if (ada) return String(ada[kolom]).trim();
  return pilihan.opsi.find((o) => samakan(o.teks) === t)?.nilai ?? null;
}

export const kolomMaster = (col: DynamicColumnDef): string => String(col.optionsMaster || "").split(":")[1]?.trim() || "";

/**
 * Mengisi kunci otomatis dari master. `hanyaKosong` dipakai saat data termuat: yang sudah tersimpan tidak ditimpa.
 * Tanpa `hanyaKosong`, pilihan yang kosong atau tidak dikenal mengosongkan kunci tujuannya.
 */
export function isiDariMaster(
  baris: Record<string, any>,
  columns: DynamicColumnDef[],
  master: Record<string, PilihanMaster>,
  opsi: { hanyaKosong?: boolean; kolom?: string } = {}
): Record<string, any> {
  let hasil = baris;
  for (const c of columns) {
    if (c.type !== "select" || !c.isiMaster || !master[c.key] || (opsi.kolom && opsi.kolom !== c.key)) continue;
    const rekaman = master[c.key].rekaman.get(samakan(baris[c.key]));
    if (opsi.hanyaKosong && !rekaman) continue;
    for (const [tujuan, asal] of Object.entries(c.isiMaster)) {
      if (opsi.hanyaKosong && !kosong(baris[tujuan])) continue;
      const nilai = rekaman?.[asal] ?? "";
      if (hasil[tujuan] !== nilai) hasil = { ...hasil, [tujuan]: nilai };
    }
  }
  return hasil;
}

const kunciData = (baris: Record<string, any>, kolom: string[]): string | null => {
  const bagian = kolom.map((k) => samakan(baris[k]));
  return bagian.every(Boolean) ? bagian.join("|") : null;
};

/** Hasil question -> peta kunci gabungan. Baris kembar dijumlahkan supaya stok yang tercatat di dua baris tidak hilang. */
export function petaIsiData(hasil: Record<string, any>[], aturan: IsiDataRule): Map<string, Record<string, number>> {
  const peta = new Map<string, Record<string, number>>();
  for (const b of hasil) {
    const k = kunciData(b, Object.values(aturan.kunci));
    if (!k) continue;
    const lama = peta.get(k) || {};
    peta.set(k, Object.fromEntries(Object.entries(aturan.isi).map(([tujuan, asal]) => [tujuan, (lama[tujuan] || 0) + parseNumber(b[asal])])));
  }
  return peta;
}

/** Mengisi kolom angka dari peta question; kunci yang tidak ditemukan menjadi 0. Kolom di `readOnlyColumns` tidak disentuh. */
export function isiDariData(baris: Record<string, any>, aturan: IsiDataRule, peta: Map<string, Record<string, number>>, terkunci: string[] = []): Record<string, any> {
  const k = kunciData(baris, Object.keys(aturan.kunci));
  const isi = (k && peta.get(k)) || {};
  let hasil = baris;
  for (const tujuan of Object.keys(aturan.isi)) {
    if (terkunci.includes(tujuan)) continue;
    const nilai = isi[tujuan] || 0;
    if (hasil[tujuan] !== nilai) hasil = { ...hasil, [tujuan]: nilai };
  }
  return hasil;
}

/**
 * Baris (mulai dari 1) yang isinya tidak ada di daftar master. Nilai lama dari server boleh tetap dipakai, kecuali kolom otomatisnya
 * ikut kosong: itu tanda isinya pernah diketik asal lalu tersimpan sebagai draf.
 */
export function barisDiLuarDaftar(rows: Record<string, any>[], col: DynamicColumnDef, pilihan: PilihanMaster | undefined, nilaiLama?: Set<string>): number[] {
  if (!pilihan || !pilihan.opsi.length) return [];
  const tujuan = Object.keys(col.isiMaster || {});
  return rows.flatMap((r, i) => {
    const v = r[col.key];
    if (kosong(v) || pilihan.rekaman.has(samakan(v))) return [];
    const sah = nilaiLama?.has(samakan(v)) && (!tujuan.length || tujuan.some((t) => !kosong(r[t])));
    return sah ? [] : [i + 1];
  });
}

export const samakanTeks = samakan;

/** Pesan bila tabel belum boleh dikirim, atau null bila sudah sah. `columns` = kolom yang tampil. */
export function periksaTabel(rows: Record<string, any>[], columns: DynamicColumnDef[], config: DynamicTableConfig, wajib: boolean): string | null {
  if (!wajib) return null;
  if (rows.length === 0) return "Minimal 1 baris data wajib diisi atau diunggah dari Excel.";
  const otomatis = kunciOtomatis(columns, config);
  const kolomWajib = columns.filter((c) => c.required && !kolomTerkunci(c, config) && !otomatis.has(c.key) && (c.type === "text" || c.type === "select"));
  const kurang = kolomWajib.filter((c) => rows.some((r) => kosong(r[c.key])));
  return kurang.length ? `Kolom wajib (${kurang.map((c) => c.label).join(", ")}) harus diisi pada setiap baris.` : null;
}

export function potongIsi(payload: TableStatePayload): { serialized: string; chunks: string[] } {
  const serialized = JSON.stringify(payload);
  const chunks: string[] = [];
  for (let i = 0; i < serialized.length; i += CHUNK_SIZE) chunks.push(serialized.slice(i, i + CHUNK_SIZE));
  return { serialized, chunks };
}

/** Menyatukan `nama`, `nama_2` … `nama_10` dari kumpulan variabel proses. */
export function gabungPotongan(vars: Record<string, any>, nama: string): any {
  const pertama = vars?.[nama];
  if (typeof pertama !== "string") return pertama;
  const jumlah = Math.min(Number(vars[`${nama}_chunks`]) || 1, MAX_CHUNKS);
  let isi = pertama;
  for (let i = 2; i <= jumlah; i++) if (typeof vars[`${nama}_${i}`] === "string") isi += vars[`${nama}_${i}`];
  return isi;
}

/** Variabel teknis pendamping tabel (`nama_chunks`, `nama_2` …) yang tidak perlu dilihat pengguna. */
export function variabelPotongan(nama: string, vars: Record<string, any>): boolean {
  if (nama.endsWith("_chunks")) return true;
  const m = nama.match(/^(.+)_(\d{1,2})$/);
  return Boolean(m && `${m[1]}_chunks` in vars);
}

export interface TabelTersimpan {
  g: string[];
  r: Record<string, any>[];
}

/** Membaca isi tabel tersimpan: `dynamic_table` ({g, r}), `dokumen_boq` ({l, r: [{v}]}), atau daftar baris biasa. */
export function bacaTabel(nilai: any): TabelTersimpan | null {
  let obj = nilai;
  if (typeof obj === "string") {
    if (!/^\s*[[{]/.test(obj)) return null;
    try {
      obj = JSON.parse(obj);
    } catch {
      return null;
    }
  }
  const daftar = Array.isArray(obj) ? obj : obj && typeof obj === "object" && Array.isArray(obj.r) ? obj.r : null;
  if (!daftar || daftar.length === 0 || !daftar.every((b: any) => b && typeof b === "object" && !Array.isArray(b))) return null;
  const g = Array.isArray(obj.g) ? obj.g : Array.isArray(obj.l) ? obj.l : [];
  return {
    g: g.map(String),
    r: daftar.map((b: any) => {
      const { v, ...lain } = b;
      return Array.isArray(v) && !Array.isArray(b._g) ? { ...lain, _g: v } : b;
    }),
  };
}

export const totalGrup = (baris: Record<string, any>): number =>
  Array.isArray(baris._g) ? baris._g.reduce((a: number, b: any) => a + parseNumber(b), 0) : 0;

/** Preset yang kolomnya paling pas dengan isi tabel, dipakai untuk judul kolom di halaman riwayat. */
export function cocokkanPreset(tabel: TabelTersimpan, presets: Record<string, DynamicTableConfig>): DynamicTableConfig | null {
  const kunci = new Set(tabel.r.flatMap((b) => Object.keys(b)).filter((k) => !k.startsWith("_")));
  let terbaik: DynamicTableConfig | null = null;
  let sisa = Infinity;
  for (const p of Object.values(presets)) {
    const kolom = new Set([...(p.columns || []).map((c) => c.key), ...kunciOtomatis(p.columns || [], p)]);
    if (![...kunci].every((k) => kolom.has(k))) continue;
    const lebih = kolom.size - kunci.size + (Boolean(p.dynamicGroup) === tabel.g.length > 0 ? 0 : 100);
    if (lebih < sisa) {
      sisa = lebih;
      terbaik = p;
    }
  }
  return terbaik;
}

const seragam = (v: any): string => String(v ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Mengisi kolom yang boleh diubah dari Excel tanpa menyentuh kolom terkunci. Baris dicocokkan lewat isi kolom kunci;
 * baris kembar dipasangkan menurut urutan.
 */
export function isiDariExcel(
  rows: Record<string, any>[],
  dariExcel: Record<string, any>[],
  kolomKunci: string[],
  kolomIsi: string[]
): { rows: Record<string, any>[]; diperbarui: number; tidakCocok: string[] } {
  const kunci = (b: Record<string, any>) => kolomKunci.map((k) => seragam(b[k])).join("|");
  const antrean = new Map<string, number[]>();
  rows.forEach((b, i) => antrean.set(kunci(b), [...(antrean.get(kunci(b)) || []), i]));
  const hasil = [...rows];
  const tidakCocok: string[] = [];
  let diperbarui = 0;
  for (const x of dariExcel) {
    const i = antrean.get(kunci(x))?.shift();
    if (i === undefined) {
      tidakCocok.push(kolomKunci.map((k) => x[k]).filter((v) => !kosong(v)).join(" / ") || "(tanpa nama)");
      continue;
    }
    const isi: Record<string, any> = {};
    for (const k of kolomIsi) if (k in x) isi[k] = x[k];
    hasil[i] = { ...hasil[i], ...isi };
    diperbarui++;
  }
  return { rows: hasil, diperbarui, tidakCocok };
}
