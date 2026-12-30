import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buatKlienLaporan } from "../shared/laporan";
import { ambilApi, tokenKedaluwarsa } from "../shared/sesi";
import { HURUF, kotakPesan, lencana, pasangTema, tombol, WARNA } from "../shared/tema";
import { muatUlangSesi, useJagaSesi, useSesi } from "../shared/useSesi";
import {
  angkaQty, divisiDokumen, Kartu, Info, labelField, TabelSederhana, unduhFile, URUTAN_DIVISI,
  urlBisaPreview, urlDownload, ukuranFile, waktuFile, type DocRow,
} from "./ProjectPreviewPage";

pasangTema();

interface PreviewState {
  doc: DocRow;
  url?: string;
  loading: boolean;
  error?: string;
}

const ambilConfig = (item: any) => {
  const c = item?.additional_mfe_config || item?.edit_tabs?.mfeConfig?.additional_mfe_config || {};
  return c.additional_mfe_config && typeof c.additional_mfe_config === "object" ? c.additional_mfe_config : c;
};

const teksNilai = (v: unknown): string => {
  if (v === null || v === undefined || v === "") return "-";
  if (typeof v === "number" || /^-?[0-9]+(\.[0-9]+)?$/.test(String(v))) return angkaQty(v);
  return String(v);
};

export default function DetailPrPoPage(rawProps?: any) {
  const root = rawProps || {};
  const params = root?.alurkerjaParams || root?.props?.alurkerjaParams || {};
  const propsForApi = root?.alurkerjaParams ? root : { ...root, alurkerjaParams: params };
  const item = root?.item || root?.props?.item || root;
  const config = useMemo(() => ambilConfig(item), [item]);
  const klien = useMemo(() => buatKlienLaporan(propsForApi, config), [params.token, params.activeTenant, config]);
  const dashId = config.dashboard_id ? Number(config.dashboard_id) : undefined;
  const jenis: "PR" | "PO" | "INVOICE" = String(config.jenis || "PR").toUpperCase() === "PO" ? "PO" : String(config.jenis || "").toUpperCase() === "INVOICE" ? "INVOICE" : "PR";
  const sebutan = jenis === "INVOICE" ? "Invoice" : jenis;
  const paramName = String(config.param || (jenis === "PO" ? "po_id" : jenis === "INVOICE" ? "no_invoice" : "pr_id"));
  const entityId = String(root?.entityId ?? root?.poId ?? root?.prId ?? root?.invoiceNo ?? "").trim();
  const qids = useMemo(() => {
    const q = config.questions || {};
    return {
      summary: Number(config.q_summary ?? q.summary ?? 0),
      material: Number(config.q_material ?? q.material ?? 0),
      docs: Number(config.q_docs ?? q.docs ?? 0),
      proses: Number(config.q_proses ?? q.proses ?? 0),
    };
  }, [config]);
  const { token, siap } = useSesi(propsForApi);
  useJagaSesi(propsForApi);

  const [data, setData] = useState<{ summary: any[]; material: any[]; docs: any[]; proses: any[] }>({ summary: [], material: [], docs: [], proses: [] });
  const [loading, setLoading] = useState(false);
  const [galat, setGalat] = useState("");
  const [mode, setMode] = useState(() => klien.mode());
  const [versi, setVersi] = useState(0);
  const freshRef = useRef(false);
  const segarkan = useCallback(() => { freshRef.current = true; setVersi((v) => v + 1); }, []);
  const [pesan, setPesan] = useState<{ jenis: "ok" | "peringatan" | "galat" | "info"; teks: string } | null>(null);
  const [divisiAktif, setDivisiAktif] = useState("Semua");
  const [sibuk, setSibuk] = useState("");
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const objUrl = useRef<string | null>(null);
  const inline = Boolean(root?.inline);
  const judul = config.judul || `Preview ${sebutan}`;

  useEffect(() => {
    const t = setInterval(() => setMode(klien.mode()), 1500);
    return () => clearInterval(t);
  }, [klien]);

  useEffect(() => {
    if (!siap || !entityId || !dashId || !qids.summary) return undefined;
    let aktif = true;
    setLoading(true);
    setGalat("");
    setPesan(null);
    const p = { [paramName]: entityId };
    Promise.allSettled([
      klien.jalankan(qids.summary, p, dashId, { segarkan: freshRef.current }),
      klien.jalankan(qids.material, p, dashId, { segarkan: freshRef.current }),
      klien.jalankan(qids.docs, p, dashId, { segarkan: freshRef.current }),
      klien.jalankan(qids.proses, p, dashId, { segarkan: freshRef.current }),
    ]).then((hasil) => {
      if (!aktif) return;
      const ambil = (i: number) => (hasil[i].status === "fulfilled" ? (hasil[i] as PromiseFulfilledResult<any[]>).value || [] : []);
      const errors = hasil.filter((h): h is PromiseRejectedResult => h.status === "rejected").map((h) => h.reason?.message || String(h.reason));
      setData({ summary: ambil(0), material: ambil(1), docs: ambil(2), proses: ambil(3) });
      if (errors.length) setGalat(errors[0]);
      if (tokenKedaluwarsa(token) && hasil.some((h) => h.status === "rejected" && (h as PromiseRejectedResult).reason?.jenis === "sesi")) muatUlangSesi();
    }).finally(() => { if (aktif) { freshRef.current = false; setLoading(false); } });
    return () => { aktif = false; };
  }, [klien, dashId, entityId, paramName, qids, mode, versi, siap, token]);

  const ambilBlob = useCallback(async (doc: DocRow): Promise<Blob> => {
    if (!doc.attachment_id) throw new Error("Attachment ID tidak tersedia.");
    const res = await ambilApi(urlDownload(doc.attachment_id), { headers: { "x-act-env": klien.mode(), Accept: "*/*" } }, propsForApi);
    if (!res.ok) throw new Error(res.status === 401 ? "Sesi sudah berakhir atau file tidak dapat diakses." : `Gagal mengambil file (HTTP ${res.status}).`);
    return await res.blob();
  }, [klien, propsForApi]);

  const putarPreview = useCallback(async (doc: DocRow) => {
    if (objUrl.current) { URL.revokeObjectURL(objUrl.current); objUrl.current = null; }
    setPreview({ doc, loading: true });
    try {
      const blob = await ambilBlob(doc);
      const url = URL.createObjectURL(blob);
      objUrl.current = url;
      setPreview({ doc, url, loading: false });
    } catch (e: any) {
      setPreview({ doc, loading: false, error: e?.message || "Preview gagal dimuat." });
    }
  }, [ambilBlob]);

  const tutupPreview = useCallback(() => {
    if (objUrl.current) { URL.revokeObjectURL(objUrl.current); objUrl.current = null; }
    setPreview(null);
  }, []);

  const unduh = useCallback(async (doc: DocRow) => {
    const id = String(doc.attachment_id || "");
    setSibuk(id);
    setPesan({ jenis: "info", teks: `Menyiapkan unduhan ${doc.file_name || "dokumen"}…` });
    try {
      const blob = await ambilBlob(doc);
      unduhFile(blob, String(doc.file_name || "dokumen"));
      setPesan({ jenis: "ok", teks: `${doc.file_name || "Dokumen"} berhasil diunduh.` });
    } catch (e: any) {
      setPesan({ jenis: "galat", teks: e?.message || "Dokumen gagal diunduh." });
    } finally {
      setSibuk("");
    }
  }, [ambilBlob]);

  useEffect(() => () => { if (objUrl.current) URL.revokeObjectURL(objUrl.current); }, []);
  useEffect(() => { setDivisiAktif("Semua"); }, [entityId]);

  const samar = data.summary[0];
  const dokumen = useMemo(() => {
    const seen = new Set<string>();
    return data.docs.filter((d: DocRow) => {
      const k = String(d.attachment_id || "");
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [data.docs]);
  const dokumenPerDivisi = useMemo(() => {
    const map = new Map<string, DocRow[]>();
    for (const d of dokumen) {
      const nama = divisiDokumen(d);
      if (!map.has(nama)) map.set(nama, []);
      map.get(nama)!.push(d);
    }
    return URUTAN_DIVISI.map((nama) => ({ nama, docs: map.get(nama) || [] })).filter((g) => g.docs.length > 0);
  }, [dokumen]);

  const kolomMaterial = data.material.length ? Object.keys(data.material[0]) : [];
  const kolomProses = data.proses.length ? Object.keys(data.proses[0]) : [];
  const tabDivisi = (aktif: boolean): React.CSSProperties => ({
    padding: "5px 11px", borderRadius: 9999, border: `1px solid ${aktif ? WARNA.utamaGaris : WARNA.garis}`,
    background: aktif ? WARNA.utamaLembut : WARNA.kartu, color: aktif ? WARNA.utama : WARNA.teks,
    fontSize: 12, fontWeight: aktif ? 600 : 500, cursor: "pointer", fontFamily: "inherit",
  });

  const tabelDokumen = (rows: DocRow[]) => (
    <div style={{ overflow: "auto", maxHeight: 420, border: `1px solid ${WARNA.garis}`, borderRadius: 10 }}>
      <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 860, tableLayout: "fixed" }}>
        <colgroup>
          <col style={{ width: "16%" }} />
          <col style={{ width: "28%" }} />
          <col style={{ width: "20%" }} />
          <col style={{ width: "13%" }} />
          <col style={{ width: "8%" }} />
          <col style={{ width: "15%" }} />
        </colgroup>
        <thead>
          <tr>
            {["Jenis Dokumen", "Nama File", "Proses", "Diunggah", "Ukuran", "Aksi"].map((h) => (
              <th key={h} style={{ padding: "9px 10px", textAlign: "left", fontSize: 11.5, fontWeight: 600, color: WARNA.redup, background: WARNA.halus, borderBottom: `1px solid ${WARNA.garis}`, whiteSpace: "normal", overflowWrap: "anywhere", wordBreak: "break-word", lineHeight: 1.35, verticalAlign: "bottom" }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((d: DocRow, i: number) => (
            <tr key={`${d.attachment_id}-${i}`} style={{ borderBottom: `1px solid ${WARNA.garis}` }}>
              <td style={{ padding: "8px 10px", fontSize: 12.5, fontWeight: 500, whiteSpace: "normal", overflowWrap: "anywhere", wordBreak: "break-word", lineHeight: 1.45, verticalAlign: "top" }}>{labelField(d.field_name)}</td>
              <td style={{ padding: "8px 10px", fontSize: 12.5, whiteSpace: "normal", overflowWrap: "anywhere", wordBreak: "break-word", lineHeight: 1.45, verticalAlign: "top" }}>{d.file_name || "-"}</td>
              <td style={{ padding: "8px 10px", fontSize: 12, color: WARNA.redup, whiteSpace: "normal", overflowWrap: "anywhere", wordBreak: "break-word", lineHeight: 1.45, verticalAlign: "top" }}>{d.source_code ? `${d.source_code} · ` : ""}{d.source_name || "-"}</td>
              <td style={{ padding: "8px 10px", fontSize: 12, color: WARNA.redup, whiteSpace: "normal", overflowWrap: "anywhere", wordBreak: "break-word", lineHeight: 1.45, verticalAlign: "top" }}>{waktuFile(d.uploaded_at)}</td>
              <td style={{ padding: "8px 10px", fontSize: 12, color: WARNA.redup, whiteSpace: "normal", overflowWrap: "anywhere", wordBreak: "break-word", lineHeight: 1.45, verticalAlign: "top" }}>{ukuranFile(d.file_size)}</td>
              <td style={{ padding: "8px 10px", whiteSpace: "normal", verticalAlign: "top" }}>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {urlBisaPreview(d.mime_type, d.file_name) && <button type="button" onClick={() => putarPreview(d)} style={tombol("biasa", "form")}>Preview</button>}
                  <button type="button" disabled={sibuk === String(d.attachment_id)} onClick={() => unduh(d)} style={tombol("utama", "form")}>{sibuk === String(d.attachment_id) ? "Menyiapkan…" : "Download"}</button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="inn-mfe" style={{ fontFamily: HURUF, color: WARNA.teks, width: "100%", maxWidth: "100%", boxSizing: "border-box" }}>
      <style>{`.dbx-preview-bungkus{max-width:1120px;margin:0 auto;display:grid;gap:14px}.dbx-preview-bungkus table th,.dbx-preview-bungkus table td{box-sizing:border-box}`}</style>
      <div className="dbx-preview-bungkus" style={{ maxWidth: inline ? "none" : 1120 }}>
        {!inline && (
          <div style={{ border: `1px solid ${WARNA.garis}`, borderRadius: 16, background: WARNA.kartu, padding: "14px 18px", display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>{judul}</h2>
              <p style={{ margin: "4px 0 0", fontSize: 12.5, color: WARNA.redup }}>Detail {sebutan}: ringkasan, material, dokumen, dan riwayat proses.</p>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={lencana(mode === "TEST" ? "peringatan" : "ok")}>{mode === "TEST" ? "Data uji (Test)" : "Data Live"}</span>
              <button type="button" onClick={segarkan} style={tombol("utama", "halaman")}>Perbarui</button>
            </div>
          </div>
        )}

        {galat && (
          <div role="alert" style={{ ...kotakPesan("galat"), display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <span>{galat}</span>
            <button type="button" onClick={segarkan} style={tombol("biasa", "form")}>Coba lagi</button>
          </div>
        )}
        {pesan && <div role="status" style={kotakPesan(pesan.jenis)}>{pesan.teks}</div>}

        {loading && !samar ? (
          <div role="status" aria-live="polite" style={{ border: `1px solid ${WARNA.garis}`, borderRadius: 14, background: WARNA.kartu, padding: 24, fontSize: 13, color: WARNA.redup }}>Memuat detail {sebutan}…</div>
        ) : !samar ? (
          <div style={{ border: `1px solid ${WARNA.garis}`, borderRadius: 14, background: WARNA.kartu, padding: 24, fontSize: 13, color: WARNA.redup }}>
            {sebutan} <strong>{entityId}</strong> tidak ditemukan di data proses.
          </div>
        ) : (
          <>
            <Kartu judul={samar["No Invoice"] || samar["Nama Project"] || samar[`Nomor ${jenis}`] || `Preview ${sebutan}`} sub={`${samar["No Invoice"] || samar[`Nomor ${jenis}`] || entityId} · ${samar["Mitra / Provider"] || samar["Provider"] || samar["Nomor PO"] || "-"}`}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(155px, 1fr))", gap: 10 }}>
                {Object.entries(samar).map(([k, v]) => (
                  <Info key={k} label={k} value={k === "Diperbarui" ? waktuFile(String(v || "")) : teksNilai(v)} />
                ))}
              </div>
            </Kartu>

            <Kartu judul={jenis === "PO" ? "Material PO" : jenis === "INVOICE" ? "BOQ / Material Project" : "Kebutuhan Material PR"} sub={`${data.material.length} baris material`}>
              <TabelSederhana kolom={kolomMaterial} baris={data.material} kosong={`Belum ada data material untuk ${sebutan} ini.`} />
            </Kartu>

            <Kartu judul="Dokumen terkait" sub={`${dokumen.length} dokumen · dikelompokkan per divisi`}>
              {!dokumen.length ? (
                <div style={{ fontSize: 13, color: WARNA.redup }}>Belum ada dokumen yang diunggah untuk {sebutan} ini.</div>
              ) : (
                <>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
                    <button type="button" onClick={() => setDivisiAktif("Semua")} style={tabDivisi(divisiAktif === "Semua")}>Semua ({dokumen.length})</button>
                    {dokumenPerDivisi.map((g) => (
                      <button key={g.nama} type="button" onClick={() => setDivisiAktif(g.nama)} style={tabDivisi(divisiAktif === g.nama)}>{g.nama} ({g.docs.length})</button>
                    ))}
                  </div>
                  {divisiAktif === "Semua" ? (
                    <div style={{ display: "grid", gap: 14 }}>
                      {dokumenPerDivisi.map((g) => (
                        <div key={g.nama}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                            <span style={{ fontSize: 13, fontWeight: 600 }}>{g.nama}</span>
                            <span style={{ fontSize: 11.5, color: WARNA.redup }}>{g.docs.length} dokumen</span>
                          </div>
                          {tabelDokumen(g.docs)}
                        </div>
                      ))}
                    </div>
                  ) : (
                    tabelDokumen(dokumenPerDivisi.find((g) => g.nama === divisiAktif)?.docs || [])
                  )}
                </>
              )}
            </Kartu>

            <Kartu judul="Riwayat Proses" sub={`${data.proses.length} langkah`}>
              <TabelSederhana kolom={kolomProses} baris={data.proses} kosong={`Belum ada riwayat proses untuk ${sebutan} ini.`} />
            </Kartu>
          </>
        )}
      </div>

      {preview && (
        <div role="dialog" aria-modal="true" aria-label={`Preview ${preview.doc.file_name || "dokumen"}`} onClick={tutupPreview} style={{ position: "fixed", inset: 0, zIndex: 9999, background: "rgba(0,0,0,.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: "min(960px, 100%)", maxHeight: "92vh", display: "flex", flexDirection: "column", background: WARNA.kartu, border: `1px solid ${WARNA.garis}`, borderRadius: 14, overflow: "hidden", boxShadow: "0 18px 60px rgba(0,0,0,.3)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "12px 16px", borderBottom: `1px solid ${WARNA.garis}` }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{preview.doc.file_name || "Dokumen"}</div>
                <div style={{ fontSize: 11.5, color: WARNA.redup, marginTop: 2 }}>{labelField(preview.doc.field_name)} · {preview.doc.source_name || "-"}</div>
              </div>
              <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                {preview.url && (
                  <a href={preview.url} target="_blank" rel="noopener noreferrer" style={{ ...tombol("lembut", "form"), textDecoration: "none", display: "inline-flex", alignItems: "center" }}>
                    Buka di Tab Baru
                  </a>
                )}
                <button type="button" onClick={() => unduh(preview.doc)} disabled={sibuk === String(preview.doc.attachment_id)} style={tombol("utama", "form")}>Download</button>
                <button type="button" onClick={tutupPreview} style={tombol("biasa", "form")}>Tutup</button>
              </div>
            </div>
            <div style={{ padding: 14, minHeight: 260, overflow: "auto", background: WARNA.halus }}>
              {preview.loading ? (
                <div style={{ padding: 30, textAlign: "center", fontSize: 13, color: WARNA.redup }}>Memuat preview…</div>
              ) : preview.error ? (
                <div role="alert" style={kotakPesan("galat")}>{preview.error}</div>
              ) : preview.url ? (
                (() => {
                  const mime = String(preview.doc.mime_type || "").toLowerCase();
                  const ext = String(preview.doc.file_name || "").toLowerCase().split(".").pop() || "";
                  if (mime.startsWith("image/") || ["png", "jpg", "jpeg", "gif", "webp"].includes(ext)) {
                    return <img src={preview.url} alt={preview.doc.file_name || "Preview dokumen"} style={{ display: "block", maxWidth: "100%", maxHeight: "72vh", margin: "0 auto", borderRadius: 8 }} />;
                  }
                  if (mime.includes("pdf") || ext === "pdf") {
                    return <iframe src={preview.url} title={preview.doc.file_name || "Preview PDF"} style={{ width: "100%", height: "72vh", border: `1px solid ${WARNA.garis}`, borderRadius: 8, background: "#fff" }} />;
                  }
                  return <div style={{ padding: 20, fontSize: 13, color: WARNA.redup }}>Preview hanya tersedia untuk PDF dan gambar. Gunakan tombol Download untuk menyimpan file ini.</div>;
                })()
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
