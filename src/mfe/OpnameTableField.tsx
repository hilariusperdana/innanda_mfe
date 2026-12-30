import React, { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import type { AlurkerjaMfeInputProps, CompactOpnameRow } from "../shared/types/alurkerja";
import { parseNumber } from "../shared/angka";
import { HURUF, kotakPesan, lencana, tombol, WARNA } from "../shared/tema";
import { useTinggi } from "../shared/useTinggi";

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

interface KasbonHistoryRow {
  tgl: string;
  nominal: number;
  status: string;
  keterangan: string;
  noRef?: string;
}

function parseKasbonRows(raw: any): KasbonHistoryRow[] {
  if (!raw) return [];
  let list: any[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      return [];
    }
  }
  return list
    .filter((r) => r && typeof r === "object")
    .map((r) => ({
      noRef: String(r.noRef ?? r.nomor ?? r.kasbon_id ?? r.ref ?? "").trim(),
      tgl: String(r.tgl ?? r.tanggal ?? r.tanggalCair ?? r.created_at ?? "-").trim() || "-",
      nominal: parseNumber(r.nominal ?? r.jumlah ?? r.amount ?? r.nilai ?? 0),
      status: String(r.status ?? r.statusKasbon ?? r.statusLPJ ?? "-").trim() || "-",
      keterangan: String(r.keterangan ?? r.catatan ?? r.keperluan ?? r.uraian ?? "-").trim() || "-",
    }));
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
    if (!item?.label) return "Daftar Material Opname";
    if (typeof item.label === "string") return item.label;
    return item.label.id || item.label.en || "Daftar Material Opname";
  }, [item?.label]);

  const initialRows = useMemo(() => {
    const raw = readChunkedValue(fieldName, form, alurkerjaParams) ?? item?.defaultValue;
    const parsed = parseRows(raw);
    if (parsed.length > 0) return parsed;
    return isReadOnly ? [] : [createEmptyRow()];
  }, [fieldName]);

  const [rows, setRows] = useState<CompactOpnameRow[]>(initialRows);
  const [uploadInfo, setUploadInfo] = useState<{ type: "ok" | "galat"; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const akarRef = useTinggi();

  const kasbonFieldName = item?.additional_mfe_config?.kasbonFieldName || "riwayatKasbonMandor";
  const showKasbonConfig = Boolean(item?.additional_mfe_config?.showKasbonHistory);
  const kasbonRows = useMemo(() => {
    const rawPrimary = readChunkedValue(kasbonFieldName, form, alurkerjaParams);
    const parsedPrimary = parseKasbonRows(rawPrimary);
    if (parsedPrimary.length > 0) return parsedPrimary;
    const rawFallback = readChunkedValue("daftarKasbonMandor", form, alurkerjaParams);
    return parseKasbonRows(rawFallback);
  }, [kasbonFieldName, form, alurkerjaParams]);
  const totalKasbon = useMemo(
    () => kasbonRows.reduce((acc, r) => acc + (Number(r.nominal) || 0), 0),
    [kasbonRows]
  );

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
      return "Isi tabel melebihi kapasitas. Kurangi baris atau persingkat keterangan.";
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
        setUploadInfo({ type: "galat", text: "File Excel tidak memiliki sheet yang dapat dibaca." });
        return;
      }

      const sheet = workbook.Sheets[firstSheetName];
      const rawJson = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, { defval: "" });
      const parsedRows = rawJson.map(mapExcelRow).filter((r): r is CompactOpnameRow => r !== null);

      if (parsedRows.length === 0) {
        setUploadInfo({
          type: "galat",
          text: `Tidak ditemukan baris material valid pada sheet "${firstSheetName}". Pastikan header kolom sesuai template (Nama Material, Satuan, Lokasi Gudang, Aktual Surat Jalan, Opname Terpakai, Keterangan).`,
        });
        return;
      }

      setRows(parsedRows);
      setUploadInfo({
        type: "ok",
        text: `${parsedRows.length} baris material terbaca dari "${file.name}" (sheet ${firstSheetName}). Periksa isinya sebelum mengirim.`,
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
    textAlign: "left",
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
  const angkaSelisih = (n: number) => (n > 0 ? `+${n.toLocaleString("id-ID")}` : n.toLocaleString("id-ID"));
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
            Selisih = Aktual Surat Jalan − Opname Terpakai. Selisih 0 berarti Sesuai.
          </div>
        </div>

        {!isReadOnly && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
            <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" onChange={handleExcelUpload} style={{ display: "none" }} />
            <button type="button" onClick={handleDownloadTemplate} style={tombol("biasa")}>Unduh Template Excel</button>
            <button type="button" onClick={() => fileInputRef.current?.click()} style={tombol("lembut")}>Unggah Excel</button>
            <button type="button" onClick={addRow} style={tombol("utama")}>+ Tambah Baris</button>
          </div>
        )}
      </div>

      {uploadInfo && <div role="status" style={{ ...kotakPesan(uploadInfo.type), marginBottom: 10 }}>{uploadInfo.text}</div>}

      <div className="inn-gulir">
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
                <td colSpan={isReadOnly ? 9 : 10} style={{ ...tdStyle, textAlign: "center", color: WARNA.redup, padding: 16 }}>
                  {isReadOnly ? "Belum ada data material opname." : "Belum ada data material opname. Pilih “Unggah Excel” atau “+ Tambah Baris”."}
                </td>
              </tr>
            ) : (
              rows.map((row, idx) => {
                const isMatch = row.sl === 0;
                const selisihColor = isMatch ? WARNA.hijau : row.sl > 0 ? WARNA.kuning : WARNA.merah;
                return (
                  <tr key={idx}>
                    <td style={{ ...tdStyle, textAlign: "center", color: WARNA.redup }}>{idx + 1}</td>
                    <td style={tdStyle}>
                      {isReadOnly ? (
                        <span style={{ fontWeight: 500 }}>{row.m || "-"}</span>
                      ) : (
                        <input
                          type="text"
                          aria-label={`Nama material, baris ${idx + 1}`}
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
                        // Satuan di luar daftar (mis. dari Excel) tetap tampil apa adanya, tidak diganti "Lainnya".
                        <select aria-label={`Satuan, baris ${idx + 1}`} value={row.u} onChange={(e) => updateRow(idx, { u: e.target.value })} style={{ ...cellInputStyle, minWidth: 92 }}>
                          {!row.u && <option value="">Pilih…</option>}
                          {row.u && !UNIT_OPTIONS.includes(row.u) && <option value={row.u}>{row.u}</option>}
                          {UNIT_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>{opt}</option>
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
                          aria-label={`Lokasi gudang, baris ${idx + 1}`}
                          value={row.g}
                          placeholder="Kubutambahan / Denpasar"
                          onChange={(e) => updateRow(idx, { g: e.target.value })}
                          style={cellInputStyle}
                        />
                      )}
                    </td>
                    <td style={{ ...tdStyle, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                      {isReadOnly ? (
                        <span>{row.sj.toLocaleString("id-ID")}</span>
                      ) : (
                        <input
                          type="number"
                          min={0}
                          step="any"
                          aria-label={`Aktual surat jalan, baris ${idx + 1}`}
                          value={row.sj === 0 ? "" : row.sj}
                          placeholder="0"
                          onChange={(e) => updateRow(idx, { sj: parseFloat(e.target.value) || 0 })}
                          style={{ ...cellInputStyle, textAlign: "right" }}
                        />
                      )}
                    </td>
                    <td style={{ ...tdStyle, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                      {isReadOnly ? (
                        <span>{row.op.toLocaleString("id-ID")}</span>
                      ) : (
                        <input
                          type="number"
                          min={0}
                          step="any"
                          aria-label={`Opname terpakai, baris ${idx + 1}`}
                          value={row.op === 0 ? "" : row.op}
                          placeholder="0"
                          onChange={(e) => updateRow(idx, { op: parseFloat(e.target.value) || 0 })}
                          style={{ ...cellInputStyle, textAlign: "right" }}
                        />
                      )}
                    </td>
                    <td style={{ ...tdStyle, textAlign: "right", fontWeight: 700, color: selisihColor, fontVariantNumeric: "tabular-nums" }}>{angkaSelisih(row.sl)}</td>
                    <td style={{ ...tdStyle, textAlign: "center" }}>
                      <span style={lencana(isMatch ? "ok" : "peringatan")}>{row.st}</span>
                    </td>
                    <td style={tdStyle}>
                      {isReadOnly ? (
                        <span>{row.k || "-"}</span>
                      ) : (
                        <input
                          type="text"
                          aria-label={`Keterangan, baris ${idx + 1}`}
                          value={row.k}
                          placeholder="Catatan substitusi / selisih..."
                          onChange={(e) => updateRow(idx, { k: e.target.value })}
                          style={cellInputStyle}
                        />
                      )}
                    </td>
                    {!isReadOnly && (
                      <td style={{ ...tdStyle, textAlign: "center" }}>
                        <button type="button" aria-label={`Hapus baris ${idx + 1}`} onClick={() => removeRow(idx)} style={{ ...tombol("hapus"), height: 28, padding: "0 10px" }}>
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
              <td colSpan={4} style={kakiStyle}>Total ({rows.length} item material)</td>
              <td style={{ ...totalStyle, borderTop: `2px solid ${WARNA.garis}` }}>{summary.totalSJ.toLocaleString("id-ID")}</td>
              <td style={{ ...totalStyle, borderTop: `2px solid ${WARNA.garis}` }}>{summary.totalOp.toLocaleString("id-ID")}</td>
              <td style={{ ...kakiStyle, textAlign: "right", color: summary.totalSelisih === 0 ? WARNA.hijau : WARNA.kuning }}>{angkaSelisih(summary.totalSelisih)}</td>
              <td style={{ ...kakiStyle, textAlign: "center" }}>
                <span style={lencana(summary.statusKeseluruhan === "SESUAI" ? "ok" : "galat")}>{summary.statusKeseluruhan === "SESUAI" ? "Sesuai" : "Tidak Sesuai"}</span>
              </td>
              <td colSpan={isReadOnly ? 1 : 2} style={kakiStyle} />
            </tr>
          </tfoot>
        </table>
      </div>

      {!isReadOnly && pemakaian >= 70 && (
        <div style={{ marginTop: 6, textAlign: "right", fontSize: 11.5, color: WARNA.redup }}>Kapasitas terpakai {pemakaian}%</div>
      )}

      {validationError && <div role="alert" style={{ ...kotakPesan("galat"), marginTop: 8 }}>{validationError}</div>}

      {(kasbonRows.length > 0 || showKasbonConfig) && (
        <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${WARNA.garis}` }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>Riwayat Kasbon Mandor</div>
              <div style={{ fontSize: 11.5, color: WARNA.redup }}>
                Ringkasan kasbon terkait proyek/mandor ini (read-only).
              </div>
            </div>
            {kasbonRows.length > 0 && (
              <span style={lencana("info")}>
                {kasbonRows.length} transaksi · Rp {totalKasbon.toLocaleString("id-ID")}
              </span>
            )}
          </div>
          <div className="inn-gulir">
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 640 }}>
              <thead>
                <tr>
                  <th style={{ ...thStyle, width: 36, textAlign: "center" }}>No</th>
                  <th style={{ ...thStyle, width: 120 }}>No. Ref</th>
                  <th style={{ ...thStyle, width: 110 }}>Tanggal</th>
                  <th style={{ ...thStyle, width: 130, textAlign: "right" }}>Nominal (Rp)</th>
                  <th style={{ ...thStyle, width: 120, textAlign: "center" }}>Status</th>
                  <th style={{ ...thStyle, minWidth: 180 }}>Keterangan</th>
                </tr>
              </thead>
              <tbody>
                {kasbonRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ ...tdStyle, textAlign: "center", color: WARNA.redup, padding: 12 }}>
                      Belum ada riwayat kasbon mandor tercatat.
                    </td>
                  </tr>
                ) : (
                  kasbonRows.map((k, idx) => {
                    const stLow = k.status.toLowerCase();
                    const tone =
                      stLow.includes("lunas") || stLow.includes("selesai") || stLow.includes("setuju")
                        ? "ok"
                        : stLow.includes("tolak") || stLow.includes("overdue") || stLow.includes("terlambat")
                        ? "galat"
                        : "peringatan";
                    return (
                      <tr key={idx}>
                        <td style={{ ...tdStyle, textAlign: "center", color: WARNA.redup }}>{idx + 1}</td>
                        <td style={tdStyle}>{k.noRef || "-"}</td>
                        <td style={tdStyle}>{k.tgl}</td>
                        <td style={{ ...tdStyle, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                          {k.nominal.toLocaleString("id-ID")}
                        </td>
                        <td style={{ ...tdStyle, textAlign: "center" }}>
                          <span style={lencana(tone)}>{k.status}</span>
                        </td>
                        <td style={tdStyle}>{k.keterangan}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {kasbonRows.length > 0 && (
                <tfoot>
                  <tr style={{ background: WARNA.halus }}>
                    <td colSpan={3} style={kakiStyle}>Total Kasbon ({kasbonRows.length} transaksi)</td>
                    <td style={{ ...totalStyle, borderTop: `2px solid ${WARNA.garis}` }}>
                      Rp {totalKasbon.toLocaleString("id-ID")}
                    </td>
                    <td colSpan={2} style={kakiStyle} />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
