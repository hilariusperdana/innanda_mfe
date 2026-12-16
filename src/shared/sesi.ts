// Sesi pengguna di halaman AlurKerja: token, workspace, dan mode Test/Live. Tidak ada token yang disimpan atau dicatat.
import { tenantIdTerdaftar, WORKSPACE_BAWAAN } from "./konfigurasi.ts";

const baca = (kunci: string): string | null => {
  try {
    return window.localStorage.getItem(kunci);
  } catch {
    return null;
  }
};

/** Waktu kedaluwarsa token akses, atau null bila bukan token akses yang masih berlaku (toleransi 5 menit). */
function berlakuSampai(jwt: string): number | null {
  try {
    const isi = JSON.parse(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    const typ = String(isi?.typ || "").toLowerCase();
    if (typ && typ !== "bearer") return null;
    const exp = typeof isi?.exp === "number" ? isi.exp : 0;
    return exp > 0 && exp * 1000 < Date.now() - 300000 ? null : exp;
  } catch {
    return null;
  }
}

/** Token dari App lebih dulu; pencarian di penyimpanan browser hanya cadangan bila App belum mengirimnya. */
function daftarToken(rawProps?: any): string[] {
  const langsung = rawProps?.alurkerjaParams?.token;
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
  return langsung ? [langsung, ...cadangan.filter((t) => t !== langsung)] : cadangan;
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
