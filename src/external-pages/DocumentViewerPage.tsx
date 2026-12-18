import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buatKlienLaporan } from "../shared/laporan";
import { ambilApi, slugWorkspace } from "../shared/sesi";
import { HURUF, kotakPesan, lencana, pasangTema, tombol, WARNA } from "../shared/tema";
import { useSesi } from "../shared/useSesi";

pasangTema();

interface DocRow {
  entity_type?: string;
  entity_id?: string;
  entity_name?: string;
  source_code?: string;
  source_name?: string;
  field_name?: string;
  file_name?: string;
  mime_type?: string;
  file_size?: string | number;
  uploaded_at?: string;
  attachment_id?: string;
  project_id?: string;
  survey_id?: string;
  process_instance_id?: string;
}

interface EntityDocs {
  key: string;
  type: "SURVEY" | "PROJECT";
  id: string;
  name: string;
  docs: DocRow[];
  latest: string;
}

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

const tanpaAngkaAkhir = (s: string) => s.replace(/_(\d+)$/, " $1");

const labelField = (key?: string): string => {
  const raw = String(key || "-");
  const khusus: Record<string, string> = {
    fileHasilSurvey: "Hasil Survey",
    filePerizinanLingkungan: "Perizinan Lingkungan",
    fileSuratIzinResmi: "Surat Izin Resmi",
    fileFotoProgress: "Foto Progress",
    fileDokumenHasilOpname: "Dokumen Hasil Opname",
    fileBAST: "BAST",
    fileBASTDisetujui: "BAST Disetujui",
    fileBAUT: "BAUT",
    fileATPStd: "ATP Std",
    fileInvoice: "Invoice",
    fileEFaktur: "E-Faktur",
    fileKwitansi: "Kwitansi",
    filePO: "PO",
    filePOtutup: "PO Tutup",
    fileSuratJalan: "Surat Jalan",
    fileSuratJalanBertandaTangan: "Surat Jalan Bertanda Tangan",
    filePerjanjianDonasi: "Perjanjian Donasi",
    filePKS: "PKS",
    fileSPK: "SPK",
    dokumen_spk: "Dokumen SPK",
    fileDokumenRejectMyRep: "Dokumen Reject",
  };
  if (khusus[raw]) return khusus[raw];
  const s = tanpaAngkaAkhir(raw)
    .replace(/^file/i, "")
    .replace(/^dokumen/i, "Dokumen ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : raw;
};

const ukuranFile = (n: unknown): string => {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return "-";
  if (v < 1024) return `${v} B`;
  if (v < 1024 * 1024) return `${(v / 1024).toFixed(1)} KB`;
  return `${(v / 1024 / 1024).toFixed(1)} MB`;
};

const waktuFile = (s?: string): string => {
  if (!s) return "-";
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s.slice(0, 16).replace("T", " ");
  return d.toLocaleString("id-ID", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

const urlDownload = (attachmentId: string) =>
  `${window.location.origin}/api/v1/probis/form-attachments/${encodeURIComponent(attachmentId)}/download`;

const urlBisaPreview = (mime?: string, name?: string) => {
  const m = String(mime || "").toLowerCase();
  const ext = String(name || "").toLowerCase().split(".").pop() || "";
  return m.startsWith("image/") || m.includes("pdf") || ext === "pdf" || ["png", "jpg", "jpeg", "gif", "webp"].includes(ext);
};

const unduhFile = (blob: Blob, nama: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nama || "dokumen";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export default function DocumentViewerPage(rawProps?: any) {
  const root = rawProps || {};
  const params = root?.alurkerjaParams || root?.props?.alurkerjaParams || {};
  const propsForApi = root?.alurkerjaParams ? root : { ...root, alurkerjaParams: params };
  const item = root?.item || root?.props?.item || root;
  const config = useMemo(() => ambilConfig(item), [item]);
  const klien = useMemo(() => buatKlienLaporan(propsForApi, config), [params.token, params.activeTenant, config]);
  const dashId = config.dashboard_id ? Number(config.dashboard_id) : undefined;
  const qidAwal = config.question_id ? Number(config.question_id) : undefined;
  const { token, siap } = useSesi(propsForApi);

  const [qid, setQid] = useState<number | undefined>(qidAwal);
  const [rows, setRows] = useState<DocRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [galat, setGalat] = useState("");
  const [mode, setMode] = useState(() => klien.mode());
  const [versi, setVersi] = useState(0);
  const [cari, setCari] = useState("");
  const [kelompok, setKelompok] = useState<"SEMUA" | "SURVEY" | "PROJECT">("SEMUA");
  const [pilihan, setPilihan] = useState<string>("");
  const [pesan, setPesan] = useState<{ jenis: "ok" | "peringatan" | "galat" | "info"; teks: string } | null>(null);
  const [sibuk, setSibuk] = useState<string>("");
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const objUrl = useRef<string | null>(null);

  useEffect(() => {
    const t = setInterval(() => setMode(klien.mode()), 1500);
    return () => clearInterval(t);
  }, [klien]);

  useEffect(() => {
    if (qidAwal || !dashId || !siap) return;
    let aktif = true;
    klien.dashboard(dashId)
      .then((d) => {
        if (!aktif) return;
        const q = (d?.questions || []).find((x: any) => x.visualization_type === "table") || d?.questions?.[0];
        if (q?.id) setQid(Number(q.id));
        else setGalat("Question dokumen belum diset di dashboard ini.");
      })
      .catch((e) => aktif && setGalat(e?.message || "Gagal membaca konfigurasi dashboard dokumen."));
    return () => { aktif = false; };
  }, [klien, dashId, qidAwal, siap]);

  useEffect(() => {
    if (!siap || !qid) return undefined;
    let aktif = true;
    setLoading(true);
    setGalat("");
    klien.jalankan(qid, [], dashId)
      .then((hasil) => { if (aktif) setRows(Array.isArray(hasil) ? hasil : []); })
      .catch((e) => { if (aktif) setGalat(e?.message || "Data dokumen gagal dimuat."); })
      .finally(() => { if (aktif) setLoading(false); });
    return () => { aktif = false; };
  }, [klien, qid, dashId, mode, versi, siap, token]);

  const entitas = useMemo<EntityDocs[]>(() => {
    const map = new Map<string, EntityDocs>();
    for (const r of rows) {
      const type = (String(r.entity_type || "").toUpperCase() === "SURVEY" ? "SURVEY" : "PROJECT") as "SURVEY" | "PROJECT";
      const id = String(r.entity_id || r.survey_id || r.project_id || r.process_instance_id || "-");
      const key = `${type}|${id}`;
      if (!map.has(key)) map.set(key, { key, type, id, name: String(r.entity_name || "-"), docs: [], latest: "" });
      const ent = map.get(key)!;
      const att = String(r.attachment_id || "");
      if (!att) continue;
      const idx = ent.docs.findIndex((d) => d.attachment_id === att);
      if (idx < 0) ent.docs.push(r);
      else if (String(r.uploaded_at || "") > String(ent.docs[idx].uploaded_at || "")) ent.docs[idx] = r;
      const up = String(r.uploaded_at || "");
      if (up > ent.latest) ent.latest = up;
    }
    for (const e of map.values()) e.docs.sort((a, b) => String(b.uploaded_at || "").localeCompare(String(a.uploaded_at || "")));
    return [...map.values()].sort((a, b) => b.latest.localeCompare(a.latest) || a.id.localeCompare(b.id));
  }, [rows]);

  const terfilter = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return entitas.filter((e) => {
      if (kelompok !== "SEMUA" && e.type !== kelompok) return false;
      if (!q) return true;
      if (`${e.id} ${e.name} ${e.type}`.toLowerCase().includes(q)) return true;
      return e.docs.some((d) => `${d.file_name || ""} ${d.field_name || ""} ${d.source_name || ""}`.toLowerCase().includes(q));
    });
  }, [entitas, cari, kelompok]);

  const terpilih = useMemo(() => terfilter.find((e) => e.key === pilihan) || terfilter[0] || null, [terfilter, pilihan]);

  const ambilBlob = useCallback(async (doc: DocRow): Promise<Blob> => {
    if (!doc.attachment_id) throw new Error("Attachment ID tidak tersedia.");
    const res = await ambilApi(
      urlDownload(doc.attachment_id),
      { headers: { "x-act-env": klien.mode(), Accept: "*/*" } },
      propsForApi
    );
    if (!res.ok) {
      throw new Error(res.status === 401 ? "Sesi sudah berakhir atau file tidak dapat diakses." : `Gagal mengambil file (HTTP ${res.status}).`);
    }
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

  const inpS: React.CSSProperties = {
    height: 36, boxSizing: "border-box", padding: "0 12px", fontSize: 13, fontFamily: "inherit",
    border: `1px solid ${WARNA.garis}`, borderRadius: 10, background: WARNA.kartu, color: WARNA.teks,
  };
  const segmen = (aktif: boolean): React.CSSProperties => ({
    padding: "6px 14px", borderRadius: 9999, border: "none", fontSize: 12.5, fontWeight: 600, fontFamily: "inherit", cursor: "pointer",
    background: aktif ? WARNA.kartu : "transparent", color: aktif ? WARNA.utama : WARNA.redup,
    boxShadow: aktif ? "0 1px 3px rgba(0,0,0,.1)" : "none",
  });

  const judul = config.judul || "Dokumen Project & Survey";
  const deskripsi = config.deskripsi || "Dokumen yang diunggah pada proses survey dan project. Klik Preview untuk melihat atau Download untuk menyimpan file.";
  const totalUnik = useMemo(() => new Set(rows.map((r) => r.attachment_id).filter(Boolean)).size, [rows]);

  return (
    <div className="inn-mfe" style={{ fontFamily: HURUF, color: WARNA.teks, width: "100%", maxWidth: "100%", boxSizing: "border-box" }}>
      <div style={{ border: `1px solid ${WARNA.garis}`, borderRadius: 16, background: WARNA.kartu, overflow: "hidden" }}>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "14px 18px", borderBottom: `1px solid ${WARNA.garis}` }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>{judul}</h2>
            <p style={{ margin: "4px 0 0", fontSize: 12.5, color: WARNA.redup }}>{deskripsi}</p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span style={lencana(mode === "TEST" ? "peringatan" : "ok")}>{mode === "TEST" ? "Data uji (Test)" : "Data Live"}</span>
            <span style={{ fontSize: 12, color: WARNA.redup }}>{totalUnik.toLocaleString("id-ID")} file</span>
            <button type="button" onClick={() => setVersi((v) => v + 1)} style={tombol("utama", "halaman")}>Perbarui</button>
          </div>
        </div>

        <div style={{ padding: 16 }}>
          {galat && <div role="alert" style={{ ...kotakPesan("galat"), marginBottom: 14 }}>{galat}</div>}
          {pesan && <div role="status" style={{ ...kotakPesan(pesan.jenis), marginBottom: 14 }}>{pesan.teks}</div>}

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 14 }}>
            <div style={{ display: "inline-flex", background: WARNA.halus, padding: 3, borderRadius: 9999, gap: 2 }}>
              {(["SEMUA", "SURVEY", "PROJECT"] as const).map((k) => (
                <button key={k} type="button" aria-pressed={kelompok === k} onClick={() => setKelompok(k)} style={segmen(kelompok === k)}>
                  {k === "SEMUA" ? "Semua" : k === "SURVEY" ? "Survey" : "Project"}
                </button>
              ))}
            </div>
            <input
              type="text" aria-label="Cari dokumen" value={cari} onChange={(e) => setCari(e.target.value)}
              placeholder="Cari project/survey, nama file, jenis dokumen, atau proses…"
              style={{ ...inpS, flex: "1 1 260px", minWidth: 200 }}
            />
          </div>

          {loading && rows.length === 0 ? (
            <div style={{ padding: 20, fontSize: 13, color: WARNA.redup }}>Memuat dokumen…</div>
          ) : terfilter.length === 0 ? (
            <div style={{ padding: 20, fontSize: 13, color: WARNA.redup }}>Tidak ada project/survey yang cocok.</div>
          ) : (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "flex-start" }}>
              <div style={{ flex: "1 1 300px", minWidth: 0, maxWidth: 420, border: `1px solid ${WARNA.garis}`, borderRadius: 12, maxHeight: 680, overflowY: "auto" }}>
                {terfilter.map((e) => {
                  const aktif = terpilih?.key === e.key;
                  return (
                    <button
                      key={e.key}
                      type="button"
                      aria-pressed={aktif}
                      onClick={() => setPilihan(e.key)}
                      style={{ display: "block", width: "100%", textAlign: "left", font: "inherit", color: "inherit", padding: "11px 14px", border: "none", borderBottom: `1px solid ${WARNA.garis}`, boxShadow: aktif ? `inset 3px 0 0 ${WARNA.utama}` : "none", background: aktif ? WARNA.utamaLembut : "transparent", cursor: "pointer" }}
                    >
                      <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                        <span style={lencana(e.type === "SURVEY" ? "info" : "ok")}>{e.type === "SURVEY" ? "Survey" : "Project"}</span>
                        <span style={{ fontSize: 11.5, color: WARNA.redup }}>{e.docs.length} file</span>
                      </span>
                      <span style={{ display: "block", fontSize: 12.5, fontWeight: 600, marginTop: 5, color: aktif ? WARNA.utama : WARNA.teks, overflowWrap: "anywhere" }}>{e.id}</span>
                      <span style={{ display: "block", fontSize: 11.5, color: WARNA.redup, marginTop: 2, overflowWrap: "anywhere" }}>{e.name}</span>
                    </button>
                  );
                })}
              </div>

              <div style={{ flex: "999 1 520px", minWidth: 0, border: `1px solid ${WARNA.garis}`, borderRadius: 12, padding: 16, minHeight: 300, boxSizing: "border-box" }}>
                {!terpilih ? (
                  <div style={{ fontSize: 13, color: WARNA.redup }}>Pilih survey atau project di kiri.</div>
                ) : (
                  <>
                    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-start", gap: 10, paddingBottom: 12, borderBottom: `1px solid ${WARNA.garis}` }}>
                      <div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <span style={lencana(terpilih.type === "SURVEY" ? "info" : "ok")}>{terpilih.type === "SURVEY" ? "Survey" : "Project"}</span>
                          <span style={{ fontSize: 15, fontWeight: 600 }}>{terpilih.id}</span>
                        </div>
                        <div style={{ fontSize: 12.5, color: WARNA.redup, marginTop: 4 }}>
                          {terpilih.name} · {terpilih.docs.length} dokumen
                        </div>
                      </div>
                    </div>

                    <div style={{ marginTop: 14, overflow: "auto", border: `1px solid ${WARNA.garis}`, borderRadius: 10 }}>
                      <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 620 }}>
                        <thead>
                          <tr>
                            {["Jenis Dokumen", "Nama File", "Proses", "Diunggah", "Ukuran", "Aksi"].map((h) => (
                              <th key={h} style={{ padding: "9px 10px", textAlign: "left", fontSize: 11.5, fontWeight: 600, color: WARNA.redup, background: WARNA.halus, borderBottom: `1px solid ${WARNA.garis}`, whiteSpace: "nowrap" }}>{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {terpilih.docs.map((d, i) => (
                            <tr key={`${d.attachment_id}-${i}`} style={{ borderBottom: `1px solid ${WARNA.garis}` }}>
                              <td style={{ padding: "9px 10px", fontSize: 12.5, fontWeight: 500 }}>{labelField(d.field_name)}</td>
                              <td style={{ padding: "9px 10px", fontSize: 12.5, overflowWrap: "anywhere", maxWidth: 280 }}>{d.file_name || "-"}</td>
                              <td style={{ padding: "9px 10px", fontSize: 12, color: WARNA.redup }}>
                                {d.source_code ? `${d.source_code} · ` : ""}{d.source_name || "-"}
                              </td>
                              <td style={{ padding: "9px 10px", fontSize: 12, color: WARNA.redup, whiteSpace: "nowrap" }}>{waktuFile(d.uploaded_at)}</td>
                              <td style={{ padding: "9px 10px", fontSize: 12, color: WARNA.redup, whiteSpace: "nowrap" }}>{ukuranFile(d.file_size)}</td>
                              <td style={{ padding: "9px 10px", whiteSpace: "nowrap" }}>
                                <div style={{ display: "flex", gap: 6 }}>
                                  {urlBisaPreview(d.mime_type, d.file_name) && (
                                    <button type="button" onClick={() => putarPreview(d)} style={tombol("biasa", "form")}>Preview</button>
                                  )}
                                  <button type="button" disabled={sibuk === String(d.attachment_id)} onClick={() => unduh(d)} style={tombol("utama", "form")}>
                                    {sibuk === String(d.attachment_id) ? "Menyiapkan…" : "Download"}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {preview && (
        <div
          role="dialog" aria-modal="true" aria-label={`Preview ${preview.doc.file_name || "dokumen"}`}
          onClick={tutupPreview}
          style={{ position: "fixed", inset: 0, zIndex: 9999, background: "rgba(0,0,0,.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: "min(960px, 100%)", maxHeight: "92vh", display: "flex", flexDirection: "column", background: WARNA.kartu, border: `1px solid ${WARNA.garis}`, borderRadius: 14, overflow: "hidden", boxShadow: "0 18px 60px rgba(0,0,0,.3)" }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "12px 16px", borderBottom: `1px solid ${WARNA.garis}` }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{preview.doc.file_name || "Dokumen"}</div>
                <div style={{ fontSize: 11.5, color: WARNA.redup, marginTop: 2 }}>{labelField(preview.doc.field_name)} · {preview.doc.source_name || "-"}</div>
              </div>
              <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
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
