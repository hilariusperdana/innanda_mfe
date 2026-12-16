// Aturan isi tabel MFE: hitungan kolom, potongan variabel, dan pencocokan hasil unggah Excel. Tanpa React, jadi bisa diuji.
import type { DynamicColumnDef, DynamicTableConfig, TableStatePayload } from "./types/tabel.ts";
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
  for (const col of columns) {
    if (col.type === "number" || col.type === "formula") r[col.key] = 0;
    else if (col.type === "select") r[col.key] = col.required || col.optionsMaster ? "" : col.options?.[0] ?? "";
    else r[col.key] = "";
  }
  if (groupLen > 0) r._g = Array.from({ length: groupLen }, () => 0);
  return computeRow(r, columns, groupLen);
}

export const kolomTerkunci = (col: DynamicColumnDef, config: DynamicTableConfig): boolean =>
  Boolean(col.readOnly) || Boolean(config.readOnlyColumns?.includes(col.key));

export const kosong = (v: any): boolean => v === undefined || v === null || String(v).trim() === "";

/** Pesan bila tabel belum boleh dikirim, atau null bila sudah sah. */
export function periksaTabel(rows: Record<string, any>[], columns: DynamicColumnDef[], config: DynamicTableConfig, wajib: boolean): string | null {
  if (!wajib) return null;
  if (rows.length === 0) return "Minimal 1 baris data wajib diisi atau diunggah dari Excel.";
  const kolomWajib = columns.filter((c) => c.required && !kolomTerkunci(c, config) && (c.type === "text" || c.type === "select"));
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
    const kolom = new Set((p.columns || []).map((c) => c.key));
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
