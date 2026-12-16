import React, { useEffect, useMemo, useState } from "react";
import DynamicTableField, { DynamicColumnDef, DynamicTableConfig } from "../mfe/DynamicTableField";

export const PRESET_MASTER_SLUG = "Master-Preset-Tabel-MFE-Iy302";
export const PRESET_TENANT_ID = "87";
export const PRESET_API_PATH = `/api/v1/probis/masterdata/${PRESET_TENANT_ID}/${PRESET_MASTER_SLUG}/records`;

interface PresetRecord {
  id?: string | number;
  kode_preset: string;
  nama_preset: string;
  deskripsi: string;
  status: "Aktif" | "Nonaktif";
  konfigurasi_json: string;
}

function parseJwtExp(jwt: string): number | null {
  try {
    const payload = JSON.parse(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    const typ = String(payload?.typ || "").toLowerCase();
    if (typ && typ !== "bearer") return null;
    const exp = typeof payload?.exp === "number" ? payload.exp : 0;
    if (exp > 0 && exp * 1000 < Date.now() - 300000) return null;
    return exp;
  } catch {
    return null;
  }
}

export function collectValidJwts(rawProps?: any): string[] {
  const jwtRe = /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g;
  const scored = new Map<string, number>();
  const add = (tok: string) => {
    const exp = parseJwtExp(tok);
    if (exp !== null) scored.set(tok, exp);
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
  return Array.from(scored.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([tok]) => tok);
}

export function detectTenant(rawProps?: any): string {
  const fromProps = rawProps?.alurkerjaParams?.activeTenant || rawProps?.activeTenant;
  if (fromProps) return String(fromProps);
  try {
    const segs = window.location.pathname.split("/").filter(Boolean);
    if (segs[0] === "studio" && segs[1]) return segs[1];
    if (segs[0] && segs[0] !== "app" && segs[0] !== "api") return segs[0];
  } catch {}
  return "innandadev";
}

export async function apiFetch(
  url: string,
  options: RequestInit = {},
  rawProps?: any
): Promise<Response> {
  const tenant = detectTenant(rawProps);
  const baseHeaders: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
    "x-active-tenant": tenant,
    ...((options.headers as Record<string, string>) || {}),
  };
  const tokens = collectValidJwts(rawProps);
  let lastRes: Response | null = null;
  for (const tok of tokens) {
    const res = await fetch(url, {
      ...options,
      credentials: "include",
      headers: { ...baseHeaders, Authorization: `Bearer ${tok}` },
    });
    if (res.status !== 401) return res;
    lastRes = res;
  }
  const res = await fetch(url, { ...options, credentials: "include", headers: baseHeaders });
  return res.ok ? res : lastRes || res;
}

const HEADER_COLORS = [
  { label: "Default", value: "" },
  { label: "Kuning (Logistik)", value: "#fef08a" },
  { label: "Hijau (Procurement)", value: "#dcfce7" },
  { label: "Biru (Admin)", value: "#dbeafe" },
  { label: "Oranye", value: "#ffedd5" },
];

function slugifyKey(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
}

function PencilIcon({ color }: { color: string }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#dc2626" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
      <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
    </svg>
  );
}

function CopyIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

function RefreshIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="23 4 23 10 17 10" />
      <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  );
}

function SlidersIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="4" y1="21" x2="4" y2="14" />
      <line x1="4" y1="10" x2="4" y2="3" />
      <line x1="12" y1="21" x2="12" y2="12" />
      <line x1="12" y1="8" x2="12" y2="3" />
      <line x1="20" y1="21" x2="20" y2="16" />
      <line x1="20" y1="12" x2="20" y2="3" />
      <line x1="1" y1="14" x2="7" y2="14" />
      <line x1="9" y1="8" x2="15" y2="8" />
      <line x1="17" y1="16" x2="23" y2="16" />
    </svg>
  );
}

function defaultCols(): DynamicColumnDef[] {
  return [
    { key: "designator", label: "DESIGNATOR", type: "text", width: 150, readOnly: false },
    { key: "uraian", label: "URAIAN", type: "text", width: 210, readOnly: false },
    { key: "qty", label: "QTY", type: "number", total: true, width: 110, readOnly: false },
  ];
}

// AlurKerja v2 Design Tokens
const AK = {
  primary: "#0070f3",
  primarySoft: "#eff6ff",
  primaryBorder: "#93c5fd",
  text: "#111827",
  textSecondary: "#4b5563",
  textMuted: "#6b7280",
  border: "#e5e7eb",
  borderInput: "#d1d5db",
  bgSubtle: "#f9fafb",
  bgCard: "#ffffff",
  green: "#16a34a",
  greenSoft: "#f0fdf4",
  greenBorder: "#bbf7d0",
};

export default function TablePresetBuilderPage(rawProps: any) {
  const [records, setRecords] = useState<PresetRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [selectedId, setSelectedId] = useState<string | number | "NEW">("NEW");
  const [kodePreset, setKodePreset] = useState("");
  const [kodeAutoSynced, setKodeAutoSynced] = useState(true);
  const [namaPreset, setNamaPreset] = useState("");
  const [deskripsi, setDeskripsi] = useState("");
  const [status, setStatus] = useState<"Aktif" | "Nonaktif">("Aktif");

  const [tableTitle, setTableTitle] = useState("");
  const [useGroup, setUseGroup] = useState(false);
  const [groupLabel, setGroupLabel] = useState("Volume");
  const [groupDefaults, setGroupDefaults] = useState(
    "NAMA LOKASI 1, NAMA LOKASI 2, NAMA LOKASI 3, NAMA LOKASI 4, NAMA LOKASI 5, NAMA LOKASI 6"
  );
  const [groupTotalLabel, setGroupTotalLabel] = useState("Total Volume");
  const [readOnlyGroup, setReadOnlyGroup] = useState(false);
  const [syncCol, setSyncCol] = useState("");
  const [syncTarget, setSyncTarget] = useState("");
  const [columns, setColumns] = useState<DynamicColumnDef[]>(defaultCols());

  const [copiedCode, setCopiedCode] = useState(false);
  const [showCatalogPanel, setShowCatalogPanel] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState("");
  const [copyFromPreset, setCopyFromPreset] = useState("");
  const [showAdvancedSync, setShowAdvancedSync] = useState(false);
  const [activeTab, setActiveTab] = useState<"editor" | "preview">("editor");
  const [expandedColIdx, setExpandedColIdx] = useState<Record<number, boolean>>({});

  const existingColumnCatalog = useMemo(() => {
    const map = new Map<string, { col: DynamicColumnDef; usedIn: string[] }>();
    for (const rec of records) {
      try {
        const cfg: DynamicTableConfig = JSON.parse(rec.konfigurasi_json || "{}");
        for (const c of cfg.columns || []) {
          if (!c?.key) continue;
          const prev = map.get(c.key);
          if (prev) {
            if (!prev.usedIn.includes(rec.kode_preset)) prev.usedIn.push(rec.kode_preset);
          } else {
            map.set(c.key, { col: { ...c }, usedIn: [rec.kode_preset] });
          }
        }
      } catch {}
    }
    return Array.from(map.values());
  }, [records]);

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return existingColumnCatalog;
    return existingColumnCatalog.filter(
      ({ col, usedIn }) =>
        col.key.toLowerCase().includes(q) ||
        (col.label || "").toLowerCase().includes(q) ||
        usedIn.some((u) => u.toLowerCase().includes(q))
    );
  }, [existingColumnCatalog, catalogSearch]);

  const numericColumnKeys = useMemo(() => {
    const list: { key: string; label: string }[] = [];
    if (useGroup) list.push({ key: "SUM_GROUP", label: `Total ${groupLabel || "Volume"}` });
    for (const c of columns) {
      if ((c.type === "number" || c.type === "formula") && c.key.trim()) {
        list.push({ key: c.key.trim(), label: c.label || c.key });
      }
    }
    return list;
  }, [columns, useGroup, groupLabel]);

  const addFromCatalog = (col: DynamicColumnDef, asDisabled: boolean) => {
    if (columns.some((c) => c.key === col.key)) {
      setNotice({ type: "err", text: `Kolom dengan ID "${col.key}" sudah ada di preset ini.` });
      return;
    }
    setNotice(null);
    setColumns((prev) => [...prev, { ...col, readOnly: asDisabled }]);
  };

  const cloneColsFromPreset = (sourceCode: string, lockAll: boolean) => {
    const rec = records.find((r) => r.kode_preset === sourceCode);
    if (!rec) return;
    try {
      const cfg: DynamicTableConfig = JSON.parse(rec.konfigurasi_json || "{}");
      const imported = (cfg.columns || []).map((c) => ({
        ...c,
        readOnly: lockAll ? true : Boolean(c.readOnly),
      }));
      setColumns(imported);
      if (cfg.dynamicGroup) {
        setUseGroup(true);
        setGroupLabel(cfg.dynamicGroup.groupLabel || "Volume");
        setGroupDefaults((cfg.dynamicGroup.defaultColumns || []).join(", "));
        setGroupTotalLabel(cfg.dynamicGroup.totalLabel || "Total Volume");
        setReadOnlyGroup(lockAll ? true : Boolean(cfg.readOnlyGroup));
      }
      setNotice({
        type: "ok",
        text: `${imported.length} kolom disalin dari "${sourceCode}" (${lockAll ? "semua Disabled" : "sesuai asli"}).`,
      });
    } catch {}
  };

  const copyKodePreset = () => {
    if (!kodePreset.trim()) return;
    try {
      navigator.clipboard?.writeText(kodePreset.trim());
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1500);
    } catch {}
  };

  const apiBase = useMemo(() => {
    try {
      return window.location.origin;
    } catch {
      return "https://javan.alurkerja.com";
    }
  }, []);

  const loadIntoEditor = (rec: PresetRecord) => {
    setSelectedId(rec.id ?? "NEW");
    setKodePreset(rec.kode_preset || "");
    setKodeAutoSynced(false);
    setNamaPreset(rec.nama_preset || "");
    setDeskripsi(rec.deskripsi || "");
    setStatus(rec.status === "Nonaktif" ? "Nonaktif" : "Aktif");
    setExpandedColIdx({});
    setNotice(null);
    try {
      const cfg: DynamicTableConfig = JSON.parse(rec.konfigurasi_json || "{}");
      setTableTitle(cfg.title || rec.nama_preset || "");
      const roSet = new Set(cfg.readOnlyColumns || []);
      const cols = (cfg.columns || []).map((c) => ({
        ...c,
        readOnly: Boolean(c.readOnly || roSet.has(c.key)),
      }));
      setColumns(cols.length > 0 ? cols : defaultCols());
      if (cfg.dynamicGroup) {
        setUseGroup(true);
        setGroupLabel(cfg.dynamicGroup.groupLabel || "Volume");
        setGroupDefaults((cfg.dynamicGroup.defaultColumns || []).join(", "));
        setGroupTotalLabel(cfg.dynamicGroup.totalLabel || "Total Volume");
        setReadOnlyGroup(Boolean(cfg.readOnlyGroup));
      } else {
        setUseGroup(false);
        setReadOnlyGroup(false);
      }
      const sync = Array.isArray(cfg.syncTotalToField) ? cfg.syncTotalToField[0] : cfg.syncTotalToField;
      setSyncCol(sync?.columnKey || "");
      setSyncTarget(sync?.targetField || "");
      setShowAdvancedSync(Boolean(sync?.columnKey || sync?.targetField));
    } catch {
      setColumns(defaultCols());
      setUseGroup(false);
      setShowAdvancedSync(false);
    }
  };

  const fetchRecords = async () => {
    setLoading(true);
    setNotice(null);
    try {
      const res = await apiFetch(
        `${apiBase}${PRESET_API_PATH}?paginated=true&page=0&size=100&order=desc&orderBy=created_at`,
        { method: "GET" },
        rawProps
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const rawList = json?.data?.content || json?.data?.data || json?.data?.records || json?.data || [];
      const parsed: PresetRecord[] = (Array.isArray(rawList) ? rawList : []).map((row: any) => {
        const d = row?.data && typeof row.data === "object" ? row.data : row || {};
        return {
          id: row?.id ?? d?.id,
          kode_preset: d.kode_preset || "",
          nama_preset: d.nama_preset || "",
          deskripsi: d.deskripsi || "",
          status: d.status === "Nonaktif" ? "Nonaktif" : "Aktif",
          konfigurasi_json: d.konfigurasi_json || "{}",
        };
      });
      setRecords(parsed);
      if (parsed.length > 0 && selectedId === "NEW" && !kodePreset) {
        loadIntoEditor(parsed[0]);
      }
    } catch (e: any) {
      setNotice({ type: "err", text: `Gagal memuat Master Preset: ${e?.message || e}` });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecords();
  }, []);

  const builtConfig: DynamicTableConfig = useMemo(() => {
    const cfg: DynamicTableConfig = {
      title: tableTitle || namaPreset || "Tabel Dinamis",
      readOnlyGroup: useGroup ? readOnlyGroup : false,
      columns: columns.map((c) => ({
        ...c,
        total: c.type === "number" || c.type === "formula" ? c.total !== false : false,
      })),
    };
    if (useGroup) {
      const defs = groupDefaults
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
      cfg.dynamicGroup = {
        groupLabel: groupLabel || "Volume",
        defaultColumns: defs.length > 0 ? defs : ["NAMA LOKASI 1"],
        allowAddRemove: !readOnlyGroup,
        totalLabel: groupTotalLabel || "Total Volume",
        totalKey: "_gt",
      };
    }
    if (syncCol.trim() && syncTarget.trim()) {
      cfg.syncTotalToField = { columnKey: syncCol.trim(), targetField: syncTarget.trim() };
    }
    return cfg;
  }, [tableTitle, namaPreset, useGroup, groupLabel, groupDefaults, groupTotalLabel, readOnlyGroup, columns, syncCol, syncTarget]);

  const startNew = () => {
    setSelectedId("NEW");
    setKodePreset("");
    setKodeAutoSynced(true);
    setNamaPreset("");
    setDeskripsi("");
    setStatus("Aktif");
    setTableTitle("");
    setUseGroup(false);
    setReadOnlyGroup(false);
    setSyncCol("");
    setSyncTarget("");
    setShowAdvancedSync(false);
    setColumns(defaultCols());
    setExpandedColIdx({});
    setActiveTab("editor");
    setNotice(null);
  };

  const addColumn = () => {
    const idx = columns.length + 1;
    setColumns((prev) => [
      ...prev,
      {
        key: `kolom_${idx}`,
        label: `Kolom ${idx}`,
        type: "text",
        width: 140,
        readOnly: false,
        position: useGroup ? "afterGroup" : "beforeGroup",
      },
    ]);
  };

  const updateCol = (idx: number, patch: Partial<DynamicColumnDef>) => {
    setColumns((prev) =>
      prev.map((c, i) => {
        if (i !== idx) return c;
        const next = { ...c, ...patch };
        if (
          patch.label !== undefined &&
          patch.key === undefined &&
          /^(kolom|col)_\d+$/.test(c.key)
        ) {
          const suggested = slugifyKey(patch.label);
          if (suggested && !prev.some((other, oi) => oi !== idx && other.key === suggested)) {
            next.key = suggested;
          }
        }
        return next;
      })
    );
  };

  const appendFormulaToken = (idx: number, token: string) => {
    const curr = columns[idx]?.formula || "";
    const sep = curr.trim() ? " " : "";
    updateCol(idx, { formula: `${curr.trim()}${sep}${token}` });
  };

  const toggleColEditable = (idx: number) => {
    setColumns((prev) => prev.map((c, i) => (i === idx ? { ...c, readOnly: !c.readOnly } : c)));
  };

  const removeCol = (idx: number) => {
    setColumns((prev) => prev.filter((_, i) => i !== idx));
  };

  const moveCol = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= columns.length) return;
    setColumns((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const handleSave = async () => {
    if (!kodePreset.trim() || !namaPreset.trim()) {
      setNotice({ type: "err", text: "Nama Preset dan Kode Preset wajib diisi." });
      return;
    }
    const keys = columns.map((c) => c.key.trim());
    if (keys.some((k) => !k)) {
      setNotice({ type: "err", text: "Setiap kolom wajib memiliki ID Kolom (Key)." });
      return;
    }
    const dup = keys.find((k, i) => keys.indexOf(k) !== i);
    if (dup) {
      setNotice({ type: "err", text: `ID Kolom "${dup}" duplikat. Setiap kolom harus unik.` });
      return;
    }

    setSaving(true);
    setNotice(null);
    const flatBody = {
      kode_preset: kodePreset.trim(),
      nama_preset: namaPreset.trim(),
      deskripsi: deskripsi.trim(),
      status,
      konfigurasi_json: JSON.stringify(builtConfig),
    };
    try {
      const isEdit = selectedId !== "NEW" && selectedId !== undefined && selectedId !== null;
      const url = isEdit
        ? `${apiBase}${PRESET_API_PATH}/${selectedId}`
        : `${apiBase}${PRESET_API_PATH}`;
      let res = await apiFetch(
        url,
        { method: isEdit ? "PUT" : "POST", body: JSON.stringify(flatBody) },
        rawProps
      );
      if (!res.ok && (res.status === 400 || res.status === 422)) {
        res = await apiFetch(
          url,
          { method: isEdit ? "PUT" : "POST", body: JSON.stringify({ data: flatBody }) },
          rawProps
        );
      }
      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        throw new Error(`HTTP ${res.status} ${txt.slice(0, 160)}`);
      }
      try {
        window.dispatchEvent(new Event("innanda_presets_updated"));
      } catch {}
      setNotice({
        type: "ok",
        text: `Preset "${kodePreset.trim()}" tersimpan. Panggil di Form Builder: Configuration → preset = ${kodePreset.trim()}.`,
      });
      await fetchRecords();
    } catch (e: any) {
      setNotice({ type: "err", text: `Gagal menyimpan: ${e?.message || e}` });
    } finally {
      setSaving(false);
    }
  };

  // Native AlurKerja v2 Rounded Control Styles
  const inpS: React.CSSProperties = {
    width: "100%",
    height: 36,
    boxSizing: "border-box",
    padding: "0 12px",
    fontSize: 13,
    border: `1px solid ${AK.borderInput}`,
    borderRadius: 10,
    background: AK.bgCard,
    color: AK.text,
    outline: "none",
  };

  const labelS: React.CSSProperties = {
    display: "block",
    fontSize: 12,
    fontWeight: 500,
    color: AK.textSecondary,
    marginBottom: 5,
  };

  const btnSecondary: React.CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    height: 36,
    padding: "0 16px",
    borderRadius: 9999,
    border: `1px solid ${AK.borderInput}`,
    background: AK.bgCard,
    color: AK.text,
    fontSize: 12.5,
    fontWeight: 500,
    cursor: "pointer",
    whiteSpace: "nowrap",
  };

  const btnPrimary: React.CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    height: 36,
    padding: "0 18px",
    borderRadius: 9999,
    border: "none",
    background: AK.primary,
    color: "#ffffff",
    fontSize: 12.5,
    fontWeight: 600,
    cursor: "pointer",
    whiteSpace: "nowrap",
  };

  const previewKey = useMemo(() => JSON.stringify(builtConfig), [builtConfig]);
  const editableCount = columns.filter((c) => !c.readOnly).length;
  const lockedCount = columns.length - editableCount;

  return (
    <div
      style={{
        fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
        color: AK.text,
        width: "100%",
        maxWidth: "100%",
        boxSizing: "border-box",
        overflowX: "hidden",
      }}
    >
      {/* Datalist for instant column ID autocomplete */}
      <datalist id="innanda-col-id-catalog">
        {existingColumnCatalog.map(({ col }) => (
          <option key={col.key} value={col.key}>
            {col.label}
          </option>
        ))}
      </datalist>

      {/* Single Cohesive AlurKerja Surface Card (No duplicate H2 title — External Page header already renders title) */}
      <div
        style={{
          border: `1px solid ${AK.border}`,
          borderRadius: 16,
          background: AK.bgCard,
          overflow: "hidden",
        }}
      >
        {/* Top Action Toolbar (AlurKerja Style) */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 10,
            padding: "14px 18px",
            borderBottom: `1px solid ${AK.border}`,
            background: AK.bgSubtle,
          }}
        >
          {/* Left: Mode Tabs (Konfigurasi vs Preview Live) */}
          <div style={{ display: "inline-flex", background: "#e5e7eb", padding: 3, borderRadius: 9999, gap: 2 }}>
            <button
              type="button"
              onClick={() => setActiveTab("editor")}
              style={{
                padding: "6px 15px",
                borderRadius: 9999,
                border: "none",
                fontSize: 12.5,
                fontWeight: 600,
                cursor: "pointer",
                background: activeTab === "editor" ? "#ffffff" : "transparent",
                color: activeTab === "editor" ? AK.text : AK.textSecondary,
                boxShadow: activeTab === "editor" ? "0 1px 3px rgba(0,0,0,0.08)" : "none",
              }}
            >
              Konfigurasi ({columns.length} Kolom)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("preview")}
              style={{
                padding: "6px 15px",
                borderRadius: 9999,
                border: "none",
                fontSize: 12.5,
                fontWeight: 600,
                cursor: "pointer",
                background: activeTab === "preview" ? "#ffffff" : "transparent",
                color: activeTab === "preview" ? AK.text : AK.textSecondary,
                boxShadow: activeTab === "preview" ? "0 1px 3px rgba(0,0,0,0.08)" : "none",
              }}
            >
              Preview Live Tabel
            </button>
          </div>

          {/* Right: Native Action Buttons */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <button type="button" onClick={fetchRecords} style={btnSecondary}>
              <RefreshIcon />
              Refresh
            </button>
            <button type="button" onClick={startNew} style={btnSecondary}>
              <PlusIcon />
              Preset Baru
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              style={{ ...btnPrimary, opacity: saving ? 0.7 : 1 }}
            >
              {saving ? "Menyimpan..." : "Simpan Perubahan"}
            </button>
          </div>
        </div>

        {/* Preset Selector Strip */}
        <div
          style={{
            padding: "10px 16px",
            borderBottom: `1px solid ${AK.border}`,
            background: AK.bgCard,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: AK.textSecondary }}>
              Daftar Preset ({records.length})
            </span>
            <span style={{ fontSize: 11.5, color: AK.textMuted }}>
              {selectedId === "NEW" ? "Membuat preset baru" : `Aktif: ${kodePreset}`}
            </span>
          </div>
          {loading ? (
            <div style={{ fontSize: 12.5, color: AK.textMuted, padding: "4px 0" }}>Memuat preset...</div>
          ) : records.length === 0 ? (
            <div style={{ fontSize: 12.5, color: AK.textMuted, padding: "4px 0" }}>Belum ada preset tersimpan.</div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(205px, 1fr))", gap: 8 }}>
              {records.map((rec) => {
                const active = String(rec.id) === String(selectedId);
                return (
                  <button
                    key={String(rec.id || rec.kode_preset)}
                    type="button"
                    title={`${rec.nama_preset} (${rec.kode_preset})`}
                    onClick={() => loadIntoEditor(rec)}
                    style={{
                      width: "100%",
                      minWidth: 0,
                      boxSizing: "border-box",
                      textAlign: "left",
                      padding: "8px 12px",
                      borderRadius: 12,
                      border: `1px solid ${active ? AK.primary : AK.border}`,
                      background: active ? AK.primarySoft : AK.bgCard,
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      overflow: "hidden",
                    }}
                  >
                    <span
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: 999,
                        background: rec.status === "Nonaktif" ? "#9ca3af" : AK.green,
                        flexShrink: 0,
                      }}
                    />
                    <div style={{ minWidth: 0, flex: 1, overflow: "hidden" }}>
                      <div
                        style={{
                          fontSize: 12.5,
                          fontWeight: active ? 600 : 500,
                          color: AK.text,
                          lineHeight: 1.3,
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {rec.nama_preset}
                      </div>
                      <div
                        style={{
                          fontSize: 11,
                          color: active ? AK.primary : AK.textMuted,
                          fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {rec.kode_preset}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Feedback Alert */}
        {notice && (
          <div
            style={{
              margin: "12px 16px 0",
              padding: "9px 12px",
              borderRadius: 6,
              fontSize: 12.5,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 10,
              background: notice.type === "ok" ? AK.greenSoft : "#fef2f2",
              border: `1px solid ${notice.type === "ok" ? AK.greenBorder : "#fecaca"}`,
              color: notice.type === "ok" ? "#166534" : "#b91c1c",
            }}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              style={{ border: "none", background: "transparent", cursor: "pointer", fontWeight: 600, color: "inherit", fontSize: 15, lineHeight: 1 }}
            >
              ×
            </button>
          </div>
        )}

        {/* TAB 1: EDITOR */}
        {activeTab === "editor" && (
          <div style={{ padding: 16 }}>
            {/* Section 1: Informasi Preset */}
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: AK.text, marginBottom: 10 }}>
                Informasi Preset
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12, marginBottom: 10 }}>
                <div>
                  <label style={labelS}>Nama Preset *</label>
                  <input
                    value={namaPreset}
                    onChange={(e) => {
                      const v = e.target.value;
                      setNamaPreset(v);
                      if (selectedId === "NEW" && kodeAutoSynced) setKodePreset(slugifyKey(v));
                    }}
                    placeholder="Contoh: BOQ Logistik Tahap 2"
                    style={inpS}
                  />
                </div>
                <div>
                  <label style={labelS}>Kode Preset (ID Form BPMN) *</label>
                  <div style={{ display: "flex", gap: 6 }}>
                    <input
                      value={kodePreset}
                      onChange={(e) => {
                        setKodePreset(e.target.value);
                        setKodeAutoSynced(false);
                      }}
                      placeholder="dokumen_boq_logistik"
                      style={{ ...inpS, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", color: AK.primary, fontWeight: 600, minWidth: 0 }}
                    />
                    <button
                      type="button"
                      onClick={copyKodePreset}
                      disabled={!kodePreset.trim()}
                      title="Salin Kode Preset"
                      style={{ ...btnSecondary, padding: "0 10px", fontSize: 12 }}
                    >
                      <CopyIcon />
                      {copiedCode ? "Tersalin" : "Copy"}
                    </button>
                  </div>
                </div>
                <div>
                  <label style={labelS}>Status</label>
                  <select value={status} onChange={(e) => setStatus(e.target.value as any)} style={inpS}>
                    <option value="Aktif">Aktif</option>
                    <option value="Nonaktif">Nonaktif</option>
                  </select>
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 }}>
                <div>
                  <label style={labelS}>Judul Tabel di Form</label>
                  <input
                    value={tableTitle}
                    onChange={(e) => setTableTitle(e.target.value)}
                    placeholder="Judul yang tampil di atas tabel"
                    style={inpS}
                  />
                </div>
                <div>
                  <label style={labelS}>Deskripsi (Opsional)</label>
                  <input
                    value={deskripsi}
                    onChange={(e) => setDeskripsi(e.target.value)}
                    placeholder="Catatan penggunaan preset"
                    style={inpS}
                  />
                </div>
              </div>
            </div>

            <div style={{ height: 1, background: AK.border, margin: "16px 0" }} />

            {/* Section 2: Konfigurasi Kolom */}
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: AK.text }}>
                    Daftar Kolom ({columns.length})
                  </div>
                  <div style={{ fontSize: 11.5, color: AK.textMuted }}>
                    Ikon pensil: <span style={{ color: AK.green, fontWeight: 600 }}>Hijau = Editable</span> · <span style={{ color: AK.text, fontWeight: 600 }}>Hitam = Disabled</span>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={() => setShowCatalogPanel((v) => !v)}
                    style={{
                      ...btnSecondary,
                      borderColor: showCatalogPanel ? AK.primary : AK.borderInput,
                      color: showCatalogPanel ? AK.primary : AK.text,
                      background: showCatalogPanel ? AK.primarySoft : AK.bgCard,
                    }}
                  >
                    {showCatalogPanel ? "Tutup Katalog ID" : `Katalog ID & Salin Preset (${existingColumnCatalog.length})`}
                  </button>
                  <button type="button" onClick={addColumn} style={btnPrimary}>
                    <PlusIcon />
                    Tambah Kolom
                  </button>
                </div>
              </div>

              {/* Collapsible Catalog & Clone Drawer */}
              {showCatalogPanel && (
                <div
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    background: AK.bgSubtle,
                    border: `1px solid ${AK.border}`,
                    marginBottom: 12,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                    <input
                      value={catalogSearch}
                      onChange={(e) => setCatalogSearch(e.target.value)}
                      placeholder="Cari ID atau judul kolom..."
                      style={{ ...inpS, maxWidth: 260, height: 32, fontSize: 12 }}
                    />
                    <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                      <select
                        value={copyFromPreset}
                        onChange={(e) => setCopyFromPreset(e.target.value)}
                        style={{ ...inpS, width: 200, height: 32, fontSize: 12 }}
                      >
                        <option value="">Salin semua kolom dari...</option>
                        {records.map((r) => (
                          <option key={r.kode_preset} value={r.kode_preset}>
                            {r.nama_preset} ({r.kode_preset})
                          </option>
                        ))}
                      </select>
                      {copyFromPreset && (
                        <>
                          <button type="button" onClick={() => cloneColsFromPreset(copyFromPreset, true)} style={{ ...btnSecondary, height: 32, fontSize: 12 }}>
                            Salin (Disabled)
                          </button>
                          <button type="button" onClick={() => cloneColsFromPreset(copyFromPreset, false)} style={{ ...btnSecondary, height: 32, fontSize: 12 }}>
                            Salin (Asli)
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, maxHeight: 145, overflowY: "auto" }}>
                    {filteredCatalog.map(({ col, usedIn }) => {
                      const alreadyIn = columns.some((c) => c.key === col.key);
                      return (
                        <div
                          key={col.key}
                          title={`Dipakai di: ${usedIn.join(", ")}`}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            padding: "4px 10px",
                            borderRadius: 9999,
                            fontSize: 11.5,
                            background: alreadyIn ? "#f3f4f6" : "#ffffff",
                            border: `1px solid ${AK.border}`,
                            color: alreadyIn ? AK.textMuted : AK.text,
                          }}
                        >
                          <code style={{ fontWeight: 600, color: alreadyIn ? AK.textMuted : AK.primary }}>{col.key}</code>
                          <span style={{ color: AK.textSecondary }}>{col.label}</span>
                          {alreadyIn ? (
                            <span style={{ fontSize: 10, color: AK.textMuted }}>✓</span>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => addFromCatalog(col, false)}
                                title="Tambah Editable"
                                style={{ padding: "2px 7px", borderRadius: 9999, border: `1px solid ${AK.greenBorder}`, background: AK.greenSoft, color: "#166534", fontSize: 10.5, fontWeight: 600, cursor: "pointer" }}
                              >
                                +Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => addFromCatalog(col, true)}
                                title="Tambah Disabled"
                                style={{ padding: "2px 7px", borderRadius: 9999, border: `1px solid ${AK.borderInput}`, background: "#f3f4f6", color: AK.text, fontSize: 10.5, fontWeight: 600, cursor: "pointer" }}
                              >
                                +Lock
                              </button>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Dynamic Volume Group Toggle */}
              <div
                style={{
                  padding: "11px 14px",
                  borderRadius: 12,
                  background: AK.bgSubtle,
                  border: `1px solid ${AK.border}`,
                  marginBottom: 12,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 12.5, fontWeight: 500, color: AK.text, cursor: "pointer" }}>
                    <input type="checkbox" checked={useGroup} onChange={(e) => setUseGroup(e.target.checked)} />
                    Aktifkan Grup Kolom Dinamis (Volume per Lokasi + Total Volume)
                  </label>
                  {useGroup && (
                    <button
                      type="button"
                      onClick={() => setReadOnlyGroup(!readOnlyGroup)}
                      style={{
                        ...btnSecondary,
                        height: 28,
                        padding: "0 9px",
                        fontSize: 11.5,
                        borderColor: readOnlyGroup ? AK.borderInput : AK.greenBorder,
                        background: readOnlyGroup ? "#f3f4f6" : AK.greenSoft,
                        color: readOnlyGroup ? AK.text : "#166534",
                      }}
                    >
                      <PencilIcon color={readOnlyGroup ? AK.text : AK.green} />
                      {readOnlyGroup ? "Grup Volume: Disabled" : "Grup Volume: Editable"}
                    </button>
                  )}
                </div>
                {useGroup && (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10, marginTop: 10 }}>
                    <div>
                      <label style={labelS}>Label Grup</label>
                      <input value={groupLabel} onChange={(e) => setGroupLabel(e.target.value)} style={inpS} />
                    </div>
                    <div>
                      <label style={labelS}>Sub-kolom Lokasi Awal (pisah koma)</label>
                      <input value={groupDefaults} onChange={(e) => setGroupDefaults(e.target.value)} style={inpS} />
                    </div>
                    <div>
                      <label style={labelS}>Label Total Grup</label>
                      <input value={groupTotalLabel} onChange={(e) => setGroupTotalLabel(e.target.value)} style={inpS} />
                    </div>
                  </div>
                )}
              </div>

              {/* Clean AlurKerja Table-Style Column List */}
              <div style={{ border: `1px solid ${AK.border}`, borderRadius: 12, overflow: "hidden" }}>
                {/* Table Header */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "62px minmax(140px, 2fr) minmax(120px, 1.3fr) minmax(120px, 1fr) 114px",
                    gap: 8,
                    padding: "8px 12px",
                    background: AK.bgSubtle,
                    borderBottom: `1px solid ${AK.border}`,
                    fontSize: 11.5,
                    fontWeight: 600,
                    color: AK.textSecondary,
                  }}
                >
                  <span>Urutan</span>
                  <span>Judul Kolom</span>
                  <span>ID Kolom (Key)</span>
                  <span>Tipe Input</span>
                  <span style={{ textAlign: "right" }}>Aksi</span>
                </div>

                {/* Column Rows */}
                {columns.map((col, idx) => {
                  const isDisabled = Boolean(col.readOnly);
                  const isExpanded = Boolean(expandedColIdx[idx]);
                  return (
                    <div
                      key={`col-row-${idx}`}
                      style={{
                        borderBottom: idx === columns.length - 1 ? "none" : `1px solid ${AK.border}`,
                        background: isDisabled ? "#fafafa" : AK.bgCard,
                        padding: "8px 12px",
                      }}
                    >
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "62px minmax(140px, 2fr) minmax(120px, 1.3fr) minmax(120px, 1fr) 114px",
                          gap: 8,
                          alignItems: "center",
                        }}
                      >
                        {/* Order */}
                        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          <button
                            type="button"
                            onClick={() => moveCol(idx, -1)}
                            disabled={idx === 0}
                            title="Naik"
                            style={{ width: 26, height: 26, border: `1px solid ${AK.border}`, borderRadius: 9999, background: "#fff", cursor: idx === 0 ? "default" : "pointer", opacity: idx === 0 ? 0.4 : 1, fontSize: 11 }}
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            onClick={() => moveCol(idx, 1)}
                            disabled={idx === columns.length - 1}
                            title="Turun"
                            style={{ width: 26, height: 26, border: `1px solid ${AK.border}`, borderRadius: 9999, background: "#fff", cursor: idx === columns.length - 1 ? "default" : "pointer", opacity: idx === columns.length - 1 ? 0.4 : 1, fontSize: 11 }}
                          >
                            ↓
                          </button>
                        </div>

                        {/* Label */}
                        <input
                          value={col.label}
                          onChange={(e) => updateCol(idx, { label: e.target.value })}
                          placeholder="Judul kolom"
                          style={{ ...inpS, height: 32 }}
                        />

                        {/* Key with datalist autocomplete */}
                        <input
                          list="innanda-col-id-catalog"
                          value={col.key}
                          onChange={(e) => updateCol(idx, { key: e.target.value })}
                          placeholder="key_kolom"
                          style={{ ...inpS, height: 32, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 12, color: AK.primary }}
                        />

                        {/* Type */}
                        <select
                          value={col.type}
                          onChange={(e) => updateCol(idx, { type: e.target.value as any })}
                          style={{ ...inpS, height: 32, fontSize: 12.5 }}
                        >
                          <option value="text">Teks</option>
                          <option value="number">Angka</option>
                          <option value="select">Pilihan</option>
                          <option value="formula">Rumus</option>
                        </select>

                        {/* Compact Native Icon Actions: Pencil (Green/Black) + Options + Trash */}
                        <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 5 }}>
                          <button
                            type="button"
                            onClick={() => toggleColEditable(idx)}
                            title={isDisabled ? "Disabled (Klik untuk Editable)" : "Editable (Klik untuk Disabled)"}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              width: 32,
                              height: 32,
                              borderRadius: 9999,
                              border: `1px solid ${isDisabled ? AK.borderInput : AK.greenBorder}`,
                              background: isDisabled ? "#f3f4f6" : AK.greenSoft,
                              cursor: "pointer",
                            }}
                          >
                            <PencilIcon color={isDisabled ? AK.text : AK.green} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setExpandedColIdx((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                            title="Pengaturan kolom (warna, posisi, wajib isi)"
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              width: 32,
                              height: 32,
                              borderRadius: 9999,
                              border: `1px solid ${isExpanded ? AK.primary : AK.border}`,
                              background: isExpanded ? AK.primarySoft : "#fff",
                              color: isExpanded ? AK.primary : AK.textSecondary,
                              cursor: "pointer",
                            }}
                          >
                            <SlidersIcon />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeCol(idx)}
                            title="Hapus Kolom"
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              width: 32,
                              height: 32,
                              borderRadius: 9999,
                              border: `1px solid ${AK.border}`,
                              background: "#fff",
                              cursor: "pointer",
                            }}
                          >
                            <TrashIcon />
                          </button>
                        </div>
                      </div>

                      {/* Contextual Select Options */}
                      {col.type === "select" && (
                        <div style={{ marginTop: 8, paddingLeft: 70 }}>
                          <input
                            value={(col.options || []).join("|")}
                            onChange={(e) =>
                              updateCol(idx, {
                                options: e.target.value.split("|").map((x) => x.trim()).filter(Boolean),
                              })
                            }
                            placeholder="Opsi dropdown pisahkan dengan | (mis. Pcs|Meter|Unit)"
                            style={{ ...inpS, height: 30, fontSize: 12 }}
                          />
                        </div>
                      )}

                      {/* Contextual Formula Builder */}
                      {col.type === "formula" && (
                        <div style={{ marginTop: 8, paddingLeft: 70 }}>
                          <input
                            value={col.formula || ""}
                            onChange={(e) => updateCol(idx, { formula: e.target.value })}
                            placeholder="Rumus otomatis (mis. permintaan * unit_price)"
                            style={{ ...inpS, height: 30, fontSize: 12, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", marginBottom: 5 }}
                          />
                          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 4 }}>
                            <span style={{ fontSize: 11, color: AK.textMuted }}>Variabel:</span>
                            {numericColumnKeys
                              .filter((nk) => nk.key !== col.key)
                              .map((nk) => (
                                <button
                                  key={nk.key}
                                  type="button"
                                  onClick={() => appendFormulaToken(idx, nk.key)}
                                  style={{
                                    padding: "1px 6px",
                                    borderRadius: 4,
                                    border: `1px solid ${AK.border}`,
                                    background: AK.bgSubtle,
                                    color: AK.primary,
                                    fontSize: 11,
                                    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                                    cursor: "pointer",
                                  }}
                                >
                                  {nk.key}
                                </button>
                              ))}
                            {["*", "+", "-", "/"].map((op) => (
                              <button
                                key={op}
                                type="button"
                                onClick={() => appendFormulaToken(idx, op)}
                                style={{
                                  padding: "1px 6px",
                                  borderRadius: 4,
                                  border: `1px solid ${AK.border}`,
                                  background: "#fff",
                                  color: AK.text,
                                  fontSize: 11,
                                  fontWeight: 600,
                                  cursor: "pointer",
                                }}
                              >
                                {op}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Expanded Per-Column Options */}
                      {isExpanded && (
                        <div
                          style={{
                            marginTop: 8,
                            paddingTop: 8,
                            paddingLeft: 70,
                            borderTop: `1px dashed ${AK.border}`,
                            display: "grid",
                            gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                            gap: 10,
                            alignItems: "end",
                          }}
                        >
                          {useGroup && (
                            <div>
                              <label style={labelS}>Posisi Kolom</label>
                              <select
                                value={col.position || "beforeGroup"}
                                onChange={(e) => updateCol(idx, { position: e.target.value as any })}
                                style={{ ...inpS, height: 30, fontSize: 12 }}
                              >
                                <option value="beforeGroup">Kiri {groupLabel}</option>
                                <option value="afterGroup">Kanan {groupLabel}</option>
                              </select>
                            </div>
                          )}
                          <div>
                            <label style={labelS}>Warna Header</label>
                            <select
                              value={col.headerBg || ""}
                              onChange={(e) => updateCol(idx, { headerBg: e.target.value || undefined })}
                              style={{ ...inpS, height: 30, fontSize: 12, background: col.headerBg || "#fff" }}
                            >
                              {HEADER_COLORS.map((hc) => (
                                <option key={hc.label} value={hc.value}>
                                  {hc.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label style={labelS}>Placeholder</label>
                            <input
                              value={col.placeholder || ""}
                              onChange={(e) => updateCol(idx, { placeholder: e.target.value })}
                              placeholder="Opsional..."
                              style={{ ...inpS, height: 30, fontSize: 12 }}
                            />
                          </div>
                          <div style={{ paddingBottom: 5 }}>
                            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: AK.textSecondary, cursor: "pointer" }}>
                              <input
                                type="checkbox"
                                checked={Boolean(col.required)}
                                onChange={(e) => updateCol(idx, { required: e.target.checked })}
                              />
                              Wajib diisi
                            </label>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div style={{ height: 1, background: AK.border, margin: "16px 0" }} />

            {/* Section 3: Pengaturan Lanjutan (Auto-Sync) */}
            <div>
              <button
                type="button"
                onClick={() => setShowAdvancedSync((v) => !v)}
                style={{
                  width: "100%",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  border: "none",
                  background: "transparent",
                  padding: 0,
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: AK.text }}>
                    Auto-Sync Total ke Field Form (Opsional)
                  </span>
                  {syncCol && syncTarget && (
                    <span style={{ fontSize: 11, fontWeight: 500, color: "#166534", background: AK.greenSoft, border: `1px solid ${AK.greenBorder}`, padding: "1px 7px", borderRadius: 999 }}>
                      {syncCol} → {syncTarget}
                    </span>
                  )}
                </div>
                <span style={{ fontSize: 12, color: AK.primary, fontWeight: 500 }}>
                  {showAdvancedSync ? "Tutup" : "Atur"}
                </span>
              </button>

              {showAdvancedSync && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12, marginTop: 10 }}>
                  <div>
                    <label style={labelS}>Kolom Sumber (Angka / Rumus)</label>
                    <select value={syncCol} onChange={(e) => setSyncCol(e.target.value)} style={inpS}>
                      <option value="">-- Tidak disinkronkan --</option>
                      {columns
                        .filter((c) => c.type === "number" || c.type === "formula")
                        .map((c) => (
                          <option key={c.key} value={c.key}>
                            {c.label} ({c.key})
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <label style={labelS}>Field Target di Form BPMN</label>
                    <input
                      value={syncTarget}
                      onChange={(e) => setSyncTarget(e.target.value)}
                      placeholder="Contoh: totalNilaiPO"
                      style={{ ...inpS, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: PREVIEW LIVE */}
        {activeTab === "preview" && (
          <div style={{ padding: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
              <div style={{ fontSize: 12.5, color: AK.textSecondary }}>
                <strong>{columns.length} kolom</strong> ({editableCount} editable, {lockedCount} disabled)
                {useGroup ? ` · + Grup ${groupLabel}` : ""} · Tampilan sesuai Form BPMN
              </div>
              <button type="button" onClick={() => setActiveTab("editor")} style={btnSecondary}>
                Kembali ke Konfigurasi
              </button>
            </div>
            <DynamicTableField
              key={previewKey}
              item={{
                name: "preview_table",
                label: { id: tableTitle || namaPreset || "Preview Tabel" },
                additional_mfe_config: builtConfig,
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
