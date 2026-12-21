import React, { useEffect, useMemo, useRef, useState } from "react";
import type { Range } from "xlsx";
import type { AlurkerjaMfeInputProps } from "../shared/types/alurkerja";
import type { DynamicColumnDef, DynamicTableConfig, IsiDataRule, SyncTotalRule, TableStatePayload } from "../shared/types/tabel";
import { parseNumber } from "../shared/angka";
import { buatKlienLaporan } from "../shared/laporan";
import { bacaPilihan, bacaPreset } from "../shared/masterdata";
import {
  bacaTabel, barisDiLuarDaftar, cariKode, computeRow, createEmptyRow, isiDariData, isiDariExcel, isiDariMaster, kolomMaster, kolomTampil, kolomTerkunci, kosong,
  kunciOtomatis, MAX_CHUNKS, CHUNK_SIZE, periksaTabel, petaIsiData, potongIsi, samakanTeks, saringPilihan, type PilihanMaster,
} from "../shared/tabel";
import { HURUF, kotakPesan, lencana, tombol, WARNA } from "../shared/tema";
import { useSesi } from "../shared/useSesi";
import { useTinggi } from "../shared/useTinggi";
import CariPilihan from "./CariPilihan";

const PRESET_BAWAAN = "opname_bali"; // dipakai hanya bila field tidak punya konfigurasi sama sekali
const BATAS_DAFTAR = 25; // lebih dari ini pilihan tampil sebagai isian yang bisa dicari

function parseBool(val: any, fallback?: boolean): boolean | undefined {
  if (typeof val === "boolean") return val;
  if (typeof val === "string") {
    const s = val.trim().toLowerCase();
    if (s === "true" || s === "1") return true;
    if (s === "false" || s === "0") return false;
  }
  return fallback;
}

function parseMaybeJson(val: any): any {
  if (typeof val !== "string") return val;
  const t = val.trim();
  if (!t) return undefined;
  if ((t.startsWith("[") && t.endsWith("]")) || (t.startsWith("{") && t.endsWith("}"))) {
    try {
      return JSON.parse(t);
    } catch {
      return val;
    }
  }
  return val;
}

function parseColumnList(val: any): DynamicColumnDef[] | undefined {
  const parsed = parseMaybeJson(val);
  if (Array.isArray(parsed)) return parsed;
  if (typeof parsed === "string" && parsed.trim()) {
    // Shorthand: "key:Label:type:formula, key2:Label2" or "Vendor, Keterangan"
    return parsed
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const segs = part.split(":").map((x) => x.trim());
        if (segs.length === 1) {
          const k = segs[0].toLowerCase().replace(/[^a-z0-9]+/g, "_");
          return { key: k, label: segs[0], type: "text" as const, width: 140 };
        }
        const key = segs[0];
        const label = segs[1] || key;
        const type = (["text", "number", "select", "formula", "status"].includes(segs[2]) ? segs[2] : "text") as DynamicColumnDef["type"];
        const col: DynamicColumnDef = { key, label, type, width: type === "number" || type === "formula" ? 135 : 150 };
        if (type === "formula" && segs[3]) {
          col.formula = segs.slice(3).join(":");
          col.total = true;
        }
        return col;
      });
  }
  return undefined;
}

function parseStringList(val: any): string[] | undefined {
  const parsed = parseMaybeJson(val);
  if (Array.isArray(parsed)) return parsed.map(String);
  if (typeof parsed === "string" && parsed.trim()) {
    return parsed.split(",").map((x) => x.trim()).filter(Boolean);
  }
  return undefined;
}

function parseSyncRules(val: any): SyncTotalRule | SyncTotalRule[] | undefined {
  const parsed = parseMaybeJson(val);
  if (parsed && typeof parsed === "object") return parsed;
  if (typeof parsed === "string" && parsed.includes("->")) {
    const [columnKey, targetField] = parsed.split("->").map((x) => x.trim());
    if (columnKey && targetField) return { columnKey, targetField };
  }
  return undefined;
}

function parseIsiData(val: any): IsiDataRule | undefined {
  const r = parseMaybeJson(val);
  return r && typeof r === "object" && r.question_id && r.kunci && r.isi ? r : undefined;
}

function parseSingleColSpec(rawKey: string, rawVal: string): DynamicColumnDef {
  // Supports optional ":disabled" / ":readonly" / ":ro" flag at the end of any spec:
  //   "Designator:disabled" -> { key: rawKey, label: "Designator", type: "text", readOnly: true }
  //   "Qty:number:disabled" -> { key: rawKey, label: "Qty", type: "number", total: true, readOnly: true }
  //   "Satuan:select:Pcs|Meter|Unit:disabled" -> readOnly select
  //   "Amount:formula:col_4*col_5" -> formula column
  const rawSegs = rawVal.split(":").map((x) => x.trim());
  let colReadOnly = false;
  while (rawSegs.length > 1 && ["disabled", "readonly", "ro"].includes(rawSegs[rawSegs.length - 1].toLowerCase())) {
    colReadOnly = true;
    rawSegs.pop();
  }
  const segs = rawSegs;
  const VALID_TYPES = ["text", "number", "select", "formula", "status"];
  let key = rawKey;
  let label = segs[0] || rawKey;
  let type: DynamicColumnDef["type"] = "text";
  let extra = "";

  if (segs.length >= 2 && VALID_TYPES.includes(segs[1].toLowerCase())) {
    // Format: Label:type[:extra]
    label = segs[0] || rawKey;
    type = segs[1].toLowerCase() as DynamicColumnDef["type"];
    extra = segs.slice(2).join(":");
  } else if (segs.length >= 3 && VALID_TYPES.includes(segs[2].toLowerCase())) {
    // Format: customKey:Label:type[:extra]
    key = segs[0] || rawKey;
    label = segs[1] || key;
    type = segs[2].toLowerCase() as DynamicColumnDef["type"];
    extra = segs.slice(3).join(":");
  }

  const col: DynamicColumnDef = {
    key,
    label,
    type,
    readOnly: colReadOnly,
    width: type === "number" || type === "formula" ? 135 : type === "select" ? 115 : 160,
  };
  if (type === "number") {
    col.total = true;
  } else if (type === "select" && extra) {
    col.options = extra.split("|").map((o) => o.trim()).filter(Boolean);
  } else if (type === "formula" && extra) {
    col.formula = extra;
    col.total = true;
  }
  return col;
}

function parseEntryColumns(cfg: Record<string, any>, prefixRegex: RegExp): DynamicColumnDef[] {
  const entries = Object.entries(cfg).filter(([k, v]) => prefixRegex.test(k) && typeof v === "string" && v.trim() !== "");
  if (entries.length === 0) return [];
  // Preserve exact top-to-bottom insertion order from the Configuration UI
  return entries.map(([k, v]) => parseSingleColSpec(k, String(v).trim()));
}

interface HasilConfig extends DynamicTableConfig {
  /** Kode preset yang dirujuk field, bila kolomnya tidak ditulis langsung. */
  kodePreset?: string;
}

function parseConfig(raw: any, remotePresets?: Record<string, DynamicTableConfig>): HasilConfig {
  let cfg: any = raw;
  if (typeof raw === "string") {
    try {
      cfg = JSON.parse(raw);
    } catch {
      cfg = {};
    }
  }
  cfg = cfg && typeof cfg === "object" ? cfg : {};

  // Check 1-by-1 "+ Add Entry" columns: col_1, col 1, col1, kolom_1, Kolom 1, column 1, etc.
  const entryCols = parseEntryColumns(cfg, /^(col|kolom|column)[\s_-]*\S/i);
  const extraEntryCols = parseEntryColumns(cfg, /^(extra[\s_-]*col|tambah[\s_-]*kolom)[\s_-]*\S/i);

  const hasExplicitCustom =
    entryCols.length > 0 ||
    Array.isArray(cfg.columns) ||
    (typeof cfg.columns === "string" && cfg.columns.trim() !== "");
  const kodePreset = hasExplicitCustom ? undefined : String(cfg.preset || "").trim() || PRESET_BAWAAN;
  const base: DynamicTableConfig = (kodePreset && remotePresets?.[kodePreset]) || {};

  const customCols = entryCols.length > 0 ? entryCols : parseColumnList(cfg.columns);
  const extraCols = [...(parseColumnList(cfg.extraColumns) || []), ...extraEntryCols].map((ec) => ({
    ...ec,
    position: ec.position || "afterGroup",
  }));
  const baseCols = customCols && customCols.length > 0 ? customCols : base.columns || [];
  const mergedCols =
    extraCols.length > 0 && baseCols.length > 0
      ? [...baseCols, ...extraCols.filter((ec: any) => ec && !baseCols.some((bc: any) => bc.key === ec.key))]
      : baseCols;
  const parsedDynGroup = parseMaybeJson(cfg.dynamicGroup);
  return {
    ...base,
    ...cfg,
    kodePreset,
    readOnly: parseBool(cfg.readOnly, base.readOnly),
    columns: mergedCols,
    readOnlyColumns: parseStringList(cfg.readOnlyColumns) ?? base.readOnlyColumns,
    readOnlyGroup: parseBool(cfg.readOnlyGroup, base.readOnlyGroup),
    sembunyikanKolom: parseStringList(cfg.sembunyikanKolom) ?? base.sembunyikanKolom,
    sembunyikanKolomKosong: parseStringList(cfg.sembunyikanKolomKosong) ?? base.sembunyikanKolomKosong,
    isiData: cfg.isiData === undefined ? base.isiData : parseIsiData(cfg.isiData),
    syncTotalToField: parseSyncRules(cfg.syncTotalToField) ?? base.syncTotalToField,
    dynamicGroup: parsedDynGroup !== undefined ? parsedDynGroup : hasExplicitCustom ? undefined : base.dynamicGroup,
    enableExcel: parseBool(cfg.enableExcel, base.enableExcel ?? true),
    enableTemplate: parseBool(cfg.enableTemplate, base.enableTemplate ?? true),
  };
}

const normalizeHeader = (h: any): string => String(h ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

function readChunkedValue(
  fieldName: string,
  form?: AlurkerjaMfeInputProps["form"],
  alurkerjaParams?: Record<string, any>,
  rawInput?: any,
  item?: any
): string | null {
  const getVal = (key: string) => {
    const candidates = [
      form?.getValues?.(key),
      key === fieldName ? rawInput?.value : undefined,
      key === fieldName ? rawInput?.props?.value : undefined,
      key === fieldName ? item?.value : undefined,
      key === fieldName ? item?.defaultValue : undefined,
      alurkerjaParams?.[key],
      alurkerjaParams?.processVariables?.[key],
      alurkerjaParams?.variables?.[key],
      alurkerjaParams?.task?.variables?.[key],
      alurkerjaParams?.data?.[key],
    ];
    for (const c of candidates) {
      if (c !== undefined && c !== null && c !== "") {
        // Unwrap Camunda variable object { value: ..., type: ... } if present
        if (typeof c === "object" && "value" in c && c.value !== undefined && c.value !== null && c.value !== "") {
          return c.value;
        }
        return c;
      }
    }
    return undefined;
  };

  const chunkCount = Number(getVal(`${fieldName}_chunks`) ?? 0);
  const first = getVal(fieldName);
  if (!first) return null;
  if (typeof first !== "string") return JSON.stringify(first);

  if (chunkCount > 1) {
    let combined = first;
    for (let i = 2; i <= Math.min(chunkCount, MAX_CHUNKS); i++) {
      const part = getVal(`${fieldName}_${i}`);
      if (typeof part === "string") combined += part;
    }
    return combined;
  }
  return first;
}

export default function DynamicTableField(input: AlurkerjaMfeInputProps) {
  const form = input.props?.form ?? input.form;
  const item = input.props?.item ?? input.item;
  const alurkerjaParams = input.alurkerjaParams ?? {};

  const { token, siap } = useSesi(input);
  const akarRef = useTinggi();

  // Preset dari Master Data: undefined = masih dimuat.
  const [presets, setPresets] = useState<Record<string, DynamicTableConfig> | undefined>(undefined);
  const [galatPreset, setGalatPreset] = useState("");
  const [ulang, setUlang] = useState(0);
  // App bisa mengirim objek konfigurasi baru dengan isi yang sama di setiap render; bandingkan isinya.
  const kunciConfig = JSON.stringify(item?.additional_mfe_config ?? null);
  const config = useMemo(() => parseConfig(JSON.parse(kunciConfig), presets), [kunciConfig, presets]);
  const butuhPreset = Boolean(config.kodePreset);

  useEffect(() => {
    if (!butuhPreset || !siap) return undefined;
    let aktif = true;
    setGalatPreset("");
    bacaPreset(input, ulang > 0).then(
      (p) => { if (aktif) setPresets(p); },
      (e) => { if (aktif) setGalatPreset(e?.message || "Master Data tidak dapat dibaca."); }
    );
    return () => { aktif = false; };
  }, [butuhPreset, ulang, siap, token]);

  const pesanPreset = !butuhPreset || (presets && presets[config.kodePreset!])
    ? ""
    : galatPreset
      ? `Susunan kolom belum bisa dimuat. ${galatPreset}`
      : presets
        ? `Preset tabel "${config.kodePreset}" tidak ditemukan atau nonaktif. Periksa kode preset di konfigurasi field ini.`
        : "memuat";

  const columns = config.columns || [];
  const dynGroup = config.dynamicGroup;

  const [master, setMaster] = useState<Record<string, PilihanMaster>>({});
  const [masterGagal, setMasterGagal] = useState<string[]>([]);
  const kunciMaster = columns.map((c) => `${c.optionsMaster || ""}/${c.labelMaster || ""}`).join("|");
  useEffect(() => {
    if (!siap || !columns.some((c) => c.optionsMaster)) return undefined;
    let aktif = true;
    bacaPilihan(columns, input).then((p) => { if (aktif) { setMaster(p.pilihan); setMasterGagal(p.gagal); } });
    return () => { aktif = false; };
  }, [kunciMaster, siap, token]);
  // Nilai field lain atau variabel proses (tanpa membaca nilai tabel ini sendiri), untuk `saringMaster`
  const nilaiLain = (key: string): any => {
    for (const c of [form?.getValues?.(key), alurkerjaParams?.[key], alurkerjaParams?.processVariables?.[key], alurkerjaParams?.variables?.[key], alurkerjaParams?.task?.variables?.[key], alurkerjaParams?.data?.[key]]) {
      const v = c && typeof c === "object" && "value" in c ? c.value : c;
      if (v !== undefined && v !== null && v !== "") return v;
    }
    return undefined;
  };
  const pilihanKolom = (col: DynamicColumnDef) => (col.saringMaster ? saringPilihan(master[col.key], col.saringMaster.kolom, nilaiLain(col.saringMaster.dariField)) : master[col.key]);
  const opsi = (col: DynamicColumnDef) => pilihanKolom(col)?.opsi || (col.options || []).map((o) => ({ nilai: o, label: "", teks: o }));

  const fieldName = item?.name || "dynamicTableData";
  const isReadOnly = Boolean(item?.disabled || config.readOnly);
  const isRequired = Boolean(item?.constraints?.required);
  const otomatis = useMemo(() => kunciOtomatis(columns, config), [columns, config]);
  const terkunci = (col: DynamicColumnDef) => kolomTerkunci(col, config);
  // Kolom otomatis diisi sistem, jadi tampil terkunci di semua tahap.
  const tertutup = (col: DynamicColumnDef) => terkunci(col) || otomatis.has(col.key);
  // Isi tabel yang hanya dibaca bisa datang belakangan, per potongan, dari field lain (mis. pemilih_data.isi_field).
  const watchedFieldVal = !form?.watch
    ? undefined
    : isReadOnly
      ? [fieldName, `${fieldName}_chunks`, ...Array.from({ length: MAX_CHUNKS - 1 }, (_, i) => `${fieldName}_${i + 2}`)].map((n) => form.watch!(n) ?? "").join("\u0001")
      : form.watch(fieldName);

  // Saldo atau angka lain dari question, untuk kolom di `isiData`.
  const kunciIsiData = JSON.stringify((!isReadOnly && config.isiData) || null);
  const [petaData, setPetaData] = useState<Map<string, Record<string, number>> | null>(null);
  const [galatData, setGalatData] = useState("");
  useEffect(() => {
    const aturan: IsiDataRule | null = JSON.parse(kunciIsiData);
    if (!aturan || !siap) return undefined;
    let aktif = true;
    setGalatData("");
    buatKlienLaporan(input, { mode: aturan.mode })
      .jalankan(aturan.question_id, aturan.parameter || {}, aturan.dashboard_id)
      .then((r) => { if (aktif) setPetaData(petaIsiData(r, aturan)); })
      .catch((e) => { if (aktif) setGalatData(e?.message || "Sumber data tidak dapat dibaca."); });
    return () => { aktif = false; };
  }, [kunciIsiData, siap, token]);

  /** Mengisi kolom otomatis satu baris. Objek yang sama dikembalikan bila tidak ada yang berubah. */
  const lengkapi = (baris: Record<string, any>, cara: { hanyaKosong?: boolean; kolom?: string } = {}) => {
    const b = isiDariMaster(baris, columns, master, cara);
    return config.isiData && petaData ? isiDariData(b, config.isiData, petaData, config.readOnlyColumns) : b;
  };

  const labelText = useMemo(() => {
    if (config.title) return config.title;
    if (!item?.label) return "Tabel Data";
    if (typeof item.label === "string") return item.label;
    return item.label.id || item.label.en || "Tabel Data";
  }, [config.title, item?.label]);

  const grupBawaan = () => (dynGroup && Array.isArray(dynGroup.defaultColumns) ? [...dynGroup.defaultColumns] : []);
  const [groupCols, setGroupCols] = useState<string[]>(grupBawaan);
  const [rows, setRows] = useState<Record<string, any>[]>([]);
  const [uploadInfo, setUploadInfo] = useState<{ type: "ok" | "peringatan" | "galat"; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const hydratedRef = useRef(false);
  const lastWrittenRef = useRef("");
  const lastExternalRawRef = useRef("");
  const prevSigRef = useRef("");
  const nilaiLamaRef = useRef<Record<string, Set<string>>>({});
  // Tabel kosong hanya ditulis ke form bila pengguna sendiri yang menghapus semua baris, bukan saat data belum termuat.
  const dikosongkanRef = useRef(false);

  // Isi ulang saat susunan kolom termuat, atau saat nilai form datang belakangan dari App.
  const configSig = useMemo(
    () =>
      JSON.stringify({
        c: columns.map((x) => [x.key, x.label, x.type, Boolean(x.readOnly), x.position || "", x.headerBg || "", x.formula || "", x.options || []]),
        g: dynGroup ? [dynGroup.groupLabel, dynGroup.defaultColumns, dynGroup.totalLabel, Boolean(config.readOnlyGroup)] : null,
      }),
    [columns, dynGroup, config.readOnlyGroup]
  );
  useEffect(() => {
    if (columns.length === 0) return;
    const raw = readChunkedValue(fieldName, form, alurkerjaParams, input, item);
    // Nilai yang sengaja dikosongkan field lain mengosongkan tabel yang hanya dibaca.
    const dihapus = isReadOnly && hydratedRef.current && form?.getValues?.(fieldName) === "";
    const rawStr = dihapus ? "" : typeof raw === "string" ? raw : raw ? JSON.stringify(raw) : "";
    const sigChanged = prevSigRef.current !== configSig;
    const externalArrived = isReadOnly
      ? rawStr !== lastExternalRawRef.current
      : Boolean(rawStr && rawStr !== lastWrittenRef.current && rawStr !== lastExternalRawRef.current);
    if (!sigChanged && !externalArrived && hydratedRef.current) return;

    prevSigRef.current = configSig;
    hydratedRef.current = true;
    dikosongkanRef.current = false;
    setUploadInfo(null);
    const bawaan = grupBawaan();
    lastExternalRawRef.current = rawStr;
    const tersimpan = bacaTabel(rawStr);
    if (tersimpan) {
      const g = dynGroup && tersimpan.g.length > 0 ? tersimpan.g : bawaan;
      for (const c of columns) if (c.optionsMaster) nilaiLamaRef.current[c.key] = new Set(tersimpan.r.map((r) => samakanTeks(r[c.key])));
      setGroupCols(g);
      setRows(tersimpan.r.map((r) => computeRow(isReadOnly ? r : lengkapi(r, { hanyaKosong: true }), columns, g.length)));
      return;
    }
    setGroupCols(bawaan);
    setRows((prev) => (isReadOnly ? [] : prev.length > 0 ? prev.map((r) => computeRow(r, columns, bawaan.length)) : [createEmptyRow(columns, bawaan.length)]));
  }, [configSig, columns, dynGroup, isReadOnly, watchedFieldVal, fieldName]);

  // Master atau saldo selesai dimuat setelah tabel tampil.
  useEffect(() => {
    if (isReadOnly || !hydratedRef.current) return;
    setRows((prev) => {
      const baru = prev.map((r) => {
        const b = lengkapi(r, { hanyaKosong: true });
        return b === r ? r : computeRow(b, columns, groupCols.length);
      });
      return baru.some((b, i) => b !== prev[i]) ? baru : prev;
    });
  }, [master, petaData]);

  const tampil = useMemo(() => kolomTampil(columns, config, rows), [columns, config, rows]);
  const beforeGroupCols = dynGroup ? tampil.filter((c) => c.position !== "afterGroup") : tampil;
  const afterGroupCols = dynGroup ? tampil.filter((c) => c.position === "afterGroup") : [];
  // Tahap lanjutan: sebagian kolom berasal dari tahap sebelumnya dan terkunci. Excel hanya boleh mengisi kolom yang terbuka.
  const dariTahapLain = (c: DynamicColumnDef) => terkunci(c) && !otomatis.has(c.key);
  const adaTerkunci = tampil.some((c) => dariTahapLain(c) && c.type !== "formula" && c.type !== "status") || Boolean(dynGroup && config.readOnlyGroup);
  const canAddRemoveRows = !isReadOnly && !tampil.some((c) => c.required && dariTahapLain(c));

  const summary = useMemo(() => {
    const colTotals: Record<string, number> = {};
    for (const col of columns) if (col.total) colTotals[col.key] = rows.reduce((acc, r) => acc + parseNumber(r[col.key]), 0);
    const groupTotals = groupCols.map((_, gi) => rows.reduce((acc, r) => acc + parseNumber(r._g?.[gi]), 0));
    const payload: TableStatePayload = dynGroup ? { g: groupCols, r: rows } : { r: rows };
    return { colTotals, groupTotals, grandGroupTotal: groupTotals.reduce((a, b) => a + b, 0), ...potongIsi(payload) };
  }, [columns, dynGroup, groupCols, rows]);

  const validationError = useMemo(() => {
    if (isReadOnly) return null;
    if (pesanPreset) return isRequired ? "Tabel belum termuat." : null;
    if (summary.chunks.length > MAX_CHUNKS) {
      return `Isi tabel melebihi kapasitas (${summary.serialized.length.toLocaleString("id-ID")} dari ${(MAX_CHUNKS * CHUNK_SIZE).toLocaleString("id-ID")} karakter). Kurangi baris atau persingkat keterangan.`;
    }
    for (const c of tampil) {
      const baris = c.type === "select" && !tertutup(c) ? barisDiLuarDaftar(rows, c, pilihanKolom(c), nilaiLamaRef.current[c.key]) : [];
      if (baris.length) return `Pilih ${c.label} dari daftar di baris ${baris.slice(0, 10).join(", ")}${baris.length > 10 ? ", …" : ""}.`;
    }
    return periksaTabel(rows, tampil, config, isRequired);
  }, [isReadOnly, isRequired, pesanPreset, rows, tampil, config, summary, master]);

  // Daftarkan aturan ke form supaya tombol kirim benar-benar tertahan selama tabel belum sah.
  const formRef = useRef(form);
  formRef.current = form;
  const galatRef = useRef<string | null>(null);
  galatRef.current = validationError;
  const terpasangRef = useRef(false);
  useEffect(() => {
    terpasangRef.current = true;
    try {
      formRef.current?.register?.(fieldName, { validate: () => !terpasangRef.current || !galatRef.current || galatRef.current });
    } catch {
      /* form host tidak mendukung register */
    }
    return () => {
      // Field yang disembunyikan logika form tidak boleh menahan pengiriman.
      terpasangRef.current = false;
      formRef.current?.clearErrors?.(fieldName);
    };
  }, [fieldName]);

  useEffect(() => {
    if (!form?.setValue || isReadOnly || columns.length === 0 || !hydratedRef.current) return;
    if (rows.length === 0 && !dikosongkanRef.current) return;
    lastWrittenRef.current = summary.serialized;
    form.setValue(fieldName, summary.chunks[0], { shouldDirty: true, shouldValidate: true });
    form.setValue(`${fieldName}_chunks`, summary.chunks.length, { shouldDirty: true });
    for (let i = 2; i <= MAX_CHUNKS; i++) {
      const val = summary.chunks[i - 1] ?? "";
      if (val || form.getValues?.(`${fieldName}_${i}`)) form.setValue(`${fieldName}_${i}`, val, { shouldDirty: true });
    }
    const rules: SyncTotalRule[] = config.syncTotalToField ? (Array.isArray(config.syncTotalToField) ? config.syncTotalToField : [config.syncTotalToField]) : [];
    for (const rule of rules) {
      if (!rule?.columnKey || !rule?.targetField) continue;
      const totalVal =
        rule.columnKey === "SUM_GROUP" || rule.columnKey === "_gt"
          ? summary.grandGroupTotal
          : summary.colTotals[rule.columnKey] ?? rows.reduce((acc, r) => acc + parseNumber(r[rule.columnKey]), 0);
      form.setValue(rule.targetField, totalVal, { shouldDirty: true, shouldValidate: true });
    }
    if (validationError) form.setError?.(fieldName, { type: "manual", message: validationError });
    else form.clearErrors?.(fieldName);
  }, [summary, validationError, fieldName, isReadOnly, config.syncTotalToField]);

  const updateCell = (rowIdx: number, key: string, val: any) =>
    setRows((prev) => prev.map((r, i) => (i === rowIdx ? computeRow(lengkapi({ ...r, [key]: val }, { kolom: key }), columns, groupCols.length) : r)));

  const updateGroupCell = (rowIdx: number, grpIdx: number, val: number) =>
    setRows((prev) =>
      prev.map((r, i) => {
        if (i !== rowIdx) return r;
        const nextG = Array.isArray(r._g) ? [...r._g] : Array.from({ length: groupCols.length }, () => 0);
        nextG[grpIdx] = val;
        return computeRow({ ...r, _g: nextG }, columns, groupCols.length);
      })
    );

  const addRow = () => setRows((prev) => [...prev, createEmptyRow(columns, groupCols.length)]);
  const removeRow = (idx: number) => {
    if (rows.length <= 1) dikosongkanRef.current = true;
    setRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const addGroupCol = () => {
    setGroupCols((prev) => [...prev, `${dynGroup?.groupLabel || "Kolom"} ${prev.length + 1}`]);
    setRows((prev) => prev.map((r) => computeRow({ ...r, _g: [...(r._g || []), 0] }, columns, groupCols.length + 1)));
  };
  const removeGroupCol = (gi: number) => {
    if (groupCols.length <= 1) return;
    setGroupCols((prev) => prev.filter((_, i) => i !== gi));
    setRows((prev) => prev.map((r) => computeRow({ ...r, _g: (r._g || []).filter((_: any, i: number) => i !== gi) }, columns, groupCols.length - 1)));
  };
  const renameGroupCol = (gi: number, name: string) => setGroupCols((prev) => prev.map((v, i) => (i === gi ? name : v)));

  // Kolom otomatis tidak perlu diisi di Excel. Di tahap lanjutan ia tetap ikut, untuk mengenali baris.
  const bisaDiisi = tampil.filter((c) => c.type !== "formula" && c.type !== "status" && (adaTerkunci || !otomatis.has(c.key)));

  const ambilXlsx = async (): Promise<typeof import("xlsx")> => {
    const mod: any = await import(/* webpackChunkName: "xlsx" */ "xlsx");
    return mod.default || mod;
  };

  const unduhBuku = async (matriks: any[][], kolom: DynamicColumnDef[], merges?: Range[]) => {
    const XLSX = await ambilXlsx();
    const ws = XLSX.utils.aoa_to_sheet(matriks);
    if (merges) ws["!merges"] = merges;
    ws["!cols"] = (dynGroup && !adaTerkunci ? [{ wch: 6 }] : []).concat(kolom.map((c) => ({ wch: Math.max(14, Math.round((c.width || 130) / 7)) })));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Template");
    XLSX.writeFile(wb, config.templateFileName || "Template_Tabel_Innanda.xlsx");
  };

  const handleDownloadTemplate = async () => {
    try {
      if (adaTerkunci) {
        // Baris yang sudah ada ikut diunduh; pengguna tinggal mengisi kolom yang terbuka lalu mengunggahnya kembali.
        await unduhBuku([bisaDiisi.map((c) => c.label), ...rows.map((r) => bisaDiisi.map((c) => r[c.key] ?? ""))], bisaDiisi);
        return;
      }
      const contoh = (c: DynamicColumnDef) =>
        c.type === "number" || c.type === "formula" ? 0 : c.type === "select" ? opsi(c)[0]?.nilai || "" : c.type === "status" ? c.matchText || "Sesuai" : c.placeholder || "";
      if (dynGroup) {
        const akhir = 1 + tampil.length + groupCols.length;
        await unduhBuku(
          [
            ["NO", ...tampil.map((c) => c.label), ...groupCols.map(() => dynGroup.groupLabel), dynGroup.totalLabel || "Total"],
            ["", ...tampil.map(() => ""), ...groupCols, ""],
            [1, ...tampil.map(contoh), ...groupCols.map(() => 0), 0],
          ],
          tampil,
          [0, ...tampil.map((_, i) => i + 1), akhir].map((c) => ({ s: { r: 0, c }, e: { r: 1, c } }))
        );
        return;
      }
      const urut = [...bisaDiisi, ...tampil.filter((c) => !bisaDiisi.includes(c) && !otomatis.has(c.key))];
      await unduhBuku([urut.map((c) => c.label), urut.map(contoh)], urut);
    } catch (err: any) {
      setUploadInfo({ type: "galat", text: err?.message || "Template Excel gagal dibuat." });
    }
  };

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadInfo(null);
    try {
      const XLSX = await ambilXlsx();
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const sheetName = wb.SheetNames[0];
      const matrix = sheetName ? XLSX.utils.sheet_to_json<any[]>(wb.Sheets[sheetName], { header: 1, defval: "" }) : [];
      if (!matrix.length) {
        setUploadInfo({ type: "galat", text: "File Excel tidak memiliki data." });
        return;
      }

      // Baris judul = baris (di 20 baris pertama) yang paling banyak memuat nama kolom. Nama pendek harus sama persis.
      const alias = columns.map((c) => [c.label, c.key, ...(c.excelAliases || [])].map(normalizeHeader).filter(Boolean));
      const nilaiCocok = (sel: string, daftar: string[]) => (!sel ? 0 : daftar.includes(sel) ? 2 : daftar.some((a) => a.length >= 3 && sel.includes(a)) ? 1 : 0);
      let headerIdx = 0;
      let bestScore = 0;
      for (let i = 0; i < Math.min(matrix.length, 20); i++) {
        const sel = matrix[i].map(normalizeHeader);
        const skor = alias.reduce((a, d) => a + Math.max(0, ...sel.map((s) => nilaiCocok(s, d))), 0);
        if (skor > bestScore) {
          bestScore = skor;
          headerIdx = i;
        }
      }
      const headerRow = matrix[headerIdx].map(normalizeHeader);
      const colIndices: Record<string, number> = {};
      const terpakai = new Set<number>();
      for (const batas of [2, 1]) {
        columns.forEach((c, ci) => {
          if (colIndices[c.key] !== undefined) return;
          const i = headerRow.findIndex((h, hi) => !terpakai.has(hi) && nilaiCocok(h, alias[ci]) >= batas);
          if (i < 0) return;
          colIndices[c.key] = i;
          terpakai.add(i);
        });
      }
      const bacaSel = (col: DynamicColumnDef, baris: any[]) => {
        const v = baris[colIndices[col.key]];
        if (col.type === "number") return parseNumber(v);
        const teks = String(v ?? "").trim();
        return col.type === "select" ? cariKode(teks, pilihanKolom(col), kolomMaster(col)) ?? teks : teks;
      };

      if (adaTerkunci) {
        const ada = bisaDiisi.filter((c) => colIndices[c.key] !== undefined);
        // Baris dikenali dari kolom teks wajib yang terkunci (mis. designator dan uraian).
        const teksTerkunci = bisaDiisi.filter((c) => tertutup(c) && (c.type === "text" || c.optionsMaster));
        const semuaKunci = teksTerkunci.some((c) => c.required) ? teksTerkunci.filter((c) => c.required) : teksTerkunci;
        const kunci = ada.filter((c) => semuaKunci.includes(c)).map((c) => c.key);
        const isi = ada.filter((c) => !tertutup(c)).map((c) => c.key);
        if ((semuaKunci.length && !kunci.length) || !isi.length) {
          const perlu = semuaKunci.length && !kunci.length ? semuaKunci : bisaDiisi.filter((c) => !tertutup(c));
          setUploadInfo({ type: "galat", text: `Kolom ${perlu.map((c) => c.label).join(", ")} tidak ditemukan di Excel. Unduh template, isi kolom yang terbuka, lalu unggah kembali.` });
          return;
        }
        const dariExcel = matrix
          .slice(headerIdx + 1)
          .filter((b) => (kunci.length ? kunci : isi).some((k) => !kosong(b[colIndices[k]])))
          .map((b) => Object.fromEntries(ada.map((c) => [c.key, bacaSel(c, b)])))
          .filter((b) => !kunci.some((k) => /^(total|jumlah|grand\s*total|subtotal)\b/i.test(String(b[k]))));
        const hasil = isiDariExcel(rows, dariExcel, kunci, isi);
        if (!hasil.diperbarui) {
          setUploadInfo({ type: "galat", text: `Tidak ada baris Excel yang cocok dengan tabel ini. Gunakan template dari tombol unduh.` });
          return;
        }
        setRows(hasil.rows.map((r) => computeRow(lengkapi(r), columns, groupCols.length)));
        const lewat = hasil.tidakCocok.length;
        setUploadInfo({
          type: lewat ? "peringatan" : "ok",
          text: `${hasil.diperbarui} baris diisi dari "${file.name}". Kolom terkunci tidak berubah.${lewat ? ` ${lewat} baris Excel dilewati karena tidak ada di tabel: ${hasil.tidakCocok.slice(0, 3).join("; ")}${lewat > 3 ? "; …" : ""}.` : ""}`,
        });
        return;
      }

      let grup = groupCols;
      let kolomGrup: number[] = [];
      let dataStartIdx = headerIdx + 1;
      if (dynGroup) {
        const subRow = matrix[headerIdx + 1] ?? [];
        const cocok = Object.values(colIndices);
        const mulai = cocok.length > 0 ? Math.max(...cocok) + 1 : columns.length + 1;
        const colTotal = headerRow.findIndex((h) => h.includes("total"));
        const akhir = colTotal > mulai ? colTotal : matrix[headerIdx].length;
        const pertama = colIndices[columns[0]?.key];
        const hasSub = subRow.some((x) => !kosong(x)) && (pertama === undefined || kosong(subRow[pertama]));
        const nama: string[] = [];
        for (let c = mulai; c < akhir; c++) {
          const atas = String(matrix[headerIdx][c] ?? "").trim();
          const bawah = hasSub ? String(subRow[c] ?? "").trim() : "";
          if (normalizeHeader(atas).includes("total") || (!atas && !bawah)) continue;
          kolomGrup.push(c);
          const umum = !bawah || normalizeHeader(bawah) === "namalokasi";
          nama.push(hasSub ? (umum ? `Lokasi ${kolomGrup.length}` : bawah) : atas || `Lokasi ${kolomGrup.length}`);
        }
        if (nama.length > 0) grup = nama;
        dataStartIdx = headerIdx + (hasSub ? 2 : 1);
      }

      const parsedRows: Record<string, any>[] = [];
      for (const baris of matrix.slice(dataStartIdx)) {
        if (!baris || baris.every(kosong)) continue;
        const obj: Record<string, any> = {};
        for (const col of bisaDiisi) {
          const v = colIndices[col.key] === undefined ? (col.type === "number" ? 0 : "") : bacaSel(col, baris);
          obj[col.key] = v === "" && col.type === "select" && !col.required && !col.optionsMaster ? opsi(col)[0]?.nilai || "" : v;
        }
        const teks = bisaDiisi.filter((c) => c.type !== "number" && colIndices[c.key] !== undefined).map((c) => bacaSel(c, baris));
        if (teks.some((t) => /^(total|jumlah|grand\s*total|subtotal)\b/i.test(String(t)))) continue;
        if (dynGroup) obj._g = kolomGrup.map((ci) => parseNumber(baris[ci]));
        if (!teks.some(Boolean) && !(obj._g || []).some((n: number) => n !== 0)) continue;
        parsedRows.push(computeRow(lengkapi(obj), columns, dynGroup ? grup.length : 0));
      }
      if (parsedRows.length === 0) {
        setUploadInfo({ type: "galat", text: `Tidak ada baris yang cocok di sheet "${sheetName}". Gunakan template dari tombol unduh sebagai acuan judul kolom.` });
        return;
      }
      setGroupCols(grup);
      setRows(parsedRows);
      setUploadInfo({ type: "ok", text: `${parsedRows.length} baris terbaca dari "${file.name}" (sheet ${sheetName}). Periksa isinya sebelum mengirim.` });
    } catch (err: any) {
      setUploadInfo({ type: "galat", text: `Excel gagal dibaca: ${err?.message || "format tidak dikenali."}` });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const cellInputStyle: React.CSSProperties = {
    width: "100%",
    boxSizing: "border-box",
    height: 30,
    padding: "0 8px",
    fontSize: 12,
    fontFamily: "inherit",
    border: `1px solid ${WARNA.garis}`,
    borderRadius: 7,
    background: WARNA.kartu,
    color: WARNA.teks,
  };
  const thStyle: React.CSSProperties = {
    padding: "7px 8px",
    textAlign: "center",
    fontSize: 11,
    fontWeight: 600,
    color: WARNA.teks,
    background: WARNA.halus,
    border: `1px solid ${WARNA.garis}`,
    whiteSpace: "nowrap",
  };
  const tdStyle: React.CSSProperties = { padding: "5px 7px", border: `1px solid ${WARNA.garis}`, verticalAlign: "middle", fontSize: 12, color: WARNA.teks };
  const totalStyle: React.CSSProperties = { ...tdStyle, background: WARNA.utamaLembut, color: WARNA.utama, fontWeight: 700, textAlign: "right", fontVariantNumeric: "tabular-nums" };
  const kakiStyle: React.CSSProperties = { ...tdStyle, borderTop: `2px solid ${WARNA.garis}`, fontWeight: 700, fontVariantNumeric: "tabular-nums" };
  const warnaKepala = (col: DynamicColumnDef): React.CSSProperties => (col.headerBg ? { background: col.headerBg, color: WARNA.teksDiWarnaKolom } : {});
  const angkaAtauStrip = (n: number) => (n === 0 ? "-" : n.toLocaleString("id-ID"));

  const hasAnyTotal = columns.some((c) => c.total) || Boolean(dynGroup);
  const lebarGrup = dynGroup ? groupCols.length + 1 : 0;
  const barisKepala = dynGroup ? 2 : 1;

  const idDaftar = (col: DynamicColumnDef) => `inn-daftar-${fieldName}-${col.key}`;
  const daftarPanjang = isReadOnly ? [] : tampil.filter((c) => c.type === "select" && !tertutup(c) && opsi(c).length > BATAS_DAFTAR);
  const peringatanData = [
    galatData ? `${columns.filter((c) => c.key in (config.isiData?.isi || {})).map((c) => c.label).join(", ") || "Data"} belum bisa diperbarui. ${galatData}` : "",
    !isReadOnly && masterGagal.length ? `Daftar ${columns.filter((c) => masterGagal.includes(c.key)).map((c) => c.label).join(", ")} belum bisa dimuat dari Master Data.` : "",
  ].filter(Boolean).join(" ");

  const renderDataCell = (row: Record<string, any>, rowIdx: number, col: DynamicColumnDef) => {
    const val = row[col.key];
    const colRO = isReadOnly || tertutup(col);
    const kurang = !colRO && isRequired && col.required && kosong(val);
    const gayaGalat = { ...cellInputStyle, border: `1px solid ${WARNA.merah}` };
    const gayaIsian = kurang ? gayaGalat : cellInputStyle;
    const namaSel = `${col.label}, baris ${rowIdx + 1}`;
    if (col.type === "formula") {
      const n = parseNumber(val);
      // Selisih yang tidak nol ditandai; rumus lain (mis. subtotal) memakai warna teks biasa.
      const selisih = columns.some((c) => c.type === "status" && c.statusField === col.key);
      const warna = !selisih ? WARNA.teks : n === 0 ? WARNA.hijau : n > 0 ? WARNA.kuning : WARNA.merah;
      return <td key={col.key} style={{ ...tdStyle, textAlign: "right", fontWeight: 700, color: warna, fontVariantNumeric: "tabular-nums" }}>{n.toLocaleString("id-ID")}</td>;
    }
    if (col.type === "status") {
      return <td key={col.key} style={{ ...tdStyle, textAlign: "center" }}><span style={lencana(val === (col.matchText || "Sesuai") ? "ok" : "peringatan")}>{val}</span></td>;
    }
    if (col.type === "number") {
      const n = parseNumber(val);
      return (
        <td key={col.key} style={{ ...tdStyle, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
          {colRO ? n.toLocaleString("id-ID") : (
            <input type="number" step="any" aria-label={namaSel} value={n === 0 ? "" : n} placeholder="0" onChange={(e) => updateCell(rowIdx, col.key, parseFloat(e.target.value) || 0)} style={{ ...cellInputStyle, textAlign: "right" }} />
          )}
        </td>
      );
    }
    if (colRO) return <td key={col.key} style={tdStyle}>{kosong(val) ? "-" : String(val)}</td>;
    if (col.type === "select") {
      const opts = opsi(col);
      const isi = kosong(val) ? "" : String(val);
      const adaDiDaftar = opts.some((o) => samakanTeks(o.nilai) === samakanTeks(isi));
      if (opts.length > BATAS_DAFTAR) {
        const asing = barisDiLuarDaftar([row], col, pilihanKolom(col), nilaiLamaRef.current[col.key]).length > 0;
        return (
          <td key={col.key} style={tdStyle}>
            <CariPilihan
              nilai={isi}
              idDaftar={idDaftar(col)}
              namaSel={namaSel}
              keterangan={adaDiDaftar ? opts.find((o) => samakanTeks(o.nilai) === samakanTeks(isi))?.teks : undefined}
              gaya={asing ? gayaGalat : gayaIsian}
              cari={(teks) => cariKode(teks, pilihanKolom(col), kolomMaster(col))}
              onPilih={(v) => updateCell(rowIdx, col.key, v)}
            />
          </td>
        );
      }
      // Yang terlihat selalu sama dengan yang tersimpan: nilai kosong tampil "Pilih…", nilai lama di luar daftar tetap ditampilkan.
      return (
        <td key={col.key} style={tdStyle}>
          <select aria-label={namaSel} value={isi} onChange={(e) => updateCell(rowIdx, col.key, e.target.value)} style={{ ...gayaIsian, minWidth: 84 }}>
            <option value="">Pilih…</option>
            {isi && !opts.some((o) => o.nilai === isi) && <option value={isi}>{isi}</option>}
            {opts.map((o) => <option key={o.nilai} value={o.nilai}>{o.teks}</option>)}
          </select>
        </td>
      );
    }
    return (
      <td key={col.key} style={tdStyle}>
        <input type="text" aria-label={namaSel} value={val ?? ""} placeholder={col.placeholder || ""} onChange={(e) => updateCell(rowIdx, col.key, e.target.value)} style={gayaIsian} />
      </td>
    );
  };

  const kepalaKolom = (col: DynamicColumnDef) => (
    <th key={col.key} rowSpan={barisKepala} style={{ ...thStyle, minWidth: col.width || 110, ...warnaKepala(col) }}>
      {col.label}
      {col.required && !isReadOnly && !tertutup(col) && <span style={{ color: col.headerBg ? "#b91c1c" : WARNA.merah }}> *</span>}
    </th>
  );
  const pemakaian = Math.round((summary.serialized.length / (MAX_CHUNKS * CHUNK_SIZE)) * 100);

  const bungkus = (isi: React.ReactNode) => (
    <div
      ref={akarRef}
      className="inn-mfe"
      style={{ width: "100%", maxWidth: "100%", minWidth: 0, overflow: "hidden", background: WARNA.kartu, color: WARNA.teks, border: `1px solid ${WARNA.garis}`, borderRadius: 12, padding: 14, boxSizing: "border-box", fontFamily: HURUF }}
    >
      {isi}
    </div>
  );
  const judul = (
    <div>
      <div style={{ fontSize: 14, fontWeight: 600 }}>
        {labelText}
        {isRequired && !isReadOnly ? <span style={{ color: WARNA.merah, marginLeft: 4 }}>*</span> : null}
      </div>
      {config.subtitle && <div style={{ fontSize: 12, color: WARNA.redup, marginTop: 2 }}>{config.subtitle}</div>}
    </div>
  );

  if (pesanPreset) {
    return bungkus(
      <>
        {judul}
        {pesanPreset === "memuat" ? (
          <div style={{ marginTop: 10, fontSize: 12.5, color: WARNA.redup }}>Memuat susunan kolom…</div>
        ) : (
          <div role="alert" style={{ ...kotakPesan("galat"), marginTop: 10, display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", justifyContent: "space-between" }}>
            <span>{pesanPreset}</span>
            <button type="button" onClick={() => { setPresets(undefined); setUlang((n) => n + 1); }} style={tombol("biasa")}>Coba lagi</button>
          </div>
        )}
      </>
    );
  }

  return bungkus(
    <>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 10 }}>
        {judul}
        {!isReadOnly && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
            {config.enableTemplate && (
              <button type="button" onClick={handleDownloadTemplate} style={tombol("biasa")}>{adaTerkunci ? "Unduh Isian Excel" : "Unduh Template Excel"}</button>
            )}
            {config.enableExcel && (
              <>
                <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" onChange={handleExcelUpload} style={{ display: "none" }} />
                <button type="button" onClick={() => fileInputRef.current?.click()} style={tombol("lembut")} title={adaTerkunci ? "Hanya mengisi kolom yang terbuka. Kolom terkunci tidak berubah." : undefined}>Unggah Excel</button>
              </>
            )}
            {dynGroup?.allowAddRemove && !config.readOnlyGroup && (
              <button type="button" onClick={addGroupCol} style={tombol("lembut")}>+ Tambah {dynGroup.groupLabel}</button>
            )}
            {canAddRemoveRows && <button type="button" onClick={addRow} style={tombol("utama")}>+ Tambah Baris</button>}
          </div>
        )}
      </div>

      {uploadInfo && <div role="status" style={{ ...kotakPesan(uploadInfo.type), marginBottom: 10 }}>{uploadInfo.text}</div>}
      {peringatanData && <div role="status" style={{ ...kotakPesan("peringatan"), marginBottom: 10 }}>{peringatanData}</div>}

      {/* Chrome menampilkan kode dan label berdampingan, dan pencariannya mencakup keduanya. */}
      {daftarPanjang.map((c) => (
        <datalist key={c.key} id={idDaftar(c)}>
          {opsi(c).map((o) => <option key={o.nilai} value={o.nilai} label={o.label || undefined} />)}
        </datalist>
      ))}

      <div className="inn-gulir">
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 640 }}>
          <thead>
            <tr>
              <th rowSpan={barisKepala} style={{ ...thStyle, width: 38 }}>No</th>
              {beforeGroupCols.map(kepalaKolom)}
              {dynGroup && groupCols.map((_, gi) => (
                <th key={`gh-${gi}`} style={{ ...thStyle, minWidth: 105 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 4 }}>
                    <span>{dynGroup.groupLabel}</span>
                    {!isReadOnly && !config.readOnlyGroup && dynGroup.allowAddRemove && groupCols.length > 1 && (
                      <button type="button" aria-label={`Hapus kolom ${groupCols[gi]}`} onClick={() => removeGroupCol(gi)} style={{ padding: "0 4px", fontSize: 12, color: WARNA.merah, background: "transparent", border: "none", cursor: "pointer" }}>×</button>
                    )}
                  </div>
                </th>
              ))}
              {dynGroup && <th rowSpan={2} style={{ ...thStyle, width: 105, background: WARNA.utamaLembut, color: WARNA.utama }}>{dynGroup.totalLabel || "Total"}</th>}
              {afterGroupCols.map(kepalaKolom)}
              {canAddRemoveRows && <th rowSpan={barisKepala} style={{ ...thStyle, width: 44 }}>Aksi</th>}
            </tr>
            {dynGroup && (
              <tr>
                {groupCols.map((gName, gi) => (
                  <th key={`gs-${gi}`} style={{ ...thStyle, padding: "4px 6px" }}>
                    {isReadOnly || config.readOnlyGroup ? gName : (
                      <input type="text" aria-label={`Nama ${dynGroup.groupLabel} ${gi + 1}`} value={gName} onChange={(e) => renameGroupCol(gi, e.target.value)} style={{ ...cellInputStyle, fontSize: 11, fontWeight: 600, textAlign: "center", height: 26 }} />
                    )}
                  </th>
                ))}
              </tr>
            )}
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={1 + tampil.length + lebarGrup + (canAddRemoveRows ? 1 : 0)} style={{ ...tdStyle, textAlign: "center", color: WARNA.redup, padding: 16 }}>
                  {canAddRemoveRows ? "Belum ada data. Pilih “Unggah Excel” atau “+ Tambah Baris”." : "Belum ada data."}
                </td>
              </tr>
            ) : (
              rows.map((row, rowIdx) => {
                const gRowSum = (dynGroup && Array.isArray(row._g) ? row._g : []).reduce((a: number, b: number) => a + parseNumber(b), 0);
                return (
                  <tr key={rowIdx}>
                    <td style={{ ...tdStyle, textAlign: "center", color: WARNA.redup }}>{rowIdx + 1}</td>
                    {beforeGroupCols.map((col) => renderDataCell(row, rowIdx, col))}
                    {dynGroup && groupCols.map((gName, gi) => {
                      const v = parseNumber(row._g?.[gi]);
                      return (
                        <td key={`gc-${gi}`} style={{ ...tdStyle, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                          {isReadOnly || config.readOnlyGroup ? <span style={v === 0 ? { color: WARNA.redup } : undefined}>{angkaAtauStrip(v)}</span> : (
                            <input type="number" min={0} step="any" aria-label={`${gName}, baris ${rowIdx + 1}`} value={v === 0 ? "" : v} placeholder="-" onChange={(e) => updateGroupCell(rowIdx, gi, parseFloat(e.target.value) || 0)} style={{ ...cellInputStyle, textAlign: "right" }} />
                          )}
                        </td>
                      );
                    })}
                    {dynGroup && <td style={totalStyle}>{angkaAtauStrip(gRowSum)}</td>}
                    {afterGroupCols.map((col) => renderDataCell(row, rowIdx, col))}
                    {canAddRemoveRows && (
                      <td style={{ ...tdStyle, textAlign: "center" }}>
                        <button type="button" aria-label={`Hapus baris ${rowIdx + 1}`} onClick={() => removeRow(rowIdx)} style={{ ...tombol("hapus"), height: 28, padding: "0 10px" }}>×</button>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
          {hasAnyTotal && (
            <tfoot>
              <tr style={{ background: WARNA.halus }}>
                <td style={{ ...kakiStyle, textAlign: "center" }}>Σ</td>
                {beforeGroupCols.map((col, ci) => (
                  <td key={`ft-${col.key}`} style={{ ...kakiStyle, textAlign: col.total ? "right" : "left" }}>
                    {col.total ? (summary.colTotals[col.key] ?? 0).toLocaleString("id-ID") : ci === 0 ? `Total (${rows.length} baris)` : ""}
                  </td>
                ))}
                {dynGroup && summary.groupTotals.map((gt, gi) => <td key={`fgt-${gi}`} style={{ ...kakiStyle, textAlign: "right" }}>{angkaAtauStrip(gt)}</td>)}
                {dynGroup && <td style={{ ...totalStyle, borderTop: `2px solid ${WARNA.garis}` }}>{angkaAtauStrip(summary.grandGroupTotal)}</td>}
                {afterGroupCols.map((col) => (
                  <td key={`fta-${col.key}`} style={{ ...kakiStyle, textAlign: "right" }}>{col.total ? (summary.colTotals[col.key] ?? 0).toLocaleString("id-ID") : ""}</td>
                ))}
                {canAddRemoveRows && <td style={kakiStyle} />}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <div style={{ marginTop: 6, display: "flex", justifyContent: "space-between", fontSize: 11.5, color: WARNA.redup }}>
        <span>{rows.length} baris data</span>
        {!isReadOnly && pemakaian >= 70 && <span>Kapasitas terpakai {pemakaian}%</span>}
      </div>

      {validationError && <div role="alert" style={{ ...kotakPesan("galat"), marginTop: 8 }}>{validationError}</div>}
    </>
  );
}
