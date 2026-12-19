// Sesi pengguna di halaman AlurKerja: token, workspace, dan mode Test/Live. Tidak ada token yang disimpan atau dicatat.
import { tenantIdTerdaftar, WORKSPACE_BAWAAN } from "./konfigurasi.ts";

const baca = (kunci: string): string | null => {
  try {
    return window.localStorage.getItem(kunci);
  } catch {
    return null;
  }
};

/** Isi (payload) JWT, atau null bila teks bukan JWT yang bisa dibaca. */
function isiJwt(jwt?: string | null): any | null {
  try {
    const bagian = String(jwt || "").split(".");
    if (bagian.length !== 3) return null;
    const sandi = bagian[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(sandi + "=".repeat((4 - (sandi.length % 4)) % 4)));
  } catch {
    return null;
  }
}

/** Waktu kedaluwarsa token (detik, klaim exp), atau null bila bukan JWT ber-exp. */
export function expToken(jwt?: string | null): number | null {
  const isi = isiJwt(jwt);
  return typeof isi?.exp === "number" && isi.exp > 0 ? isi.exp : null;
}

/** True bila token adalah JWT akses yang sudah (atau sebentar lagi) kedaluwarsa. */
export function tokenKedaluwarsa(jwt?: string | null, kelonggaranDetik = 30): boolean {
  const exp = expToken(jwt);
  return exp !== null && exp <= Date.now() / 1000 + kelonggaranDetik;
}

/** Waktu kedaluwarsa token akses yang masih berlaku (masih segar 30 detik ke depan), atau null. */
function berlakuSampai(jwt: string): number | null {
  const isi = isiJwt(jwt);
  const typ = String(isi?.typ || "").toLowerCase();
  if (!isi || (typ && typ !== "bearer")) return null;
  const exp = expToken(jwt);
  return exp !== null && exp * 1000 > Date.now() + 30000 ? exp : null;
}

/** Token dari App lebih dulu; pencarian di penyimpanan browser hanya cadangan bila App belum mengirimnya. */
function daftarToken(rawProps?: any): string[] {
  const langsung = rawProps?.alurkerjaParams?.token;
  // JWT yang sudah kedaluwarsa tidak dipakai lagi karena server pasti menolaknya.
  const utama = langsung && !(expToken(langsung) !== null && tokenKedaluwarsa(langsung, 0)) ? langsung : null;
  const daftar = new Map<string, number>();
  const tambah = (teks: string | null) => {
    for (const tok of (teks || "").match(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g) || []) {
      const exp = berlakuSampai(tok);
      if (exp !== null) daftar.set(tok, exp);
    }
  };
  try {
    for (const st of [window.localStorage, window.sessionStorage]) for (let i = 0; i < st.length; i++) tambah(st.getItem(st.key(i) || ""));
    tambah(document.cookie);
  } catch {
    /* penyimpanan diblokir browser */
  }
  const cadangan = [...daftar.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
  return utama ? [utama, ...cadangan.filter((t) => t !== utama)] : cadangan;
}

export function slugWorkspace(rawProps?: any): string {
  const dariProps = rawProps?.alurkerjaParams?.activeTenant || rawProps?.activeTenant;
  if (dariProps) return String(dariProps);
  try {
    const s = window.location.pathname.split("/").filter(Boolean);
    if (s[0] === "studio" && s[1]) return s[1];
    if (s[0] && s[0] !== "app" && s[0] !== "api") return s[0];
  } catch {
    /* abaikan */
  }
  return baca("app_active-tenant") || WORKSPACE_BAWAAN;
}

export function idWorkspace(slug: string): string {
  try {
    const daftar = JSON.parse(baca("auth-storage") || "{}")?.state?.tenants;
    const cocok: any = Object.values(daftar || {}).find((t: any) => t && t.slug === slug);
    if (cocok?.id) return String(cocok.id);
  } catch {
    /* abaikan */
  }
  return tenantIdTerdaftar(slug) || baca("tenantId") || "";
}

/** Mode dari tombol Environment di App. App menyimpannya per workspace. */
export const modeLingkungan = (slug: string): "TEST" | "LIVE" => (String(baca(`app_act-env-mode:${slug}`) || "LIVE").toUpperCase() === "TEST" ? "TEST" : "LIVE");

export async function ambilApi(url: string, opsi: RequestInit = {}, rawProps?: any): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
    "x-active-tenant": slugWorkspace(rawProps),
    ...((opsi.headers as Record<string, string>) || {}),
  };
  let terakhir: Response | null = null;
  for (const tok of daftarToken(rawProps)) {
    const res = await fetch(url, { ...opsi, credentials: "include", headers: { ...headers, Authorization: `Bearer ${tok}` } });
    if (res.status !== 401) return res;
    terakhir = res;
  }
  const res = await fetch(url, { ...opsi, credentials: "include", headers });
  return res.status !== 401 ? res : terakhir || res;
}
