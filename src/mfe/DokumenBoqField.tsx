import React, { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import type { AlurkerjaMfeInputProps } from "../shared/types/alurkerja";
import { parseNumber } from "../shared/angka";
import { HURUF, kotakPesan, tombol, WARNA } from "../shared/tema";
import { useTinggi } from "../shared/useTinggi";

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
  const [uploadInfo, setUploadInfo] = useState<{ type: "ok" | "galat"; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const akarRef = useTinggi();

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
      return "Isi tabel BOQ melebihi kapasitas. Kurangi baris atau persingkat uraian.";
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
          type: "galat",
          text: "Tidak ditemukan data BOQ valid. Pastikan file Excel memiliki kolom DESIGNATOR, URAIAN, SATUAN, dan kolom Volume per lokasi.",
        });
        return;
      }

      setLocations(parsed.locations);
      setRows(parsed.rows);
      setUploadInfo({
        type: "ok",
        text: `${parsed.rows.length} item BOQ (${parsed.locations.length} lokasi) terbaca dari "${file.name}" (sheet ${matchedSheet}). Periksa isinya sebelum mengirim.`,
      });
    } catch (err: any) {
      setUploadInfo({
        type: "galat",
        text: `Excel gagal dibaca: ${err?.message || "format tidak dikenali."}`,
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
  const pemakaian = Math.round((summary.charCount / (MAX_CHUNKS * CHUNK_SIZE)) * 100);

  return (
    <div
      ref={akarRef}
      className="inn-mfe"
      style={{ width: "100%", maxWidth: "100%", minWidth: 0, overflow: "hidden", background: WARNA.kartu, color: WARNA.teks, border: `1px solid ${WARNA.garis}`, borderRadius: 12, padding: 14, boxSizing: "border-box", fontFamily: HURUF }}
    >
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 10 }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 600 }}>
            {labelText}
            {isRequired && !isReadOnly ? <span style={{ color: WARNA.merah, marginLeft: 4 }}>*</span> : null}
          </div>
          <div style={{ fontSize: 12, color: WARNA.redup, marginTop: 2 }}>
            Isi Designator, Uraian, Satuan, dan Volume per lokasi. Total Volume dihitung otomatis.
          </div>
        </div>

        {!isReadOnly && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
            <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" onChange={handleExcelUpload} style={{ display: "none" }} />
            <button type="button" onClick={handleDownloadTemplate} style={tombol("biasa")}>Unduh Template Excel</button>
            <button type="button" onClick={() => fileInputRef.current?.click()} style={tombol("lembut")}>Unggah Excel</button>
            <button type="button" onClick={addLocation} style={tombol("lembut")}>+ Tambah Lokasi</button>
            <button type="button" onClick={addRow} style={tombol("utama")}>+ Tambah Baris</button>
          </div>
        )}
      </div>

      {uploadInfo && <div role="status" style={{ ...kotakPesan(uploadInfo.type), marginBottom: 10 }}>{uploadInfo.text}</div>}

      <div className="inn-gulir">
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 680 + locations.length * 105 }}>
          <thead>
            <tr>
              <th rowSpan={2} style={{ ...thStyle, width: 42 }}>NO</th>
              <th rowSpan={2} style={{ ...thStyle, minWidth: 155 }}>DESIGNATOR</th>
              <th rowSpan={2} style={{ ...thStyle, minWidth: 230 }}>URAIAN</th>
              <th rowSpan={2} style={{ ...thStyle, width: 90 }}>SATUAN</th>
              {locations.map((_, locIdx) => (
                <th key={`vol-${locIdx}`} style={{ ...thStyle, minWidth: 105 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 4 }}>
                    <span>Volume</span>
                    {!isReadOnly && locations.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Hapus kolom ${locations[locIdx]}`}
                        onClick={() => removeLocation(locIdx)}
                        style={{ padding: "0 4px", fontSize: 12, color: WARNA.merah, background: "transparent", border: "none", cursor: "pointer" }}
                      >
                        ×
                      </button>
                    )}
                  </div>
                </th>
              ))}
              <th rowSpan={2} style={{ ...thStyle, width: 105, background: WARNA.utamaLembut, color: WARNA.utama }}>Total Volume</th>
              {!isReadOnly && <th rowSpan={2} style={{ ...thStyle, width: 46 }}>Aksi</th>}
            </tr>
            <tr>
              {locations.map((locName, locIdx) => (
                <th key={`loc-${locIdx}`} style={{ ...thStyle, padding: "4px 6px" }}>
                  {isReadOnly ? (
                    <span style={{ fontWeight: 600, fontSize: 11 }}>{locName}</span>
                  ) : (
                    <input
                      type="text"
                      aria-label={`Nama lokasi ${locIdx + 1}`}
                      value={locName}
                      placeholder="NAMA LOKASI"
                      onChange={(e) => renameLocation(locIdx, e.target.value)}
                      style={{ ...cellInputStyle, fontSize: 11, fontWeight: 600, textAlign: "center", height: 26 }}
                    />
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5 + locations.length + (isReadOnly ? 0 : 1)} style={{ ...tdStyle, textAlign: "center", color: WARNA.redup, padding: 16 }}>
                  {isReadOnly ? "Belum ada data BOQ." : "Belum ada data BOQ. Pilih “Unggah Excel” atau “+ Tambah Baris”."}
                </td>
              </tr>
            ) : (
              rows.map((row, rowIdx) => {
                const rowTotal = row.v.reduce((a, b) => a + (Number(b) || 0), 0);
                return (
                  <tr key={rowIdx}>
                    <td style={{ ...tdStyle, textAlign: "center", color: WARNA.redup }}>{rowIdx + 1}</td>
                    <td style={tdStyle}>
                      {isReadOnly ? (
                        <span style={{ fontWeight: 500 }}>{row.d || "-"}</span>
                      ) : (
                        <input
                          type="text"
                          aria-label={`Designator, baris ${rowIdx + 1}`}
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
                          aria-label={`Uraian, baris ${rowIdx + 1}`}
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
                        // Satuan di luar daftar (mis. dari Excel) tetap tampil apa adanya, tidak diganti "Lainnya".
                        <select aria-label={`Satuan, baris ${rowIdx + 1}`} value={row.s} onChange={(e) => updateRowField(rowIdx, { s: e.target.value })} style={{ ...cellInputStyle, minWidth: 92 }}>
                          {!row.s && <option value="">Pilih…</option>}
                          {row.s && !UNIT_OPTIONS.includes(row.s) && <option value={row.s}>{row.s}</option>}
                          {UNIT_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </select>
                      )}
                    </td>
                    {locations.map((_, locIdx) => {
                      const val = Number(row.v[locIdx]) || 0;
                      return (
                        <td key={locIdx} style={{ ...tdStyle, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                          {isReadOnly ? (
                            <span style={val === 0 ? { color: WARNA.redup } : undefined}>{val === 0 ? "-" : val.toLocaleString("id-ID")}</span>
                          ) : (
                            <input
                              type="number"
                              min={0}
                              step="any"
                              aria-label={`${locations[locIdx]}, baris ${rowIdx + 1}`}
                              value={val === 0 ? "" : val}
                              placeholder="-"
                              onChange={(e) => updateRowVolume(rowIdx, locIdx, parseFloat(e.target.value) || 0)}
                              style={{ ...cellInputStyle, textAlign: "right" }}
                            />
                          )}
                        </td>
                      );
                    })}
                    <td style={{ ...totalStyle, ...(rowTotal === 0 ? { color: WARNA.redup } : null) }}>
                      {rowTotal === 0 ? "-" : rowTotal.toLocaleString("id-ID")}
                    </td>
                    {!isReadOnly && (
                      <td style={{ ...tdStyle, textAlign: "center" }}>
                        <button type="button" aria-label={`Hapus baris ${rowIdx + 1}`} onClick={() => removeRow(rowIdx)} style={{ ...tombol("hapus"), height: 28, padding: "0 10px" }}>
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
            <tr style={{ background: WARNA.halus }}>
              <td colSpan={4} style={kakiStyle}>Total ({rows.length} item BOQ)</td>
              {summary.colTotals.map((tot, locIdx) => (
                <td key={`tot-${locIdx}`} style={{ ...kakiStyle, textAlign: "right" }}>
                  {tot === 0 ? "-" : tot.toLocaleString("id-ID")}
                </td>
              ))}
              <td style={{ ...totalStyle, borderTop: `2px solid ${WARNA.garis}` }}>
                {summary.grandTotalVolume === 0 ? "-" : summary.grandTotalVolume.toLocaleString("id-ID")}
              </td>
              {!isReadOnly && <td style={kakiStyle} />}
            </tr>
          </tfoot>
        </table>
      </div>

      <div style={{ marginTop: 6, display: "flex", justifyContent: "space-between", fontSize: 11.5, color: WARNA.redup }}>
        <span>{locations.length} kolom lokasi</span>
        {!isReadOnly && pemakaian >= 70 && <span>Kapasitas terpakai {pemakaian}%</span>}
      </div>

      {validationError && <div role="alert" style={{ ...kotakPesan("galat"), marginTop: 8 }}>{validationError}</div>}
    </div>
  );
}
