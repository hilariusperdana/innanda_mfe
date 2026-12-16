import { useLayoutEffect, useRef } from "react";

/**
 * AlurKerja membungkus setiap komponen dengan tinggi tetap (bawaan 500px) lalu memotong isi yang lebih panjang, tanpa gulir.
 * Pasang ref ini di elemen terluar supaya pembungkusnya mengikuti tinggi isi, apa pun isian Height di form.
 */
export function useTinggi<T extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<T | null>(null);
  useLayoutEffect(() => {
    const pembungkus = ref.current?.parentElement;
    if (pembungkus && /px$/.test(pembungkus.style.height)) pembungkus.style.height = "auto";
  });
  return ref;
}
