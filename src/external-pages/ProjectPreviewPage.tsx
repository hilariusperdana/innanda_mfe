import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buatKlienLaporan } from "../shared/laporan";
import { ambilApi, tokenKedaluwarsa } from "../shared/sesi";
import { HURUF, kotakPesan, lencana, pasangTema, tombol, WARNA } from "../shared/tema";
import { muatUlangSesi, useJagaSesi, useSesi } from "../shared/useSesi";

pasangTema();

export interface DocRow {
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

export const labelField = (key?: string): string => {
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
    fileBASTAtauProgress: "BAST / Progress",
    fileBuktiPembayaranKlien: "Bukti Pembayaran Klien",
    fileBuktiPembayaran: "Bukti Pembayaran",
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
  const s = raw.replace(/_(\d+)$/, " $1").replace(/^file/i, "").replace(/^dokumen/i, "Dokumen ").replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/_/g, " ").trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : raw;
};

export const URUTAN_DIVISI = ["Survey & Perencanaan", "Admin Project", "Project Manager", "Procurement", "Logistik", "Keuangan", "Lainnya"];

const aturanDivisi: Array<{ nama: string; pola: RegExp }> = [
  {
    nama: "Project Manager",
    pola: /^(file)?(ba(st|ut|material|abd|qc|kh|rekon|preliminary|pb)|punchlist|atpstd|fotoprogress|fotoperbaikan|hasilfinaltest|maincore|abd|cwatp|pmopmatp|rekonstd|rabfinal|draftbaut|bauttagihan)/i,
  },
  {
    nama: "Keuangan",
    pola: /(invoice|faktur|kwitansi|kuitansi|bayar|pembayaran|transfer|kasbon|petty|lpj|tagihan|kompensasi|jaminan|sbujk|npk|pencairan|rekap.*bulanan|checklist|nota|retensi|dana|konfirmasiprovider)/i,
  },
  {
    nama: "Procurement",
    pola: /(^filepo($|_|tutup)|dokumenpo|konfirmasivendor|emailpo|bukti.?do|suratkekurangan|^filesph|kontrak|amandemen|^filesp(_|$)|potutup|vendor)/i,
  },
  {
    nama: "Logistik",
    pola: /(suratjalan|pengembalian|opname|perubahanmaterial|justifikasi|laporanidentifikasi|fotobukti|fotoevidence|fotofisik|bukti.?foto|bukti.?fisik|gudang|stok|evidence)/i,
  },
  {
    nama: "Survey & Perencanaan",
    pola: /(survey|sitelist|boundary|kmz|skematik|crosssection|^fileapd|apdfase|paketapd|^fileboq|boqsurvey|boqprarekon|boqaktual|boqfinal|boqfase|formsurvey)/i,
  },
  {
    nama: "Admin Project",
    pola: /(spk|pks|perjanjian|donasi|kom|mom|daftarhadir|izin|buktidasar|baopen|sndkasar|bukti.?keputusan|screenshot|dokumentasi|bak|legalitas|kesanggupan|penetapan|lampiranawal|dokumenpendukung|fotodonasi|buktisosialisasi)/i,
  },
];

export const divisiDokumen = (doc: DocRow): string => {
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

export const ukuranFile = (n: unknown): string => {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return "-";
  if (v < 1024) return `${v} B`;
  if (v < 1024 * 1024) return `${(v / 1024).toFixed(1)} KB`;
  return `${(v / 1024 / 1024).toFixed(1)} MB`;
};

export const waktuFile = (s?: string): string => {
  if (!s || s === "-") return "-";
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return String(s).slice(0, 16).replace("T", " ");
  return d.toLocaleString("id-ID", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

export const angkaQty = (v: unknown): string => {
  const n = Number(v);
  if (!Number.isFinite(n)) return "-";
  return n.toLocaleString("id-ID", { maximumFractionDigits: 2 });
};

export const urlDownload = (attachmentId: string) =>
  `${window.location.origin}/api/v1/probis/form-attachments/${encodeURIComponent(attachmentId)}/download`;

export const urlBisaPreview = (mime?: string, name?: string) => {
  const m = String(mime || "").toLowerCase();
  const ext = String(name || "").toLowerCase().split(".").pop() || "";
  return m.startsWith("image/") || m.includes("pdf") || ext === "pdf" || ["png", "jpg", "jpeg", "gif", "webp"].includes(ext);
};

export const unduhFile = (blob: Blob, nama: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nama || "dokumen";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export function Kartu({ judul, sub, children }: { judul: React.ReactNode; sub?: React.ReactNode; children: React.ReactNode }) {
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

export function Info({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div style={{ border: `1px solid ${WARNA.garis}`, borderRadius: 10, padding: "9px 12px", minWidth: 0 }}>
      <div style={{ fontSize: 11.5, color: WARNA.redup }}>{label}</div>
      <div style={{ fontSize: 13, fontWeight: 500, marginTop: 3, overflowWrap: "anywhere" }}>{value}</div>
    </div>
  );
}

export function TabelSederhana({ kolom, baris, kosong }: { kolom: string[]; baris: any[]; kosong: string }) {
  if (!baris.length) return <div style={{ fontSize: 13, color: WARNA.redup }}>{kosong}</div>;
  return (
    <div style={{ overflow: "auto", maxHeight: 440, border: `1px solid ${WARNA.garis}`, borderRadius: 10 }}>
      <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 760, tableLayout: "fixed" }}>
        <thead>
          <tr>
            {kolom.map((h) => (
              <th key={h} style={{ padding: "9px 10px", textAlign: "left", fontSize: 11.5, fontWeight: 600, color: WARNA.redup, background: WARNA.halus, borderBottom: `1px solid ${WARNA.garis}`, whiteSpace: "normal", overflowWrap: "anywhere", wordBreak: "break-word", lineHeight: 1.35, verticalAlign: "bottom" }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {baris.map((r, i) => (
            <tr key={i} style={{ borderBottom: `1px solid ${WARNA.garis}` }}>
              {kolom.map((k) => (
                <td key={k} style={{ padding: "8px 10px", fontSize: 12.5, verticalAlign: "top", whiteSpace: "normal", overflowWrap: "anywhere", wordBreak: "break-word", lineHeight: 1.45 }}>
                  {r[k] === null || r[k] === undefined || r[k] === "" ? "-" : String(r[k])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function ProjectPreviewPage(rawProps?: any) {
  const root = rawProps || {};
  const params = root?.alurkerjaParams || root?.props?.alurkerjaParams || {};
  const propsForApi = root?.alurkerjaParams ? root : { ...root, alurkerjaParams: params };
  const item = root?.item || root?.props?.item || root;
  const config = useMemo(() => ambilConfig(item), [item]);
  const klien = useMemo(() => buatKlienLaporan(propsForApi, config), [params.token, params.activeTenant, config]);
  const dashId = config.dashboard_id ? Number(config.dashboard_id) : undefined;
  const qids = useMemo(() => {
    const q = config.questions || {};
    return {
      summary: Number(config.q_summary ?? q.summary ?? 0),
      survey: Number(config.q_survey ?? q.survey ?? 0),
      docs: Number(config.q_docs ?? q.docs ?? 0),
      boq: Number(config.q_boq ?? q.boq ?? 0),
      proses: Number(config.q_proses ?? q.proses ?? 0),
    };
  }, [config]);
  const { token, siap } = useSesi(propsForApi);
  useJagaSesi(propsForApi);

  const [projectId, setProjectId] = useState<string>(() => {
    if (root?.projectId) return String(root.projectId);
    try {
      const sp = new URLSearchParams(window.location.search);
      return sp.get("project_id") || new URLSearchParams(window.location.hash.replace(/^#\??/, "")).get("project_id") || "";
    } catch {
      return "";
    }
  });
  const [inputId, setInputId] = useState(projectId);
  const [data, setData] = useState<{ summary: any[]; survey: any[]; docs: any[]; boq: any[]; proses: any[] }>({ summary: [], survey: [], docs: [], boq: [], proses: [] });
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
  useEffect(() => { if (root?.projectId) setProjectId(String(root.projectId)); }, [root?.projectId]);
  useEffect(() => { setInputId(projectId); setDivisiAktif("Semua"); }, [projectId]);
  useEffect(() => {
    const t = setInterval(() => setMode(klien.mode()), 1500);
    return () => clearInterval(t);
  }, [klien]);

  useEffect(() => {
    if (!siap || !projectId || !dashId || !qids.summary) return undefined;
    let aktif = true;
    setLoading(true);
    setGalat("");
    setPesan(null);
    const p = { project_id: projectId };
    Promise.allSettled([
      klien.jalankan(qids.summary, p, dashId, { segarkan: freshRef.current }),
      klien.jalankan(qids.survey, p, dashId, { segarkan: freshRef.current }),
      klien.jalankan(qids.docs, p, dashId, { segarkan: freshRef.current }),
      klien.jalankan(qids.boq, p, dashId, { segarkan: freshRef.current }),
      klien.jalankan(qids.proses, p, dashId, { segarkan: freshRef.current }),
    ]).then((hasil) => {
      if (!aktif) return;
      const ambil = (i: number) => (hasil[i].status === "fulfilled" ? (hasil[i] as PromiseFulfilledResult<any[]>).value || [] : []);
      const errors = hasil.filter((h): h is PromiseRejectedResult => h.status === "rejected").map((h) => h.reason?.message || String(h.reason));
      setData({ summary: ambil(0), survey: ambil(1), docs: ambil(2), boq: ambil(3), proses: ambil(4) });
      if (errors.length) setGalat(errors[0]);
      if (tokenKedaluwarsa(token) && hasil.some((h) => h.status === "rejected" && (h as PromiseRejectedResult).reason?.jenis === "sesi")) muatUlangSesi();
    }).finally(() => { if (aktif) { freshRef.current = false; setLoading(false); } });
    return () => { aktif = false; };
  }, [klien, dashId, projectId, qids, mode, versi, siap, token]);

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

  const bukaProject = (e: React.FormEvent) => {
    e.preventDefault();
    const id = inputId.trim();
    if (!id) return;
    try {
      const u = new URL(window.location.href);
      u.searchParams.set("project_id", id);
      window.history.replaceState(null, "", u.toString());
    } catch { /* abaikan */ }
    setProjectId(id);
  };

  const summary = data.summary[0];
  const survey = data.survey[0];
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
  const progressAngka = Math.max(0, Math.min(100, Number(String(summary?.["Progress Pekerjaan"] || "0").replace(",", ".").replace(/[^0-9.]/g, "")) || 0));
  const judul = config.judul || "Preview Project";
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

  const inpS: React.CSSProperties = {
    height: 36, boxSizing: "border-box", padding: "0 12px", fontSize: 13, fontFamily: "inherit",
    border: `1px solid ${WARNA.garis}`, borderRadius: 10, background: WARNA.kartu, color: WARNA.teks,
  };
  const kolomSurvei = ["Survey ID", "Status Survey", "Site ID", "Jumlah Site", "Lokasi", "Nomor BAK", "Tanggal BAK", "Status BAK", "Nilai Kompensasi BAK"];

  return (
    <div className="inn-mfe" style={{ fontFamily: HURUF, color: WARNA.teks, width: "100%", maxWidth: "100%", boxSizing: "border-box" }}>
      <style>{`.dbx-preview-bungkus{max-width:1120px;margin:0 auto;display:grid;gap:14px}.dbx-preview-bungkus table th,.dbx-preview-bungkus table td{box-sizing:border-box}`}</style>
      <div className="dbx-preview-bungkus" style={{ maxWidth: inline ? "none" : 1120 }}>
        {!inline && (
          <div style={{ border: `1px solid ${WARNA.garis}`, borderRadius: 16, background: WARNA.kartu, padding: "14px 18px", display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>{judul}</h2>
              <p style={{ margin: "4px 0 0", fontSize: 12.5, color: WARNA.redup }}>Detail lengkap project, survey, dokumen, material, dan proses.</p>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={lencana(mode === "TEST" ? "peringatan" : "ok")}>{mode === "TEST" ? "Data uji (Test)" : "Data Live"}</span>
              <button type="button" onClick={() => { if (window.history.length > 1) window.history.back(); else window.close(); }} style={tombol("biasa", "halaman")}>Kembali</button>
              <button type="button" onClick={segarkan} style={tombol("utama", "halaman")}>Perbarui</button>
            </div>
          </div>
        )}

        {!inline && (
          <form onSubmit={bukaProject} style={{ border: `1px solid ${WARNA.garis}`, borderRadius: 14, background: WARNA.kartu, padding: "12px 16px", display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <span style={{ fontSize: 12.5, color: WARNA.redup }}>Project ID</span>
            <input value={inputId} onChange={(e) => setInputId(e.target.value)} placeholder="Contoh: PRJ-FS-20261217-6839" style={{ ...inpS, flex: "1 1 280px", maxWidth: 420 }} aria-label="Project ID" />
            <button type="submit" style={tombol("lembut", "halaman")}>Buka Preview</button>
          </form>
        )}

        {galat && (
          <div role="alert" style={{ ...kotakPesan("galat"), display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <span>{galat}</span>
            <button type="button" onClick={segarkan} style={tombol("biasa", "form")}>Coba lagi</button>
          </div>
        )}
        {pesan && <div role="status" style={kotakPesan(pesan.jenis)}>{pesan.teks}</div>}

        {!projectId ? (
          <div style={{ border: `1px solid ${WARNA.garis}`, borderRadius: 14, background: WARNA.kartu, padding: 24, fontSize: 13, color: WARNA.redup }}>
            Masukkan Project ID di atas untuk membuka preview project.
          </div>
        ) : loading && !summary ? (
          <div role="status" aria-live="polite" style={{ border: `1px solid ${WARNA.garis}`, borderRadius: 14, background: WARNA.kartu, padding: 24, fontSize: 13, color: WARNA.redup }}>Memuat preview project…</div>
        ) : !summary ? (
          <div style={{ border: `1px solid ${WARNA.garis}`, borderRadius: 14, background: WARNA.kartu, padding: 24, fontSize: 13, color: WARNA.redup }}>
            Project <strong>{projectId}</strong> tidak ditemukan di data proses.
          </div>
        ) : (
          <>
            <Kartu judul={summary["Nama Project"] || "Project"} sub={`${summary["Project ID"] || projectId} · ${summary["Provider"] || "-"}`}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
                <span style={{ fontSize: 28, fontWeight: 700, color: WARNA.utama }}>{summary["Progress Pekerjaan"] || "-"}</span>
                <span style={{ fontSize: 12.5, color: WARNA.redup }}>Progress pekerjaan (material terpakai dari daily report vs total BOQ)</span>
                <span style={lencana(String(summary["Status"] || "").toUpperCase().includes("COMPLETED") ? "ok" : "info")}>{summary["Status"] || "-"}</span>
              </div>
              <div style={{ height: 10, borderRadius: 9999, background: WARNA.halus, overflow: "hidden", marginBottom: 14 }}>
                <div style={{ width: `${progressAngka}%`, height: "100%", background: WARNA.utama, borderRadius: 9999 }} />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(155px, 1fr))", gap: 10 }}>
                <Info label="Project ID" value={summary["Project ID"] || projectId} />
                <Info label="Provider" value={summary["Provider"] || "-"} />
                <Info label="Status" value={summary["Status"] || "-"} />
                <Info label="Survey ID" value={summary["Survey ID"] || "-"} />
                <Info label="Material Terpakai" value={angkaQty(summary["Material Terpakai"])} />
                <Info label="Total Barang BOQ" value={angkaQty(summary["Total Barang BOQ"])} />
                <Info label="Jumlah Baris BOQ" value={summary["Jumlah Baris BOQ"] ?? "-"} />
                <Info label="Diperbarui" value={waktuFile(summary["Diperbarui"])} />
              </div>
            </Kartu>

            <Kartu judul="Survey, Site & BAK">
              {survey ? (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
                  {kolomSurvei.map((k) => <Info key={k} label={k} value={k === "Site ID" ? (survey[k] || "-") : (survey[k] ?? "-")} />)}
                </div>
              ) : <div style={{ fontSize: 13, color: WARNA.redup }}>Belum ada data survey/site/BAK untuk project ini.</div>}
            </Kartu>

            <Kartu judul="BOQ & Material" sub={`${data.boq.length} baris barang/material · Terpakai & sisa berdasarkan laporan harian Admin Project`}>
              <TabelSederhana kolom={["Kode", "Uraian", "Satuan", "Jenis", "Qty", "Terpakai", "Sisa"]} baris={data.boq} kosong="Belum ada data BOQ untuk project ini." />
            </Kartu>

            <Kartu judul="Dokumen Project & Survey" sub={`${dokumen.length} dokumen · dikelompokkan per divisi`}>
              {!dokumen.length ? (
                <div style={{ fontSize: 13, color: WARNA.redup }}>Belum ada dokumen yang diunggah untuk project/survey ini.</div>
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

            <Kartu judul="Status Proses Project" sub={`${data.proses.length} proses terkait`}>
              <TabelSederhana kolom={["Kode Proses", "Proses", "Instance ID", "Status", "Langkah Terakhir", "Petugas", "Diperbarui"]} baris={data.proses.map((r: any) => ({ ...r, Diperbarui: waktuFile(r.Diperbarui) }))} kosong="Belum ada data proses untuk project ini." />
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
