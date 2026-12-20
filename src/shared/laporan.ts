// API laporan (Analytics) yang dipakai App sendiri; belum didokumentasikan, jadi bisa berubah.
// Dipakai dashboard_viewer dan pemilih_data. Hak akses mengikuti pengguna yang sedang login.
import { ambilApi, idWorkspace, modeLingkungan, slugWorkspace } from "./sesi.ts";

export class GalatApi extends Error {
  jenis: string;
  constructor(jenis: string, pesan: string) {
    super(pesan);
    this.jenis = jenis;
  }
}

export interface KonfigurasiKlien {
  tenant_id?: string;
  mode?: string;
  api_base?: string;
}

/** Format API: daftar { name, default_value }. */
const keDaftarParameter = (p: any): { name: string; default_value: string }[] =>
  Array.isArray(p) ? p : Object.entries(p || {}).map(([name, v]) => ({ name, default_value: String(v) }));

export interface OpsiAmbil {
  /** Lewati cache (dipakai tombol Perbarui). */
  segarkan?: boolean;
}

const MASA_CACHE = 30_000;
const cacheHasil = new Map<string, { kedaluwarsa: number; data: any }>();
const sedangDiambil = new Map<string, Promise<any>>();

function denganCache<T>(kunci: string, segarkan: boolean, muat: () => Promise<T>): Promise<T> {
  if (!segarkan) {
    const ada = cacheHasil.get(kunci);
    if (ada && ada.kedaluwarsa > Date.now()) return Promise.resolve(ada.data as T);
    const jalan = sedangDiambil.get(kunci);
    if (jalan) return jalan as Promise<T>;
  }
  const janji = muat()
    .then((data) => {
      cacheHasil.set(kunci, { kedaluwarsa: Date.now() + MASA_CACHE, data });
      return data;
    })
    .finally(() => { sedangDiambil.delete(kunci); });
  if (!segarkan) sedangDiambil.set(kunci, janji);
  return janji;
}

export function buatKlienLaporan(rawProps: any, config: KonfigurasiKlien = {}) {
  const slug = slugWorkspace(rawProps);
  const tenantId = String(config.tenant_id || idWorkspace(slug) || "");
  const base = String(config.api_base || window.location.origin).replace(/\/$/, "");
  const mode = (): string => String(config.mode || modeLingkungan(slug)).toUpperCase();

  async function panggil(jalur: string, opsi: RequestInit = {}): Promise<any> {
    if (!tenantId) throw new GalatApi("konfigurasi", "ID workspace tidak ditemukan. Isi tenant_id di konfigurasi.");
    let res: Response;
    try {
      res = await ambilApi(`${base}/api/v1/report/${encodeURIComponent(tenantId)}${jalur}`, { ...opsi, headers: { "x-act-env": mode() } }, rawProps);
    } catch {
      throw new GalatApi("jaringan", "Server tidak dapat dihubungi. Periksa koneksi internet, lalu coba lagi.");
    }
    const isi = await res.json().catch(() => null);
    const pesan = String(isi?.message || isi?.error || "");
    if (res.status === 401) throw new GalatApi("sesi", "Sesi di halaman ini sudah berakhir, atau akun Anda belum diizinkan membaca data ini.");
    if (res.status === 403) throw new GalatApi("akses", "Akun Anda belum diizinkan membaca data ini. Hubungi admin workspace.");
    if (/not found in schema/i.test(pesan)) throw new GalatApi("mode", `Prosesnya belum tersedia di mode ${mode() === "TEST" ? "Test" : "Live"}.`);
    if (res.status === 404 || res.status === 400) throw new GalatApi("konfigurasi", `Sumber data atau saringannya tidak sesuai. ${pesan}`.trim());
    if (!res.ok || isi?.success === false) throw new GalatApi("server", pesan || `Permintaan gagal (${res.status}).`);
    return isi;
  }

  const kunciMode = () => `${tenantId}|${mode()}`;

  return {
    mode,
    dashboard: (id: string | number, opsi: OpsiAmbil = {}) =>
      denganCache(`dashboard|${kunciMode()}|${id}`, Boolean(opsi.segarkan), () =>
        panggil(`/dashboard/${encodeURIComponent(id)}/app`)
      ),
    /** Menjalankan question tersimpan. Anggota biasa bisa membaca bila question ada di dashboard yang terbuka untuk mereka. */
    jalankan(questionId: string | number, parameters: any, dashboardId?: string | number, opsi: OpsiAmbil = {}): Promise<any[]> {
      const daftar = keDaftarParameter(parameters).sort((a, b) => a.name.localeCompare(b.name));
      const body: Record<string, any> = { parameters: daftar };
      if (dashboardId) body.dashboard_id = Number(dashboardId);
      const kunci = `question|${kunciMode()}|${questionId}|${dashboardId ?? ""}|${JSON.stringify(daftar)}`;
      return denganCache(kunci, Boolean(opsi.segarkan), async () => {
        const isi = await panggil(`/question/${encodeURIComponent(questionId)}/execute-query`, { method: "POST", body: JSON.stringify(body) });
        const r = isi?.data?.results ?? isi?.data?.rows ?? isi?.data;
        return Array.isArray(r) ? r : [];
      });
    },
    /** Semua baris Database Table yang cocok, per 500, paling banyak 5.000. Hanya Owner/Admin SOP. */
    async baris(tabel: string, filter: Record<string, string> = {}, urut: { kolom?: string; arah?: string } = {}): Promise<any[]> {
      const hasil: any[] = [];
      for (let halaman = 0; halaman < 10; halaman += 1) {
        const q = new URLSearchParams({ ...filter, page: String(halaman), limit: "500" });
        if (urut.kolom) {
          q.set("_sort", urut.kolom);
          q.set("_order", urut.arah === "desc" ? "desc" : "asc");
        }
        const isi = await panggil(`/schema/tables/${encodeURIComponent(tabel)}/rows?${q}`);
        const data = isi?.data || {};
        const rows = Array.isArray(data.rows) ? data.rows : Array.isArray(data) ? data : [];
        hasil.push(...rows);
        const total = Number(data.total);
        if (!rows.length || !Number.isFinite(total) || hasil.length >= total) break;
      }
      return hasil;
    },
  };
}
