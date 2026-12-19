import { useEffect, useState } from "react";
import { tokenKedaluwarsa } from "./sesi.ts";

const KUNCI_MUAT_ULANG = "inn-muat-ulang-sesi";
const JEDA_MUAT_ULANG = 60000;

/**
 * App mengirim token lewat `alurkerjaParams`, kadang sesaat setelah komponen tampil. Permintaan pertama menunggu token itu,
 * paling lama 3 detik, supaya pengguna tidak sempat melihat pesan "sesi berakhir" yang keliru.
 */
export function useSesi(rawProps: any): { token: string | undefined; siap: boolean } {
  const token = rawProps?.alurkerjaParams?.token;
  const [habis, setHabis] = useState(false);
  useEffect(() => {
    if (token) return undefined;
    const t = setTimeout(() => setHabis(true), 3000);
    return () => clearTimeout(t);
  }, [token]);
  return { token, siap: Boolean(token) || habis };
}

/**
 * Muat ulang halaman supaya App memasang ulang komponen dengan token yang baru. Dibatasi sekali per menit
 * agar tidak berputar-putar bila App tetap mengirim token yang sudah kedaluwarsa.
 */
export function muatUlangSesi(): void {
  try {
    const terakhir = Number(window.sessionStorage.getItem(KUNCI_MUAT_ULANG) || 0);
    if (Date.now() - terakhir < JEDA_MUAT_ULANG) return;
    window.sessionStorage.setItem(KUNCI_MUAT_ULANG, String(Date.now()));
  } catch {
    /* penyimpanan diblokir browser */
  }
  window.location.reload();
}

/**
 * Halaman hanya-baca (dashboard/preview): App mengirim token lewat `alurkerjaParams` sekali saat komponen dipasang,
 * sedangkan token akses berumur pendek (±5 menit). Bila tab dibiarkan di latar belakang sampai token kedaluwarsa,
 * halaman dimuat ulang ketika tab kembali aktif supaya komponen menerima token baru dan datanya bisa dimuat lagi.
 */
export function useJagaSesi(rawProps: any): void {
  const token = rawProps?.alurkerjaParams?.token;
  useEffect(() => {
    const periksa = () => {
      if (document.visibilityState === "visible" && tokenKedaluwarsa(token, 15)) muatUlangSesi();
    };
    document.addEventListener("visibilitychange", periksa);
    window.addEventListener("focus", periksa);
    return () => {
      document.removeEventListener("visibilitychange", periksa);
      window.removeEventListener("focus", periksa);
    };
  }, [token]);
}
