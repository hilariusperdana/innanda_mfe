import React, { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { AlurkerjaMfeInputProps } from "../shared/types/alurkerja";

const CHUNK_SIZE = 3600;
const MAX_CHUNKS = 10;
const PRESET_MASTER_SLUG = "Master-Preset-Tabel-MFE-Iy302";
const PRESET_TENANT_ID = "87";
const PRESET_API_PATH = `/api/v1/probis/masterdata/${PRESET_TENANT_ID}/${PRESET_MASTER_SLUG}/records`;

let remotePresetsCache: Record<string, DynamicTableConfig> | null = null;
let remotePresetsPromise: Promise<Record<string, DynamicTableConfig>> | null = null;

if (typeof window !== "undefined") {
  window.addEventListener("innanda_presets_updated", () => {
    remotePresetsCache = null;
    remotePresetsPromise = null;
  });
}

function collectBearerTokens(rawProps?: any): string[] {
  const jwtRe = /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g;
  const scored = new Map<string, number>();
  const add = (tok: string) => {
    try {
      const p = JSON.parse(atob(tok.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
      const typ = String(p?.typ || "").toLowerCase();
      if (typ && typ !== "bearer") return;
      const exp = typeof p?.exp === "number" ? p.exp : 0;
      if (exp > 0 && exp * 1000 < Date.now() - 300000) return;
      scored.set(tok, exp);
    } catch {}
  };
  try {
    if (rawProps) {
      const s = JSON.stringify(rawProps, (_, v) => (typeof v === "function" ? undefined : v));
      for (const tok of (s || "").match(jwtRe) || []) add(tok);
    }
  } catch {}
  try {
    for (const st of [window.localStorage, window.sessionStorage]) {
      for (let i = 0; i < st.length; i++) {
        const v = st.getItem(st.key(i) || "") || "";
        for (const tok of v.match(jwtRe) || []) add(tok);
      }
    }
    for (const tok of (document.cookie || "").match(jwtRe) || []) add(tok);
  } catch {}
  return Array.from(scored.entries()).sort((a, b) => b[1] - a[1]).map(([t]) => t);
}

async function fetchRemotePresets(rawProps?: any): Promise<Record<string, DynamicTableConfig>> {
  if (remotePresetsCache) return remotePresetsCache;
  if (remotePresetsPromise) return remotePresetsPromise;
  remotePresetsPromise = (async () => {
    const out: Record<string, DynamicTableConfig> = {};
    try {
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      if (!origin.startsWith("http")) return out;
      const segs = window.location.pathname.split("/").filter(Boolean);
      const tenant =
        rawProps?.alurkerjaParams?.activeTenant ||
        (segs[0] === "studio" && segs[1] ? segs[1] : segs[0] && segs[0] !== "app" && segs[0] !== "api" ? segs[0] : "innandadev");
      const url = `${origin}${PRESET_API_PATH}?paginated=true&page=0&size=100&order=desc&orderBy=created_at`;
      const tokens = collectBearerTokens(rawProps);
      let res: Response | null = null;
      for (const tok of tokens) {
        const r = await fetch(url, {
          credentials: "include",
          headers: { Accept: "application/json", "x-active-tenant": tenant, Authorization: `Bearer ${tok}` },
        });
        if (r.status !== 401) {
          res = r;
          break;
        }
      }
      if (!res) {
        res = await fetch(url, { credentials: "include", headers: { Accept: "application/json", "x-active-tenant": tenant } });
      }
      if (res.ok) {
        const json = await res.json();
        const rawList = json?.data?.content || json?.data?.data || json?.data?.records || json?.data || [];
        for (const row of Array.isArray(rawList) ? rawList : []) {
          const d = row?.data && typeof row.data === "object" ? row.data : row || {};
          if (d.status === "Nonaktif" || !d.kode_preset || !d.konfigurasi_json) continue;
          try {
            out[String(d.kode_preset).trim()] = JSON.parse(d.konfigurasi_json);
          } catch {}
        }
      }
    } catch {}
    remotePresetsCache = out;
    return out;
  })();
  return remotePresetsPromise;
}

export interface DynamicColumnDef {
  key: string;
  label: string;
  type: "text" | "number" | "select" | "formula" | "status";
  options?: string[];
  formula?: string; // e.g. "sj - op", "qty * harga", "SUM_GROUP"
  statusField?: string; // field key to evaluate for status badge (0 => matchText, !=0 => mismatchText)
  matchText?: string;
  mismatchText?: string;
  required?: boolean;
  total?: boolean;
  placeholder?: string;
  width?: number;
  excelAliases?: string[];
  readOnly?: boolean;
  position?: "beforeGroup" | "afterGroup";
  headerBg?: string;
}

export interface DynamicGroupDef {
  groupLabel: string; // e.g. "Volume"
  defaultColumns: string[]; // e.g. ["Lokasi 1", "Lokasi 2", ...]
  allowAddRemove?: boolean;
  totalLabel?: string; // e.g. "Total Volume"
  totalKey?: string; // e.g. "totalVol"
}

export interface SyncTotalRule {
  columnKey: string;
  targetField: string;
}

export interface DynamicTableConfig {
  preset?: string;
  title?: string;
  subtitle?: string;
  columns?: DynamicColumnDef[];
  extraColumns?: DynamicColumnDef[];
  readOnlyColumns?: string[];
  readOnlyGroup?: boolean;
  syncTotalToField?: SyncTotalRule | SyncTotalRule[];
  dynamicGroup?: DynamicGroupDef;
  enableExcel?: boolean;
  enableTemplate?: boolean;
  readOnly?: boolean;
  templateFileName?: string;
}

interface TableStatePayload {
  g?: string[]; // dynamicGroup column names (if dynamicGroup enabled)
  r: Record<string, any>[];
}

// All presets are loaded live from AlurKerja Master Data (Master-Preset-Tabel-MFE-Iy302). No hardcoded presets.
const PRESETS: Record<string, DynamicTableConfig> = {};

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

function parseConfig(raw: any, remotePresets?: Record<string, DynamicTableConfig>): DynamicTableConfig {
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
  const allPresets: Record<string, DynamicTableConfig> = { ...PRESETS, ...(remotePresets || {}) };
  const presetKey = !hasExplicitCustom && cfg.preset && allPresets[cfg.preset]
    ? cfg.preset
    : !hasExplicitCustom
      ? "opname_bali"
      : undefined;
  const base = (presetKey && allPresets[presetKey]) || {};

  const customCols = entryCols.length > 0 ? entryCols : parseColumnList(cfg.columns);
  const extraCols = [...(parseColumnList(cfg.extraColumns) || []), ...extraEntryCols].map((ec) => ({
    ...ec,
    position: ec.position || "afterGroup",
  }));
  const baseCols = customCols && customCols.length > 0 ? customCols : base.columns || [];
  const mergedCols = extraCols.length > 0
    ? [...baseCols, ...extraCols.filter((ec: any) => ec && !baseCols.some((bc: any) => bc.key === ec.key))]
    : baseCols;
  const parsedDynGroup = parseMaybeJson(cfg.dynamicGroup);
  return {
    ...base,
    ...cfg,
    readOnly: parseBool(cfg.readOnly, base.readOnly),
    columns: mergedCols,
    readOnlyColumns: parseStringList(cfg.readOnlyColumns) ?? base.readOnlyColumns,
    readOnlyGroup: parseBool(cfg.readOnlyGroup, base.readOnlyGroup),
    syncTotalToField: parseSyncRules(cfg.syncTotalToField) ?? base.syncTotalToField,
    dynamicGroup: parsedDynGroup !== undefined ? parsedDynGroup : hasExplicitCustom ? undefined : base.dynamicGroup,
    enableExcel: parseBool(cfg.enableExcel, base.enableExcel ?? true),
    enableTemplate: parseBool(cfg.enableTemplate, base.enableTemplate ?? true),
  };
}

function parseNumber(val: any): number {
  if (typeof val === "number" && !Number.isNaN(val)) return val;
  if (typeof val === "string") {
    const t = val.trim();
    if (!t || t === "-") return 0;
    const cleaned = t.replace(/\s+/g, "").replace(/,/g, ".");
    const num = parseFloat(cleaned);
    return Number.isNaN(num) ? 0 : num;
  }
  return 0;
}

function normalizeHeader(h: any): string {
  return String(h ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/**
 * Safe arithmetic evaluator for simple formulas like "sj - op", "qty * harga", "(a + b) * c".
 * Supports +, -, *, /, parentheses, numbers, and column keys. No eval().
 */
function evalFormula(expr: string, row: Record<string, any>, groupSum: number): number {
  if (!expr) return 0;
  if (expr.trim() === "SUM_GROUP") return groupSum;

  const tokens: string[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if ("+-*/()".includes(ch)) {
      tokens.push(ch);
      i++;
      continue;
    }
    let tok = "";
    while (i < expr.length && !/[\s+\-*/()]/.test(expr[i])) {
      tok += expr[i++];
    }
    tokens.push(tok);
  }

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

function computeRow(
  row: Record<string, any>,
  columns: DynamicColumnDef[],
  groupLen: number
): Record<string, any> {
  const next: Record<string, any> = { ...row };
  let groupSum = 0;
  if (groupLen > 0) {
    const arr = Array.isArray(next._g) ? next._g.slice(0, groupLen) : [];
    while (arr.length < groupLen) arr.push(0);
    next._g = arr.map(parseNumber);
    groupSum = next._g.reduce((a: number, b: number) => a + b, 0);
  }
  for (const col of columns) {
    if (col.type === "number") {
      next[col.key] = parseNumber(next[col.key]);
    } else if (col.type === "formula") {
      next[col.key] = evalFormula(col.formula || "", next, groupSum);
    }
  }
  for (const col of columns) {
    if (col.type === "status") {
      const targetVal = parseNumber(next[col.statusField || ""]);
      next[col.key] = targetVal === 0 ? col.matchText || "Sesuai" : col.mismatchText || "Tidak Sesuai";
    }
  }
  return next;
}

function createEmptyRow(columns: DynamicColumnDef[], groupLen: number): Record<string, any> {
  const r: Record<string, any> = {};
  for (const col of columns) {
    if (col.type === "number" || col.type === "formula") r[col.key] = 0;
    else if (col.type === "select") r[col.key] = col.options?.[0] ?? "";
    else r[col.key] = "";
  }
  if (groupLen > 0) {
    r._g = Array.from({ length: groupLen }, () => 0);
  }
  return computeRow(r, columns, groupLen);
}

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

  const [remotePresets, setRemotePresets] = useState<Record<string, DynamicTableConfig> | undefined>(() => remotePresetsCache || undefined);

  useEffect(() => {
    const rawCfg = item?.additional_mfe_config;
    const isDirectColumnsObj = typeof rawCfg === "object" && rawCfg !== null && Array.isArray(rawCfg.columns);
    if (isDirectColumnsObj) return;
    let alive = true;
    fetchRemotePresets(input).then((loaded) => {
      if (alive && loaded && Object.keys(loaded).length > 0) {
        setRemotePresets(loaded);
      }
    });
    return () => {
      alive = false;
    };
  }, [item?.additional_mfe_config]);

  const config = useMemo(() => parseConfig(item?.additional_mfe_config, remotePresets), [item?.additional_mfe_config, remotePresets]);
  const columns = config.columns || [];
  const dynGroup = config.dynamicGroup;
  const beforeGroupCols = useMemo(
    () => (dynGroup ? columns.filter((c) => c.position !== "afterGroup") : columns),
    [columns, dynGroup]
  );
  const afterGroupCols = useMemo(
    () => (dynGroup ? columns.filter((c) => c.position === "afterGroup") : []),
    [columns, dynGroup]
  );

  const fieldName = item?.name || "dynamicTableData";
  const isReadOnly = Boolean(item?.disabled || config.readOnly);
  const isRequired = Boolean(item?.constraints?.required);
  const hasLockedRequiredCols = useMemo(
    () => columns.some((c) => c.required && (Boolean(c.readOnly) || Boolean(config.readOnlyColumns?.includes(c.key)))),
    [columns, config.readOnlyColumns]
  );
  const canAddRemoveRows = !isReadOnly && !hasLockedRequiredCols;
  const watchedFieldVal = form?.watch ? form.watch(fieldName) : undefined;

  const labelText = useMemo(() => {
    if (config.title) return config.title;
    if (!item?.label) return "Tabel Data";
    if (typeof item.label === "string") return item.label;
    return item.label.id || item.label.en || "Tabel Data";
  }, [config.title, item?.label]);

  const [groupCols, setGroupCols] = useState<string[]>(() =>
    dynGroup && Array.isArray(dynGroup.defaultColumns) ? [...dynGroup.defaultColumns] : []
  );

  const hydratedRef = useRef<boolean>(false);
  const lastWrittenRef = useRef<string>("");

  const [rows, setRows] = useState<Record<string, any>[]>(() => {
    const raw = readChunkedValue(fieldName, form, alurkerjaParams, input, item);
    const defGLen = dynGroup && Array.isArray(dynGroup.defaultColumns) ? dynGroup.defaultColumns.length : 0;
    if (raw && columns.length > 0) {
      try {
        const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
        if (parsed && Array.isArray(parsed.r) && parsed.r.length > 0) {
          const gLen = Array.isArray(parsed.g) ? parsed.g.length : defGLen;
          hydratedRef.current = true;
          return parsed.r.map((r: any) => computeRow(r, columns, gLen));
        }
        if (Array.isArray(parsed) && parsed.length > 0) {
          hydratedRef.current = true;
          return parsed.map((r: any) => computeRow(r, columns, defGLen));
        }
      } catch {
        // ignore invalid initial string
      }
    }
    if (columns.length > 0) hydratedRef.current = true;
    return isReadOnly || columns.length === 0 ? [] : [createEmptyRow(columns, defGLen)];
  });

  // Re-hydrate structure when config preset/columns load from Master Data OR when form variables arrive asynchronously
  const configSig = useMemo(
    () =>
      JSON.stringify({
        c: columns.map((x) => [x.key, x.label, x.type, Boolean(x.readOnly), x.position || "", x.headerBg || "", x.formula || "", x.options || []]),
        g: dynGroup ? [dynGroup.groupLabel, dynGroup.defaultColumns, dynGroup.totalLabel, Boolean(config.readOnlyGroup)] : null,
      }),
    [columns, dynGroup, config.readOnlyGroup]
  );
  const prevSigRef = useRef(configSig);
  const lastExternalRawRef = useRef<string>("");
  useEffect(() => {
    if (columns.length === 0) return;
    const raw = readChunkedValue(fieldName, form, alurkerjaParams, input, item);
    const rawStr = typeof raw === "string" ? raw : raw ? JSON.stringify(raw) : "";
    const sigChanged = prevSigRef.current !== configSig;
    const externalArrived = Boolean(rawStr && rawStr !== lastWrittenRef.current && rawStr !== lastExternalRawRef.current);

    if (sigChanged || externalArrived || !hydratedRef.current) {
      prevSigRef.current = configSig;
      const defaultG = dynGroup && Array.isArray(dynGroup.defaultColumns) ? [...dynGroup.defaultColumns] : [];
      if (rawStr) {
        try {
          const parsed = JSON.parse(rawStr);
          if (parsed && Array.isArray(parsed.r) && parsed.r.length > 0) {
            const nextG = Array.isArray(parsed.g) && parsed.g.length > 0 ? parsed.g : defaultG;
            lastExternalRawRef.current = rawStr;
            hydratedRef.current = true;
            setGroupCols(nextG);
            setRows(parsed.r.map((r: any) => computeRow(r, columns, nextG.length)));
            setUploadInfo(null);
            return;
          }
          if (Array.isArray(parsed) && parsed.length > 0) {
            lastExternalRawRef.current = rawStr;
            hydratedRef.current = true;
            setGroupCols(defaultG);
            setRows(parsed.map((r: any) => computeRow(r, columns, defaultG.length)));
            setUploadInfo(null);
            return;
          }
        } catch {}
      }
      hydratedRef.current = true;
      setGroupCols(defaultG);
      setRows((prev) => (prev.length > 0 ? prev.map((r) => computeRow(r, columns, defaultG.length)) : isReadOnly ? [] : [createEmptyRow(columns, defaultG.length)]));
      setUploadInfo(null);
    }
  }, [configSig, columns, dynGroup, isReadOnly, watchedFieldVal, fieldName]);

  const [uploadInfo, setUploadInfo] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const summary = useMemo(() => {
    const colTotals: Record<string, number> = {};
    for (const col of columns) {
      if (col.total) {
        colTotals[col.key] = rows.reduce((acc, r) => acc + parseNumber(r[col.key]), 0);
      }
    }
    const groupTotals = groupCols.map((_, gi) =>
      rows.reduce((acc, r) => acc + parseNumber(r._g?.[gi]), 0)
    );
    const grandGroupTotal = groupTotals.reduce((a, b) => a + b, 0);

    const payload: TableStatePayload = dynGroup ? { g: groupCols, r: rows } : { r: rows };
    const serialized = JSON.stringify(payload);
    const chunks: string[] = [];
    for (let i = 0; i < serialized.length; i += CHUNK_SIZE) {
      chunks.push(serialized.slice(i, i + CHUNK_SIZE));
    }
    if (chunks.length === 0) chunks.push('{"r":[]}');

    return { colTotals, groupTotals, grandGroupTotal, charCount: serialized.length, chunks };
  }, [columns, dynGroup, groupCols, rows]);

  const validationError = useMemo(() => {
    if (isReadOnly) return null;
    if (summary.chunks.length > MAX_CHUNKS) {
      return `Ukuran data melebihi kapasitas (${summary.charCount} karakter / ${MAX_CHUNKS} chunk).`;
    }
    if (isRequired) {
      if (rows.length === 0) return "Minimal 1 baris data wajib diisi atau di-upload dari Excel.";
      const reqCols = columns.filter(
        (c) =>
          c.required &&
          !c.readOnly &&
          !config.readOnlyColumns?.includes(c.key) &&
          (c.type === "text" || c.type === "select")
      );
      if (reqCols.length > 0) {
        const missing = rows.some((r) => reqCols.some((c) => !String(r[c.key] ?? "").trim()));
        if (missing) return `Kolom wajib (${reqCols.map((c) => c.label).join(", ")}) harus diisi pada setiap baris.`;
      }
    }
    return null;
  }, [isReadOnly, isRequired, rows, columns, config.readOnlyColumns, summary.charCount, summary.chunks.length]);

  useEffect(() => {
    if (!form?.setValue || isReadOnly || columns.length === 0 || !hydratedRef.current || rows.length === 0) return;
    lastWrittenRef.current = summary.chunks[0];
    form.setValue(fieldName, summary.chunks[0], { shouldDirty: true, shouldValidate: true });
    form.setValue(`${fieldName}_chunks`, summary.chunks.length, { shouldDirty: true });
    for (let i = 2; i <= MAX_CHUNKS; i++) {
      const val = summary.chunks[i - 1] ?? "";
      if (val || form.getValues?.(`${fieldName}_${i}`)) {
        form.setValue(`${fieldName}_${i}`, val, { shouldDirty: true });
      }
    }
    if (config.syncTotalToField) {
      const rules = Array.isArray(config.syncTotalToField) ? config.syncTotalToField : [config.syncTotalToField];
      for (const rule of rules) {
        if (!rule?.columnKey || !rule?.targetField) continue;
        const totalVal =
          rule.columnKey === "SUM_GROUP" || rule.columnKey === "_gt"
            ? summary.grandGroupTotal
            : summary.colTotals[rule.columnKey] ?? rows.reduce((acc, r) => acc + parseNumber(r[rule.columnKey]), 0);
        form.setValue(rule.targetField, totalVal, { shouldDirty: true, shouldValidate: true });
      }
    }
    if (validationError && form.setError) {
      form.setError(fieldName, { type: "manual", message: validationError });
    } else if (!validationError && form.clearErrors) {
      form.clearErrors(fieldName);
    }
  }, [summary.chunks, summary.colTotals, summary.grandGroupTotal, validationError, fieldName, isReadOnly, config.syncTotalToField]);

  const updateCell = (rowIdx: number, key: string, val: any) => {
    setRows((prev) =>
      prev.map((r, i) => (i === rowIdx ? computeRow({ ...r, [key]: val }, columns, groupCols.length) : r))
    );
  };

  const updateGroupCell = (rowIdx: number, grpIdx: number, val: number) => {
    setRows((prev) =>
      prev.map((r, i) => {
        if (i !== rowIdx) return r;
        const nextG = Array.isArray(r._g) ? [...r._g] : Array.from({ length: groupCols.length }, () => 0);
        nextG[grpIdx] = val;
        return computeRow({ ...r, _g: nextG }, columns, groupCols.length);
      })
    );
  };

  const addRow = () => setRows((prev) => [...prev, createEmptyRow(columns, groupCols.length)]);
  const removeRow = (idx: number) => setRows((prev) => prev.filter((_, i) => i !== idx));

  const addGroupCol = () => {
    const nextIdx = groupCols.length + 1;
    setGroupCols((prev) => [...prev, `${dynGroup?.groupLabel || "Kolom"} ${nextIdx}`]);
    setRows((prev) => prev.map((r) => computeRow({ ...r, _g: [...(r._g || []), 0] }, columns, groupCols.length + 1)));
  };

  const removeGroupCol = (gi: number) => {
    if (groupCols.length <= 1) return;
    setGroupCols((prev) => prev.filter((_, i) => i !== gi));
    setRows((prev) =>
      prev.map((r) =>
        computeRow({ ...r, _g: (r._g || []).filter((_: any, i: number) => i !== gi) }, columns, groupCols.length - 1)
      )
    );
  };

  const renameGroupCol = (gi: number, name: string) => {
    setGroupCols((prev) => prev.map((v, i) => (i === gi ? name : v)));
  };

  const handleDownloadTemplate = () => {
    const editableCols = columns.filter((c) => c.type !== "formula" && c.type !== "status");
    const calcCols = columns.filter((c) => c.type === "formula" || c.type === "status");
    const allCols = [...editableCols, ...calcCols];

    if (dynGroup) {
      const row1 = ["NO", ...columns.map((c) => c.label), ...groupCols.map(() => dynGroup.groupLabel), dynGroup.totalLabel || "Total"];
      const row2 = ["", ...columns.map(() => ""), ...groupCols, ""];
      const sampleRow = [1, ...columns.map((c) => (c.type === "select" ? c.options?.[0] || "" : c.placeholder || "")), ...groupCols.map(() => 0), 0];
      const ws = XLSX.utils.aoa_to_sheet([row1, row2, sampleRow]);
      ws["!merges"] = [
        { s: { r: 0, c: 0 }, e: { r: 1, c: 0 } },
        ...columns.map((_, i) => ({ s: { r: 0, c: i + 1 }, e: { r: 1, c: i + 1 } })),
        { s: { r: 0, c: 1 + columns.length + groupCols.length }, e: { r: 1, c: 1 + columns.length + groupCols.length } },
      ];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Template");
      XLSX.writeFile(wb, config.templateFileName || "Template_Tabel_Innanda.xlsx");
    } else {
      const headers = allCols.map((c) => c.label);
      const sample = allCols.map((c) =>
        c.type === "number" || c.type === "formula" ? 0 : c.type === "select" ? c.options?.[0] || "" : c.type === "status" ? c.matchText || "Sesuai" : c.placeholder || ""
      );
      const ws = XLSX.utils.aoa_to_sheet([headers, sample]);
      ws["!cols"] = allCols.map((c) => ({ wch: Math.max(14, Math.round((c.width || 130) / 7)) }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Template");
      XLSX.writeFile(wb, config.templateFileName || "Template_Tabel_Innanda.xlsx");
    }
  };

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadInfo(null);

    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const sheetName = wb.SheetNames[0];
      if (!sheetName) {
        setUploadInfo({ type: "error", text: "File Excel kosong." });
        return;
      }
      const matrix = XLSX.utils.sheet_to_json<any[]>(wb.Sheets[sheetName], { header: 1, defval: "" });
      if (!matrix.length) {
        setUploadInfo({ type: "error", text: "Sheet Excel tidak memiliki data." });
        return;
      }

      // Find header row matching at least 1 configured column label/alias
      const colMatchKeys = columns.map((c) => [
        normalizeHeader(c.label),
        normalizeHeader(c.key),
        ...(c.excelAliases || []).map(normalizeHeader),
      ]);

      let headerIdx = 0;
      let bestScore = -1;
      for (let i = 0; i < Math.min(matrix.length, 20); i++) {
        const normRow = matrix[i].map(normalizeHeader);
        let score = 0;
        for (const aliases of colMatchKeys) {
          if (normRow.some((cell) => cell && aliases.some((a) => cell === a || cell.includes(a)))) score++;
        }
        if (score > bestScore) {
          bestScore = score;
          headerIdx = i;
        }
      }

      const headerRow = matrix[headerIdx].map(normalizeHeader);
      const colIndices: Record<string, number> = {};
      columns.forEach((c, idx) => {
        const aliases = colMatchKeys[idx];
        let found = headerRow.findIndex((h) => h && aliases.includes(h));
        if (found === -1) found = headerRow.findIndex((h) => h && aliases.some((a) => a.length >= 3 && h.includes(a)));
        if (found >= 0) colIndices[c.key] = found;
      });

      let detectedGroupCols = [...groupCols];
      let groupColIndices: number[] = [];
      let dataStartIdx = headerIdx + 1;

      if (dynGroup) {
        const subRow = matrix[headerIdx + 1] ?? [];
        const matchedIdxList = Object.values(colIndices);
        const startVolCol = matchedIdxList.length > 0 ? Math.max(...matchedIdxList) + 1 : columns.length + 1;
        const colTotal = headerRow.findIndex((h) => h.includes("total"));
        const endVolCol = colTotal > startVolCol ? colTotal : matrix[headerIdx].length;
        const hasSub =
          headerIdx + 1 < matrix.length &&
          subRow.some((x) => String(x ?? "").trim() !== "") &&
          (colIndices[columns[0]?.key] === undefined || !String(subRow[colIndices[columns[0].key]] ?? "").trim());

        const newNames: string[] = [];
        for (let c = startVolCol; c < endVolCol; c++) {
          const topL = String(matrix[headerIdx][c] ?? "").trim();
          const subL = hasSub ? String(subRow[c] ?? "").trim() : "";
          if (normalizeHeader(topL).includes("total")) continue;
          if (topL || subL) {
            groupColIndices.push(c);
            const genericSub = !subL || normalizeHeader(subL) === "namalokasi";
            newNames.push(hasSub ? (genericSub ? `Lokasi ${groupColIndices.length}` : subL) : topL || `Lokasi ${groupColIndices.length}`);
          }
        }
        if (newNames.length > 0) {
          detectedGroupCols = newNames;
          setGroupCols(newNames);
        }
        dataStartIdx = headerIdx + (hasSub ? 2 : 1);
      }

      const parsedRows: Record<string, any>[] = [];
      for (let r = dataStartIdx; r < matrix.length; r++) {
        const rowArr = matrix[r];
        if (!rowArr || rowArr.every((v) => String(v ?? "").trim() === "")) continue;
        const obj: Record<string, any> = {};
        let anyText = false;
        let isTotalRow = false;
        for (const col of columns) {
          if (col.type === "formula" || col.type === "status") continue;
          const ci = colIndices[col.key];
          const rawVal = ci !== undefined ? rowArr[ci] : "";
          if (col.type === "number") {
            obj[col.key] = parseNumber(rawVal);
          } else {
            const s = String(rawVal ?? "").trim();
            if (/^(total|jumlah|grand\s*total|subtotal)\b/i.test(s)) isTotalRow = true;
            if (s) anyText = true;
            obj[col.key] = s || (col.type === "select" ? col.options?.[0] || "" : "");
          }
        }
        if (isTotalRow) continue;
        if (dynGroup) {
          obj._g = groupColIndices.map((ci) => parseNumber(rowArr[ci]));
          if (!anyText && obj._g.every((n: number) => n === 0)) continue;
        } else if (!anyText) {
          continue;
        }
        parsedRows.push(computeRow(obj, columns, detectedGroupCols.length));
      }

      if (parsedRows.length === 0) {
        setUploadInfo({ type: "error", text: `Tidak ditemukan baris data yang cocok pada sheet "${sheetName}". Gunakan "Download Template (.xlsx)" sebagai acuan header.` });
        return;
      }

      setRows(parsedRows);
      setUploadInfo({
        type: "success",
        text: `Berhasil membaca ${parsedRows.length} baris dari "${file.name}" (sheet: ${sheetName}). Cek preview di bawah sebelum submit.`,
      });
    } catch (err: any) {
      setUploadInfo({ type: "error", text: `Gagal membaca Excel: ${err?.message || "Format tidak valid."}` });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const cellInputStyle: React.CSSProperties = {
    width: "100%",
    boxSizing: "border-box",
    padding: "5px 7px",
    fontSize: 12,
    border: "1px solid #cbd5e1",
    borderRadius: 6,
    background: isReadOnly ? "#f8fafc" : "#ffffff",
    color: "#0f172a",
    outline: "none",
  };

  const thStyle: React.CSSProperties = {
    padding: "7px 8px",
    textAlign: "center",
    fontSize: 11,
    fontWeight: 700,
    color: "#1e293b",
    background: "#f1f5f9",
    border: "1px solid #cbd5e1",
    whiteSpace: "nowrap",
  };

  const tdStyle: React.CSSProperties = {
    padding: "5px 7px",
    border: "1px solid #e2e8f0",
    verticalAlign: "middle",
    fontSize: 12,
    color: "#0f172a",
  };

  const hasAnyTotal = columns.some((c) => c.total) || Boolean(dynGroup);

  const renderDataCell = (row: Record<string, any>, rowIdx: number, col: DynamicColumnDef) => {
    const val = row[col.key];
    const colRO = isReadOnly || Boolean(col.readOnly) || Boolean(config.readOnlyColumns?.includes(col.key));
    if (col.type === "formula") {
      const n = parseNumber(val);
      return (
        <td key={col.key} style={{ ...tdStyle, textAlign: "right", fontWeight: 700, color: n === 0 ? "#15803d" : n > 0 ? "#b45309" : "#b91c1c" }}>
          {n.toLocaleString("id-ID")}
        </td>
      );
    }
    if (col.type === "status") {
      const isMatch = val === (col.matchText || "Sesuai");
      return (
        <td key={col.key} style={{ ...tdStyle, textAlign: "center" }}>
          <span
            style={{
              display: "inline-block",
              padding: "3px 8px",
              borderRadius: 999,
              fontSize: 11,
              fontWeight: 600,
              background: isMatch ? "#dcfce7" : "#fef3c7",
              color: isMatch ? "#166534" : "#92400e",
              whiteSpace: "nowrap",
            }}
          >
            {val}
          </span>
        </td>
      );
    }
    if (col.type === "number") {
      const n = parseNumber(val);
      return (
        <td key={col.key} style={{ ...tdStyle, textAlign: "right" }}>
          {colRO ? (
            <span>{n.toLocaleString("id-ID")}</span>
          ) : (
            <input
              type="number"
              step="any"
              value={n}
              onChange={(e) => updateCell(rowIdx, col.key, parseFloat(e.target.value) || 0)}
              style={{ ...cellInputStyle, textAlign: "right" }}
            />
          )}
        </td>
      );
    }
    if (col.type === "select") {
      const opts = col.options || [];
      return (
        <td key={col.key} style={tdStyle}>
          {colRO ? (
            <span>{val || "-"}</span>
          ) : (
            <select value={opts.includes(val) ? val : opts[0] || ""} onChange={(e) => updateCell(rowIdx, col.key, e.target.value)} style={cellInputStyle}>
              {opts.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          )}
        </td>
      );
    }
    return (
      <td key={col.key} style={tdStyle}>
        {colRO ? (
          <span>{val || "-"}</span>
        ) : (
          <input
            type="text"
            value={val ?? ""}
            placeholder={col.placeholder || ""}
            onChange={(e) => updateCell(rowIdx, col.key, e.target.value)}
            style={cellInputStyle}
          />
        )}
      </td>
    );
  };

  return (
    <div
      style={{
        width: "100%",
        maxWidth: "100%",
        minWidth: 0,
        overflow: "hidden",
        background: "#ffffff",
        border: "1px solid #e2e8f0",
        borderRadius: 10,
        padding: 14,
        boxSizing: "border-box",
        fontFamily: "Inter, system-ui, -apple-system, sans-serif",
      }}
    >
      {/* Header & Toolbar */}
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 10 }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 600, color: "#0f172a" }}>
            {labelText}
            {isRequired && !isReadOnly ? <span style={{ color: "#dc2626", marginLeft: 4 }}>*</span> : null}
          </div>
          {config.subtitle && <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>{config.subtitle}</div>}
        </div>

        {!isReadOnly && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
            {config.enableExcel && (
              <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" onChange={handleExcelUpload} style={{ display: "none" }} />
            )}
            {config.enableTemplate && (
              <button
                type="button"
                onClick={handleDownloadTemplate}
                style={{ padding: "6px 10px", fontSize: 12, fontWeight: 500, color: "#334155", background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: 6, cursor: "pointer" }}
              >
                Download Template (.xlsx)
              </button>
            )}
            {config.enableExcel && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                style={{ padding: "6px 12px", fontSize: 12, fontWeight: 600, color: "#ffffff", background: "#059669", border: "none", borderRadius: 6, cursor: "pointer" }}
              >
                Upload Excel (.xlsx)
              </button>
            )}
            {dynGroup?.allowAddRemove && (
              <button
                type="button"
                onClick={addGroupCol}
                style={{ padding: "6px 10px", fontSize: 12, fontWeight: 600, color: "#1d4ed8", background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 6, cursor: "pointer" }}
              >
                + Tambah {dynGroup.groupLabel}
              </button>
            )}
            {canAddRemoveRows && (
              <button
                type="button"
                onClick={addRow}
                style={{ padding: "6px 12px", fontSize: 12, fontWeight: 600, color: "#ffffff", background: "#2563eb", border: "none", borderRadius: 6, cursor: "pointer" }}
              >
                + Tambah Baris
              </button>
            )}
          </div>
        )}
      </div>

      {/* Upload Banner */}
      {uploadInfo && (
        <div
          style={{
            marginBottom: 10,
            padding: "8px 10px",
            borderRadius: 6,
            fontSize: 12,
            background: uploadInfo.type === "success" ? "#ecfdf5" : "#fef2f2",
            border: `1px solid ${uploadInfo.type === "success" ? "#a7f3d0" : "#fecaca"}`,
            color: uploadInfo.type === "success" ? "#065f46" : "#b91c1c",
          }}
        >
          {uploadInfo.text}
        </div>
      )}

      {/* Table */}
      <div style={{ width: "100%", overflowX: "auto", border: "1px solid #cbd5e1", borderRadius: 8 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 640 }}>
          <thead>
            <tr>
              <th rowSpan={dynGroup ? 2 : 1} style={{ ...thStyle, width: 38 }}>No</th>
              {beforeGroupCols.map((col) => (
                <th key={col.key} rowSpan={dynGroup ? 2 : 1} style={{ ...thStyle, minWidth: col.width || 110, background: col.headerBg || thStyle.background }}>
                  {col.label}
                </th>
              ))}
              {dynGroup &&
                groupCols.map((_, gi) => (
                  <th key={`gh-${gi}`} style={{ ...thStyle, minWidth: 105, background: "#e2e8f0" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 4 }}>
                      <span>{dynGroup.groupLabel}</span>
                      {!isReadOnly && !config.readOnlyGroup && dynGroup.allowAddRemove && groupCols.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeGroupCol(gi)}
                          style={{ padding: "0 4px", fontSize: 11, color: "#dc2626", background: "transparent", border: "none", cursor: "pointer" }}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </th>
                ))}
              {dynGroup && (
                <th rowSpan={2} style={{ ...thStyle, width: 105, background: "#fef9c3", color: "#854d0e" }}>
                  {dynGroup.totalLabel || "Total"}
                </th>
              )}
              {afterGroupCols.map((col) => (
                <th key={col.key} rowSpan={dynGroup ? 2 : 1} style={{ ...thStyle, minWidth: col.width || 110, background: col.headerBg || thStyle.background }}>
                  {col.label}
                </th>
              ))}
              {canAddRemoveRows && <th rowSpan={dynGroup ? 2 : 1} style={{ ...thStyle, width: 44 }}>Aksi</th>}
            </tr>
            {dynGroup && (
              <tr>
                {groupCols.map((gName, gi) => (
                  <th key={`gs-${gi}`} style={{ ...thStyle, padding: "4px 6px", background: "#f8fafc" }}>
                    {isReadOnly || config.readOnlyGroup ? (
                      <span style={{ fontWeight: 600, fontSize: 11 }}>{gName}</span>
                    ) : (
                      <input
                        type="text"
                        value={gName}
                        onChange={(e) => renameGroupCol(gi, e.target.value)}
                        style={{ ...cellInputStyle, fontSize: 11, fontWeight: 600, textAlign: "center", padding: "4px 6px" }}
                      />
                    )}
                  </th>
                ))}
              </tr>
            )}
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={1 + columns.length + (dynGroup ? groupCols.length + 1 : 0) + (canAddRemoveRows ? 1 : 0)} style={{ ...tdStyle, textAlign: "center", color: "#64748b", padding: 16 }}>
                  Belum ada data. Klik &ldquo;Upload Excel&rdquo; atau &ldquo;+ Tambah Baris&rdquo;.
                </td>
              </tr>
            ) : (
              rows.map((row, rowIdx) => {
                const gRowSum = dynGroup ? (row._g || []).reduce((a: number, b: number) => a + parseNumber(b), 0) : 0;
                return (
                  <tr key={rowIdx} style={{ background: rowIdx % 2 === 0 ? "#ffffff" : "#f8fafc" }}>
                    <td style={{ ...tdStyle, textAlign: "center", color: "#64748b", fontWeight: 500 }}>{rowIdx + 1}</td>
                    {beforeGroupCols.map((col) => renderDataCell(row, rowIdx, col))}
                    {dynGroup &&
                      groupCols.map((_, gi) => {
                        const v = parseNumber(row._g?.[gi]);
                        const grpRO = isReadOnly || Boolean(config.readOnlyGroup);
                        return (
                          <td key={`gc-${gi}`} style={{ ...tdStyle, textAlign: "right" }}>
                            {grpRO ? (
                              <span style={{ color: v === 0 ? "#94a3b8" : "#0f172a" }}>{v === 0 ? "-" : v.toLocaleString("id-ID")}</span>
                            ) : (
                              <input
                                type="number"
                                min={0}
                                step="any"
                                value={v === 0 ? "" : v}
                                placeholder="-"
                                onChange={(e) => updateGroupCell(rowIdx, gi, parseFloat(e.target.value) || 0)}
                                style={{ ...cellInputStyle, textAlign: "right" }}
                              />
                            )}
                          </td>
                        );
                      })}
                    {dynGroup && (
                      <td style={{ ...tdStyle, textAlign: "right", fontWeight: 700, background: "#fefce8", color: gRowSum === 0 ? "#94a3b8" : "#854d0e" }}>
                        {gRowSum === 0 ? "-" : gRowSum.toLocaleString("id-ID")}
                      </td>
                    )}
                    {afterGroupCols.map((col) => renderDataCell(row, rowIdx, col))}
                    {canAddRemoveRows && (
                      <td style={{ ...tdStyle, textAlign: "center" }}>
                        <button
                          type="button"
                          onClick={() => removeRow(rowIdx)}
                          style={{ padding: "4px 8px", fontSize: 12, color: "#dc2626", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 6, cursor: "pointer" }}
                        >
                          ×
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
          {hasAnyTotal && (
            <tfoot>
              <tr style={{ background: "#f1f5f9", fontWeight: 700 }}>
                <td style={{ ...tdStyle, borderTop: "2px solid #cbd5e1", textAlign: "center" }}>Σ</td>
                {beforeGroupCols.map((col, ci) => (
                  <td key={`ft-${col.key}`} style={{ ...tdStyle, borderTop: "2px solid #cbd5e1", textAlign: col.total ? "right" : "left" }}>
                    {col.total ? (summary.colTotals[col.key] ?? 0).toLocaleString("id-ID") : ci === 0 ? `Total (${rows.length} baris)` : ""}
                  </td>
                ))}
                {dynGroup &&
                  summary.groupTotals.map((gt, gi) => (
                    <td key={`fgt-${gi}`} style={{ ...tdStyle, borderTop: "2px solid #cbd5e1", textAlign: "right" }}>
                      {gt === 0 ? "-" : gt.toLocaleString("id-ID")}
                    </td>
                  ))}
                {dynGroup && (
                  <td style={{ ...tdStyle, borderTop: "2px solid #cbd5e1", textAlign: "right", background: "#fef08a", color: "#713f12" }}>
                    {summary.grandGroupTotal === 0 ? "-" : summary.grandGroupTotal.toLocaleString("id-ID")}
                  </td>
                )}
                {afterGroupCols.map((col) => (
                  <td key={`fta-${col.key}`} style={{ ...tdStyle, borderTop: "2px solid #cbd5e1", textAlign: col.total ? "right" : "left" }}>
                    {col.total ? (summary.colTotals[col.key] ?? 0).toLocaleString("id-ID") : ""}
                  </td>
                ))}
                {canAddRemoveRows && <td style={{ ...tdStyle, borderTop: "2px solid #cbd5e1" }} />}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* Footer Metadata */}
      <div style={{ marginTop: 6, display: "flex", justifyContent: "space-between", fontSize: 11, color: "#64748b" }}>
        <span>{rows.length} baris data</span>
        <span>Payload: {summary.charCount.toLocaleString("id-ID")} char ({summary.chunks.length} chunk)</span>
      </div>

      {validationError && (
        <div style={{ marginTop: 8, padding: "8px 10px", borderRadius: 6, background: "#fef2f2", border: "1px solid #fecaca", color: "#b91c1c", fontSize: 12 }}>
          {validationError}
        </div>
      )}
    </div>
  );
}
