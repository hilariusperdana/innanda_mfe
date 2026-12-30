import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buatKlienLaporan } from "../shared/laporan";
import { ambilApi, tokenKedaluwarsa } from "../shared/sesi";
import { HURUF, kotakPesan, pasangTema, tombol, WARNA } from "../shared/tema";
import { muatUlangSesi, useJagaSesi, useSesi } from "../shared/useSesi";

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

const URUTAN_DIVISI = ["Survey & Perencanaan", "Admin Project", "Project Manager", "Procurement", "Logistik", "Keuangan", "Lainnya"];
const aturanDivisi: Array<{ nama: string; pola: RegExp }> = [
  { nama: "Project Manager", pola: /^(file)?(ba(st|ut|material|abd|qc|kh|rekon|preliminary|pb)|punchlist|atpstd|fotoprogress|fotoperbaikan|hasilfinaltest|maincore|abd|cwatp|pmopmatp|rekonstd|rabfinal|draftbaut|bauttagihan)/i },
  { nama: "Keuangan", pola: /(invoice|faktur|kwitansi|kuitansi|bayar|pembayaran|transfer|kasbon|petty|lpj|tagihan|kompensasi|jaminan|sbujk|npk|pencairan|rekap.*bulanan|checklist|nota|retensi|dana|konfirmasiprovider)/i },
  { nama: "Procurement", pola: /(^filepo($|_|tutup)|dokumenpo|konfirmasivendor|emailpo|bukti.?do|suratkekurangan|^filesph|kontrak|amandemen|^filesp(_|$)|potutup|vendor)/i },
  { nama: "Logistik", pola: /(suratjalan|pengembalian|opname|perubahanmaterial|justifikasi|laporanidentifikasi|fotobukti|fotoevidence|fotofisik|bukti.?foto|bukti.?fisik|gudang|stok|evidence)/i },
  { nama: "Survey & Perencanaan", pola: /(survey|sitelist|boundary|kmz|skematik|crosssection|^fileapd|apdfase|paketapd|^fileboq|boqsurvey|boqprarekon|boqaktual|boqfinal|boqfase|formsurvey)/i },
  { nama: "Admin Project", pola: /(spk|pks|perjanjian|donasi|kom|mom|daftarhadir|izin|buktidasar|baopen|sndkasar|bukti.?keputusan|screenshot|dokumentasi|bak|legalitas|kesanggupan|penetapan|lampiranawal|dokumenpendukung|fotodonasi|buktisosialisasi)/i },
];
const divisiDokumen = (doc: DocRow): string => {
  const field = String(doc.field_name || "");
  for (const { nama, pola } of aturanDivisi) if (pola.test(field)) return nama;
  const kode = String(doc.source_code || "").toUpperCase();
  if (kode === "PR01") return "Survey & Perencanaan";
  if (kode === "PR02" || kode === "PR12") return "Admin Project";
  if (kode === "PR03") return "Procurement";
  if (kode === "PR06" || kode === "PR10") return "Logistik";
  if (kode === "PR07" || kode === "PR08") return "Project Manager";
  if (["PR05", "PR09", "PR11", "PR13"].includes(kode)) return "Keuangan";
  return "Lainnya";
};

const labelField = (key?: string): string => {
  const raw = String(key || "-");
  const khusus: Record<string, string> = {
    fileHasilSurvey: "Hasil Survey",
    filePerizinanLingkungan: "Perizinan Lingkungan",
    fileSuratIzinResmi: "Surat Izin Resmi",
    fileFotoProgress: "Foto Progress",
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
    filePerjanjianDonasi: "Perjanjian Donasi",
    filePKS: "PKS",
    fileSPK: "SPK",
    dokumen_spk: "Dokumen SPK",
    fileFormSurveyMyRep: "Form Survey",
    fileSiteListNTP: "Site List NTP",
    fileSiteListFWA: "Site List FWA",
  };
  if (khusus[raw]) return khusus[raw];
  const s = raw.replace(/_(\d+)$/, " $1").replace(/^file/i, "").replace(/^dokumen/i, "Dokumen ").replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/_/g, " ").trim();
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
  if (!s || s === "-") return "-";
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return String(s).slice(0, 16).replace("T", " ");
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

function Kartu({ judul, sub, children }: { judul: React.ReactNode; sub?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section style={{ border: `1px solid ${WARNA.garis}`, borderRadius: 14, background: WARNA.kartu, padding: 18 }}>
      <div style={{ marginBottom: 14 }}>
        <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{judul}</h3>
        {sub && <p style={{ margin: "4px 0 0", fontSize: 12.5, color: WARNA.redup }}>{sub}</p>}
      </div>
      {children}
    </section>
  );
}

function Info({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div style={{ border: `1px solid ${WARNA.garis}`, borderRadius: 10, padding: "9px 12px", minWidth: 0 }}>
      <div style={{ fontSize: 11.5, color: WARNA.redup }}>{label}</div>
      <div style={{ fontSize: 13, fontWeight: 500, marginTop: 3, overflowWrap: "anywhere" }}>{value}</div>
    </div>
  );
}

export default function SurveyPreviewPage(rawProps?: any) {
  const root = rawProps || {};
  const params = root?.alurkerjaParams || root?.props?.alurkerjaParams || {};
  const propsForApi = root?.alurkerjaParams ? root : { ...root, alurkerjaParams: params };
  const item = root?.item || root?.props?.item || root;
  const config = useMemo(() => ambilConfig(item), [item]);
  const klien = useMemo(() => buatKlienLaporan(propsForApi, config), [params.token, params.activeTenant, config]);
  const dashId = config.dashboard_id ? Number(config.dashboard_id) : undefined;
  const qSummary = Number(config.q_survey ?? config.questions?.survey ?? 0);
  const qDocs = Number(config.q_docs ?? config.questions?.docs ?? 0);
  const { token, siap } = useSesi(propsForApi);
  useJagaSesi(propsForApi);

  const [surveyId, setSurveyId] = useState<string>(String(root?.surveyId || ""));
  const [summary, setSummary] = useState<any[]>([]);
  const [docs, setDocs] = useState<DocRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [galat, setGalat] = useState("");
  const [mode, setMode] = useState(() => klien.mode());
  const [versi, setVersi] = useState(0);
  const freshRef = useRef(false);
  const segarkan = useCallback(() => { freshRef.current = true; setVersi((v) => v + 1); }, []);
  const [divisiAktif, setDivisiAktif] = useState("Semua");
  const [pesan, setPesan] = useState<{ jenis: "ok" | "peringatan" | "galat" | "info"; teks: string } | null>(null);
  const [sibuk, setSibuk] = useState("");
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const objUrl = useRef<string | null>(null);

  useEffect(() => { if (root?.surveyId) setSurveyId(String(root.surveyId)); }, [root?.surveyId]);
  useEffect(() => { setDivisiAktif("Semua"); }, [surveyId]);
  useEffect(() => {
    const t = setInterval(() => setMode(klien.mode()), 1500);
    return () => clearInterval(t);
  }, [klien]);

  useEffect(() => {
    if (!siap || !surveyId || !dashId || !qSummary) return undefined;
    let aktif = true;
    setLoading(true);
    setGalat("");
    setPesan(null);
    Promise.allSettled([
      klien.jalankan(qSummary, { survey_id: surveyId }, dashId, { segarkan: freshRef.current }),
      klien.jalankan(qDocs, { survey_id: surveyId }, dashId, { segarkan: freshRef.current }),
    ]).then((hasil) => {
      if (!aktif) return;
      const ambil = (i: number) => (hasil[i].status === "fulfilled" ? (hasil[i] as PromiseFulfilledResult<any[]>).value || [] : []);
      const errors = hasil.filter((h): h is PromiseRejectedResult => h.status === "rejected").map((h) => h.reason?.message || String(h.reason));
      setSummary(ambil(0));
      setDocs(ambil(1));
      if (errors.length) setGalat(errors[0]);
      if (tokenKedaluwarsa(token) && hasil.some((h) => h.status === "rejected" && (h as PromiseRejectedResult).reason?.jenis === "sesi")) muatUlangSesi();
    }).finally(() => { if (aktif) { freshRef.current = false; setLoading(false); } });
    return () => { aktif = false; };
  }, [klien, dashId, surveyId, qSummary, qDocs, mode, versi, siap, token]);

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

  const row = summary[0];
  const dokumen = useMemo(() => {
    const seen = new Set<string>();
    return docs.filter((d) => {
      const k = String(d.attachment_id || "");
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [docs]);
  const dokumenPerDivisi = useMemo(() => {
    const map = new Map<string, DocRow[]>();
    for (const d of dokumen) {
      const nama = divisiDokumen(d);
      if (!map.has(nama)) map.set(nama, []);
      map.get(nama)!.push(d);
    }
    return URUTAN_DIVISI.map((nama) => ({ nama, docs: map.get(nama) || [] })).filter((g) => g.docs.length > 0);
  }, [dokumen]);

  const kolomSurvei = ["Survey ID", "Project ID", "Nama Project", "Provider", "Status Survey", "Site ID", "Jumlah Site", "Lokasi", "Nomor BAK", "Tanggal BAK", "Status BAK", "Nilai Kompensasi BAK"];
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
      <div style={{ display: "grid", gap: 14 }}>
        {galat && (
          <div role="alert" style={{ ...kotakPesan("galat"), display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <span>{galat}</span>
            <button type="button" onClick={segarkan} style={tombol("biasa", "form")}>Coba lagi</button>
          </div>
        )}
        {pesan && <div role="status" style={kotakPesan(pesan.jenis)}>{pesan.teks}</div>}
        {loading && !row ? (
          <div role="status" aria-live="polite" style={{ border: `1px solid ${WARNA.garis}`, borderRadius: 14, background: WARNA.kartu, padding: 24, fontSize: 13, color: WARNA.redup }}>Memuat preview survey…</div>
        ) : !row ? (
          <div style={{ border: `1px solid ${WARNA.garis}`, borderRadius: 14, background: WARNA.kartu, padding: 24, fontSize: 13, color: WARNA.redup }}>
            Survey <strong>{surveyId}</strong> tidak ditemukan.
          </div>
        ) : (
          <>
            <Kartu judul={row["Nama Project"] || "Survey"} sub={`${row["Survey ID"] || surveyId} · ${row["Provider"] || "-"}`}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 }}>
                {kolomSurvei.map((k) => <Info key={k} label={k} value={row[k] ?? "-"} />)}
              </div>
            </Kartu>
            <Kartu judul="Dokumen Survey" sub={`${dokumen.length} dokumen · dikelompokkan per divisi`}>
              {!dokumen.length ? (
                <div style={{ fontSize: 13, color: WARNA.redup }}>Belum ada dokumen yang diunggah untuk survey ini.</div>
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
                  ) : tabelDokumen(dokumenPerDivisi.find((g) => g.nama === divisiAktif)?.docs || [])}
                </>
              )}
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
