import React, { useEffect, useMemo, useState } from "react";
import DynamicTableField from "../mfe/DynamicTableField";
import type { DynamicColumnDef, DynamicTableConfig, SyncTotalRule } from "../shared/types/tabel";
import { bacaMaster, jalurMaster, slugPreset } from "../shared/masterdata";
import { ambilApi } from "../shared/sesi";
import { HURUF, kotakPesan, tombol, WARNA } from "../shared/tema";
import { useSesi } from "../shared/useSesi";
import { useTinggi } from "../shared/useTinggi";

interface PresetRecord {
  id?: string | number;
  kode_preset: string;
  nama_preset: string;
  deskripsi: string;
  status: "Aktif" | "Nonaktif";
  konfigurasi_json: string;
}

// Nilai warna ini disimpan di preset, jadi tetap hex.
const HEADER_COLORS = [
  { label: "Default", value: "" },
  { label: "Kuning (Logistik)", value: "#fef08a" },
  { label: "Hijau (Procurement)", value: "#dcfce7" },
  { label: "Biru (Admin)", value: "#dbeafe" },
  { label: "Oranye", value: "#ffedd5" },
];

const FONT_KODE = "ui-monospace, SFMono-Regular, Menlo, monospace";

function slugifyKey(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
}

const aturanSync = (cfg?: DynamicTableConfig | null): SyncTotalRule[] => {
  const s = cfg?.syncTotalToField;
  return s ? (Array.isArray(s) ? s : [s]) : [];
};

// Warna ikon lewat style supaya variabel CSS tema ikut terbaca.
function PencilIcon({ color }: { color: string }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" style={{ stroke: color }} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" style={{ stroke: WARNA.merah }} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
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

export default function TablePresetBuilderPage(rawProps: any) {
  const [records, setRecords] = useState<PresetRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "galat"; text: string } | null>(null);

  const [selectedId, setSelectedId] = useState<string | number | "NEW">("NEW");
  const [kodePreset, setKodePreset] = useState("");
  const [kodeAutoSynced, setKodeAutoSynced] = useState(true);
  const [namaPreset, setNamaPreset] = useState("");
  const [deskripsi, setDeskripsi] = useState("");
  const [status, setStatus] = useState<"Aktif" | "Nonaktif">("Aktif");

  // Konfigurasi yang dimuat dari preset. Pengaturan yang tidak ada di editor (subtitle, Excel, template, dll.) dibawa apa adanya saat menyimpan.
  const [loadedCfg, setLoadedCfg] = useState<DynamicTableConfig | null>(null);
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
      } catch {
        /* JSON preset rusak: dilewati dari katalog */
      }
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

  const addFromCatalog = (col: DynamicColumnDef, asLocked: boolean) => {
    if (columns.some((c) => c.key === col.key)) {
      setNotice({ type: "galat", text: `Kolom dengan ID "${col.key}" sudah ada di preset ini.` });
      return;
    }
    setNotice(null);
    setColumns((prev) => [...prev, { ...col, readOnly: asLocked }]);
  };

  const cloneColsFromPreset = (sourceCode: string, lockAll: boolean) => {
    const rec = records.find((r) => r.kode_preset === sourceCode);
    if (!rec) return;
    try {
      const cfg: DynamicTableConfig = JSON.parse(rec.konfigurasi_json || "{}");
      const roSet = new Set(cfg.readOnlyColumns || []);
      const imported = (cfg.columns || []).map((c) => ({
        ...c,
        readOnly: lockAll ? true : Boolean(c.readOnly || roSet.has(c.key)),
        total: Boolean(c.total),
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
        text: `${imported.length} kolom disalin dari "${sourceCode}" (${lockAll ? "semua terkunci" : "sesuai aslinya"}).`,
      });
    } catch {
      setNotice({ type: "galat", text: `Konfigurasi preset "${sourceCode}" tidak bisa dibaca.` });
    }
  };

  const copyKodePreset = () => {
    if (!kodePreset.trim()) return;
    try {
      navigator.clipboard?.writeText(kodePreset.trim());
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1500);
    } catch {
      /* clipboard diblokir browser */
    }
  };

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
      setLoadedCfg(cfg);
      setTableTitle(cfg.title || rec.nama_preset || "");
      const roSet = new Set(cfg.readOnlyColumns || []);
      const cols = (cfg.columns || []).map((c) => ({
        ...c,
        readOnly: Boolean(c.readOnly || roSet.has(c.key)),
        total: Boolean(c.total), // harga satuan sengaja tidak dijumlah; jangan dinyalakan saat disimpan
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
      const sync = aturanSync(cfg)[0];
      setSyncCol(sync?.columnKey || "");
      setSyncTarget(sync?.targetField || "");
      setShowAdvancedSync(Boolean(sync?.columnKey || sync?.targetField));
    } catch {
      setLoadedCfg(null);
      setColumns(defaultCols());
      setUseGroup(false);
      setSyncCol("");
      setSyncTarget("");
      setShowAdvancedSync(false);
    }
  };

  // Mengembalikan daftar terbaru, atau null bila gagal dimuat. Tidak menghapus pesan yang sedang tampil.
  const fetchRecords = async (): Promise<PresetRecord[] | null> => {
    setLoading(true);
    try {
      const baris = await bacaMaster(slugPreset(rawProps), rawProps, true);
      const parsed: PresetRecord[] = baris.map(({ id, data: d }) => ({
        id,
        kode_preset: d.kode_preset || "",
        nama_preset: d.nama_preset || "",
        deskripsi: d.deskripsi || "",
        status: d.status === "Nonaktif" ? "Nonaktif" : "Aktif",
        konfigurasi_json: d.konfigurasi_json || "{}",
      }));
      setRecords(parsed);
      if (parsed.length > 0 && selectedId === "NEW" && !kodePreset) {
        loadIntoEditor(parsed[0]);
      }
      return parsed;
    } catch (e: any) {
      setNotice({ type: "galat", text: `Master Preset gagal dimuat: ${e?.message || e}` });
      return null;
    } finally {
      setLoading(false);
    }
  };

  const { token, siap } = useSesi(rawProps);
  const akarRef = useTinggi();
  useEffect(() => {
    if (siap) fetchRecords();
  }, [siap, token]);

  const builtConfig: DynamicTableConfig = useMemo(() => {
    // readOnlyColumns sudah masuk ke readOnly tiap kolom saat dimuat; kalau ikut disimpan, kolom yang dibuka kuncinya tetap terkunci.
    const { readOnlyColumns: _lama, dynamicGroup: grupAsal, syncTotalToField: syncAsal, ...sisa } = loadedCfg || {};
    const cfg: DynamicTableConfig = {
      ...sisa,
      title: tableTitle || namaPreset || "Tabel Dinamis",
      readOnlyGroup: useGroup ? readOnlyGroup : false,
      columns: columns.map((c) => {
        const col = { ...c, total: c.type === "number" || c.type === "formula" ? c.total !== false : false };
        const master = (col.optionsMaster || "").trim();
        if (master) col.optionsMaster = master;
        else delete col.optionsMaster;
        return col;
      }),
    };
    if (useGroup) {
      const defs = groupDefaults
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
      cfg.dynamicGroup = {
        ...grupAsal,
        groupLabel: groupLabel || "Volume",
        defaultColumns: defs.length > 0 ? defs : ["NAMA LOKASI 1"],
        allowAddRemove: !readOnlyGroup,
        totalLabel: groupTotalLabel || "Total Volume",
        totalKey: "_gt",
      };
    }
    // Editor hanya mengatur aturan pertama; aturan berikutnya dibawa apa adanya.
    const asal = aturanSync({ syncTotalToField: syncAsal });
    const aturan: SyncTotalRule[] = [];
    if (syncCol.trim() && syncTarget.trim()) aturan.push({ ...asal[0], columnKey: syncCol.trim(), targetField: syncTarget.trim() });
    aturan.push(...asal.slice(1));
    if (aturan.length > 0) cfg.syncTotalToField = aturan.length === 1 && !Array.isArray(syncAsal) ? aturan[0] : aturan;
    return cfg;
  }, [loadedCfg, tableTitle, namaPreset, useGroup, groupLabel, groupDefaults, groupTotalLabel, readOnlyGroup, columns, syncCol, syncTarget]);

  const syncTambahan = aturanSync(loadedCfg).length - 1;

  const startNew = () => {
    setSelectedId("NEW");
    setLoadedCfg(null);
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
        const next: DynamicColumnDef = { ...c, ...patch };
        // Nilai undefined berarti pengaturan dihapus, bukan disimpan sebagai kunci kosong.
        for (const k of Object.keys(patch) as (keyof DynamicColumnDef)[]) if (patch[k] === undefined) delete next[k];
        const berangka = (t?: string) => t === "number" || t === "formula";
        if (berangka(patch.type) && !berangka(c.type)) next.total = true;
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
      setNotice({ type: "galat", text: "Nama Preset dan Kode Preset wajib diisi." });
      return;
    }
    const keys = columns.map((c) => c.key.trim());
    if (keys.some((k) => !k)) {
      setNotice({ type: "galat", text: "Setiap kolom wajib memiliki ID Kolom (Key)." });
      return;
    }
    const dup = keys.find((k, i) => keys.indexOf(k) !== i);
    if (dup) {
      setNotice({ type: "galat", text: `ID Kolom "${dup}" duplikat. Setiap kolom harus unik.` });
      return;
    }

    setSaving(true);
    setNotice(null);
    const kode = kodePreset.trim();
    const flatBody = {
      kode_preset: kode,
      nama_preset: namaPreset.trim(),
      deskripsi: deskripsi.trim(),
      status,
      konfigurasi_json: JSON.stringify(builtConfig),
    };
    try {
      const isEdit = selectedId !== "NEW";
      const dasar = jalurMaster(slugPreset(rawProps), rawProps);
      const url = isEdit ? `${dasar}/${selectedId}` : dasar;
      let res = await ambilApi(url, { method: isEdit ? "PUT" : "POST", body: JSON.stringify(flatBody) }, rawProps);
      if (!res.ok && (res.status === 400 || res.status === 422)) {
        res = await ambilApi(url, { method: isEdit ? "PUT" : "POST", body: JSON.stringify({ data: flatBody }) }, rawProps);
      }
      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        throw new Error(`HTTP ${res.status} ${txt.slice(0, 160)}`);
      }
      try {
        window.dispatchEvent(new Event("innanda_presets_updated"));
      } catch {
        /* abaikan */
      }
      const daftar = await fetchRecords();
      // Pilih rekaman yang baru disimpan, supaya simpan berikutnya memperbarui, bukan membuat duplikat.
      const tersimpan = daftar?.find((r) => r.kode_preset === kode);
      if (tersimpan?.id !== undefined) setSelectedId(tersimpan.id);
      setLoadedCfg(builtConfig);
      setNotice({
        type: "ok",
        text: daftar
          ? `Preset "${kode}" tersimpan. Pakai di Form Builder: Configuration → preset = ${kode}.`
          : `Preset "${kode}" tersimpan, tetapi daftar preset belum bisa dimuat ulang. Tekan Muat Ulang.`,
      });
    } catch (e: any) {
      setNotice({ type: "galat", text: `Gagal menyimpan: ${e?.message || e}` });
    } finally {
      setSaving(false);
    }
  };

  const inpS: React.CSSProperties = {
    width: "100%",
    height: 36,
    boxSizing: "border-box",
    padding: "0 12px",
    fontSize: 13,
    fontFamily: "inherit",
    border: `1px solid ${WARNA.garis}`,
    borderRadius: 10,
    background: WARNA.kartu,
    color: WARNA.teks,
  };

  const labelS: React.CSSProperties = {
    display: "block",
    fontSize: 12,
    fontWeight: 500,
    color: WARNA.redup,
    marginBottom: 5,
  };

  const btnSecondary = tombol("biasa", "halaman");
  const btnPrimary = tombol("utama", "halaman");
  const btnKecil = { ...btnSecondary, height: 32, fontSize: 12 };
  // Hijau = bisa diisi, netral = terkunci.
  const gayaKunci = (terkunci: boolean): any =>
    terkunci ? tombol("biasa") : { ...tombol("biasa"), background: WARNA.hijauLembut, color: WARNA.hijau, border: `1px solid ${WARNA.hijauGaris}` };
  const tombolIkon: React.CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: 32,
    height: 32,
    padding: 0,
    borderRadius: 9999,
    cursor: "pointer",
  };
  const tombolUrut = (mati: boolean): React.CSSProperties => ({
    width: 26,
    height: 26,
    border: `1px solid ${WARNA.garis}`,
    borderRadius: 9999,
    background: WARNA.kartu,
    color: WARNA.teks,
    cursor: mati ? "default" : "pointer",
    opacity: mati ? 0.4 : 1,
    fontSize: 11,
  });
  const gayaTab = (aktif: boolean): React.CSSProperties => ({
    padding: "6px 15px",
    borderRadius: 9999,
    border: "none",
    fontSize: 12.5,
    fontWeight: 600,
    cursor: "pointer",
    fontFamily: "inherit",
    background: aktif ? WARNA.kartu : "transparent",
    color: aktif ? WARNA.teks : WARNA.redup,
    boxShadow: aktif ? "0 1px 3px rgba(0,0,0,0.08)" : "none",
  });

  const previewKey = useMemo(() => JSON.stringify(builtConfig), [builtConfig]);
  const editableCount = columns.filter((c) => !c.readOnly).length;
  const lockedCount = columns.length - editableCount;

  return (
    <div
      ref={akarRef}
      className="inn-mfe"
      style={{
        fontFamily: HURUF,
        color: WARNA.teks,
        width: "100%",
        maxWidth: "100%",
        boxSizing: "border-box",
        overflowX: "hidden",
      }}
    >
      <datalist id="innanda-col-id-catalog">
        {existingColumnCatalog.map(({ col }) => (
          <option key={col.key} value={col.key}>
            {col.label}
          </option>
        ))}
      </datalist>

      {/* Judul halaman sudah ditampilkan oleh header External Page, jadi tidak diulang di sini. */}
      <div style={{ border: `1px solid ${WARNA.garis}`, borderRadius: 16, background: WARNA.kartu, overflow: "hidden" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 10,
            padding: "14px 18px",
            borderBottom: `1px solid ${WARNA.garis}`,
            background: WARNA.kartu,
          }}
        >
          <div style={{ display: "inline-flex", background: WARNA.halus, border: `1px solid ${WARNA.garis}`, padding: 3, borderRadius: 9999, gap: 2 }}>
            <button type="button" onClick={() => setActiveTab("editor")} style={gayaTab(activeTab === "editor")}>
              Konfigurasi ({columns.length} kolom)
            </button>
            <button type="button" onClick={() => setActiveTab("preview")} style={gayaTab(activeTab === "preview")}>
              Pratinjau Tabel
            </button>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <button type="button" onClick={() => { setNotice(null); fetchRecords(); }} style={btnSecondary}>
              <RefreshIcon />
              Muat Ulang
            </button>
            <button type="button" onClick={startNew} style={btnSecondary}>
              <PlusIcon />
              Preset Baru
            </button>
            <button type="button" onClick={handleSave} disabled={saving} style={btnPrimary}>
              {saving ? "Menyimpan..." : "Simpan"}
            </button>
          </div>
        </div>

        <div style={{ padding: "10px 16px", borderBottom: `1px solid ${WARNA.garis}`, background: WARNA.kartu }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: WARNA.redup }}>Daftar Preset ({records.length})</span>
            <span style={{ fontSize: 11.5, color: WARNA.redup }}>
              {selectedId === "NEW" ? "Membuat preset baru" : `Dipilih: ${kodePreset}`}
            </span>
          </div>
          {loading ? (
            <div style={{ fontSize: 12.5, color: WARNA.redup, padding: "4px 0" }}>Memuat preset...</div>
          ) : records.length === 0 ? (
            <div style={{ fontSize: 12.5, color: WARNA.redup, padding: "4px 0" }}>Belum ada preset tersimpan.</div>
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
                      border: `1px solid ${active ? WARNA.utama : WARNA.garis}`,
                      background: active ? WARNA.utamaLembut : WARNA.kartu,
                      color: WARNA.teks,
                      fontFamily: "inherit",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      overflow: "hidden",
                    }}
                  >
                    <span style={{ width: 7, height: 7, borderRadius: 999, background: rec.status === "Nonaktif" ? WARNA.redup : WARNA.hijau, flexShrink: 0 }} />
                    <div style={{ minWidth: 0, flex: 1, overflow: "hidden" }}>
                      <div style={{ fontSize: 12.5, fontWeight: active ? 600 : 500, lineHeight: 1.3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {rec.nama_preset}
                      </div>
                      <div style={{ fontSize: 11, color: active ? WARNA.utama : WARNA.redup, fontFamily: FONT_KODE, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {rec.kode_preset}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {notice && (
          <div
            role={notice.type === "galat" ? "alert" : "status"}
            style={{ ...kotakPesan(notice.type), margin: "12px 16px 0", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              aria-label="Tutup pesan"
              onClick={() => setNotice(null)}
              style={{ border: "none", background: "transparent", cursor: "pointer", fontWeight: 600, color: "inherit", fontSize: 15, lineHeight: 1 }}
            >
              ×
            </button>
          </div>
        )}

        {activeTab === "editor" && (
          <div style={{ padding: 16 }}>
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>Informasi Preset</div>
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
                      style={{ ...inpS, fontFamily: FONT_KODE, color: WARNA.utama, fontWeight: 600, minWidth: 0 }}
                    />
                    <button type="button" onClick={copyKodePreset} disabled={!kodePreset.trim()} title="Salin Kode Preset" style={{ ...btnSecondary, padding: "0 10px", fontSize: 12 }}>
                      <CopyIcon />
                      {copiedCode ? "Tersalin" : "Salin"}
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
                  <input value={tableTitle} onChange={(e) => setTableTitle(e.target.value)} placeholder="Judul yang tampil di atas tabel" style={inpS} />
                </div>
                <div>
                  <label style={labelS}>Deskripsi (Opsional)</label>
                  <input value={deskripsi} onChange={(e) => setDeskripsi(e.target.value)} placeholder="Catatan penggunaan preset" style={inpS} />
                </div>
              </div>
            </div>

            <div style={{ height: 1, background: WARNA.garis, margin: "16px 0" }} />

            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>Daftar Kolom ({columns.length})</div>
                  <div style={{ fontSize: 11.5, color: WARNA.redup }}>
                    Ikon pensil: <span style={{ color: WARNA.hijau, fontWeight: 600 }}>Hijau = Bisa diisi</span> · <span style={{ color: WARNA.teks, fontWeight: 600 }}>Hitam = Terkunci</span>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button type="button" onClick={() => setShowCatalogPanel((v) => !v)} style={tombol(showCatalogPanel ? "lembut" : "biasa", "halaman")}>
                    {showCatalogPanel ? "Tutup Katalog ID" : `Katalog ID & Salin Preset (${existingColumnCatalog.length})`}
                  </button>
                  <button type="button" onClick={addColumn} style={btnPrimary}>
                    <PlusIcon />
                    Tambah Kolom
                  </button>
                </div>
              </div>

              {showCatalogPanel && (
                <div style={{ padding: 14, borderRadius: 12, background: WARNA.halus, border: `1px solid ${WARNA.garis}`, marginBottom: 12 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                    <input
                      value={catalogSearch}
                      onChange={(e) => setCatalogSearch(e.target.value)}
                      placeholder="Cari ID atau judul kolom..."
                      style={{ ...inpS, maxWidth: 260, height: 32, fontSize: 12 }}
                    />
                    <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                      <select value={copyFromPreset} onChange={(e) => setCopyFromPreset(e.target.value)} style={{ ...inpS, width: 200, height: 32, fontSize: 12 }}>
                        <option value="">Salin semua kolom dari...</option>
                        {records.map((r) => (
                          <option key={r.kode_preset} value={r.kode_preset}>
                            {r.nama_preset} ({r.kode_preset})
                          </option>
                        ))}
                      </select>
                      {copyFromPreset && (
                        <>
                          <button type="button" onClick={() => cloneColsFromPreset(copyFromPreset, true)} style={btnKecil}>
                            Salin (Terkunci)
                          </button>
                          <button type="button" onClick={() => cloneColsFromPreset(copyFromPreset, false)} style={btnKecil}>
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
                            background: alreadyIn ? WARNA.halus : WARNA.kartu,
                            border: `1px solid ${WARNA.garis}`,
                            color: alreadyIn ? WARNA.redup : WARNA.teks,
                          }}
                        >
                          <code style={{ fontWeight: 600, color: alreadyIn ? WARNA.redup : WARNA.utama }}>{col.key}</code>
                          <span style={{ color: WARNA.redup }}>{col.label}</span>
                          {alreadyIn ? (
                            <span style={{ fontSize: 10, color: WARNA.redup }}>✓</span>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => addFromCatalog(col, false)}
                                title="Tambah sebagai kolom bisa diisi"
                                style={{ ...gayaKunci(false), height: 22, padding: "0 8px", fontSize: 10.5 }}
                              >
                                + Bisa diisi
                              </button>
                              <button
                                type="button"
                                onClick={() => addFromCatalog(col, true)}
                                title="Tambah sebagai kolom terkunci"
                                style={{ ...gayaKunci(true), height: 22, padding: "0 8px", fontSize: 10.5 }}
                              >
                                + Terkunci
                              </button>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div style={{ padding: "11px 14px", borderRadius: 12, background: WARNA.halus, border: `1px solid ${WARNA.garis}`, marginBottom: 12 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 12.5, fontWeight: 500, cursor: "pointer" }}>
                    <input type="checkbox" checked={useGroup} onChange={(e) => setUseGroup(e.target.checked)} />
                    Aktifkan Grup Kolom Dinamis (Volume per Lokasi + Total Volume)
                  </label>
                  {useGroup && (
                    <button type="button" onClick={() => setReadOnlyGroup(!readOnlyGroup)} style={{ ...gayaKunci(readOnlyGroup), height: 28, padding: "0 10px", fontSize: 11.5 }}>
                      <PencilIcon color={readOnlyGroup ? WARNA.teks : WARNA.hijau} />
                      {readOnlyGroup ? `Grup ${groupLabel || "Volume"}: Terkunci` : `Grup ${groupLabel || "Volume"}: Bisa diisi`}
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

              <div style={{ border: `1px solid ${WARNA.garis}`, borderRadius: 12, overflow: "hidden" }}>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "62px minmax(140px, 2fr) minmax(120px, 1.3fr) minmax(120px, 1fr) 114px",
                    gap: 8,
                    padding: "8px 12px",
                    background: WARNA.halus,
                    borderBottom: `1px solid ${WARNA.garis}`,
                    fontSize: 11.5,
                    fontWeight: 600,
                    color: WARNA.redup,
                  }}
                >
                  <span>Urutan</span>
                  <span>Judul Kolom</span>
                  <span>ID Kolom (Key)</span>
                  <span>Tipe Input</span>
                  <span style={{ textAlign: "right" }}>Aksi</span>
                </div>

                {columns.map((col, idx) => {
                  const isLocked = Boolean(col.readOnly);
                  const isExpanded = Boolean(expandedColIdx[idx]);
                  const kolomStatus = numericColumnKeys.filter((nk) => nk.key !== "SUM_GROUP" && nk.key !== col.key.trim());
                  return (
                    <div
                      key={`col-row-${idx}`}
                      style={{
                        borderBottom: idx === columns.length - 1 ? "none" : `1px solid ${WARNA.garis}`,
                        background: isLocked ? WARNA.halus : WARNA.kartu,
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
                        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          <button type="button" onClick={() => moveCol(idx, -1)} disabled={idx === 0} title="Naik" style={tombolUrut(idx === 0)}>
                            ↑
                          </button>
                          <button type="button" onClick={() => moveCol(idx, 1)} disabled={idx === columns.length - 1} title="Turun" style={tombolUrut(idx === columns.length - 1)}>
                            ↓
                          </button>
                        </div>

                        <input value={col.label} onChange={(e) => updateCol(idx, { label: e.target.value })} placeholder="Judul kolom" style={{ ...inpS, height: 32 }} />

                        <input
                          list="innanda-col-id-catalog"
                          value={col.key}
                          onChange={(e) => updateCol(idx, { key: e.target.value })}
                          placeholder="key_kolom"
                          style={{ ...inpS, height: 32, fontFamily: FONT_KODE, fontSize: 12, color: WARNA.utama }}
                        />

                        <select value={col.type} onChange={(e) => updateCol(idx, { type: e.target.value as DynamicColumnDef["type"] })} style={{ ...inpS, height: 32, fontSize: 12.5 }}>
                          <option value="text">Teks</option>
                          <option value="number">Angka</option>
                          <option value="select">Pilihan</option>
                          <option value="formula">Rumus</option>
                          <option value="status">Status</option>
                        </select>

                        <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 5 }}>
                          <button
                            type="button"
                            onClick={() => toggleColEditable(idx)}
                            title={isLocked ? "Terkunci (klik agar bisa diisi)" : "Bisa diisi (klik untuk mengunci)"}
                            style={{ ...gayaKunci(isLocked), ...tombolIkon }}
                          >
                            <PencilIcon color={isLocked ? WARNA.teks : WARNA.hijau} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setExpandedColIdx((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                            title="Pengaturan kolom (warna, posisi, wajib isi)"
                            style={{ ...tombol(isExpanded ? "lembut" : "biasa"), ...tombolIkon }}
                          >
                            <SlidersIcon />
                          </button>
                          <button type="button" onClick={() => removeCol(idx)} title="Hapus Kolom" style={{ ...tombol("biasa"), ...tombolIkon }}>
                            <TrashIcon />
                          </button>
                        </div>
                      </div>

                      {col.type === "select" && (
                        <div style={{ marginTop: 8, paddingLeft: 70 }}>
                          <input
                            value={(col.options || []).join("|")}
                            onChange={(e) => updateCol(idx, { options: e.target.value.split("|").map((x) => x.trim()).filter(Boolean) })}
                            placeholder="Opsi dropdown pisahkan dengan | (mis. Pcs|Meter|Unit)"
                            style={{ ...inpS, height: 30, fontSize: 12 }}
                          />
                          <input
                            value={col.optionsMaster || ""}
                            onChange={(e) => updateCol(idx, { optionsMaster: e.target.value.trim() ? e.target.value : undefined })}
                            placeholder="Master-Vendor-UZ5rw:vendor_name"
                            aria-label="Sumber pilihan dari Master Data"
                            style={{ ...inpS, height: 30, fontSize: 12, fontFamily: FONT_KODE, marginTop: 6 }}
                          />
                          <div style={{ fontSize: 11, color: WARNA.redup, marginTop: 4 }}>
                            Sumber Master Data (opsional), format slug-tabel:kolom. Daftar opsi di atas dipakai bila Master Data tidak bisa dibaca.
                          </div>
                        </div>
                      )}

                      {col.type === "formula" && (
                        <div style={{ marginTop: 8, paddingLeft: 70 }}>
                          <input
                            value={col.formula || ""}
                            onChange={(e) => updateCol(idx, { formula: e.target.value })}
                            placeholder="Rumus otomatis (mis. permintaan * unit_price)"
                            style={{ ...inpS, height: 30, fontSize: 12, fontFamily: FONT_KODE, marginBottom: 5 }}
                          />
                          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 4 }}>
                            <span style={{ fontSize: 11, color: WARNA.redup }}>Variabel:</span>
                            {numericColumnKeys
                              .filter((nk) => nk.key !== col.key)
                              .map((nk) => (
                                <button
                                  key={nk.key}
                                  type="button"
                                  onClick={() => appendFormulaToken(idx, nk.key)}
                                  style={{ padding: "1px 6px", borderRadius: 4, border: `1px solid ${WARNA.garis}`, background: WARNA.halus, color: WARNA.utama, fontSize: 11, fontFamily: FONT_KODE, cursor: "pointer" }}
                                >
                                  {nk.key}
                                </button>
                              ))}
                            {["*", "+", "-", "/"].map((op) => (
                              <button
                                key={op}
                                type="button"
                                onClick={() => appendFormulaToken(idx, op)}
                                style={{ padding: "1px 6px", borderRadius: 4, border: `1px solid ${WARNA.garis}`, background: WARNA.kartu, color: WARNA.teks, fontSize: 11, fontWeight: 600, cursor: "pointer" }}
                              >
                                {op}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {col.type === "status" && (
                        <div style={{ marginTop: 8, paddingLeft: 70, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
                          <div>
                            <label style={labelS}>Kolom yang dicek</label>
                            <select value={col.statusField || ""} onChange={(e) => updateCol(idx, { statusField: e.target.value || undefined })} style={{ ...inpS, height: 30, fontSize: 12 }}>
                              <option value="">Pilih kolom...</option>
                              {col.statusField && !kolomStatus.some((nk) => nk.key === col.statusField) && <option value={col.statusField}>{col.statusField}</option>}
                              {kolomStatus.map((nk) => (
                                <option key={nk.key} value={nk.key}>
                                  {nk.label} ({nk.key})
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label style={labelS}>Teks bila nilainya 0</label>
                            <input value={col.matchText || ""} onChange={(e) => updateCol(idx, { matchText: e.target.value || undefined })} placeholder="Sesuai" style={{ ...inpS, height: 30, fontSize: 12 }} />
                          </div>
                          <div>
                            <label style={labelS}>Teks bila bukan 0</label>
                            <input value={col.mismatchText || ""} onChange={(e) => updateCol(idx, { mismatchText: e.target.value || undefined })} placeholder="Tidak Sesuai" style={{ ...inpS, height: 30, fontSize: 12 }} />
                          </div>
                        </div>
                      )}

                      {isExpanded && (
                        <div
                          style={{
                            marginTop: 8,
                            paddingTop: 8,
                            paddingLeft: 70,
                            borderTop: `1px dashed ${WARNA.garis}`,
                            display: "grid",
                            gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                            gap: 10,
                            alignItems: "end",
                          }}
                        >
                          {useGroup && (
                            <div>
                              <label style={labelS}>Posisi Kolom</label>
                              <select value={col.position || "beforeGroup"} onChange={(e) => updateCol(idx, { position: e.target.value as any })} style={{ ...inpS, height: 30, fontSize: 12 }}>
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
                              style={{ ...inpS, height: 30, fontSize: 12, background: col.headerBg || WARNA.kartu, color: col.headerBg ? WARNA.teksDiWarnaKolom : WARNA.teks }}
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
                            <input value={col.placeholder || ""} onChange={(e) => updateCol(idx, { placeholder: e.target.value })} placeholder="Opsional..." style={{ ...inpS, height: 30, fontSize: 12 }} />
                          </div>
                          <div style={{ paddingBottom: 5 }}>
                            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: WARNA.redup, cursor: "pointer" }}>
                              <input type="checkbox" checked={Boolean(col.required)} onChange={(e) => updateCol(idx, { required: e.target.checked })} />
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

            <div style={{ height: 1, background: WARNA.garis, margin: "16px 0" }} />

            <div>
              <button
                type="button"
                onClick={() => setShowAdvancedSync((v) => !v)}
                style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", border: "none", background: "transparent", color: WARNA.teks, fontFamily: "inherit", padding: 0, cursor: "pointer", textAlign: "left" }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 600 }}>Sinkron Total ke Field Form (Opsional)</span>
                  {syncCol && syncTarget && (
                    <span style={{ fontSize: 11, fontWeight: 500, color: WARNA.hijau, background: WARNA.hijauLembut, border: `1px solid ${WARNA.hijauGaris}`, padding: "1px 7px", borderRadius: 999 }}>
                      {syncCol} → {syncTarget}
                    </span>
                  )}
                </div>
                <span style={{ fontSize: 12, color: WARNA.utama, fontWeight: 500 }}>{showAdvancedSync ? "Tutup" : "Atur"}</span>
              </button>

              {showAdvancedSync && (
                <>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12, marginTop: 10 }}>
                    <div>
                      <label style={labelS}>Kolom Sumber (Angka / Rumus)</label>
                      <select value={syncCol} onChange={(e) => setSyncCol(e.target.value)} style={inpS}>
                        <option value="">-- Tidak disinkronkan --</option>
                        {syncCol && !columns.some((c) => c.key === syncCol) && <option value={syncCol}>{syncCol}</option>}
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
                      <input value={syncTarget} onChange={(e) => setSyncTarget(e.target.value)} placeholder="Contoh: totalNilaiPO" style={{ ...inpS, fontFamily: FONT_KODE }} />
                    </div>
                  </div>
                  {syncTambahan > 0 && (
                    <div style={{ fontSize: 11.5, color: WARNA.redup, marginTop: 6 }}>
                      Preset ini punya {syncTambahan} aturan sinkron tambahan. Aturan itu tidak diubah di sini dan tetap ikut tersimpan.
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {activeTab === "preview" && (
          <div style={{ padding: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
              <div style={{ fontSize: 12.5, color: WARNA.redup }}>
                <strong>{columns.length} kolom</strong> ({editableCount} bisa diisi, {lockedCount} terkunci)
                {useGroup ? ` · + Grup ${groupLabel}` : ""} · Tampilan sama dengan di form
              </div>
              <button type="button" onClick={() => setActiveTab("editor")} style={btnSecondary}>
                Kembali ke Konfigurasi
              </button>
            </div>
            <DynamicTableField
              key={previewKey}
              alurkerjaParams={rawProps?.alurkerjaParams}
              item={{
                name: "preview_table",
                label: { id: tableTitle || namaPreset || "Pratinjau Tabel" },
                additional_mfe_config: builtConfig,
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
