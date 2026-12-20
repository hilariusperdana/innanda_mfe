import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PizZip from "pizzip";
import { ambilApi, slugWorkspace } from "../shared/sesi";
import { bacaMaster, jalurMaster, slugTemplate, type BarisMaster } from "../shared/masterdata";
import { konfigurasiWorkspace } from "../shared/konfigurasi";
import { HURUF, kotakPesan, lencana, pasangTema, tombol, WARNA } from "../shared/tema";
import { useJagaSesi, useSesi } from "../shared/useSesi";
import { useTinggi } from "../shared/useTinggi";

pasangTema();

const ambilConfig = (item: any) => {
  const c = item?.additional_mfe_config || item?.edit_tabs?.mfeConfig?.additional_mfe_config || {};
  return c.additional_mfe_config && typeof c.additional_mfe_config === "object" ? c.additional_mfe_config : c;
};

const KODE_DOKUMEN_BAWAAN = ["PR", "PO", "INVOICE", "SURAT_JALAN", "SURAT_PENGEMBALIAN", "BA_OPNAME_GUDANG"];
const KODE_EMAIL_BAWAAN = ["PO_DITERIMA", "INVOICE_TERBIT", "PEMBAYARAN_DITERIMA", "BAST_DISETUJUI", "PENGINGAT_JATUH_TEMPO"];

type JenisTab = "dokumen" | "email";

interface FormDokumen {
  template_code: string;
  nama_template: string;
  proses_terkait: string;
  template_url: string;
  keterangan: string;
}
interface FormEmail {
  kode_template: string;
  nama_template: string;
  proses_terkait: string;
  kepada: string;
  subjek: string;
  isi_email: string;
  status: string;
  keterangan: string;
}

const formDokKosong = (): FormDokumen => ({ template_code: "", nama_template: "", proses_terkait: "", template_url: "", keterangan: "" });
const formEmailKosong = (): FormEmail => ({ kode_template: "", nama_template: "", proses_terkait: "", kepada: "", subjek: "", isi_email: "", status: "Aktif", keterangan: "" });

const pesanGalat = async (res: Response): Promise<string> => {
  const teks = await res.text().catch(() => "");
  let json: any = null;
  try { json = JSON.parse(teks); } catch { /* bukan JSON */ }
  const pesan = String(json?.message || json?.error || teks.slice(0, 180) || "");
  if (res.status === 401) return "Sesi sudah berakhir, muat ulang halaman.";
  if (res.status === 403) return "Akun Anda tidak punya izin mengubah Master Data (perlu Owner/Admin SOP).";
  if (res.status === 409) return pesan || "Kode template sudah dipakai.";
  return pesan || `Permintaan gagal (HTTP ${res.status}).`;
};

const POLA_PENANDA = /\{\{\s*[^}]+\s*\}\}|\$\{\s*[^}]+\s*\}/g;
const daftarPenanda = (teks: string): string[] => [...new Set(teks.match(POLA_PENANDA) || [])].sort();

interface PratinjauDok {
  kode: string;
  nama: string;
  url: string;
  loading: boolean;
  error?: string;
  teks?: string;
  penanda?: string[];
  ukuran?: number;
  blobUrl?: string;
  terpotong?: boolean;
}
interface PratinjauEmail {
  kode: string;
  nama: string;
  kepada: string;
  subjek: string;
  isi: string;
  penanda: string[];
}

function teksDariXmlWord(xml: string): string[] {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) return [];
  const out: string[] = [];
  const ambilTeks = (node: Node): string => {
    let s = "";
    const anak = node.childNodes;
    for (let i = 0; i < anak.length; i++) {
      const a: any = anak[i];
      if (!a.tagName) {
        if (a.nodeType === 3) s += a.nodeValue || "";
        continue;
      }
      const tag = String(a.tagName).toLowerCase();
      if (tag === "w:t") s += a.textContent || "";
      else if (tag === "w:tab") s += "\t";
      else if (tag === "w:br" || tag === "w:cr") s += "\n";
      else if (tag === "w:instrtext" || tag === "w:deltext") { /* lewati */ }
      else s += ambilTeks(a);
    }
    return s;
  };
  const prosesBlok = (parent: Element) => {
    const anak = Array.from(parent.children);
    for (const el of anak) {
      const tag = String(el.tagName).toLowerCase();
      if (tag === "w:p") {
        const t = ambilTeks(el).replace(/\s+$/g, "");
        if (t.trim()) out.push(t);
      } else if (tag === "w:tbl") {
        const rows = Array.from(el.children).filter((c) => String(c.tagName).toLowerCase() === "w:tr");
        for (const tr of rows) {
          const cells = Array.from(tr.children).filter((c) => String(c.tagName).toLowerCase() === "w:tc");
          const vals = cells.map((tc) => {
            const ps = Array.from(tc.getElementsByTagName("w:p")).map((p) => ambilTeks(p).trim()).filter(Boolean);
            return ps.join(" ");
          });
          if (vals.some((v) => v)) out.push(vals.join(" | "));
        }
      } else if (tag === "w:sdt" || tag === "w:sdtcontent") {
        prosesBlok(el);
      } else if (el.getElementsByTagName("w:p").length || el.getElementsByTagName("w:tbl").length) {
        prosesBlok(el);
      }
    }
  };
  const body = doc.getElementsByTagName("w:body")[0];
  if (body) prosesBlok(body);
  else if (doc.documentElement) prosesBlok(doc.documentElement);
  return out;
}

function bacaTeksTemplate(zip: PizZip): { teks: string; penanda: string[] } {
  const bagian = Object.keys(zip.files).filter((f) => /^word\/(document|header\d*|footer\d*)\.xml$/i.test(f));
  bagian.sort((a, b) => {
    const urut = (x: string) => (x.toLowerCase().includes("document") ? 0 : x.toLowerCase().includes("header") ? 1 : 2);
    return urut(a) - urut(b) || a.localeCompare(b);
  });
  const baris: string[] = [];
  for (const path of bagian) {
    const isi = zip.file(path)?.asText() || "";
    const hasil = teksDariXmlWord(isi);
    if (!hasil.length) continue;
    if (!path.toLowerCase().includes("document")) {
      baris.push(path.toLowerCase().includes("header") ? "— Header —" : "— Footer —");
    }
    baris.push(...hasil);
    if (!path.toLowerCase().includes("document")) baris.push("");
  }
  const teks = baris.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return { teks, penanda: daftarPenanda(teks) };
}

export default function TemplateSetupPage(rawProps?: any) {
  const root = rawProps || {};
  const params = root?.alurkerjaParams || root?.props?.alurkerjaParams || {};
  const propsForApi = root?.alurkerjaParams ? root : { ...root, alurkerjaParams: params };
  const item = root?.item || root?.props?.item || root;
  const config = useMemo(() => ambilConfig(item), [item]);
  const { token, siap } = useSesi(propsForApi);
  useJagaSesi(propsForApi);
  const akarRef = useTinggi();

  const slug = slugWorkspace(propsForApi);
  const slugDok = String(config.slug_dokumen || slugTemplate(propsForApi));
  const slugEmail = String(config.slug_email || konfigurasiWorkspace(slug).masterTemplateEmail);
  const judul = config.judul || "Kelola Template Dokumen & Email";
  const tanpaJudul = ["ya", "true", "1"].includes(String(config.tanpa_judul ?? "").toLowerCase());

  const [tab, setTab] = useState<JenisTab>("dokumen");
  const [dokumen, setDokumen] = useState<BarisMaster[]>([]);
  const [email, setEmail] = useState<BarisMaster[]>([]);
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState("");
  const [pesan, setPesan] = useState<{ jenis: "ok" | "peringatan" | "galat" | "info"; teks: string } | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const [pratinjauDok, setPratinjauDok] = useState<PratinjauDok | null>(null);
  const [pratinjauEmail, setPratinjauEmail] = useState<PratinjauEmail | null>(null);
  const objUrlDok = useRef<string | null>(null);
  const bufDokRef = useRef<ArrayBuffer | null>(null);
  const dokRef = useRef<HTMLDivElement | null>(null);
  const [modePratinjau, setModePratinjau] = useState<"dokumen" | "teks">("dokumen");
  const [galatRender, setGalatRender] = useState("");

  const [editDokId, setEditDokId] = useState<string | number | null>(null);
  const [editEmailId, setEditEmailId] = useState<string | number | null>(null);
  const [formDokTerbuka, setFormDokTerbuka] = useState(false);
  const [formEmailTerbuka, setFormEmailTerbuka] = useState(false);
  const [dokEditAsli, setDokEditAsli] = useState<Record<string, any>>({});
  const [emailEditAsli, setEmailEditAsli] = useState<Record<string, any>>({});
  const [fd, setFd] = useState<FormDokumen>(formDokKosong);
  const [fe, setFe] = useState<FormEmail>(formEmailKosong);

  const muat = useCallback(async (segarkan = false) => {
    if (!siap || !token) return;
    setMemuat(true);
    setGalat("");
    try {
      const [d, e] = await Promise.all([
        bacaMaster(slugDok, propsForApi, segarkan),
        bacaMaster(slugEmail, propsForApi, segarkan),
      ]);
      setDokumen(d);
      setEmail(e);
    } catch (err: any) {
      setGalat(err?.message || "Gagal memuat template dari Master Data.");
    } finally {
      setMemuat(false);
    }
  }, [siap, token, slugDok, slugEmail]);

  useEffect(() => { muat(false); }, [muat]);

  const resetPesan = () => setPesan(null);

  // ---- dokumen ----
  const pilihDok = (baris: BarisMaster | null) => {
    resetPesan();
    if (!baris) {
      setEditDokId(null);
      setDokEditAsli({});
      setFd(formDokKosong());
      return;
    }
    setEditDokId(baris.id ?? null);
    setDokEditAsli(baris.data || {});
    const d = baris.data || {};
    setFd({
      template_code: String(d.template_code || ""),
      nama_template: String(d.nama_template || ""),
      proses_terkait: String(d.proses_terkait || ""),
      template_url: String(d.template_url || ""),
      keterangan: String(d.keterangan || ""),
    });
  };

  const basisTemplate = useMemo(() => {
    for (const b of dokumen) {
      const url = String(b.data?.template_url || "");
      if (/^https?:\/\//.test(url) && url.includes("/")) return url.replace(/[^/]+$/, "");
    }
    const contoh = String(dokumen[0]?.data?.template_url || "");
    return contoh.includes("/") ? contoh.replace(/[^/]+$/, "") : "";
  }, [dokumen]);

  const simpanDokumen = async () => {
    resetPesan();
    const kode = fd.template_code.trim().toUpperCase();
    if (!kode) { setPesan({ jenis: "peringatan", teks: "Kode template wajib diisi (mis. PR, PO, INVOICE, SURAT_JALAN)." }); return; }
    if (!fd.nama_template.trim()) { setPesan({ jenis: "peringatan", teks: "Nama template wajib diisi." }); return; }
    const isi: Record<string, any> = {
      ...dokEditAsli,
      template_code: kode,
      nama_template: fd.nama_template.trim(),
      proses_terkait: fd.proses_terkait.trim() || null,
      template_url: fd.template_url.trim() || null,
      keterangan: fd.keterangan.trim() || null,
    };
    const dup = dokumen.find((x) => x.id !== editDokId && String(x.data?.template_code || "").toUpperCase() === kode);
    if (dup) { setPesan({ jenis: "peringatan", teks: `Kode template ${kode} sudah ada pada daftar.` }); return; }
    setSibuk(true);
    try {
      const url = editDokId != null ? `${jalurMaster(slugDok, propsForApi)}/${encodeURIComponent(String(editDokId))}` : jalurMaster(slugDok, propsForApi);
      const res = await ambilApi(url, { method: editDokId != null ? "PUT" : "POST", body: JSON.stringify(isi) }, propsForApi);
      if (!res.ok) throw new Error(await pesanGalat(res));
      const json = await res.json().catch(() => null);
      if (json?.success === false) throw new Error(String(json?.message || "Gagal menyimpan template dokumen."));
      setPesan({ jenis: "ok", teks: `Template dokumen ${kode} berhasil disimpan.` });
      pilihDok(null);
      setFormDokTerbuka(false);
      await muat(true);
    } catch (err: any) {
      setPesan({ jenis: "galat", teks: err?.message || "Gagal menyimpan template dokumen." });
    } finally {
      setSibuk(false);
    }
  };

  const hapusDokumen = async (baris: BarisMaster) => {
    resetPesan();
    const kode = String(baris.data?.template_code || "");
    if (!window.confirm(`Hapus template dokumen ${kode}?`)) return;
    setSibuk(true);
    try {
      const res = await ambilApi(`${jalurMaster(slugDok, propsForApi)}/${encodeURIComponent(String(baris.id))}`, { method: "DELETE" }, propsForApi);
      if (!res.ok) throw new Error(await pesanGalat(res));
      setPesan({ jenis: "ok", teks: `Template dokumen ${kode} dihapus.` });
      if (editDokId === baris.id) { pilihDok(null); setFormDokTerbuka(false); }
      await muat(true);
    } catch (err: any) {
      setPesan({ jenis: "galat", teks: err?.message || "Gagal menghapus template dokumen." });
    } finally {
      setSibuk(false);
    }
  };

  // ---- email ----
  const pilihEmail = (baris: BarisMaster | null) => {
    resetPesan();
    if (!baris) {
      setEditEmailId(null);
      setEmailEditAsli({});
      setFe(formEmailKosong());
      return;
    }
    setEditEmailId(baris.id ?? null);
    setEmailEditAsli(baris.data || {});
    const d = baris.data || {};
    setFe({
      kode_template: String(d.kode_template || ""),
      nama_template: String(d.nama_template || ""),
      proses_terkait: String(d.proses_terkait || ""),
      kepada: String(d.kepada || ""),
      subjek: String(d.subjek || ""),
      isi_email: String(d.isi_email || ""),
      status: String(d.status || "Aktif"),
      keterangan: String(d.keterangan || ""),
    });
  };

  const simpanEmail = async () => {
    resetPesan();
    const kode = fe.kode_template.trim().toUpperCase();
    if (!kode) { setPesan({ jenis: "peringatan", teks: "Kode template email wajib diisi." }); return; }
    if (!fe.nama_template.trim()) { setPesan({ jenis: "peringatan", teks: "Nama template email wajib diisi." }); return; }
    if (!fe.subjek.trim()) { setPesan({ jenis: "peringatan", teks: "Subjek email wajib diisi." }); return; }
    if (!fe.isi_email.trim()) { setPesan({ jenis: "peringatan", teks: "Isi email wajib diisi." }); return; }
    const dup = email.find((x) => x.id !== editEmailId && String(x.data?.kode_template || "").toUpperCase() === kode);
    if (dup) { setPesan({ jenis: "peringatan", teks: `Kode template ${kode} sudah ada pada daftar.` }); return; }
    const isi: Record<string, any> = {
      ...emailEditAsli,
      kode_template: kode,
      nama_template: fe.nama_template.trim(),
      proses_terkait: fe.proses_terkait.trim() || null,
      kepada: fe.kepada.trim() || null,
      subjek: fe.subjek.trim(),
      isi_email: fe.isi_email,
      status: fe.status || "Aktif",
      keterangan: fe.keterangan.trim() || null,
    };
    setSibuk(true);
    try {
      const url = editEmailId != null ? `${jalurMaster(slugEmail, propsForApi)}/${encodeURIComponent(String(editEmailId))}` : jalurMaster(slugEmail, propsForApi);
      const res = await ambilApi(url, { method: editEmailId != null ? "PUT" : "POST", body: JSON.stringify(isi) }, propsForApi);
      if (!res.ok) throw new Error(await pesanGalat(res));
      const json = await res.json().catch(() => null);
      if (json?.success === false) throw new Error(String(json?.message || "Gagal menyimpan template email."));
      setPesan({ jenis: "ok", teks: `Template email ${kode} berhasil disimpan.` });
      pilihEmail(null);
      setFormEmailTerbuka(false);
      await muat(true);
    } catch (err: any) {
      setPesan({ jenis: "galat", teks: err?.message || "Gagal menyimpan template email." });
    } finally {
      setSibuk(false);
    }
  };

  const hapusEmail = async (baris: BarisMaster) => {
    resetPesan();
    const kode = String(baris.data?.kode_template || "");
    if (!window.confirm(`Hapus template email ${kode}?`)) return;
    setSibuk(true);
    try {
      const res = await ambilApi(`${jalurMaster(slugEmail, propsForApi)}/${encodeURIComponent(String(baris.id))}`, { method: "DELETE" }, propsForApi);
      if (!res.ok) throw new Error(await pesanGalat(res));
      setPesan({ jenis: "ok", teks: `Template email ${kode} dihapus.` });
      if (editEmailId === baris.id) { pilihEmail(null); setFormEmailTerbuka(false); }
      await muat(true);
    } catch (err: any) {
      setPesan({ jenis: "galat", teks: err?.message || "Gagal menghapus template email." });
    } finally {
      setSibuk(false);
    }
  };

  useEffect(() => () => { if (objUrlDok.current) URL.revokeObjectURL(objUrlDok.current); }, []);

  const tutupPratinjauDok = useCallback(() => {
    if (objUrlDok.current) { URL.revokeObjectURL(objUrlDok.current); objUrlDok.current = null; }
    bufDokRef.current = null;
    setGalatRender("");
    setPratinjauDok(null);
  }, []);

  const bukaPratinjauDok = useCallback(async (kodeInput: string, namaInput: string, urlInput: string) => {
    const kode = kodeInput.trim().toUpperCase();
    const nama = namaInput.trim() || kode || "Template";
    if (objUrlDok.current) { URL.revokeObjectURL(objUrlDok.current); objUrlDok.current = null; }
    bufDokRef.current = null;
    setGalatRender("");
    setModePratinjau("dokumen");
    setPratinjauDok({ kode, nama, url: urlInput, loading: true });
    try {
      const alamat = urlInput.trim() || (kode ? `${basisTemplate || "https://hilariusperdana.github.io/innanda_mfe/templates/"}${kode}.docx` : "");
      if (!alamat) throw new Error("Template URL belum diisi.");
      const res = await fetch(alamat, { cache: "no-cache" });
      if (!res.ok) throw new Error(`File template tidak bisa diunduh (HTTP ${res.status}). Periksa Template URL.`);
      const buf = await res.arrayBuffer();
      const zip = new PizZip(buf);
      if (!zip.file("word/document.xml")) throw new Error("File bukan dokumen Word (.docx) yang valid.");
      const { teks, penanda } = bacaTeksTemplate(zip);
      if (!teks.trim()) throw new Error("Isi template kosong / tidak terbaca.");
      const blobUrl = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }));
      objUrlDok.current = blobUrl;
      bufDokRef.current = buf;
      setPratinjauDok({ kode, nama, url: alamat, loading: false, teks, penanda, ukuran: buf.byteLength, blobUrl, terpotong: teks.length > 30000 });
    } catch (err: any) {
      setPratinjauDok({ kode, nama, url: urlInput, loading: false, error: err?.message || "Gagal memuat preview template." });
    }
  }, [basisTemplate]);

  const bukaPratinjauEmail = useCallback((baris: BarisMaster | Record<string, any>) => {
    const d: any = (baris as any)?.data || baris || {};
    const teks = `${d.subjek || ""}\n${d.isi_email || ""}`;
    setPratinjauEmail({
      kode: String(d.kode_template || "-"),
      nama: String(d.nama_template || "-"),
      kepada: String(d.kepada || "-"),
      subjek: String(d.subjek || "-"),
      isi: String(d.isi_email || "-"),
      penanda: daftarPenanda(teks),
    });
  }, []);

  const tutupPratinjauEmail = useCallback(() => setPratinjauEmail(null), []);

  useEffect(() => {
    if (!pratinjauDok || pratinjauDok.loading || pratinjauDok.error) return undefined;
    if (modePratinjau !== "dokumen") return undefined;
    const el = dokRef.current;
    const buf = bufDokRef.current;
    if (!el || !buf) return undefined;
    let batal = false;
    el.innerHTML = "";
    setGalatRender("");
    (async () => {
      try {
        const { renderAsync } = await import("docx-preview");
        if (batal) return;
        await renderAsync(buf.slice(0), el, undefined, {
          className: "tp-docx",
          inWrapper: true,
          ignoreWidth: false,
          ignoreHeight: false,
          ignoreFonts: false,
          breakPages: true,
          ignoreLastRenderedPageBreak: true,
          renderHeaders: true,
          renderFooters: true,
          renderFootnotes: false,
          renderEndnotes: false,
          useBase64URL: true,
        });
      } catch (err: any) {
        if (!batal) setGalatRender(err?.message || "Gagal menampilkan tampilan dokumen.");
      }
    })();
    return () => { batal = true; el.innerHTML = ""; };
  }, [pratinjauDok, modePratinjau]);

  useEffect(() => {
    if (!pratinjauDok && !pratinjauEmail) return undefined;
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (objUrlDok.current) { URL.revokeObjectURL(objUrlDok.current); objUrlDok.current = null; }
        setPratinjauDok(null);
        setPratinjauEmail(null);
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [pratinjauDok, pratinjauEmail]);

  const label: React.CSSProperties = { display: "grid", gap: 4, fontSize: 12.5, color: WARNA.redup };
  const input: React.CSSProperties = {
    height: 36, padding: "0 12px", fontSize: 13, fontFamily: "inherit", color: WARNA.teks,
    border: `1px solid ${WARNA.garis}`, borderRadius: 10, background: WARNA.kartu, boxSizing: "border-box", width: "100%",
  };
  const area: React.CSSProperties = { ...input, height: "auto", minHeight: 110, padding: "8px 12px", resize: "vertical", lineHeight: 1.45 };
  const kartu: React.CSSProperties = { border: `1px solid ${WARNA.garis}`, borderRadius: 14, background: WARNA.kartu, padding: 18 };
  const modalForm: React.CSSProperties = {
    ...kartu, position: "fixed", zIndex: 9999, top: "50%", left: "50%", transform: "translate(-50%, -50%)",
    width: "min(560px, calc(100vw - 32px))", maxHeight: "90vh", overflow: "auto", boxShadow: "0 18px 60px rgba(0,0,0,.3)",
  };
  const tabStyle = (aktif: boolean): React.CSSProperties => ({
    flex: "1 1 0", height: 40, padding: "0 14px", border: `1px solid ${aktif ? WARNA.utama : WARNA.garis}`, borderRadius: 9999,
    background: aktif ? WARNA.utama : WARNA.kartu, color: aktif ? WARNA.utamaDi : WARNA.teks,
    fontSize: 13.5, fontWeight: aktif ? 600 : 500, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap",
  });

  const daftar = tab === "dokumen" ? dokumen : email;
  const jumlah = daftar.length;

  return (
    <div ref={akarRef} className="inn-mfe tp-halaman" style={{ fontFamily: HURUF, color: WARNA.teks, width: "100%", boxSizing: "border-box" }}>
      <style>{`
        .tp-halaman{--tp-merah:${WARNA.merah};max-width:1120px;margin:0 auto;display:grid;gap:14px}
        .tp-tab{display:flex;gap:8px;width:100%}
        .tp-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;align-items:start}
        .tp-gulir{overflow:auto;border:1px solid ${WARNA.garis};border-radius:10px;max-height:460px}
        .tp-tabel{width:100%;border-collapse:collapse;min-width:560px}
        .tp-tabel th{position:sticky;top:0;z-index:1;background:${WARNA.halus};font-size:11.5px;font-weight:600;color:${WARNA.redup};text-align:left;padding:9px 10px;border-bottom:1px solid ${WARNA.garis}}
        .tp-tabel td{padding:8px 10px;font-size:12.5px;border-bottom:1px solid ${WARNA.garis};vertical-align:top;overflow-wrap:anywhere}
        .tp-tabel tr:last-child td{border-bottom:0}
        .tp-tabel tr[data-pilih=true] td{background:${WARNA.utamaLembut}}
        .tp-kode{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;font-weight:600;background:${WARNA.halus};border:1px solid ${WARNA.garis};border-radius:6px;padding:1px 6px;white-space:nowrap}
        .tp-aksi{display:flex;gap:4px;flex-wrap:wrap}
        .tp-kosong{padding:24px;text-align:center;font-size:13px;color:${WARNA.redup}}
        .tp-preview{border:1px dashed ${WARNA.garis};border-radius:10px;padding:12px;background:${WARNA.halus};font-size:12.5px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere;max-height:220px;overflow:auto}
        .tp-pre{white-space:pre-wrap;font-size:12.5px;line-height:1.55;background:${WARNA.halus};border:1px solid ${WARNA.garis};border-radius:10px;padding:14px;max-height:56vh;overflow:auto;overflow-wrap:anywhere}
        .tp-dok{background:#eceff3;border:1px solid ${WARNA.garis};border-radius:10px;padding:14px;overflow:auto;max-height:62vh}
        .tp-dok .docx-wrapper{background:transparent!important;padding:0!important;display:flex;flex-direction:column;align-items:center;gap:14px}
        .tp-dok .docx-wrapper>section.docx{box-shadow:0 2px 12px rgba(0,0,0,.18);margin:0 auto!important;max-width:100%;background:#fff}
        .dark .tp-dok{background:#11161d}
        .tp-chip{display:inline-block;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;background:${WARNA.halus};border:1px solid ${WARNA.garis};border-radius:6px;padding:1px 6px;margin:0 4px 4px 0}
        .tp-modal{position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:16px}
        .tp-modal-kotak{width:min(920px,100%);max-height:92vh;display:flex;flex-direction:column;background:${WARNA.kartu};border:1px solid ${WARNA.garis};border-radius:14px;overflow:hidden;box-shadow:0 18px 60px rgba(0,0,0,.3)}
        .tp-modal-kepala{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid ${WARNA.garis}}
        .tp-modal-isi{padding:14px 16px;overflow:auto;display:grid;gap:10px}
        .tp-petunjuk{font-size:11.5px;color:${WARNA.redup}}
      `}</style>

      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: tanpaJudul ? "flex-end" : "space-between", alignItems: "center", gap: 10 }}>
        {!tanpaJudul && (
          <div>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>{judul}</h2>
            <p style={{ margin: "4px 0 0", fontSize: 12.5, color: WARNA.redup }}>
              Atur template dokumen Word dan template email notifikasi tanpa membuka menu Master Data.
            </p>
          </div>
        )}
        <button type="button" onClick={() => muat(true)} disabled={memuat || sibuk} style={tombol("utama", "halaman")}>
          {memuat ? "Memuat…" : "Perbarui"}
        </button>
      </div>

      {galat && (
        <div role="alert" style={{ ...kotakPesan("galat"), display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span>{galat}</span>
          <button type="button" onClick={() => muat(true)} style={tombol("biasa", "form")}>Coba lagi</button>
        </div>
      )}
      {pesan && <div role="status" style={kotakPesan(pesan.jenis)}>{pesan.teks}</div>}

      <div className="tp-tab" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "dokumen"} onClick={() => { setTab("dokumen"); resetPesan(); setFormDokTerbuka(false); setFormEmailTerbuka(false); }} style={tabStyle(tab === "dokumen")}>
          Template Dokumen ({dokumen.length})
        </button>
        <button type="button" role="tab" aria-selected={tab === "email"} onClick={() => { setTab("email"); resetPesan(); setFormDokTerbuka(false); setFormEmailTerbuka(false); }} style={tabStyle(tab === "email")}>
          Template Email ({email.length})
        </button>
      </div>

      {memuat && !jumlah ? (
        <div style={{ ...kartu, padding: 24, fontSize: 13, color: WARNA.redup }}>Memuat template dari Master Data…</div>
      ) : tab === "dokumen" ? (
        <div className="tp-grid">
          <section style={kartu}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Daftar Template Dokumen</h3>
                <div className="tp-petunjuk">Tabel Master Data: {slugDok}</div>
              </div>
              <button type="button" onClick={() => { pilihDok(null); setFormDokTerbuka(true); }} style={tombol("lembut", "form")}>+ Tambah Template</button>
            </div>
            {!dokumen.length ? (
              <div className="tp-kosong">Belum ada template dokumen. Klik “+ Tambah Template” untuk membuat.</div>
            ) : (
              <div className="tp-gulir">
                <table className="tp-tabel">
                  <thead><tr><th>Kode</th><th>Nama Template</th><th>Proses Terkait</th><th>Aksi</th></tr></thead>
                  <tbody>
                    {dokumen.map((b) => {
                      const d = b.data || {};
                      return (
                        <tr key={String(b.id)} data-pilih={editDokId === b.id}>
                          <td><span className="tp-kode">{d.template_code || "-"}</span></td>
                          <td>
                            <div style={{ fontWeight: 500 }}>{d.nama_template || "-"}</div>
                            {d.template_url && (
                              <a href={String(d.template_url)} target="_blank" rel="noreferrer" style={{ fontSize: 11.5, color: WARNA.utama, overflowWrap: "anywhere" }}>
                                {String(d.template_url)}
                              </a>
                            )}
                          </td>
                          <td style={{ color: WARNA.redup }}>{d.proses_terkait || "-"}</td>
                          <td>
                            <div className="tp-aksi">
                              <button type="button" onClick={() => bukaPratinjauDok(String(d.template_code || ""), String(d.nama_template || ""), String(d.template_url || ""))} style={tombol("biasa", "form")}>Preview</button>
                              <button type="button" onClick={() => { pilihDok(b); setFormDokTerbuka(true); }} style={tombol("biasa", "form")}>Ubah</button>
                              <button type="button" onClick={() => hapusDokumen(b)} disabled={sibuk} style={tombol("hapus", "form")}>Hapus</button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section style={formDokTerbuka ? modalForm : { display: "none" }} role={formDokTerbuka ? "dialog" : undefined} aria-modal={formDokTerbuka ? true : undefined} aria-label="Form template dokumen">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, marginBottom: 12 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{editDokId != null ? "Ubah Template Dokumen" : "Tambah Template Dokumen"}</h3>
                <div className="tp-petunjuk">Dipakai oleh komponen DocGenerator (PR, PO, Invoice, Surat Jalan, Opname, BAST, dll).</div>
              </div>
              <button type="button" onClick={() => { setFormDokTerbuka(false); pilihDok(null); }} style={tombol("biasa", "form")}>Tutup</button>
            </div>
            <div style={{ display: "grid", gap: 10 }}>
              <label style={label}>Kode Template
                <input style={{ ...input, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", textTransform: "uppercase" }} value={fd.template_code}
                  onChange={(e) => setFd((s) => ({ ...s, template_code: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "_") }))} placeholder="PR / PO / INVOICE / SURAT_JALAN" />
              </label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {KODE_DOKUMEN_BAWAAN.filter((k) => !fd.template_code || k.includes(fd.template_code) || fd.template_code.includes(k)).slice(0, 6).map((k) => (
                  <button key={k} type="button" onClick={() => setFd((s) => ({ ...s, template_code: k }))} style={{ ...tombol("biasa", "form"), height: 26, fontSize: 11.5 }}>{k}</button>
                ))}
              </div>
              <label style={label}>Nama Template
                <input style={input} value={fd.nama_template} onChange={(e) => setFd((s) => ({ ...s, nama_template: e.target.value }))} placeholder="Mis. Template Purchase Order (PO)" />
              </label>
              <label style={label}>Proses Terkait
                <input style={input} value={fd.proses_terkait} onChange={(e) => setFd((s) => ({ ...s, proses_terkait: e.target.value }))} placeholder="Mis. PR-03 Pengadaan Material" />
              </label>
              <label style={label}>Template URL (.docx)
                <input style={input} value={fd.template_url} onChange={(e) => setFd((s) => ({ ...s, template_url: e.target.value }))} placeholder="https://.../templates/PO.docx" />
              </label>
              {basisTemplate && (
                <button type="button" onClick={() => fd.template_code && setFd((s) => ({ ...s, template_url: `${basisTemplate}${fd.template_code}.docx` }))}
                  style={{ ...tombol("lembut", "form"), justifySelf: "start" }}>
                  Pakai URL bawaan: {basisTemplate}
                </button>
              )}
              <label style={label}>Keterangan
                <textarea style={area} value={fd.keterangan} onChange={(e) => setFd((s) => ({ ...s, keterangan: e.target.value }))} />
              </label>
              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
                <button type="button" onClick={() => bukaPratinjauDok(fd.template_code, fd.nama_template, fd.template_url)} disabled={sibuk || (!fd.template_code.trim() && !fd.template_url.trim())} style={{ ...tombol("biasa", "form"), marginRight: "auto" }}>Preview Template</button>
                {editDokId != null && <button type="button" onClick={() => pilihDok(null)} disabled={sibuk} style={tombol("biasa", "form")}>Batal Ubah</button>}
                <button type="button" onClick={simpanDokumen} disabled={sibuk} style={tombol("utama", "form")}>{sibuk ? "Menyimpan…" : editDokId != null ? "Simpan Perubahan" : "Tambah Template"}</button>
              </div>
            </div>
          </section>
        </div>
      ) : (
        <div className="tp-grid">
          <section style={kartu}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Daftar Template Email</h3>
                <div className="tp-petunjuk">Tabel Master Data: {slugEmail}</div>
              </div>
              <button type="button" onClick={() => { pilihEmail(null); setFormEmailTerbuka(true); }} style={tombol("lembut", "form")}>+ Tambah Template</button>
            </div>
            {!email.length ? (
              <div className="tp-kosong">Belum ada template email. Klik “+ Tambah Template” untuk membuat.</div>
            ) : (
              <div className="tp-gulir">
                <table className="tp-tabel">
                  <thead><tr><th>Kode</th><th>Template</th><th>Proses</th><th>Status</th><th>Aksi</th></tr></thead>
                  <tbody>
                    {email.map((b) => {
                      const d = b.data || {};
                      const aktif = String(d.status || "Aktif").toLowerCase() !== "nonaktif";
                      return (
                        <tr key={String(b.id)} data-pilih={editEmailId === b.id}>
                          <td><span className="tp-kode">{d.kode_template || "-"}</span></td>
                          <td>
                            <div style={{ fontWeight: 500 }}>{d.nama_template || "-"}</div>
                            <div style={{ fontSize: 11.5, color: WARNA.redup }}>{d.subjek || "-"}</div>
                          </td>
                          <td style={{ color: WARNA.redup }}>{d.proses_terkait || "-"}</td>
                          <td><span style={lencana(aktif ? "ok" : "peringatan")}>{aktif ? "Aktif" : "Nonaktif"}</span></td>
                          <td>
                            <div className="tp-aksi">
                              <button type="button" onClick={() => bukaPratinjauEmail(b)} style={tombol("biasa", "form")}>Preview</button>
                              <button type="button" onClick={() => { pilihEmail(b); setFormEmailTerbuka(true); }} style={tombol("biasa", "form")}>Ubah</button>
                              <button type="button" onClick={() => hapusEmail(b)} disabled={sibuk} style={tombol("hapus", "form")}>Hapus</button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section style={formEmailTerbuka ? modalForm : { display: "none" }} role={formEmailTerbuka ? "dialog" : undefined} aria-modal={formEmailTerbuka ? true : undefined} aria-label="Form template email">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, marginBottom: 12 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{editEmailId != null ? "Ubah Template Email" : "Tambah Template Email"}</h3>
                <div className="tp-petunjuk">Isi email boleh memakai variabel, mis. {"{{nama_project}}"}, {"{{nomor_po}}"}, {"{{vendor}}"}, {"{{nilai}}"}.</div>
              </div>
              <button type="button" onClick={() => { setFormEmailTerbuka(false); pilihEmail(null); }} style={tombol("biasa", "form")}>Tutup</button>
            </div>
            <div style={{ display: "grid", gap: 10 }}>
              <label style={label}>Kode Template
                <input style={{ ...input, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", textTransform: "uppercase" }} value={fe.kode_template}
                  onChange={(e) => setFe((s) => ({ ...s, kode_template: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "_") }))} placeholder="PO_DITERIMA / INVOICE_TERBIT" />
              </label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {KODE_EMAIL_BAWAAN.map((k) => (
                  <button key={k} type="button" onClick={() => setFe((s) => ({ ...s, kode_template: k }))} style={{ ...tombol("biasa", "form"), height: 26, fontSize: 11.5 }}>{k}</button>
                ))}
              </div>
              <label style={label}>Nama Template
                <input style={input} value={fe.nama_template} onChange={(e) => setFe((s) => ({ ...s, nama_template: e.target.value }))} placeholder="Mis. Notifikasi PO Diterima Vendor" />
              </label>
              <label style={label}>Proses Terkait
                <input style={input} value={fe.proses_terkait} onChange={(e) => setFe((s) => ({ ...s, proses_terkait: e.target.value }))} placeholder="Mis. PR-03 Pengadaan Material" />
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 130px", gap: 10 }}>
                <label style={label}>Kepada (email / variabel)
                  <input style={input} value={fe.kepada} onChange={(e) => setFe((s) => ({ ...s, kepada: e.target.value }))} placeholder="{{email_vendor}} / procurement@..." />
                </label>
                <label style={label}>Status
                  <select style={input} value={fe.status} onChange={(e) => setFe((s) => ({ ...s, status: e.target.value }))}>
                    <option value="Aktif">Aktif</option>
                    <option value="Nonaktif">Nonaktif</option>
                  </select>
                </label>
              </div>
              <label style={label}>Subjek
                <input style={input} value={fe.subjek} onChange={(e) => setFe((s) => ({ ...s, subjek: e.target.value }))} placeholder="Mis. [Innanda] PO {{nomor_po}} untuk {{nama_project}}" />
              </label>
              <label style={label}>Isi Email
                <textarea style={{ ...area, minHeight: 150 }} value={fe.isi_email} onChange={(e) => setFe((s) => ({ ...s, isi_email: e.target.value }))} placeholder={"Halo {{nama_vendor}},\n\nPO {{nomor_po}} untuk project {{nama_project}} sudah diterbitkan."} />
              </label>
              {(fe.subjek || fe.isi_email) && (
                <div>
                  <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Pratinjau</div>
                  <div className="tp-preview">
                    <b>Subjek:</b> {fe.subjek || "(belum diisi)"}{"\n\n"}{fe.isi_email || "(belum diisi)"}
                  </div>
                </div>
              )}
              <label style={label}>Keterangan
                <textarea style={{ ...area, minHeight: 70 }} value={fe.keterangan} onChange={(e) => setFe((s) => ({ ...s, keterangan: e.target.value }))} />
              </label>
              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
                {editEmailId != null && <button type="button" onClick={() => pilihEmail(null)} disabled={sibuk} style={tombol("biasa", "form")}>Batal Ubah</button>}
                <button type="button" onClick={simpanEmail} disabled={sibuk} style={tombol("utama", "form")}>{sibuk ? "Menyimpan…" : editEmailId != null ? "Simpan Perubahan" : "Tambah Template"}</button>
              </div>
            </div>
          </section>
        </div>
      )}

      {((tab === "dokumen" && formDokTerbuka) || (tab === "email" && formEmailTerbuka)) && (
        <div
          aria-hidden="true"
          onClick={() => {
            if (tab === "dokumen") { setFormDokTerbuka(false); pilihDok(null); }
            else { setFormEmailTerbuka(false); pilihEmail(null); }
          }}
          style={{ position: "fixed", inset: 0, zIndex: 9998, background: "rgba(0,0,0,.5)" }}
        />
      )}

      {pratinjauDok && (
        <div className="tp-modal" role="dialog" aria-modal="true" aria-label={`Preview template dokumen ${pratinjauDok.kode || pratinjauDok.nama}`} onClick={tutupPratinjauDok}>
          <div className="tp-modal-kotak" onClick={(e) => e.stopPropagation()}>
            <div className="tp-modal-kepala">
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 600 }}>Preview Template Dokumen</div>
                <div style={{ fontSize: 12, color: WARNA.redup, marginTop: 2 }}>
                  {pratinjauDok.kode || "-"} · {pratinjauDok.nama || "-"}
                </div>
              </div>
              <div style={{ display: "flex", gap: 8, flexShrink: 0, flexWrap: "wrap", justifyContent: "flex-end" }}>
                {pratinjauDok.blobUrl && (
                  <a href={pratinjauDok.blobUrl} download={`${pratinjauDok.kode || "template"}.docx`} style={{ ...tombol("utama", "form"), textDecoration: "none" }}>Unduh .docx</a>
                )}
                {pratinjauDok.url && /^https?:\/\//.test(pratinjauDok.url) && (
                  <a href={pratinjauDok.url} target="_blank" rel="noreferrer" style={{ ...tombol("biasa", "form"), textDecoration: "none" }}>Buka URL</a>
                )}
                <button type="button" onClick={tutupPratinjauDok} style={tombol("biasa", "form")}>Tutup</button>
              </div>
            </div>
            <div className="tp-modal-isi">
              {pratinjauDok.loading ? (
                <div style={{ padding: 28, textAlign: "center", fontSize: 13, color: WARNA.redup }}>Memuat isi template…</div>
              ) : pratinjauDok.error ? (
                <div role="alert" style={kotakPesan("galat")}>{pratinjauDok.error}</div>
              ) : (
                <>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "space-between", alignItems: "center" }}>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <button type="button" onClick={() => setModePratinjau("dokumen")}
                        style={{ height: 30, padding: "0 12px", borderRadius: 9999, border: `1px solid ${modePratinjau === "dokumen" ? WARNA.utama : WARNA.garis}`, background: modePratinjau === "dokumen" ? WARNA.utama : WARNA.kartu, color: modePratinjau === "dokumen" ? WARNA.utamaDi : WARNA.teks, fontSize: 12, fontWeight: modePratinjau === "dokumen" ? 600 : 500, cursor: "pointer", fontFamily: "inherit" }}>
                        Tampilan Dokumen
                      </button>
                      <button type="button" onClick={() => setModePratinjau("teks")}
                        style={{ height: 30, padding: "0 12px", borderRadius: 9999, border: `1px solid ${modePratinjau === "teks" ? WARNA.utama : WARNA.garis}`, background: modePratinjau === "teks" ? WARNA.utama : WARNA.kartu, color: modePratinjau === "teks" ? WARNA.utamaDi : WARNA.teks, fontSize: 12, fontWeight: modePratinjau === "teks" ? 600 : 500, cursor: "pointer", fontFamily: "inherit" }}>
                        Teks &amp; Penanda
                      </button>
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", fontSize: 12, color: WARNA.redup }}>
                      <span style={{ overflowWrap: "anywhere" }}>{pratinjauDok.url}</span>
                      {pratinjauDok.ukuran != null && <span>· {(pratinjauDok.ukuran / 1024).toFixed(1)} KB</span>}
                    </div>
                  </div>
                  {modePratinjau === "dokumen" ? (
                    galatRender ? (
                      <>
                        <div role="alert" style={kotakPesan("galat")}>{galatRender} Menampilkan teks mentah template:</div>
                        <div className="tp-pre">{(pratinjauDok.teks || "").slice(0, 30000)}</div>
                      </>
                    ) : (
                      <div ref={dokRef} className="tp-dok" aria-label="Tampilan dokumen template" />
                    )
                  ) : (
                    <>
                      <div>
                        <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Penanda yang dikenali ({pratinjauDok.penanda?.length || 0})</div>
                        {(pratinjauDok.penanda || []).length ? (
                          <div>{pratinjauDok.penanda!.map((p) => <span key={p} className="tp-chip">{p}</span>)}</div>
                        ) : (
                          <div className="tp-petunjuk">Tidak ada penanda variabel pada template ini.</div>
                        )}
                      </div>
                      <div>
                        <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Isi Template</div>
                        <div className="tp-pre">{(pratinjauDok.teks || "").slice(0, 30000)}{pratinjauDok.terpotong ? "\n\n… (pratinjau dipotong; unduh file untuk melihat lengkap)" : ""}</div>
                      </div>
                    </>
                  )}
                  <div className="tp-petunjuk">Tampilan dokumen dirender dari file Word (.docx) seperti membuka dokumen di Word/Google Docs. Gunakan “Teks &amp; Penanda” untuk teks mentah dan daftar variabel.</div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {pratinjauEmail && (
        <div className="tp-modal" role="dialog" aria-modal="true" aria-label={`Preview template email ${pratinjauEmail.kode}`} onClick={tutupPratinjauEmail}>
          <div className="tp-modal-kotak" onClick={(e) => e.stopPropagation()}>
            <div className="tp-modal-kepala">
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 600 }}>Preview Template Email</div>
                <div style={{ fontSize: 12, color: WARNA.redup, marginTop: 2 }}>
                  {pratinjauEmail.kode} · {pratinjauEmail.nama}
                </div>
              </div>
              <button type="button" onClick={tutupPratinjauEmail} style={tombol("biasa", "form")}>Tutup</button>
            </div>
            <div className="tp-modal-isi">
              <div style={{ display: "grid", gridTemplateColumns: "auto minmax(0,1fr)", gap: "4px 10px", fontSize: 12.5 }}>
                <span style={{ color: WARNA.redup }}>Kepada</span><span style={{ overflowWrap: "anywhere" }}>{pratinjauEmail.kepada}</span>
                <span style={{ color: WARNA.redup }}>Subjek</span><span style={{ fontWeight: 600, overflowWrap: "anywhere" }}>{pratinjauEmail.subjek}</span>
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Penanda yang dikenali ({pratinjauEmail.penanda.length})</div>
                {pratinjauEmail.penanda.length ? (
                  <div>{pratinjauEmail.penanda.map((p) => <span key={p} className="tp-chip">{p}</span>)}</div>
                ) : (
                  <div className="tp-petunjuk">Tidak ada penanda variabel pada template email ini.</div>
                )}
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Isi Email</div>
                <div className="tp-pre">{pratinjauEmail.isi}</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
