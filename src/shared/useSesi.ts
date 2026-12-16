import { useEffect, useState } from "react";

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
