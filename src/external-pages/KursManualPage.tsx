import React, { useCallback, useEffect, useMemo, useState } from "react";
import { angkaId, parseNumber } from "../shared/angka";
import { ambilApi, slugWorkspace } from "../shared/sesi";
import { konfigurasiWorkspace } from "../shared/konfigurasi";
import { bacaMaster, jalurMaster, type BarisMaster } from "../shared/masterdata";
import { HURUF, kotakPesan, pasangTema, tombol, WARNA } from "../shared/tema";
import { useJagaSesi, useSesi } from "../shared/useSesi";
import { useTinggi } from "../shared/useTinggi";

pasangTema();

interface BarisKurs {
  id?: string | number;
  kode: string;
  nama: string;
  kurs: number;
  label: string;
  status: string;
  tanggal: string;
  keterangan: string;
}

interface DraftKurs {
  kurs: string;
  status: string;
}

const ambilConfig = (item: any) => {
  const c = item?.additional_mfe_config || item?.edit_tabs?.mfeConfig?.additional_mfe_config || {};
  return c.additional_mfe_config && typeof c.additional_mfe_config === "object" ? c.additional_mfe_config : c;
};

const tanggalHariIni = (): string => {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, "0")}-${String(d.getMonth() + 1).padStart(2, "0")}-${d.getFullYear()}`;
};

const barisDari = (baris: BarisMaster): BarisKurs => {
  const d = baris.data || {};
  return {
    id: baris.id ?? d.id,
    kode: String(d.kode_mata_uang || "").trim().toUpperCase(),
    nama: String(d.nama_mata_uang || ""),
    kurs: Number(d.kurs) || 0,
    label: String(d.label_tampilan || ""),
    status: String(d.status || "Nonaktif"),
    tanggal: String(d.tanggal_update || ""),
    keterangan: String(d.keterangan || ""),
  };
};

const urutanKode = (kode: string): number => {
  const i = ["IDR", "USD", "CNY"].indexOf(kode);
  return i < 0 ? 99 : i;
};

const pesanGalat = async (res: Response): Promise<string> => {
  const teks = await res.text().catch(() => "");
  let json: any = null;
  try { json = JSON.parse(teks); } catch { /* bukan JSON */ }
  if (res.status === 401) return "Sesi sudah berakhir, muat ulang halaman.";
  if (res.status === 403) return "Akun Anda tidak diizinkan mengubah Master Kurs.";
  return String(json?.message || json?.error || teks.slice(0, 160) || `Gagal menyimpan (HTTP ${res.status}).`);
};

export default function KursManualPage(rawProps?: any) {
  const root = rawProps || {};
  const params = root?.alurkerjaParams || root?.props?.alurkerjaParams || {};
  const propsForApi = root?.alurkerjaParams ? root : { ...root, alurkerjaParams: params };
  const item = root?.item || root?.props?.item || root;
  const config = useMemo(() => ambilConfig(item), [item]);
  const slug = slugWorkspace(propsForApi);
  const slugTabel = String(config.masterKurs || konfigurasiWorkspace(slug).masterKurs || "Master-Kurs");
  const { siap } = useSesi(propsForApi);
  useJagaSesi(propsForApi);
  const akarRef = useTinggi();

  const [baris, setBaris] = useState<BarisKurs[]>([]);
  const [draft, setDraft] = useState<Record<string, DraftKurs>>({});
  const [memuat, setMemuat] = useState(false);
  const [sibukId, setSibukId] = useState<string | null>(null);
  const [pesan, setPesan] = useState<{ jenis: "ok" | "info" | "peringatan" | "galat"; teks: string } | null>(null);

  const kunciBaris = (b: BarisKurs): string => String(b.id ?? b.kode);

  const muat = useCallback(async (segarkan = false) => {
    if (!siap) return;
    setMemuat(true);
    try {
      const rows = (await bacaMaster(slugTabel, propsForApi, segarkan)).map(barisDari)
        .sort((a, b) => urutanKode(a.kode) - urutanKode(b.kode) || a.kode.localeCompare(b.kode));
      setBaris(rows);
      setDraft(Object.fromEntries(rows.map((b) => [String(b.id ?? b.kode), { kurs: b.kurs ? angkaId(b.kurs) : "", status: b.status || "Nonaktif" }])));
    } catch (e: any) {
      setPesan({ jenis: "galat", teks: e?.message || "Gagal memuat Master Kurs." });
    } finally {
      setMemuat(false);
    }
  }, [siap, slugTabel, params.token]);

  useEffect(() => { muat(false); }, [muat]);

  const ubahDraft = (kunci: string, bagian: Partial<DraftKurs>) => {
    setDraft((s) => ({ ...s, [kunci]: { ...(s[kunci] || { kurs: "", status: "Nonaktif" }), ...bagian } }));
  };

  const simpan = async (b: BarisKurs) => {
    setPesan(null);
    const kunci = kunciBaris(b);
    const d = draft[kunci] || { kurs: "", status: b.status };
    const n = parseNumber(d.kurs);
    if (!(n > 0)) {
      setPesan({ jenis: "peringatan", teks: `Kurs ${b.kode} harus lebih dari 0.` });
      return;
    }
    if (d.status === "Aktif" && !(n > 0)) {
      setPesan({ jenis: "peringatan", teks: `Kurs ${b.kode} belum diisi; isi kurs sebelum mengaktifkan.` });
      return;
    }
    if (b.id === undefined || b.id === null) {
      setPesan({ jenis: "galat", teks: `Record Master Kurs ${b.kode} tidak memiliki id.` });
      return;
    }
    setSibukId(kunci);
    try {
      const isi = {
        kode_mata_uang: b.kode,
        nama_mata_uang: b.nama,
        kurs: n,
        label_tampilan: `${b.kode} — Rp ${angkaId(n)}`,
        status: d.status || "Nonaktif",
        tanggal_update: tanggalHariIni(),
        keterangan: b.keterangan || null,
      };
      const res = await ambilApi(`${jalurMaster(slugTabel, propsForApi)}/${encodeURIComponent(String(b.id))}`, { method: "PUT", body: JSON.stringify(isi) }, propsForApi);
      if (!res.ok) throw new Error(await pesanGalat(res));
      const json = await res.json().catch(() => null);
      if (json?.success === false) throw new Error(String(json?.message || json?.error || "Gagal menyimpan kurs."));
      setPesan({ jenis: "ok", teks: `Kurs ${b.kode} disimpan (Rp ${angkaId(n)}). Proses yang dimulai setelah pembaruan akan memakai kurs ini.` });
      await muat(true);
    } catch (err: any) {
      setPesan({ jenis: "galat", teks: err?.message || "Gagal menyimpan kurs." });
    } finally {
      setSibukId(null);
    }
  };

  const kunciEnter = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); }
  };

  const label: React.CSSProperties = { display: "grid", gap: 4, fontSize: 12.5, color: WARNA.redup };
  const input: React.CSSProperties = {
    height: 34, padding: "0 10px", fontSize: 13, fontFamily: "inherit", color: WARNA.teks,
    border: `1px solid ${WARNA.garis}`, borderRadius: 9, background: WARNA.kartu, boxSizing: "border-box", width: "100%",
  };
  const sel: React.CSSProperties = { ...input, width: "auto", minWidth: 110 };

  return (
    <div ref={akarRef} className="inn-mfe" style={{ fontFamily: HURUF, color: WARNA.teks, width: "100%", maxWidth: "100%", boxSizing: "border-box", marginTop: config.inline ? 0 : 24 }}>
      <div style={{ border: `1px solid ${WARNA.garis}`, borderRadius: 14, background: WARNA.kartu, padding: 20 }}>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", gap: 8, marginBottom: 4 }}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{config.judul || "Update Kurs Manual"}</h3>
          <span style={{ fontSize: 12, color: WARNA.redup }}>Khusus Admin / Finance</span>
        </div>
        <p style={{ margin: "0 0 14px", fontSize: 12.5, color: WARNA.redup }}>
          Ubah kurs mata uang ke Rupiah di sini. Kurs yang disimpan akan dipakai untuk <b>proses yang dimulai setelah pembaruan</b> (form PO T-03V); proses yang sudah berjalan tetap memakai kursnya sendiri.
        </p>

        {pesan && (
          <div role="status" style={{ ...kotakPesan(pesan.jenis), marginBottom: 12, display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
            <span>{pesan.teks}</span>
            {pesan.jenis === "galat" && (pesan.teks.includes("Sesi sudah berakhir") || pesan.teks.includes("sesi")) && (
              <button type="button" onClick={() => window.location.reload()} style={tombol("utama", "form")}>Muat ulang halaman</button>
            )}
          </div>
        )}

        <div className="inn-gulir">
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ background: WARNA.halus }}>
                {["Mata Uang", "Nama", "Kurs (Rp)", "Status", "Terakhir Diubah", "Aksi"].map((h) => (
                  <th key={h} style={{ padding: "7px 8px", textAlign: "left", border: `1px solid ${WARNA.garis}`, fontSize: 11, fontWeight: 600, color: WARNA.teks, whiteSpace: "nowrap" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {baris.map((b) => {
                const kunci = kunciBaris(b);
                const d = draft[kunci] || { kurs: "", status: b.status || "Nonaktif" };
                return (
                  <tr key={kunci}>
                    <td style={{ padding: "6px 8px", border: `1px solid ${WARNA.garis}`, fontSize: 12, fontWeight: 600, whiteSpace: "nowrap" }}>{b.kode || "-"}</td>
                    <td style={{ padding: "6px 8px", border: `1px solid ${WARNA.garis}`, fontSize: 12 }}>{b.nama || "-"}</td>
                    <td style={{ padding: "6px 8px", border: `1px solid ${WARNA.garis}`, fontSize: 12, minWidth: 150 }}>
                      <label style={{ ...label, fontSize: 11 }}>
                        <input
                          style={{ ...input, textAlign: "right" }}
                          type="text"
                          inputMode="numeric"
                          placeholder={b.kode === "IDR" ? "1" : "Contoh: 16.000"}
                          aria-label={`Kurs ${b.kode} dalam Rupiah`}
                          value={d.kurs}
                          onKeyDown={kunciEnter}
                          onChange={(e) => ubahDraft(kunci, { kurs: e.target.value })}
                        />
                      </label>
                    </td>
                    <td style={{ padding: "6px 8px", border: `1px solid ${WARNA.garis}`, fontSize: 12 }}>
                      <label style={{ ...label, fontSize: 11 }}>
                        <select
                          style={sel}
                          aria-label={`Status ${b.kode}`}
                          value={d.status}
                          onKeyDown={kunciEnter}
                          onChange={(e) => ubahDraft(kunci, { status: e.target.value })}
                        >
                          <option value="Aktif">Aktif</option>
                          <option value="Nonaktif">Nonaktif</option>
                        </select>
                      </label>
                    </td>
                    <td style={{ padding: "6px 8px", border: `1px solid ${WARNA.garis}`, fontSize: 12, color: WARNA.redup, whiteSpace: "nowrap" }}>{b.tanggal || "-"}</td>
                    <td style={{ padding: "6px 8px", border: `1px solid ${WARNA.garis}`, fontSize: 12, whiteSpace: "nowrap" }}>
                      <button type="button" disabled={sibukId === kunci} onClick={() => simpan(b)} style={tombol("utama", "form")}>
                        {sibukId === kunci ? "Menyimpan…" : "Simpan"}
                      </button>
                    </td>
                  </tr>
                );
              })}
              {!baris.length && (
                <tr><td colSpan={6} style={{ padding: "12px 8px", fontSize: 12, color: WARNA.redup }}>{memuat ? "Memuat…" : "Belum ada data Master Kurs."}</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <p style={{ margin: "10px 0 0", fontSize: 11.5, color: WARNA.redup }}>
          Mata uang berstatus <b>Nonaktif</b> tidak muncul di pilihan kurs form PO. Isi kurs lalu ubah ke <b>Aktif</b> agar bisa dipilih proses baru.
        </p>
      </div>
    </div>
  );
}
