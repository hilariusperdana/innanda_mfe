import React, { useRef, useState } from "react";

interface Props {
  nilai: string;
  /** Id <datalist> yang dipakai bersama semua baris. */
  idDaftar: string;
  namaSel: string;
  keterangan?: string;
  gaya: React.CSSProperties;
  /** Kode persis di daftar untuk teks yang diketik, atau null. */
  cari: (teks: string) => string | null;
  onPilih: (nilai: string) => void;
}

// Yang diketik huruf demi huruf; selain ini (memilih dari daftar, menempel) dianggap pilihan jadi.
const MENGETIK = /^(insertText|insertCompositionText|delete)/;

/**
 * Pilihan panjang yang bisa dicari. Saat diklik, isinya dikosongkan supaya daftar tampil lengkap; pilihan lama terlihat samar dan
 * kembali bila pengguna tidak memilih apa pun. Backspace di isian kosong menghapus pilihan.
 */
export default function CariPilihan({ nilai, idDaftar, namaSel, keterangan, gaya, cari, onPilih }: Props) {
  const ref = useRef<HTMLInputElement | null>(null);
  const [draf, tampilkanDraf] = useState<string | null>(null); // null = tidak sedang diubah
  // blur() setelah memilih berjalan sebelum render berikutnya, jadi nilai terkini dibaca dari ref, bukan dari state.
  const drafRef = useRef<string | null>(null);
  const setDraf = (v: string | null) => {
    drafRef.current = v;
    tampilkanDraf(v);
  };

  const selesai = () => {
    if (drafRef.current === null) return;
    const teks = drafRef.current.trim();
    setDraf(null);
    if (!teks) return;
    const kode = cari(teks) ?? teks;
    if (kode !== nilai) onPilih(kode);
  };

  return (
    <span className="inn-cari">
      <input
        ref={ref}
        type="text"
        list={idDaftar}
        autoComplete="off"
        aria-label={namaSel}
        title={keterangan || undefined}
        value={draf ?? nilai}
        placeholder={nilai || "Ketik untuk mencari…"}
        style={gaya}
        onFocus={() => setDraf("")}
        onClick={() => setTimeout(() => {
          try {
            ref.current?.showPicker?.();
          } catch {
            /* browser tidak mengizinkan daftar dibuka lewat kode; pengguna tetap bisa mengetik */
          }
        }, 0)}
        onChange={(e) => {
          const teks = e.target.value;
          const kode = MENGETIK.test(String((e.nativeEvent as InputEvent).inputType || "")) ? null : cari(teks);
          if (kode === null) {
            setDraf(teks);
            return;
          }
          setDraf(null);
          if (kode !== nilai) onPilih(kode);
          ref.current?.blur();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault(); // jangan mengirim form
            ref.current?.blur();
          } else if (e.key === "Backspace" && drafRef.current === "" && nilai) onPilih("");
        }}
        onBlur={selesai}
      />
      {/* Panah bawaan browser baru muncul saat kursor di atasnya, jadi diganti panah yang selalu terlihat. */}
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 6l4 4 4-4" /></svg>
    </span>
  );
}
