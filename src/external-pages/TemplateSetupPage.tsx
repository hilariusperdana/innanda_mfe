import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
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

  const [tab, setTab] = useState<JenisTab>("dokumen");
  const [dokumen, setDokumen] = useState<BarisMaster[]>([]);
  const [email, setEmail] = useState<BarisMaster[]>([]);
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState("");
  const [pesan, setPesan] = useState<{ jenis: "ok" | "peringatan" | "galat" | "info"; teks: string } | null>(null);
  const [sibuk, setSibuk] = useState(false);

  const [editDokId, setEditDokId] = useState<string | number | null>(null);
  const [editEmailId, setEditEmailId] = useState<string | number | null>(null);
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
      if (editDokId === baris.id) pilihDok(null);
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
      if (editEmailId === baris.id) pilihEmail(null);
      await muat(true);
    } catch (err: any) {
      setPesan({ jenis: "galat", teks: err?.message || "Gagal menghapus template email." });
    } finally {
      setSibuk(false);
    }
  };

  const label: React.CSSProperties = { display: "grid", gap: 4, fontSize: 12.5, color: WARNA.redup };
  const input: React.CSSProperties = {
    height: 36, padding: "0 12px", fontSize: 13, fontFamily: "inherit", color: WARNA.teks,
    border: `1px solid ${WARNA.garis}`, borderRadius: 10, background: WARNA.kartu, boxSizing: "border-box", width: "100%",
  };
  const area: React.CSSProperties = { ...input, height: "auto", minHeight: 110, padding: "8px 12px", resize: "vertical", lineHeight: 1.45 };
  const kartu: React.CSSProperties = { border: `1px solid ${WARNA.garis}`, borderRadius: 14, background: WARNA.kartu, padding: 18 };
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
        .tp-grid{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,0.85fr);gap:14px;align-items:start}
        @media (max-width:820px){.tp-grid{grid-template-columns:minmax(0,1fr)}}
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
        .tp-petunjuk{font-size:11.5px;color:${WARNA.redup}}
      `}</style>

      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>{judul}</h2>
          <p style={{ margin: "4px 0 0", fontSize: 12.5, color: WARNA.redup }}>
            Atur template dokumen Word dan template email notifikasi tanpa membuka menu Master Data.
          </p>
        </div>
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
        <button type="button" role="tab" aria-selected={tab === "dokumen"} onClick={() => { setTab("dokumen"); resetPesan(); }} style={tabStyle(tab === "dokumen")}>
          Template Dokumen ({dokumen.length})
        </button>
        <button type="button" role="tab" aria-selected={tab === "email"} onClick={() => { setTab("email"); resetPesan(); }} style={tabStyle(tab === "email")}>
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
              <button type="button" onClick={() => pilihDok(null)} style={tombol("lembut", "form")}>+ Tambah Template</button>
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
                              <button type="button" onClick={() => pilihDok(b)} style={tombol("biasa", "form")}>Ubah</button>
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

          <section style={kartu}>
            <div style={{ marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{editDokId != null ? "Ubah Template Dokumen" : "Tambah Template Dokumen"}</h3>
              <div className="tp-petunjuk">Dipakai oleh komponen DocGenerator (PR, PO, Invoice, Surat Jalan, Opname, BAST, dll).</div>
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
              <button type="button" onClick={() => pilihEmail(null)} style={tombol("lembut", "form")}>+ Tambah Template</button>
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
                              <button type="button" onClick={() => pilihEmail(b)} style={tombol("biasa", "form")}>Ubah</button>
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

          <section style={kartu}>
            <div style={{ marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{editEmailId != null ? "Ubah Template Email" : "Tambah Template Email"}</h3>
              <div className="tp-petunjuk">Isi email boleh memakai variabel, mis. {"{{nama_project}}"}, {"{{nomor_po}}"}, {"{{vendor}}"}, {"{{nilai}}"}.</div>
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
    </div>
  );
}
