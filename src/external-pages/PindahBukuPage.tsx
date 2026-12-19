import React, { useCallback, useEffect, useMemo, useState } from "react";
import { angkaId, parseNumber } from "../shared/angka";
import { ambilApi, slugWorkspace } from "../shared/sesi";
import { konfigurasiWorkspace } from "../shared/konfigurasi";
import { jalurMaster } from "../shared/masterdata";
import { HURUF, kotakPesan, pasangTema, tombol, WARNA } from "../shared/tema";
import { useJagaSesi, useSesi } from "../shared/useSesi";
import { useTinggi } from "../shared/useTinggi";

pasangTema();

const AKUN = ["Bank", "Tunai"] as const;

interface Mutasi {
  id?: number;
  tanggal?: string;
  dari?: string;
  ke?: string;
  nominal?: number | string;
  keterangan?: string | null;
  created_at?: string;
}

const ambilConfig = (item: any) => {
  const c = item?.additional_mfe_config || item?.edit_tabs?.mfeConfig?.additional_mfe_config || {};
  return c.additional_mfe_config && typeof c.additional_mfe_config === "object" ? c.additional_mfe_config : c;
};

const hariIni = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const formatTanggal = (s?: string): string => {
  if (!s) return "-";
  const t = String(s).slice(0, 10);
  const m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return t;
  return `${m[3]}-${m[2]}-${m[1]}`;
};

const formatWaktu = (s?: string): string => {
  if (!s) return "-";
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return String(s).slice(0, 16).replace("T", " ");
  return d.toLocaleString("id-ID", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

export default function PindahBukuPage(rawProps?: any) {
  const root = rawProps || {};
  const params = root?.alurkerjaParams || root?.props?.alurkerjaParams || {};
  const propsForApi = root?.alurkerjaParams ? root : { ...root, alurkerjaParams: params };
  const item = root?.item || root?.props?.item || root;
  const config = useMemo(() => ambilConfig(item), [item]);
  const slug = slugWorkspace(propsForApi);
  const slugTabel = String(config.tabel || konfigurasiWorkspace(slug).masterPindahBuku || "");
  const urlRecords = useMemo(() => (slugTabel ? jalurMaster(slugTabel, propsForApi) : ""), [slugTabel, slug, params.token]);
  const { token, siap } = useSesi(propsForApi);
  useJagaSesi(propsForApi);
  const akarRef = useTinggi();

  const [tanggal, setTanggal] = useState(hariIni);
  const [dari, setDari] = useState<(typeof AKUN)[number]>("Bank");
  const [ke, setKe] = useState<(typeof AKUN)[number]>("Tunai");
  const [nominal, setNominal] = useState("");
  const [keterangan, setKeterangan] = useState("");
  const [baris, setBaris] = useState<Mutasi[]>([]);
  const [memuat, setMemuat] = useState(false);
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState<{ jenis: "ok" | "info" | "peringatan" | "galat"; teks: string } | null>(null);

  useEffect(() => {
    if (dari === ke) setKe(dari === "Bank" ? "Tunai" : "Bank");
  }, [dari]);

  const bacaJson = async (res: Response) => {
    const teks = await res.text();
    let json: any = null;
    try { json = JSON.parse(teks); } catch { /* bukan JSON */ }
    return { teks, json };
  };

  const muatData = useCallback(async () => {
    if (!siap || !urlRecords) return;
    setMemuat(true);
    try {
      const res = await ambilApi(`${urlRecords}?paginated=true&page=0&size=100&order=desc&orderBy=created_at`, {}, propsForApi);
      const { teks, json } = await bacaJson(res);
      if (!res.ok) throw new Error(res.status === 401 ? "Sesi sudah berakhir, muat ulang halaman." : res.status === 403 ? "Akun Anda tidak punya akses ke data pindah buku." : `Gagal memuat data (HTTP ${res.status}). ${String(json?.message || json?.error || teks.slice(0, 120))}`);
      if (!json) throw new Error(`Respon server bukan JSON (HTTP ${res.status}): ${teks.slice(0, 120)}`);
      const rows = json?.data?.content || json?.data?.records || json?.data || [];
      setBaris(Array.isArray(rows) ? rows : []);
    } catch (e: any) {
      setPesan({ jenis: "galat", teks: e?.message || "Gagal memuat data pindah buku." });
    } finally {
      setMemuat(false);
    }
  }, [siap, urlRecords, token]);

  useEffect(() => { muatData(); }, [muatData]);

  const simpan = async (e?: React.FormEvent) => {
    e?.preventDefault();
    e?.stopPropagation();
    setPesan(null);
    const n = parseNumber(nominal);
    if (!urlRecords) { setPesan({ jenis: "galat", teks: "Master Data Pindah Buku belum diatur untuk workspace ini." }); return; }
    if (!tanggal) { setPesan({ jenis: "peringatan", teks: "Tanggal wajib diisi." }); return; }
    if (dari === ke) { setPesan({ jenis: "peringatan", teks: "Akun asal dan tujuan harus berbeda." }); return; }
    if (!(n > 0)) { setPesan({ jenis: "peringatan", teks: "Nominal harus lebih dari 0." }); return; }
    setSibuk(true);
    try {
      const isi = { tanggal, dari, ke, nominal: n, keterangan: keterangan.trim() || null };
      let res = await ambilApi(urlRecords, { method: "POST", body: JSON.stringify(isi) }, propsForApi);
      let { teks, json } = await bacaJson(res);
      if (!res.ok && (res.status === 400 || res.status === 422)) {
        res = await ambilApi(urlRecords, { method: "POST", body: JSON.stringify({ data: isi }) }, propsForApi);
        ({ teks, json } = await bacaJson(res));
      }
      if (!res.ok) {
        const msg = String(json?.message || json?.error || teks.slice(0, 160) || "");
        if (res.status === 401) throw new Error("Sesi sudah berakhir, muat ulang halaman.");
        if (res.status === 403) throw new Error("Akun Anda tidak diizinkan mencatat pindah buku (perlu role Owner/Admin SOP).");
        throw new Error(msg || `Gagal menyimpan (HTTP ${res.status}).`);
      }
      if (!json) throw new Error(`Server membalas HTTP ${res.status} tetapi bukan JSON: ${teks.slice(0, 140)}`);
      if (json?.success === false) throw new Error(String(json?.message || json?.error || "Gagal menyimpan pindah buku."));
      const idBaru = json?.data?.id ?? json?.data?.data?.id ?? json?.id;
      if (idBaru === undefined || idBaru === null) throw new Error(`Server tidak mengonfirmasi record tersimpan: ${teks.slice(0, 160)}`);
      setPesan({ jenis: "ok", teks: `Pindah buku ${dari} → ${ke} sebesar Rp ${angkaId(n)} tersimpan (record #${idBaru}).` });
      setNominal("");
      setKeterangan("");
      await muatData();
      try { window.dispatchEvent(new Event("innanda_pindah_buku_updated")); } catch { /* abaikan */ }
    } catch (err: any) {
      setPesan({ jenis: "galat", teks: err?.message || "Gagal menyimpan pindah buku." });
    } finally {
      setSibuk(false);
    }
  };

  const label: React.CSSProperties = { display: "grid", gap: 4, fontSize: 12.5, color: WARNA.redup };
  const input: React.CSSProperties = {
    height: 36, padding: "0 12px", fontSize: 13, fontFamily: "inherit", color: WARNA.teks,
    border: `1px solid ${WARNA.garis}`, borderRadius: 10, background: WARNA.kartu, boxSizing: "border-box", width: "100%",
  };
  // Halaman External Page dibungkus <form> oleh host; Enter di input jangan sampai men-submit form host (memicu reload).
  const kunciEnter = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); simpan(); }
  };

  return (
    <div ref={akarRef} className="inn-mfe" style={{ fontFamily: HURUF, color: WARNA.teks, width: "100%", maxWidth: "100%", boxSizing: "border-box", marginTop: 24 }}>
      <div style={{ border: `1px solid ${WARNA.garis}`, borderRadius: 14, background: WARNA.kartu, padding: 20 }}>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", gap: 8, marginBottom: 4 }}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{config.judul || "Pindah Buku"}</h3>
          <span style={{ fontSize: 12, color: WARNA.redup }}>Khusus Finance</span>
        </div>
        <p style={{ margin: "0 0 14px", fontSize: 12.5, color: WARNA.redup }}>
          Catat perpindahan dana antara rekening <b>Bank</b> dan <b>Tunai</b>. Saldo di tab Saldo &amp; Budget ikut menyesuaikan.
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12, alignItems: "end" }}>
          <label style={label}>Tanggal<input style={input} type="date" value={tanggal} onKeyDown={kunciEnter} onChange={(e) => setTanggal(e.target.value)} /></label>
          <label style={label}>Dari
            <select style={input} value={dari} onKeyDown={kunciEnter} onChange={(e) => setDari(e.target.value as (typeof AKUN)[number])}>
              {AKUN.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </label>
          <label style={label}>Ke
            <select style={input} value={ke} onKeyDown={kunciEnter} onChange={(e) => setKe(e.target.value as (typeof AKUN)[number])}>
              {AKUN.filter((a) => a !== dari).map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </label>
          <label style={label}>Nominal (Rp)
            <input style={{ ...input, textAlign: "right" }} type="text" inputMode="numeric" placeholder="0" value={nominal} onKeyDown={kunciEnter} onChange={(e) => setNominal(e.target.value)} />
          </label>
          <label style={{ ...label, gridColumn: "1 / -1" }}>Keterangan (opsional)
            <input style={input} type="text" maxLength={255} value={keterangan} onKeyDown={kunciEnter} onChange={(e) => setKeterangan(e.target.value)} />
          </label>
          <div style={{ gridColumn: "1 / -1", display: "flex", justifyContent: "flex-end" }}>
            <button type="button" onClick={simpan} disabled={sibuk} style={tombol("utama", "halaman")}>{sibuk ? "Menyimpan…" : "Simpan Pindah Buku"}</button>
          </div>
        </div>

        {pesan && (
          <div role="status" style={{ ...kotakPesan(pesan.jenis), marginTop: 12, display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
            <span>{pesan.teks}</span>
            {pesan.jenis === "galat" && (pesan.teks.includes("Sesi sudah berakhir") || pesan.teks.includes("sesi")) && (
              <button type="button" onClick={() => window.location.reload()} style={tombol("utama", "form")}>Muat ulang halaman</button>
            )}
          </div>
        )}

        <div style={{ marginTop: 18 }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Riwayat pindah buku <span style={{ fontWeight: 400, color: WARNA.redup }}>({baris.length} terakhir)</span></div>
          <div className="inn-gulir">
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ background: WARNA.halus }}>
                  {["Tanggal", "Dari", "Ke", "Nominal (Rp)", "Keterangan", "Dicatat"].map((h) => (
                    <th key={h} style={{ padding: "7px 8px", textAlign: h === "Nominal (Rp)" ? "right" : "left", border: `1px solid ${WARNA.garis}`, fontSize: 11, fontWeight: 600, color: WARNA.teks, whiteSpace: "nowrap" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {baris.map((b, i) => (
                  <tr key={b.id ?? i}>
                    <td style={{ padding: "6px 8px", border: `1px solid ${WARNA.garis}`, fontSize: 12 }}>{formatTanggal(b.tanggal)}</td>
                    <td style={{ padding: "6px 8px", border: `1px solid ${WARNA.garis}`, fontSize: 12 }}>{b.dari || "-"}</td>
                    <td style={{ padding: "6px 8px", border: `1px solid ${WARNA.garis}`, fontSize: 12 }}>{b.ke || "-"}</td>
                    <td style={{ padding: "6px 8px", border: `1px solid ${WARNA.garis}`, fontSize: 12, textAlign: "right" }}>{angkaId(b.nominal)}</td>
                    <td style={{ padding: "6px 8px", border: `1px solid ${WARNA.garis}`, fontSize: 12 }}>{b.keterangan || "-"}</td>
                    <td style={{ padding: "6px 8px", border: `1px solid ${WARNA.garis}`, fontSize: 12, color: WARNA.redup }}>{formatWaktu(b.created_at)}</td>
                  </tr>
                ))}
                {!baris.length && (
                  <tr><td colSpan={6} style={{ padding: "12px 8px", fontSize: 12, color: WARNA.redup }}>{memuat ? "Memuat…" : "Belum ada pindah buku tercatat."}</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
