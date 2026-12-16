import React, { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { AlurkerjaMfeInputProps, CompactOpnameRow } from "../shared/types/alurkerja";

const UNIT_OPTIONS = ["Meter", "Batang", "Pcs", "Roll", "Unit", "Set", "Box", "Lot", "Lainnya"];
const CHUNK_SIZE = 3600;
const MAX_CHUNKS = 10; // Up to ~36,000 chars (~300+ material rows)

function createEmptyRow(defaultWarehouse = ""): CompactOpnameRow {
  return {
    m: "",
    u: "Meter",
    g: defaultWarehouse,
    sj: 0,
    op: 0,
    sl: 0,
    st: "Sesuai",
    k: "",
  };
}

function normalizeRow(raw: any): CompactOpnameRow {
  const sj = Number(raw?.sj ?? raw?.aktualSuratJalan ?? 0) || 0;
  const op = Number(raw?.op ?? raw?.opnameTerpakai ?? 0) || 0;
  const sl = sj - op;
  return {
    m: String(raw?.m ?? raw?.namaMaterial ?? "").trim(),
    u: String(raw?.u ?? raw?.satuan ?? "Meter").trim() || "Meter",
    g: String(raw?.g ?? raw?.lokasiGudang ?? "").trim(),
    sj,
    op,
    sl,
    st: sl === 0 ? "Sesuai" : "Tidak Sesuai",
    k: String(raw?.k ?? raw?.keterangan ?? "").trim(),
  };
}

function parseRows(raw: any): CompactOpnameRow[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map(normalizeRow);
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed.map(normalizeRow);
    } catch {
      return [
        {
          m: trimmed,
          u: "Unit",
          g: "",
          sj: 0,
          op: 0,
          sl: 0,
          st: "Sesuai",
          k: "",
        },
      ];
    }
  }
  return [];
}

function readChunkedValue(
  fieldName: string,
  form?: AlurkerjaMfeInputProps["form"],
  alurkerjaParams?: Record<string, any>
): string | null {
  const getVal = (key: string) =>
    form?.getValues?.(key) ??
    alurkerjaParams?.[key] ??
    alurkerjaParams?.processVariables?.[key];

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

function normalizeHeader(h: string): string {
  return String(h || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function parseNumber(val: any): number {
  if (typeof val === "number" && !Number.isNaN(val)) return val;
  if (typeof val === "string") {
    const cleaned = val.replace(/\s+/g, "").replace(/,/g, ".");
    const num = parseFloat(cleaned);
    return Number.isNaN(num) ? 0 : num;
  }
  return 0;
}

function mapExcelRow(rowObj: Record<string, any>): CompactOpnameRow | null {
  const entries = Object.entries(rowObj).map(([k, v]) => [normalizeHeader(k), v] as const);
  const findVal = (patterns: string[]): any => {
    for (const p of patterns) {
      const exact = entries.find(([k]) => k === p);
      if (exact && exact[1] !== undefined && exact[1] !== null && String(exact[1]).trim() !== "") {
        return exact[1];
      }
    }
    for (const p of patterns) {
      const partial = entries.find(([k]) => k.includes(p));
      if (partial && partial[1] !== undefined && partial[1] !== null && String(partial[1]).trim() !== "") {
        return partial[1];
      }
    }
    return "";
  };

  const namaMaterial = String(
    findVal(["namamaterial", "material", "namabarang", "item", "uraian", "deskripsi"])
  ).trim();
  const lokasiGudang = String(
    findVal(["lokasigudang", "gudang", "warehouse", "asalgudang", "lokasi"])
  ).trim();
  const satuan = String(findVal(["satuan", "unit", "uom"])).trim() || "Meter";
  const sj = parseNumber(
    findVal(["aktualsuratjalan", "aktualsj", "suratjalan", "qtysj", "sj", "ambil", "keluar"])
  );
  const op = parseNumber(
    findVal(["opnameterpakai", "terpakai", "opname", "qtyopname", "pemakaian", "aktualterpakai"])
  );
  const keterangan = String(
    findVal(["keterangan", "catatan", "note", "notes", "substitusi", "remarks"])
  ).trim();

  // Skip completely empty rows or summary/total footer rows
  if (!namaMaterial && !lokasiGudang && sj === 0 && op === 0) return null;
  if (/^(total|jumlah|subtotal)\b/i.test(namaMaterial)) return null;

  const sl = sj - op;
  return {
    m: namaMaterial,
    u: satuan,
    g: lokasiGudang,
    sj,
    op,
    sl,
    st: sl === 0 ? "Sesuai" : "Tidak Sesuai",
    k: keterangan,
  };
}

export default function OpnameTableField(input: AlurkerjaMfeInputProps) {
  const form = input.props?.form ?? input.form;
  const item = input.props?.item ?? input.item;
  const alurkerjaParams = input.alurkerjaParams ?? {};

  const fieldName = item?.name || "daftarMaterialOpname";
  const isReadOnly = Boolean(item?.disabled || item?.additional_mfe_config?.readOnly);
  const isRequired = Boolean(item?.constraints?.required);
  const syncSummaryFields = item?.additional_mfe_config?.syncSummaryFields !== false;

  const labelText = useMemo(() => {
    if (!item?.label) return "Daftar Material Opname (Format Standar Bali)";
    if (typeof item.label === "string") return item.label;
    return item.label.id || item.label.en || "Daftar Material Opname (Format Standar Bali)";
  }, [item?.label]);

  const initialRows = useMemo(() => {
    const raw = readChunkedValue(fieldName, form, alurkerjaParams) ?? item?.defaultValue;
    const parsed = parseRows(raw);
    if (parsed.length > 0) return parsed;
    return isReadOnly ? [] : [createEmptyRow()];
  }, [fieldName]);

  const [rows, setRows] = useState<CompactOpnameRow[]>(initialRows);
  const [uploadInfo, setUploadInfo] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const summary = useMemo(() => {
    let totalSJ = 0;
    let totalOp = 0;
    let totalSelisih = 0;
    let adaTidakSesuai = false;

    for (const r of rows) {
      totalSJ += Number(r.sj) || 0;
      totalOp += Number(r.op) || 0;
      const sl = (Number(r.sj) || 0) - (Number(r.op) || 0);
      totalSelisih += sl;
      if (sl !== 0) adaTidakSesuai = true;
    }

    const serialized = JSON.stringify(rows);
    const chunks: string[] = [];
    for (let i = 0; i < serialized.length; i += CHUNK_SIZE) {
      chunks.push(serialized.slice(i, i + CHUNK_SIZE));
    }
    if (chunks.length === 0) chunks.push("[]");

    return {
      totalSJ,
      totalOp,
      totalSelisih,
      statusKeseluruhan: adaTidakSesuai ? "TIDAK_SESUAI" : "SESUAI",
      charCount: serialized.length,
      chunks,
    };
  }, [rows]);

  const validationError = useMemo(() => {
    if (isReadOnly) return null;
    if (summary.chunks.length > MAX_CHUNKS) {
      return `Ukuran data melebihi kapasitas maksimum (${summary.charCount} karakter / ${MAX_CHUNKS} chunk). Kurangi keterangan atau pecah opname parsial.`;
    }
    if (isRequired) {
      if (rows.length === 0) return "Minimal 1 baris material opname wajib diisi atau di-import dari Excel.";
      const hasIncomplete = rows.some((r) => !r.m.trim() || !r.g.trim());
      if (hasIncomplete) return "Nama Material dan Lokasi Gudang wajib diisi di setiap baris.";
    }
    return null;
  }, [isReadOnly, isRequired, rows, summary.charCount, summary.chunks.length]);

  useEffect(() => {
    if (!form?.setValue || isReadOnly) return;

    // Auto-chunk across Camunda String variables (each <= 3600 chars, safely below VARCHAR(4000))
    form.setValue(fieldName, summary.chunks[0], { shouldDirty: true, shouldValidate: true });
    form.setValue(`${fieldName}_chunks`, summary.chunks.length, { shouldDirty: true });
    for (let i = 2; i <= MAX_CHUNKS; i++) {
      const chunkVal = summary.chunks[i - 1] ?? "";
      if (chunkVal || form.getValues?.(`${fieldName}_${i}`)) {
        form.setValue(`${fieldName}_${i}`, chunkVal, { shouldDirty: true });
      }
    }

    if (syncSummaryFields) {
      form.setValue("totalAktualSuratJalan", summary.totalSJ, { shouldDirty: true });
      form.setValue("totalOpnameTerpakai", summary.totalOp, { shouldDirty: true });
      form.setValue("totalSelisihMaterial", summary.totalSelisih, { shouldDirty: true });
      form.setValue("statusKesesuaianOpname", summary.statusKeseluruhan, { shouldDirty: true });
    }

    if (validationError && form.setError) {
      form.setError(fieldName, { type: "manual", message: validationError });
    } else if (!validationError && form.clearErrors) {
      form.clearErrors(fieldName);
    }
  }, [
    summary.chunks,
    summary.totalSJ,
    summary.totalOp,
    summary.totalSelisih,
    summary.statusKeseluruhan,
    validationError,
    fieldName,
    isReadOnly,
    syncSummaryFields,
  ]);

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadInfo(null);

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array" });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        setUploadInfo({ type: "error", text: "File Excel tidak memiliki sheet yang dapat dibaca." });
        return;
      }

      const sheet = workbook.Sheets[firstSheetName];
      const rawJson = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, { defval: "" });
      const parsedRows = rawJson.map(mapExcelRow).filter((r): r is CompactOpnameRow => r !== null);

      if (parsedRows.length === 0) {
        setUploadInfo({
          type: "error",
          text: `Tidak ditemukan baris material valid pada sheet "${firstSheetName}". Pastikan header kolom sesuai template (Nama Material, Satuan, Lokasi Gudang, Aktual Surat Jalan, Opname Terpakai, Keterangan).`,
        });
        return;
      }

      setRows(parsedRows);
      setUploadInfo({
        type: "success",
        text: `Berhasil membaca ${parsedRows.length} baris material dari "${file.name}" (sheet: ${firstSheetName}). Silakan cek preview tabel di bawah sebelum submit.`,
      });
    } catch (err: any) {
      setUploadInfo({
        type: "error",
        text: `Gagal membaca file Excel: ${err?.message || "Format file tidak didukung."}`,
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDownloadTemplate = () => {
    const sampleData = [
      {
        "Nama Material": "Kabel FO ADSS 24 Core",
        Satuan: "Meter",
        "Lokasi Gudang": "Gudang Kubutambahan",
        "Aktual Surat Jalan": 1500,
        "Opname Terpakai": 1500,
        Selisih: 0,
        "Status Kesesuaian": "Sesuai",
        Keterangan: "Substitusi kabel 24-core untuk kebutuhan 12-core",
      },
      {
        "Nama Material": "Tiang Besi 7m",
        Satuan: "Batang",
        "Lokasi Gudang": "Gudang Denpasar",
        "Aktual Surat Jalan": 25,
        "Opname Terpakai": 23,
        Selisih: 2,
        "Status Kesesuaian": "Tidak Sesuai",
        Keterangan: "Sisa 2 batang dikembalikan ke gudang",
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sampleData);
    ws["!cols"] = [
      { wch: 28 },
      { wch: 10 },
      { wch: 24 },
      { wch: 18 },
      { wch: 18 },
      { wch: 12 },
      { wch: 18 },
      { wch: 42 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Opname Material");
    XLSX.writeFile(wb, "Template_Opname_Material_Innanda.xlsx");
  };

  const updateRow = (index: number, patch: Partial<CompactOpnameRow>) => {
    setRows((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row;
        const next = { ...row, ...patch };
        const sj = Number(next.sj) || 0;
        const op = Number(next.op) || 0;
        const sl = sj - op;
        return {
          ...next,
          sj,
          op,
          sl,
          st: sl === 0 ? "Sesuai" : "Tidak Sesuai",
        };
      })
    );
  };

  const addRow = () => {
    const lastWarehouse = rows.length > 0 ? rows[rows.length - 1].g : "";
    setRows((prev) => [...prev, createEmptyRow(lastWarehouse)]);
  };

  const removeRow = (index: number) => {
    setRows((prev) => prev.filter((_, idx) => idx !== index));
  };

  const cellInputStyle: React.CSSProperties = {
    width: "100%",
    boxSizing: "border-box",
    padding: "6px 8px",
    fontSize: 12,
    border: "1px solid #cbd5e1",
    borderRadius: 6,
    background: isReadOnly ? "#f8fafc" : "#ffffff",
    color: "#0f172a",
    outline: "none",
  };

  const thStyle: React.CSSProperties = {
    padding: "8px 10px",
    textAlign: "left",
    fontSize: 11,
    fontWeight: 600,
    color: "#334155",
    background: "#f1f5f9",
    borderBottom: "1px solid #cbd5e1",
    whiteSpace: "nowrap",
  };

  const tdStyle: React.CSSProperties = {
    padding: "6px 8px",
    borderBottom: "1px solid #e2e8f0",
    verticalAlign: "middle",
    fontSize: 12,
    color: "#0f172a",
  };

  return (
    <div
      style={{
        width: "100%",
        background: "#ffffff",
        border: "1px solid #e2e8f0",
        borderRadius: 10,
        padding: 14,
        boxSizing: "border-box",
        fontFamily: "Inter, system-ui, -apple-system, sans-serif",
      }}
    >
      {/* Header & Action Toolbar */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
          marginBottom: 10,
        }}
      >
        <div>
          <div style={{ fontSize: 14, fontWeight: 600, color: "#0f172a" }}>
            {labelText}
            {isRequired && !isReadOnly ? <span style={{ color: "#dc2626", marginLeft: 4 }}>*</span> : null}
          </div>
          <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>
            Rumus otomatis: <strong>Selisih = Aktual Surat Jalan − Opname Terpakai</strong> (0 = Sesuai). Upload Excel langsung menampilkan preview tabel di sini.
          </div>
        </div>

        {!isReadOnly && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleExcelUpload}
              style={{ display: "none" }}
            />
            <button
              type="button"
              onClick={handleDownloadTemplate}
              style={{
                padding: "6px 10px",
                fontSize: 12,
                fontWeight: 500,
                color: "#334155",
                background: "#f8fafc",
                border: "1px solid #cbd5e1",
                borderRadius: 6,
                cursor: "pointer",
              }}
            >
              Download Template (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              style={{
                padding: "6px 12px",
                fontSize: 12,
                fontWeight: 600,
                color: "#ffffff",
                background: "#059669",
                border: "none",
                borderRadius: 6,
                cursor: "pointer",
              }}
            >
              Upload Excel (.xlsx / .csv)
            </button>
            <button
              type="button"
              onClick={addRow}
              style={{
                padding: "6px 12px",
                fontSize: 12,
                fontWeight: 600,
                color: "#ffffff",
                background: "#2563eb",
                border: "none",
                borderRadius: 6,
                cursor: "pointer",
              }}
            >
              + Tambah Baris
            </button>
          </div>
        )}
      </div>

      {/* Excel Upload Status Banner */}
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

      {/* Responsive Table */}
      <div style={{ width: "100%", overflowX: "auto", border: "1px solid #e2e8f0", borderRadius: 8 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 920 }}>
          <thead>
            <tr>
              <th style={{ ...thStyle, width: 36, textAlign: "center" }}>No</th>
              <th style={{ ...thStyle, minWidth: 180 }}>Nama Material</th>
              <th style={{ ...thStyle, width: 95 }}>Satuan</th>
              <th style={{ ...thStyle, minWidth: 145 }}>Lokasi Gudang</th>
              <th style={{ ...thStyle, width: 105, textAlign: "right" }}>Aktual SJ</th>
              <th style={{ ...thStyle, width: 115, textAlign: "right" }}>Opname Terpakai</th>
              <th style={{ ...thStyle, width: 90, textAlign: "right" }}>Selisih</th>
              <th style={{ ...thStyle, width: 115, textAlign: "center" }}>Status</th>
              <th style={{ ...thStyle, minWidth: 180 }}>Keterangan (Substitusi / Catatan)</th>
              {!isReadOnly && <th style={{ ...thStyle, width: 46, textAlign: "center" }}>Aksi</th>}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={isReadOnly ? 9 : 10} style={{ ...tdStyle, textAlign: "center", color: "#64748b", padding: 16 }}>
                  Belum ada data material opname. Klik &ldquo;Upload Excel&rdquo; atau &ldquo;+ Tambah Baris&rdquo;.
                </td>
              </tr>
            ) : (
              rows.map((row, idx) => {
                const isMatch = row.sl === 0;
                const selisihColor = isMatch ? "#15803d" : row.sl > 0 ? "#b45309" : "#b91c1c";
                return (
                  <tr key={idx} style={{ background: idx % 2 === 0 ? "#ffffff" : "#f8fafc" }}>
                    <td style={{ ...tdStyle, textAlign: "center", color: "#64748b", fontWeight: 500 }}>{idx + 1}</td>
                    <td style={tdStyle}>
                      {isReadOnly ? (
                        <span style={{ fontWeight: 500 }}>{row.m || "-"}</span>
                      ) : (
                        <input
                          type="text"
                          value={row.m}
                          placeholder="Contoh: Kabel FO ADSS 24 Core"
                          onChange={(e) => updateRow(idx, { m: e.target.value })}
                          style={cellInputStyle}
                        />
                      )}
                    </td>
                    <td style={tdStyle}>
                      {isReadOnly ? (
                        <span>{row.u || "-"}</span>
                      ) : (
                        <select
                          value={UNIT_OPTIONS.includes(row.u) ? row.u : "Lainnya"}
                          onChange={(e) => updateRow(idx, { u: e.target.value })}
                          style={cellInputStyle}
                        >
                          {UNIT_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td style={tdStyle}>
                      {isReadOnly ? (
                        <span>{row.g || "-"}</span>
                      ) : (
                        <input
                          type="text"
                          value={row.g}
                          placeholder="Kubutambahan / Denpasar"
                          onChange={(e) => updateRow(idx, { g: e.target.value })}
                          style={cellInputStyle}
                        />
                      )}
                    </td>
                    <td style={{ ...tdStyle, textAlign: "right" }}>
                      {isReadOnly ? (
                        <span>{row.sj.toLocaleString("id-ID")}</span>
                      ) : (
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={row.sj}
                          onChange={(e) => updateRow(idx, { sj: parseFloat(e.target.value) || 0 })}
                          style={{ ...cellInputStyle, textAlign: "right" }}
                        />
                      )}
                    </td>
                    <td style={{ ...tdStyle, textAlign: "right" }}>
                      {isReadOnly ? (
                        <span>{row.op.toLocaleString("id-ID")}</span>
                      ) : (
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={row.op}
                          onChange={(e) => updateRow(idx, { op: parseFloat(e.target.value) || 0 })}
                          style={{ ...cellInputStyle, textAlign: "right" }}
                        />
                      )}
                    </td>
                    <td style={{ ...tdStyle, textAlign: "right", fontWeight: 700, color: selisihColor }}>
                      {row.sl > 0 ? `+${row.sl.toLocaleString("id-ID")}` : row.sl.toLocaleString("id-ID")}
                    </td>
                    <td style={{ ...tdStyle, textAlign: "center" }}>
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
                        {row.st}
                      </span>
                    </td>
                    <td style={tdStyle}>
                      {isReadOnly ? (
                        <span>{row.k || "-"}</span>
                      ) : (
                        <input
                          type="text"
                          value={row.k}
                          placeholder="Catatan substitusi / selisih..."
                          onChange={(e) => updateRow(idx, { k: e.target.value })}
                          style={cellInputStyle}
                        />
                      )}
                    </td>
                    {!isReadOnly && (
                      <td style={{ ...tdStyle, textAlign: "center" }}>
                        <button
                          type="button"
                          onClick={() => removeRow(idx)}
                          title="Hapus baris"
                          style={{
                            padding: "4px 8px",
                            fontSize: 12,
                            color: "#dc2626",
                            background: "#fef2f2",
                            border: "1px solid #fecaca",
                            borderRadius: 6,
                            cursor: "pointer",
                          }}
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
          <tfoot>
            <tr style={{ background: "#f8fafc", fontWeight: 600 }}>
              <td colSpan={4} style={{ ...tdStyle, borderTop: "1px solid #cbd5e1", borderBottom: "none" }}>
                Total ({rows.length} item material)
              </td>
              <td style={{ ...tdStyle, textAlign: "right", borderTop: "1px solid #cbd5e1", borderBottom: "none" }}>
                {summary.totalSJ.toLocaleString("id-ID")}
              </td>
              <td style={{ ...tdStyle, textAlign: "right", borderTop: "1px solid #cbd5e1", borderBottom: "none" }}>
                {summary.totalOp.toLocaleString("id-ID")}
              </td>
              <td
                style={{
                  ...tdStyle,
                  textAlign: "right",
                  borderTop: "1px solid #cbd5e1",
                  borderBottom: "none",
                  color: summary.totalSelisih === 0 ? "#15803d" : "#b45309",
                }}
              >
                {summary.totalSelisih > 0
                  ? `+${summary.totalSelisih.toLocaleString("id-ID")}`
                  : summary.totalSelisih.toLocaleString("id-ID")}
              </td>
              <td style={{ ...tdStyle, textAlign: "center", borderTop: "1px solid #cbd5e1", borderBottom: "none" }}>
                <span
                  style={{
                    display: "inline-block",
                    padding: "3px 8px",
                    borderRadius: 999,
                    fontSize: 11,
                    fontWeight: 600,
                    background: summary.statusKeseluruhan === "SESUAI" ? "#dcfce7" : "#fee2e2",
                    color: summary.statusKeseluruhan === "SESUAI" ? "#166534" : "#991b1b",
                  }}
                >
                  {summary.statusKeseluruhan === "SESUAI" ? "Sesuai" : "Tidak Sesuai"}
                </span>
              </td>
              <td colSpan={isReadOnly ? 1 : 2} style={{ ...tdStyle, borderTop: "1px solid #cbd5e1", borderBottom: "none", fontSize: 11, color: "#64748b", textAlign: "right" }}>
                {summary.charCount.toLocaleString("id-ID")} char ({summary.chunks.length} chunk)
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Validation Message */}
      {validationError && (
        <div
          style={{
            marginTop: 8,
            padding: "8px 10px",
            borderRadius: 6,
            background: "#fef2f2",
            border: "1px solid #fecaca",
            color: "#b91c1c",
            fontSize: 12,
          }}
        >
          {validationError}
        </div>
      )}
    </div>
  );
}
