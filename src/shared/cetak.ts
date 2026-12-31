// Menggambar dokumen Word (XML) di jendela cetak. Semua teks dimasukkan sebagai teks biasa, tidak pernah sebagai HTML.
// Dokumen tanpa gambar digambar polos (semua template bawaan kini berlogo). Dokumen yang memuat gambar digambar mengikuti Word: ukuran halaman,
// kop, garis, latar sel, dan watermark.
import type PizZip from "pizzip";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const WP = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

const anak = (el: Element, nama: string, ns = W) => [...el.children].filter((c) => c.namespaceURI === ns && c.localName === nama);

export interface BahanCetak {
  /** Id gambar di dokumen (rId) -> data URL. Bila ada isinya, dokumen digambar mengikuti Word. */
  gambar?: Record<string, string>;
  /** Isi word/styles.xml. */
  gaya?: string;
}

const JENIS_GAMBAR: Record<string, string> = { png: "png", jpg: "jpeg", jpeg: "jpeg", gif: "gif", bmp: "bmp", webp: "webp" };

/** Mengambil gambar yang dipakai di word/document.xml dan gaya dokumen dari berkas .docx. */
export function bahanCetak(zip: PizZip, xml: string): BahanCetak {
  const gambar: Record<string, string> = {};
  for (const [rel] of (zip.file("word/_rels/document.xml.rels")?.asText() || "").matchAll(/<Relationship [^>]*>/g)) {
    const nilai = (nama: string) => new RegExp(`\\b${nama}="([^"]*)"`).exec(rel)?.[1] || "";
    const jenis = JENIS_GAMBAR[nilai("Target").split(".").pop()!.toLowerCase()];
    if (!jenis || !xml.includes(`r:embed="${nilai("Id")}"`)) continue;
    const berkas = zip.file(nilai("Target").replace(/^(\/word)?\/?/, "word/"));
    if (berkas) gambar[nilai("Id")] = `data:image/${jenis};base64,${btoa(berkas.asBinary())}`;
  }
  return { gambar, gaya: zip.file("word/styles.xml")?.asText() || "" };
}

export function cetakDokumen(xml: string, judul: string, bahan: BahanCetak = {}): void {
  const win = window.open("", "_blank", "width=900,height=900");
  if (!win) throw new Error("Pop-up diblokir browser. Izinkan pop-up, atau pakai tombol unduh Word.");
  const doc = win.document;
  doc.title = judul.replace(/\.docx$/i, "");
  const badan = new DOMParser().parseFromString(xml, "application/xml").getElementsByTagNameNS(W, "body")[0];
  if (Object.keys(bahan.gambar || {}).length) gambarSetia(doc, badan, bahan);
  else gambarPolos(doc, badan);
  win.focus();
  // Gambar yang belum termuat tidak ikut tercetak.
  const termuat = [...doc.images].map((g) => g.complete || new Promise((lanjut) => { g.onload = g.onerror = lanjut; }));
  Promise.all(termuat).then(() => setTimeout(() => win.print(), 250));
}

function tambahGaya(doc: Document, css: string, id = ""): void {
  const gaya = doc.createElement("style");
  if (id) gaya.id = id;
  gaya.textContent = css;
  doc.head.appendChild(gaya);
}

/** Paragraf dan tabel bergaris seragam, tanpa membaca format Word selain tebal dan ukuran huruf. */
function gambarPolos(doc: Document, badan?: Element): void {
  tambahGaya(doc, "body{font:13px/1.5 Arial,sans-serif;color:#111;padding:32px}p{margin:0 0 6px}table{width:100%;border-collapse:collapse;margin:10px 0 16px}td{border:1px solid #b5b5b5;padding:5px 8px;vertical-align:top}td p{margin:0}tr{break-inside:avoid}@page{size:A4 portrait;margin:18mm}@media print{body{padding:0}}");
  const paragraf = (p: Element, wadah: Element) => {
    const el = doc.createElement("p");
    for (const r of [...p.getElementsByTagNameNS(W, "r")]) {
      const span = doc.createElement("span");
      span.textContent = [...r.getElementsByTagNameNS(W, "t")].map((t) => t.textContent).join("");
      const sifat = anak(r, "rPr")[0];
      if (sifat && anak(sifat, "b").length) span.style.fontWeight = "700";
      const ukuran = Number(sifat && anak(sifat, "sz")[0]?.getAttributeNS(W, "val"));
      if (ukuran) span.style.fontSize = `${ukuran / 2}pt`;
      el.appendChild(span);
    }
    wadah.appendChild(el);
  };
  const isi = (el: Element, wadah: Element) => {
    for (const c of [...el.children]) {
      if (c.localName === "p") paragraf(c, wadah);
      else if (c.localName === "tbl") {
        const tabel = doc.createElement("table");
        for (const tr of anak(c, "tr")) {
          const baris = tabel.insertRow();
          for (const tc of anak(tr, "tc")) isi(tc, baris.insertCell());
        }
        wadah.appendChild(tabel);
      }
    }
  };
  if (badan) isi(badan, doc.body);
}

// ---------- Mengikuti Word ----------
// Satuan Word: twip = 1/20 pt, EMU = 1/12700 pt, sz huruf = 1/2 pt, sz garis = 1/8 pt.
const pt = (twip: number): string => `${twip / 20}pt`;
const ptEmu = (emu: string | null | undefined): string => `${Number(emu || 0) / 12700}pt`;
const atr = (el: Element | undefined, nama = "val"): string => el?.getAttributeNS(W, nama) || "";
const hex = (warna: string): string => (/^[0-9a-f]{6}$/i.test(warna) ? `#${warna}` : "");

// Sifat dicari berurutan: format langsung, gaya paragraf atau tabel beserta induknya, lalu bawaan dokumen.
type Sumber = (Element | undefined)[];
const cari = (sumber: Sumber, nama: string): Element | undefined => {
  for (const s of sumber) {
    const k = s && anak(s, nama)[0];
    if (k) return k;
  }
  return undefined;
};
const cariAtr = (sumber: Sumber, nama: string, ...atribut: string[]): string => {
  for (const s of sumber) {
    const k = s && anak(s, nama)[0];
    for (const a of atribut) if (k && atr(k, a)) return atr(k, a);
  }
  return "";
};
const aktif = (sumber: Sumber, nama: string): boolean => {
  const k = cari(sumber, nama);
  return !!k && !["0", "false", "off", "none"].includes(atr(k));
};

const RATA: Record<string, string> = { center: "center", right: "right", end: "right", both: "justify", distribute: "justify" };
const TEGAK: Record<string, string> = { center: "middle", bottom: "bottom" };
const JENIS_GARIS: Record<string, string> = { double: "double", dotted: "dotted", dashed: "dashed", dashSmallGap: "dashed" };

function gambarSetia(doc: Document, badan: Element | undefined, { gambar = {}, gaya = "" }: BahanCetak): void {
  const akarGaya = gaya ? new DOMParser().parseFromString(gaya, "application/xml").documentElement : undefined;
  const semuaGaya = akarGaya ? anak(akarGaya, "style") : [];
  const bawaan = (pembungkus: string, sifat: string): Element | undefined => akarGaya?.getElementsByTagNameNS(W, pembungkus)[0]?.getElementsByTagNameNS(W, sifat)[0];
  const bawaanP = bawaan("pPrDefault", "pPr");
  const bawaanR = bawaan("rPrDefault", "rPr");
  /** Gaya yang dipakai beserta induknya (basedOn); tanpa id = gaya bawaan jenis itu. */
  const rantai = (jenis: string, id: string): Element[] => {
    const hasil: Element[] = [];
    let g = semuaGaya.find((s) => atr(s, "type") === jenis && (id ? atr(s, "styleId") === id : atr(s, "default") === "1"));
    while (g && !hasil.includes(g)) {
      hasil.push(g);
      const induk = atr(anak(g, "basedOn")[0]);
      g = induk ? semuaGaya.find((s) => atr(s, "styleId") === induk) : undefined;
    }
    return hasil;
  };
  const sifatDari = (gayaTerpakai: Element[], nama: string): Sumber => gayaTerpakai.map((g) => anak(g, nama)[0]);

  const bagian = badan && anak(badan, "sectPr")[0];
  const kertas = bagian && anak(bagian, "pgSz")[0];
  const tepi = bagian && anak(bagian, "pgMar")[0];
  const [lebar, tinggi] = [Number(atr(kertas, "w")) || 11906, Number(atr(kertas, "h")) || 16838];
  const [atas, kanan, bawah, kiri] = ["top", "right", "bottom", "left"].map((s) => Math.max(0, Number(atr(tepi, s) || 1134)));
  tambahGaya(doc, [
    `@page{size:${pt(lebar)} ${pt(tinggi)};margin:${[atas, kanan, bawah, kiri].map(pt).join(" ")}}`,
    "*{-webkit-print-color-adjust:exact;print-color-adjust:exact}",
    "body{margin:0;color:#000;background:#fff}p{margin:0;line-height:1.2;white-space:pre-wrap;overflow-wrap:anywhere}",
    "table{border-collapse:collapse;table-layout:fixed}thead{display:table-header-group}tr,.tempel{break-inside:avoid}",
    `@media screen{body{width:${pt(lebar - kiri - kanan)};padding:${[atas, kanan, bawah, kiri].map(pt).join(" ")}}}`,
  ].join("\n"));

  const huruf = (el: HTMLElement, sumber: Sumber) => {
    const nama = cariAtr(sumber, "rFonts", "ascii", "hAnsi").replace(/["\\]/g, "");
    el.style.fontFamily = `${nama ? `"${nama}", ` : ""}Arial, sans-serif`;
    el.style.fontSize = `${(Number(atr(cari(sumber, "sz"))) || 20) / 2}pt`;
  };

  const lukisGambar = (d: Element, p: HTMLElement, wadah: HTMLElement) => {
    const kotak = d.children[0]; // wp:inline atau wp:anchor
    const src = gambar[d.getElementsByTagNameNS(A, "blip")[0]?.getAttributeNS(R, "embed") || ""];
    if (!kotak || !src) return;
    const img = doc.createElement("img");
    const ukuran = anak(kotak, "extent", WP)[0];
    img.alt = "";
    img.style.width = ptEmu(ukuran?.getAttribute("cx"));
    img.style.height = ptEmu(ukuran?.getAttribute("cy"));
    if (kotak.localName === "anchor") {
      // Mengambang. Posisi tegak dihitung dari paragrafnya; posisi mendatar dari tepi isi halaman.
      const posisi = (arah: string) => {
        const el = anak(kotak, arah, WP)[0];
        return { dari: el?.getAttribute("relativeFrom"), rata: el && anak(el, "align", WP)[0]?.textContent, geser: ptEmu(el && anak(el, "posOffset", WP)[0]?.textContent) };
      };
      const h = posisi("positionH");
      p.style.position = "relative";
      img.style.position = "absolute";
      img.style.zIndex = kotak.getAttribute("behindDoc") === "1" ? "-1" : "1";
      img.style.top = posisi("positionV").geser;
      if (h.rata === "center") { img.style.left = "50%"; img.style.transform = "translateX(-50%)"; }
      else if (h.rata === "right") img.style.right = "0";
      else img.style.left = h.dari === "page" ? `calc(${h.geser} - ${pt(kiri)})` : h.geser;
    } else img.style.verticalAlign = "bottom";
    img.src = src;
    wadah.appendChild(img);
  };

  const paragraf = (p: Element, wadah: Element, gayaTabel: Element[]) => {
    const pPr = anak(p, "pPr")[0];
    const gayaP = [...rantai("paragraph", atr(pPr && anak(pPr, "pStyle")[0])), ...gayaTabel];
    const sifatP: Sumber = [pPr, ...sifatDari(gayaP, "pPr"), bawaanP];
    const sifatR: Sumber = [...sifatDari(gayaP, "rPr"), bawaanR];
    const el = doc.createElement("p");
    huruf(el, [pPr && anak(pPr, "rPr")[0], ...sifatR]);
    const s = el.style;
    const jarak = (...a: string[]) => Number(cariAtr(sifatP, "spacing", ...a)) || 0;
    if (jarak("before")) s.marginTop = pt(jarak("before"));
    if (jarak("after")) s.marginBottom = pt(jarak("after"));
    const baris = jarak("line") || 240;
    const aturan = cariAtr(sifatP, "spacing", "lineRule") || "auto";
    if (aturan === "exact") s.lineHeight = pt(baris);
    else if (aturan === "auto" && baris !== 240) s.lineHeight = String((baris / 240) * 1.2);
    const rata = RATA[atr(cari(sifatP, "jc"))];
    if (rata) s.textAlign = rata;
    // "Page break before" di Word: dokumen berhalaman banyak (mis. INVOICE: surat permohonan lalu kwitansi).
    if (aktif(sifatP, "pageBreakBefore")) s.breakBefore = "page";
    const masuk = (...a: string[]) => Number(cariAtr(sifatP, "ind", ...a)) || 0;
    if (masuk("left", "start")) s.marginLeft = pt(masuk("left", "start"));
    if (masuk("right", "end")) s.marginRight = pt(masuk("right", "end"));
    if (masuk("firstLine") || masuk("hanging")) s.textIndent = pt(masuk("firstLine") || -masuk("hanging"));

    for (const r of [...p.getElementsByTagNameNS(W, "r")]) {
      const rPr = anak(r, "rPr")[0];
      const sifat: Sumber = [rPr, ...sifatDari(rantai("character", atr(rPr && anak(rPr, "rStyle")[0]) || "-"), "rPr"), ...sifatR];
      const span = doc.createElement("span");
      huruf(span, sifat);
      if (aktif(sifat, "b")) span.style.fontWeight = "700";
      if (aktif(sifat, "i")) span.style.fontStyle = "italic";
      if (aktif(sifat, "u")) span.style.textDecoration = `underline${atr(cari(sifat, "u")) === "dotted" ? " dotted" : ""}`;
      const warna = hex(atr(cari(sifat, "color")));
      if (warna) span.style.color = warna;
      for (const k of [...r.children]) {
        if (k.localName === "t") span.appendChild(doc.createTextNode(k.textContent || ""));
        else if (k.localName === "tab") span.appendChild(doc.createTextNode("\t"));
        else if (k.localName === "br" && !atr(k, "type")) span.appendChild(doc.createElement("br"));
        else if (k.localName === "drawing") lukisGambar(k, el, span);
      }
      if (span.childNodes.length) el.appendChild(span);
    }
    // Paragraf kosong (atau hanya berisi gambar mengambang) tetap setinggi satu baris.
    if (!el.textContent && ![...el.querySelectorAll("img")].some((g) => g.style.position !== "absolute")) el.appendChild(doc.createElement("br"));
    wadah.appendChild(el);
  };

  const garis = (b: Element | undefined): string => {
    const jenis = atr(b);
    if (!jenis || jenis === "nil" || jenis === "none") return "";
    const tebal = (Number(atr(b, "sz")) || 4) / 8;
    return `${jenis === "double" ? tebal * 3 : tebal}pt ${JENIS_GARIS[jenis] || "solid"} ${hex(atr(b, "color")) || "#000"}`;
  };
  // Word baru menulis start/end untuk kiri/kanan.
  const sisiDari = (sumber: Sumber, induk: string, sisi: string): Element | undefined =>
    cari(sumber.map((s) => s && anak(s, induk)[0]), sisi) || (sisi === "left" ? sisiDari(sumber, induk, "start") : sisi === "right" ? sisiDari(sumber, induk, "end") : undefined);

  const tabel = (t: Element, wadah: Element) => {
    const tblPr = anak(t, "tblPr")[0];
    const gayaT = rantai("table", atr(tblPr && anak(tblPr, "tblStyle")[0]));
    const sifat: Sumber = [tblPr, ...sifatDari(gayaT, "tblPr")];
    const el = doc.createElement("table");
    const kolom = anak(t, "tblGrid").flatMap((g) => anak(g, "gridCol")).map((k) => Number(atr(k, "w")) || 0);
    if (kolom.length) {
      const grup = el.appendChild(doc.createElement("colgroup"));
      kolom.forEach((k) => { grup.appendChild(doc.createElement("col")).style.width = pt(k); });
      el.style.width = pt(kolom.reduce((a, b) => a + b, 0));
    }
    const rata = RATA[atr(cari(sifat, "jc"))];
    if (rata) el.style.margin = rata === "center" ? "0 auto" : "0 0 0 auto";
    else if (Number(cariAtr(sifat, "tblInd", "w"))) el.style.marginLeft = pt(Number(cariAtr(sifat, "tblInd", "w")));

    const semua = anak(t, "tr");
    const judul = (tr: Element) => aktif([anak(tr, "trPr")[0]], "tblHeader");
    const badanTabel = doc.createElement("tbody");
    let masihJudul = true;
    semua.forEach((tr, i) => {
      masihJudul = masihJudul && judul(tr);
      const baris = (masihJudul ? el.tHead || el.createTHead() : badanTabel).appendChild(doc.createElement("tr"));
      const tinggiBaris = Number(cariAtr([anak(tr, "trPr")[0]], "trHeight", "val"));
      if (tinggiBaris) baris.style.height = pt(tinggiBaris);
      const sel = anak(tr, "tc");
      sel.forEach((tc, j) => {
        const tcPr = anak(tc, "tcPr")[0];
        const td = baris.appendChild(doc.createElement("td"));
        const gabung = Number(atr(tcPr && anak(tcPr, "gridSpan")[0]));
        if (gabung > 1) td.colSpan = gabung;
        for (const [sisi, dalam, diTepi] of [["top", "insideH", i === 0], ["right", "insideV", j === sel.length - 1], ["bottom", "insideH", i === semua.length - 1], ["left", "insideV", j === 0]] as const) {
          const g = garis(sisiDari([tcPr], "tcBorders", sisi) || sisiDari(sifat, "tblBorders", diTepi ? sisi : dalam));
          if (g) td.style.setProperty(`border-${sisi}`, g);
          const jarak = atr(sisiDari([tcPr], "tcMar", sisi) || sisiDari(sifat, "tblCellMar", sisi), "w");
          td.style.setProperty(`padding-${sisi}`, pt(Number(jarak || (sisi === "left" || sisi === "right" ? 108 : 0))));
        }
        const latar = hex(atr(tcPr && anak(tcPr, "shd")[0], "fill"));
        if (latar) td.style.backgroundColor = latar;
        td.style.verticalAlign = TEGAK[atr(tcPr && anak(tcPr, "vAlign")[0])] || "top";
        isi(tc, td, gayaT);
      });
    });
    if (badanTabel.children.length) el.appendChild(badanTabel);
    wadah.appendChild(el);
  };

  /** "Keep with next" di Word: paragraf, atau baris terakhir tabel, harus sehalaman dengan blok berikutnya. */
  const menempel = (blok: Element): boolean => {
    const p = blok.localName === "p" ? blok : anak(blok, "tr").slice(-1)[0]?.getElementsByTagNameNS(W, "p")[0];
    const pPr = p && anak(p, "pPr")[0];
    return !!pPr && aktif([pPr, ...sifatDari(rantai("paragraph", atr(anak(pPr, "pStyle")[0])), "pPr")], "keepNext");
  };
  const isi = (el: Element, wadah: Element, gayaTabel: Element[] = []) => {
    let kelompok: Element | null = null;
    for (const c of [...el.children].filter((x) => x.localName === "p" || x.localName === "tbl")) {
      const lanjut = menempel(c);
      if (lanjut && !kelompok) {
        kelompok = wadah.appendChild(doc.createElement("div"));
        kelompok.className = "tempel";
      }
      if (c.localName === "p") paragraf(c, kelompok || wadah, gayaTabel);
      else tabel(c, kelompok || wadah);
      if (!lanjut) kelompok = null;
    }
  };
  if (badan) isi(badan, doc.body);

  // Di layar tidak ada pemisah halaman. Tanpa jarak ini, gambar mengambang di bawah halaman (alamat kop) menimpa halaman berikutnya.
  const px = (twip: number) => twip / 15;
  for (const p of doc.querySelectorAll<HTMLElement>("p")) {
    if (p.style.breakBefore !== "page" || !p.offsetTop) continue;
    p.classList.add("halaman-baru");
    p.style.setProperty("--layar", `${Math.ceil(p.offsetTop / px(tinggi)) * px(tinggi) + px(atas) - p.offsetTop}px`);
    if (!doc.getElementById("jarak-layar")) tambahGaya(doc, "@media screen{.halaman-baru{margin-top:var(--layar)!important}}", "jarak-layar");
  }
}
