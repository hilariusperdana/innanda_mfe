// Warna bersama semua komponen. Biru mengikuti warna resmi AlurKerja (logo, situs, App): #226ABE, #297FE4, #3F97FF,
// #EDF9FF. Permukaan, teks, dan garis mengikuti token tema App, jadi mode gelap ikut otomatis.
// Urutan seri-1..seri-4 sudah diuji untuk buta warna di mode terang dan gelap; uji ulang bila ditukar.
const CSS_TEMA = `
:root,.dark{--inn-kartu:var(--card,#fff);--inn-teks:var(--foreground,#191919);--inn-redup:var(--muted-foreground,#666);--inn-garis:var(--border,#e5e5e5);--inn-halus:var(--muted,#f5f5f5)}
:root{--inn-utama:#226abe;--inn-utama-di:#fff;--inn-utama-lembut:#edf9ff;--inn-utama-garis:#a9d0f5;
--inn-hijau:#166534;--inn-hijau-lembut:#f0fdf4;--inn-hijau-garis:#bbf7d0;--inn-kuning:#b45309;--inn-kuning-lembut:#fffbeb;--inn-kuning-garis:#fde68a;
--inn-merah:#b91c1c;--inn-merah-lembut:#fef2f2;--inn-merah-garis:#fecaca;--inn-seri-1:#226abe;--inn-seri-2:#d97706;--inn-seri-3:#7c3aed;--inn-seri-4:#16a34a}
.dark{--inn-utama:#3f97ff;--inn-utama-di:#0b1a2b;--inn-utama-lembut:#142a45;--inn-utama-garis:#24507f;
--inn-hijau:#86efac;--inn-hijau-lembut:#12291a;--inn-hijau-garis:#1f4d2e;--inn-kuning:#fbbf24;--inn-kuning-lembut:#2e2410;--inn-kuning-garis:#5c4510;
--inn-merah:#fca5a5;--inn-merah-lembut:#331717;--inn-merah-garis:#6b2a2a;--inn-seri-1:#297fe4;--inn-seri-2:#d97706;--inn-seri-3:#9061f9;--inn-seri-4:#16a34a}
.inn-mfe input:focus-visible,.inn-mfe select:focus-visible,.inn-mfe textarea:focus-visible,.inn-mfe button:focus-visible{outline:2px solid var(--inn-utama)!important;outline-offset:1px}
.inn-cari{position:relative;display:block}
.inn-cari>input{padding-right:22px!important}
.inn-cari>input::-webkit-calendar-picker-indicator{opacity:0;cursor:pointer}
.inn-cari>svg{position:absolute;right:6px;top:50%;width:12px;height:12px;transform:translateY(-50%);pointer-events:none;color:var(--inn-teks)}
.inn-mfe button:disabled{opacity:.5;cursor:default!important}
.inn-gulir{width:100%;box-sizing:border-box;overflow:auto;max-height:min(55vh,560px);border:1px solid var(--inn-garis);border-radius:10px}
.inn-gulir table{border-collapse:separate!important;border-spacing:0}
.inn-gulir th,.inn-gulir td{border-width:0 1px 1px 0!important}
.inn-gulir tbody tr>:last-child,.inn-gulir tfoot tr>:last-child,.inn-gulir thead tr:first-child>:last-child{border-right-width:0!important}
.inn-gulir tbody:last-child tr:last-child>*{border-bottom-width:0!important}
.inn-gulir thead{position:sticky;top:0;z-index:2}
.inn-gulir tfoot{position:sticky;bottom:0;z-index:2}
.inn-gulir tfoot td{border-width:2px 1px 0 0!important}
`;

// .inn-gulir: kotak tabel panjang. Kepala dan total tetap terlihat, dan bilah gulir ke samping selalu di dalam layar.
const ID_GAYA = "inn-mfe-tema";

export function pasangTema(): void {
  if (typeof document === "undefined") return;
  let el = document.getElementById(ID_GAYA);
  if (!el) {
    el = document.createElement("style");
    el.id = ID_GAYA;
    document.head.appendChild(el);
  }
  if (el.textContent !== CSS_TEMA) el.textContent = CSS_TEMA;
}

pasangTema();

export const WARNA = {
  kartu: "var(--inn-kartu)",
  teks: "var(--inn-teks)",
  redup: "var(--inn-redup)",
  garis: "var(--inn-garis)",
  halus: "var(--inn-halus)",
  utama: "var(--inn-utama)",
  utamaDi: "var(--inn-utama-di)",
  utamaLembut: "var(--inn-utama-lembut)",
  utamaGaris: "var(--inn-utama-garis)",
  hijau: "var(--inn-hijau)",
  hijauLembut: "var(--inn-hijau-lembut)",
  hijauGaris: "var(--inn-hijau-garis)",
  kuning: "var(--inn-kuning)",
  kuningLembut: "var(--inn-kuning-lembut)",
  kuningGaris: "var(--inn-kuning-garis)",
  merah: "var(--inn-merah)",
  merahLembut: "var(--inn-merah-lembut)",
  merahGaris: "var(--inn-merah-garis)",
  seri1: "var(--inn-seri-1)",
  seri2: "var(--inn-seri-2)",
  seri3: "var(--inn-seri-3)",
  seri4: "var(--inn-seri-4)",
  // Warna kepala kolom diatur per preset dan selalu terang, jadi teksnya harus gelap di kedua mode.
  teksDiWarnaKolom: "#1f2937",
} as const;

export const HURUF = "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";

type Gaya = Record<string, string | number>;

const tombolDasar: Gaya = {
  display: "inline-flex", alignItems: "center", gap: 6, borderRadius: 9999, cursor: "pointer", whiteSpace: "nowrap", fontFamily: "inherit",
};

// Tiga tingkat tombol, dua ukuran: "halaman" (36px) untuk External Page, "form" (32px) di dalam form.
export const tombol = (jenis: "utama" | "lembut" | "biasa" | "hapus", ukuran: "halaman" | "form" = "form"): any => {
  const dimensi: Gaya = ukuran === "halaman" ? { height: 36, padding: "0 16px", fontSize: 12.5 } : { height: 32, padding: "0 13px", fontSize: 12 };
  const rupa: Record<string, Gaya> = {
    utama: { background: WARNA.utama, color: WARNA.utamaDi, border: "1px solid transparent", fontWeight: 600 },
    lembut: { background: WARNA.utamaLembut, color: WARNA.utama, border: `1px solid ${WARNA.utamaGaris}`, fontWeight: 600 },
    biasa: { background: WARNA.kartu, color: WARNA.teks, border: `1px solid ${WARNA.garis}`, fontWeight: 500 },
    hapus: { background: WARNA.merahLembut, color: WARNA.merah, border: `1px solid ${WARNA.merahGaris}`, fontWeight: 500 },
  };
  return { ...tombolDasar, ...dimensi, ...rupa[jenis] };
};

export const kotakPesan = (jenis: "ok" | "info" | "peringatan" | "galat"): any => {
  const w = {
    ok: [WARNA.hijau, WARNA.hijauLembut, WARNA.hijauGaris],
    info: [WARNA.utama, WARNA.utamaLembut, WARNA.utamaGaris],
    peringatan: [WARNA.kuning, WARNA.kuningLembut, WARNA.kuningGaris],
    galat: [WARNA.merah, WARNA.merahLembut, WARNA.merahGaris],
  }[jenis];
  return { padding: "8px 12px", borderRadius: 10, fontSize: 12.5, lineHeight: 1.5, color: w[0], background: w[1], border: `1px solid ${w[2]}` };
};

export const lencana = (jenis: "ok" | "peringatan" | "galat" | "info"): any => {
  const k = kotakPesan(jenis);
  return { display: "inline-block", padding: "2px 9px", borderRadius: 9999, fontSize: 11, fontWeight: 600, whiteSpace: "nowrap", color: k.color, background: k.background, border: k.border };
};
