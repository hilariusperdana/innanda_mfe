// Versi build komponen yang sedang berjalan. App memuat komponen sekali per halaman, jadi tab yang dibuka sebelum rilis
// tetap memakai kode lama sampai halaman dimuat ulang, walaupun berkas template yang diunduhnya sudah yang baru.
declare const __webpack_hash__: string;
declare const __webpack_public_path__: string;

/** Alamat berkas milik repo ini diberi penanda versi supaya browser dan CDN tidak memberi berkas rilis sebelumnya. */
export const denganVersi = (alamat: string): string =>
  alamat.startsWith(__webpack_public_path__) && !alamat.includes("?") ? `${alamat}?v=${__webpack_hash__}` : alamat;

/** true bila sudah ada rilis yang lebih baru daripada kode yang berjalan di halaman ini. Gagal memeriksa dianggap tidak ada. */
export async function adaVersiBaru(): Promise<boolean> {
  try {
    const res = await fetch(`${__webpack_public_path__}rilis.json?t=${Date.now()}`, { cache: "no-store" });
    const terbaru = res.ok ? (await res.json())?.[0]?.versi : "";
    return Boolean(terbaru) && terbaru !== __webpack_hash__;
  } catch {
    return false;
  }
}
