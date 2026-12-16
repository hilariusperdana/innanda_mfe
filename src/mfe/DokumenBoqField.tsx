import React, { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { AlurkerjaMfeInputProps } from "../shared/types/alurkerja";

const UNIT_OPTIONS = ["Pcs", "Meter", "Batang", "Roll", "Unit", "Set", "Box", "Lot", "Ls", "Lainnya"];
const DEFAULT_LOCATIONS = ["Lokasi 1", "Lokasi 2", "Lokasi 3", "Lokasi 4", "Lokasi 5", "Lokasi 6"];
const CHUNK_SIZE = 3600;
const MAX_CHUNKS = 10;

/**
 * Compact BOQ row structure to stay compact for Camunda process variables:
 * d = DESIGNATOR
 * u = URAIAN
 * s = SATUAN
 * v = Volume array (indexed by locations[])
 */
export interface CompactBoqRow {
  d: string;
  u: string;
  s: string;
  v: number[];
}

export interface BoqPayload {
  l: string[]; // Nama Lokasi columns
  r: CompactBoqRow[];
}

function createEmptyBoqRow(locCount: number): CompactBoqRow {
  return {
    d: "",
    u: "",
    s: "Pcs",
    v: Array.from({ length: locCount }, () => 0),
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

function parseInitialBoq(raw: any): BoqPayload | null {
  if (!raw) return null;
  let obj = raw;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      obj = JSON.parse(trimmed);
    } catch {
      return null;
    }
  }
  if (obj && Array.isArray(obj.l) && Array.isArray(obj.r)) {
    const locs = obj.l.length > 0 ? obj.l.map((x: any, i: number) => String(x || `Lokasi ${i + 1}`)) : [...DEFAULT_LOCATIONS];
    const rows: CompactBoqRow[] = obj.r.map((row: any) => ({
      d: String(row?.d ?? row?.designator ?? ""),
      u: String(row?.u ?? row?.uraian ?? ""),
      s: String(row?.s ?? row?.satuan ?? "Pcs") || "Pcs",
      v: locs.map((_: string, i: number) => parseNumber(row?.v?.[i] ?? 0)),
    }));
    return { l: locs, r: rows };
  }
  return null;
}

/**
 * Parse 2-row (or 1-row) BOQ Excel format:
 * Row H:   NO | DESIGNATOR | URAIAN | SATUAN | Volume | Volume | ... | Total Volume
 * Row H+1:    |            |        |        | NAMA LOKASI | NAMA LOKASI | ... |
 */
function parseBoqSheet(sheet: XLSX.WorkSheet): { locations: string[]; rows: CompactBoqRow[] } | null {
  const matrix = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: "" });
  if (!matrix || matrix.length === 0) return null;

  // Locate header row containing DESIGNATOR or URAIAN
  let headerIdx = -1;
  for (let i = 0; i < Math.min(matrix.length, 25); i++) {
    const normCells = matrix[i].map(normalizeHeader);
    if (normCells.some((c) => c.includes("designator")) || (normCells.some((c) => c.includes("uraian")) && normCells.some((c) => c.includes("satuan")))) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1) return null;

  const headerRow = matrix[headerIdx];
  const subRow = matrix[headerIdx + 1] ?? [];
  const normHeader = headerRow.map(normalizeHeader);
  const normSub = subRow.map(normalizeHeader);

  const colDes = normHeader.findIndex((c) => c.includes("designator"));
  const colUraian = normHeader.findIndex((c) => c.includes("uraian") || c.includes("deskripsi") || c.includes("material"));
  const colSatuan = normHeader.findIndex((c) => c.includes("satuan") || c.includes("unit") || c.includes("uom"));
  const colTotal = normHeader.findIndex((c) => c.includes("totalvolume") || c === "total");

  // Detect if headerIdx + 1 is a sub-header row (e.g. "NAMA LOKASI" or non-numeric labels while designator/uraian is blank)
  const hasSubHeader =
    headerIdx + 1 < matrix.length &&
    (normSub.some((c) => c.includes("namalokasi") || c.includes("lokasi")) ||
      ((colDes === -1 || !String(subRow[colDes] ?? "").trim()) &&
        (colUraian === -1 || !String(subRow[colUraian] ?? "").trim()) &&
        subRow.some((c) => String(c ?? "").trim() !== "")));

  // Find volume columns between SATUAN (or URAIAN) and Total Volume
  const startVolCol = Math.max(colSatuan, colUraian, colDes) + 1;
  const endVolCol = colTotal > startVolCol ? colTotal : headerRow.length;

  const volColIndices: number[] = [];
  const locations: string[] = [];

  for (let c = startVolCol; c < endVolCol; c++) {
    const topLabel = String(headerRow[c] ?? "").trim();
    const subLabel = hasSubHeader ? String(subRow[c] ?? "").trim() : "";
    const topNorm = normalizeHeader(topLabel);
    if (topNorm.includes("total") || topNorm.includes("harga") || topNorm.includes("keterangan")) {
      continue;
    }
    if (topLabel || subLabel) {
      volColIndices.push(c);
      const isGeneric = !subLabel || normalizeHeader(subLabel) === "namalokasi";
      if (hasSubHeader) {
        locations.push(isGeneric ? `Lokasi ${volColIndices.length}` : subLabel);
      } else {
        const isGenericTop = !topLabel || normalizeHeader(topLabel) === "volume";
        locations.push(isGenericTop ? `Lokasi ${volColIndices.length}` : topLabel);
      }
    }
  }

  if (volColIndices.length === 0) {
    // Default 6 locations if sheet had no explicit volume columns
    for (let i = 0; i < 6; i++) {
      volColIndices.push(startVolCol + i);
      locations.push(`Lokasi ${i + 1}`);
    }
  }

  const dataStartIdx = headerIdx + (hasSubHeader ? 2 : 1);
  const rows: CompactBoqRow[] = [];

  for (let r = dataStartIdx; r < matrix.length; r++) {
    const rowArr = matrix[r];
    if (!rowArr || rowArr.length === 0) continue;

    const d = colDes >= 0 ? String(rowArr[colDes] ?? "").trim() : "";
    const u = colUraian >= 0 ? String(rowArr[colUraian] ?? "").trim() : "";
    const s = colSatuan >= 0 ? String(rowArr[colSatuan] ?? "").trim() || "Pcs" : "Pcs";
    const v = volColIndices.map((ci) => parseNumber(rowArr[ci]));

    // Skip empty rows, filter rows, or grand total rows
    const hasVolume = v.some((n) => n !== 0);
    if (!d && !u && !hasVolume) continue;
    if (/^(total|jumlah|grand\s*total|subtotal)\b/i.test(d) || /^(total|jumlah|grand\s*total|subtotal)\b/i.test(u)) {
      continue;
    }

    rows.push({ d, u, s, v });
  }

  return { locations, rows };
}

export default function DokumenBoqField(input: AlurkerjaMfeInputProps) {
  const form = input.props?.form ?? input.form;
  const item = input.props?.item ?? input.item;
  const alurkerjaParams = input.alurkerjaParams ?? {};

  const fieldName = item?.name || "dokumenBOQ";
  const isReadOnly = Boolean(item?.disabled || item?.additional_mfe_config?.readOnly);
  const isRequired = Boolean(item?.constraints?.required);
  const syncSummaryFields = item?.additional_mfe_config?.syncSummaryFields !== false;

  const labelText = useMemo(() => {
    if (!item?.label) return "Dokumen BOQ Kebutuhan Request Material";
    if (typeof item.label === "string") return item.label;
    return item.label.id || item.label.en || "Dokumen BOQ Kebutuhan Request Material";
  }, [item?.label]);

  const initialData = useMemo<BoqPayload>(() => {
    const raw = readChunkedValue(fieldName, form, alurkerjaParams) ?? item?.defaultValue;
    const parsed = parseInitialBoq(raw);
    if (parsed && parsed.r.length > 0) return parsed;
    return {
      l: [...DEFAULT_LOCATIONS],
      r: isReadOnly ? [] : [createEmptyBoqRow(DEFAULT_LOCATIONS.length)],
    };
  }, [fieldName]);

  const [locations, setLocations] = useState<string[]>(initialData.l);
  const [rows, setRows] = useState<CompactBoqRow[]>(initialData.r);
  const [uploadInfo, setUploadInfo] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const summary = useMemo(() => {
    const colTotals = locations.map((_, colIdx) =>
      rows.reduce((acc, r) => acc + (Number(r.v[colIdx]) || 0), 0)
    );
    const grandTotalVolume = colTotals.reduce((acc, n) => acc + n, 0);
    const payloadObj: BoqPayload = { l: locations, r: rows };
    const serialized = JSON.stringify(payloadObj);

    const chunks: string[] = [];
    for (let i = 0; i < serialized.length; i += CHUNK_SIZE) {
      chunks.push(serialized.slice(i, i + CHUNK_SIZE));
    }
    if (chunks.length === 0) chunks.push('{"l":[],"r":[]}');

    return {
      colTotals,
      grandTotalVolume,
      charCount: serialized.length,
      chunks,
    };
  }, [locations, rows]);

  const validationError = useMemo(() => {
    if (isReadOnly) return null;
    if (summary.chunks.length > MAX_CHUNKS) {
      return `Ukuran data BOQ melebihi batas (${summary.charCount} karakter / ${MAX_CHUNKS} chunk).`;
    }
    if (isRequired) {
      if (rows.length === 0) return "Minimal 1 baris material BOQ wajib diisi atau di-upload dari Excel.";
      const hasIncomplete = rows.some((r) => !r.d.trim() && !r.u.trim());
      if (hasIncomplete) return "Designator atau Uraian material wajib diisi pada setiap baris.";
    }
    return null;
  }, [isReadOnly, isRequired, rows, summary.charCount, summary.chunks.length]);

  useEffect(() => {
    if (!form?.setValue || isReadOnly) return;

    form.setValue(fieldName, summary.chunks[0], { shouldDirty: true, shouldValidate: true });
    form.setValue(`${fieldName}_chunks`, summary.chunks.length, { shouldDirty: true });
    for (let i = 2; i <= MAX_CHUNKS; i++) {
      const chunkVal = summary.chunks[i - 1] ?? "";
      if (chunkVal || form.getValues?.(`${fieldName}_${i}`)) {
        form.setValue(`${fieldName}_${i}`, chunkVal, { shouldDirty: true });
      }
    }

    if (syncSummaryFields) {
      form.setValue("totalItemBOQ", rows.length, { shouldDirty: true });
      form.setValue("totalVolumeBOQ", summary.grandTotalVolume, { shouldDirty: true });
    }

    if (validationError && form.setError) {
      form.setError(fieldName, { type: "manual", message: validationError });
    } else if (!validationError && form.clearErrors) {
      form.clearErrors(fieldName);
    }
  }, [
    summary.chunks,
    summary.grandTotalVolume,
    rows.length,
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
      let parsed: { locations: string[]; rows: CompactBoqRow[] } | null = null;
      let matchedSheet = "";

      for (const sname of workbook.SheetNames) {
        const res = parseBoqSheet(workbook.Sheets[sname]);
        if (res && res.rows.length > 0) {
          parsed = res;
          matchedSheet = sname;
          break;
        }
      }

      if (!parsed || parsed.rows.length === 0) {
        setUploadInfo({
          type: "error",
          text: "Tidak ditemukan data BOQ valid. Pastikan file Excel memiliki kolom DESIGNATOR, URAIAN, SATUAN, dan kolom Volume per lokasi.",
        });
        return;
      }

      setLocations(parsed.locations);
      setRows(parsed.rows);
      setUploadInfo({
        type: "success",
        text: `Berhasil membaca ${parsed.rows.length} item BOQ (${parsed.locations.length} lokasi) dari "${file.name}" (sheet: ${matchedSheet}). Silakan cek preview di bawah.`,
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
    const locHeaders = locations.length > 0 ? locations : DEFAULT_LOCATIONS;
    const row1 = ["NO", "DESIGNATOR", "URAIAN", "SATUAN", ...locHeaders.map(() => "Volume"), "Total Volume"];
    const row2 = ["", "", "", "", ...locHeaders, ""];
    const sampleRows = [
      [1, "OTB 24 Core", "OTB 24 Core Fiberstar Merk PAZ", "Pcs", 2, 1, 0, 0, 0, 0, 3],
      [2, "OTB 48 Core", "OTB 48 Core Fiberstar Merk PAZ", "Pcs", 1, 2, 1, 0, 0, 0, 4],
      [3, "OTB 96 Core", "OTB 96 Core Fiberstar Merk PAZ", "Pcs", 0, 1, 1, 0, 0, 0, 2],
      [4, "Pigtail SC/UPC", "Pigtail SC-UPC 2 Meter", "Pcs", 24, 48, 24, 0, 0, 0, 96],
      [5, "Patchcord 5m", "Patchcord 5m", "Pcs", 12, 12, 6, 0, 0, 0, 30],
    ];
    // Pad or slice sample rows to match current locHeaders count
    const normalizedSamples = sampleRows.map((sr) => {
      const vols = locHeaders.map((_, i) => (sr[4 + i] as number) ?? 0);
      const tot = vols.reduce((a, b) => a + b, 0);
      return [sr[0], sr[1], sr[2], sr[3], ...vols, tot];
    });

    const aoa = [row1, row2, ...normalizedSamples];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!merges"] = [
      { s: { r: 0, c: 0 }, e: { r: 1, c: 0 } },
      { s: { r: 0, c: 1 }, e: { r: 1, c: 1 } },
      { s: { r: 0, c: 2 }, e: { r: 1, c: 2 } },
      { s: { r: 0, c: 3 }, e: { r: 1, c: 3 } },
      { s: { r: 0, c: 4 + locHeaders.length }, e: { r: 1, c: 4 + locHeaders.length } },
    ];
    ws["!cols"] = [
      { wch: 6 },
      { wch: 22 },
      { wch: 36 },
      { wch: 10 },
      ...locHeaders.map(() => ({ wch: 15 })),
      { wch: 14 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "BOQ Material");
    XLSX.writeFile(wb, "Template_Dokumen_BOQ_Innanda.xlsx");
  };

  const updateRowField = (rowIdx: number, patch: Partial<CompactBoqRow>) => {
    setRows((prev) => prev.map((r, i) => (i === rowIdx ? { ...r, ...patch } : r)));
  };

  const updateRowVolume = (rowIdx: number, locIdx: number, val: number) => {
    setRows((prev) =>
      prev.map((r, i) => {
        if (i !== rowIdx) return r;
        const nextV = [...r.v];
        nextV[locIdx] = val;
        return { ...r, v: nextV };
      })
    );
  };

  const addRow = () => {
    setRows((prev) => [...prev, createEmptyBoqRow(locations.length)]);
  };

  const removeRow = (rowIdx: number) => {
    setRows((prev) => prev.filter((_, i) => i !== rowIdx));
  };

  const addLocation = () => {
    const nextIdx = locations.length + 1;
    setLocations((prev) => [...prev, `Lokasi ${nextIdx}`]);
    setRows((prev) => prev.map((r) => ({ ...r, v: [...r.v, 0] })));
  };

  const removeLocation = (locIdx: number) => {
    if (locations.length <= 1) return;
    setLocations((prev) => prev.filter((_, i) => i !== locIdx));
    setRows((prev) => prev.map((r) => ({ ...r, v: r.v.filter((_, i) => i !== locIdx) })));
  };

  const renameLocation = (locIdx: number, newName: string) => {
    setLocations((prev) => prev.map((name, i) => (i === locIdx ? newName : name)));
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
            Format <strong>BOQ Kebutuhan Request Material</strong> (Designator, Uraian, Satuan, Volume per Lokasi, &amp; Total Volume otomatis). Upload Excel langsung tampil di tabel ini.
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
              Download Template BOQ (.xlsx)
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
              Upload Excel BOQ (.xlsx)
            </button>
            <button
              type="button"
              onClick={addLocation}
              style={{
                padding: "6px 10px",
                fontSize: 12,
                fontWeight: 600,
                color: "#1d4ed8",
                background: "#eff6ff",
                border: "1px solid #bfdbfe",
                borderRadius: 6,
                cursor: "pointer",
              }}
            >
              + Tambah Lokasi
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

      {/* Upload Status Banner */}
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

      {/* Responsive BOQ Table */}
      <div style={{ width: "100%", overflowX: "auto", border: "1px solid #cbd5e1", borderRadius: 8 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 680 + locations.length * 105 }}>
          <thead>
            <tr>
              <th rowSpan={2} style={{ ...thStyle, width: 42 }}>NO</th>
              <th rowSpan={2} style={{ ...thStyle, minWidth: 155 }}>DESIGNATOR</th>
              <th rowSpan={2} style={{ ...thStyle, minWidth: 230 }}>URAIAN</th>
              <th rowSpan={2} style={{ ...thStyle, width: 90 }}>SATUAN</th>
              {locations.map((_, locIdx) => (
                <th key={`vol-${locIdx}`} style={{ ...thStyle, minWidth: 105, background: "#e2e8f0" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 4 }}>
                    <span>Volume</span>
                    {!isReadOnly && locations.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeLocation(locIdx)}
                        title="Hapus kolom lokasi ini"
                        style={{
                          padding: "0 4px",
                          fontSize: 11,
                          lineHeight: "14px",
                          color: "#dc2626",
                          background: "transparent",
                          border: "none",
                          cursor: "pointer",
                        }}
                      >
                        ×
                      </button>
                    )}
                  </div>
                </th>
              ))}
              <th rowSpan={2} style={{ ...thStyle, width: 105, background: "#fef9c3", color: "#854d0e" }}>
                Total Volume
              </th>
              {!isReadOnly && (
                <th rowSpan={2} style={{ ...thStyle, width: 46 }}>Aksi</th>
              )}
            </tr>
            <tr>
              {locations.map((locName, locIdx) => (
                <th key={`loc-${locIdx}`} style={{ ...thStyle, padding: "4px 6px", background: "#f8fafc" }}>
                  {isReadOnly ? (
                    <span style={{ fontWeight: 600, fontSize: 11 }}>{locName}</span>
                  ) : (
                    <input
                      type="text"
                      value={locName}
                      placeholder="NAMA LOKASI"
                      onChange={(e) => renameLocation(locIdx, e.target.value)}
                      style={{
                        ...cellInputStyle,
                        fontSize: 11,
                        fontWeight: 600,
                        textAlign: "center",
                        padding: "4px 6px",
                      }}
                    />
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={5 + locations.length + (isReadOnly ? 0 : 1)}
                  style={{ ...tdStyle, textAlign: "center", color: "#64748b", padding: 16 }}
                >
                  Belum ada data BOQ. Klik &ldquo;Upload Excel BOQ&rdquo; atau &ldquo;+ Tambah Baris&rdquo;.
                </td>
              </tr>
            ) : (
              rows.map((row, rowIdx) => {
                const rowTotal = row.v.reduce((a, b) => a + (Number(b) || 0), 0);
                return (
                  <tr key={rowIdx} style={{ background: rowIdx % 2 === 0 ? "#ffffff" : "#f8fafc" }}>
                    <td style={{ ...tdStyle, textAlign: "center", color: "#64748b", fontWeight: 500 }}>
                      {rowIdx + 1}
                    </td>
                    <td style={tdStyle}>
                      {isReadOnly ? (
                        <span style={{ fontWeight: 500 }}>{row.d || "-"}</span>
                      ) : (
                        <input
                          type="text"
                          value={row.d}
                          placeholder="Contoh: OTB 24 Core"
                          onChange={(e) => updateRowField(rowIdx, { d: e.target.value })}
                          style={cellInputStyle}
                        />
                      )}
                    </td>
                    <td style={tdStyle}>
                      {isReadOnly ? (
                        <span>{row.u || "-"}</span>
                      ) : (
                        <input
                          type="text"
                          value={row.u}
                          placeholder="Contoh: OTB 24 Core Fiberstar Merk PAZ"
                          onChange={(e) => updateRowField(rowIdx, { u: e.target.value })}
                          style={cellInputStyle}
                        />
                      )}
                    </td>
                    <td style={{ ...tdStyle, textAlign: "center" }}>
                      {isReadOnly ? (
                        <span>{row.s || "-"}</span>
                      ) : (
                        <select
                          value={UNIT_OPTIONS.includes(row.s) ? row.s : "Lainnya"}
                          onChange={(e) => updateRowField(rowIdx, { s: e.target.value })}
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
                    {locations.map((_, locIdx) => {
                      const val = Number(row.v[locIdx]) || 0;
                      return (
                        <td key={locIdx} style={{ ...tdStyle, textAlign: "right" }}>
                          {isReadOnly ? (
                            <span style={{ color: val === 0 ? "#94a3b8" : "#0f172a" }}>
                              {val === 0 ? "-" : val.toLocaleString("id-ID")}
                            </span>
                          ) : (
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={val === 0 ? "" : val}
                              placeholder="-"
                              onChange={(e) => updateRowVolume(rowIdx, locIdx, parseFloat(e.target.value) || 0)}
                              style={{ ...cellInputStyle, textAlign: "right" }}
                            />
                          )}
                        </td>
                      );
                    })}
                    <td
                      style={{
                        ...tdStyle,
                        textAlign: "right",
                        fontWeight: 700,
                        background: "#fefce8",
                        color: rowTotal === 0 ? "#94a3b8" : "#854d0e",
                      }}
                    >
                      {rowTotal === 0 ? "-" : rowTotal.toLocaleString("id-ID")}
                    </td>
                    {!isReadOnly && (
                      <td style={{ ...tdStyle, textAlign: "center" }}>
                        <button
                          type="button"
                          onClick={() => removeRow(rowIdx)}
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
            <tr style={{ background: "#f1f5f9", fontWeight: 700 }}>
              <td colSpan={4} style={{ ...tdStyle, borderTop: "2px solid #cbd5e1" }}>
                Total ({rows.length} item BOQ)
              </td>
              {summary.colTotals.map((tot, locIdx) => (
                <td key={`tot-${locIdx}`} style={{ ...tdStyle, textAlign: "right", borderTop: "2px solid #cbd5e1" }}>
                  {tot === 0 ? "-" : tot.toLocaleString("id-ID")}
                </td>
              ))}
              <td
                style={{
                  ...tdStyle,
                  textAlign: "right",
                  borderTop: "2px solid #cbd5e1",
                  background: "#fef08a",
                  color: "#713f12",
                }}
              >
                {summary.grandTotalVolume === 0 ? "-" : summary.grandTotalVolume.toLocaleString("id-ID")}
              </td>
              {!isReadOnly && (
                <td style={{ ...tdStyle, borderTop: "2px solid #cbd5e1" }} />
              )}
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Footer Info */}
      <div
        style={{
          marginTop: 6,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontSize: 11,
          color: "#64748b",
        }}
      >
        <span>
          {locations.length} kolom lokasi aktif · Total keseluruhan volume: <strong>{summary.grandTotalVolume.toLocaleString("id-ID")}</strong>
        </span>
        <span>
          Payload: {summary.charCount.toLocaleString("id-ID")} char ({summary.chunks.length} chunk)
        </span>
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
