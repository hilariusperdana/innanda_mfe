// Mengambil template Word, mengisinya, lalu mengunduh atau mencetaknya di browser.
import PizZip from "pizzip";
import { barisItem, isiXmlWord, nomorDokumen } from "./isi-dokumen";
import { bacaMaster, slugTemplate } from "./masterdata";

declare const __webpack_public_path__: string;

// Template ikut dirilis bersama remoteEntry.js, jadi alamatnya mengikuti hosting yang sedang dipakai.
const alamatBawaan = (kode: string): string => `${__webpack_public_path__}templates/${kode}.docx`;

/** Alamat template: dari Master Template Dokumen bila ada, lalu konfigurasi field, lalu template bawaan repo. */
async function cariTemplate(kode: string, rawProps: any, opsi: { slug?: string; url?: string }): Promise<string[]> {
  let dariMaster = "";
  try {
    const baris = await bacaMaster(opsi.slug || slugTemplate(rawProps), rawProps);
    dariMaster = String(baris.find(({ data }) => String(data.template_code || "").toUpperCase() === kode)?.data.template_url || "");
  } catch {
    /* Master Data tidak terbaca: pakai alamat berikutnya */
  }
  return [...new Set([dariMaster, opsi.url || "", alamatBawaan(kode)].filter(Boolean))];
}

async function unduhTemplate(alamat: string[], kode: string): Promise<ArrayBuffer> {
  for (const a of alamat) {
    try {
      const res = await fetch(a, { cache: "no-cache" });
      if (res.ok) return await res.arrayBuffer();
    } catch {
      /* coba alamat berikutnya */
    }
  }
  throw new Error(`Template ${kode} tidak bisa diunduh. Periksa alamatnya di Master Template Dokumen.`);
}

export interface Dokumen {
  blob: Blob;
  namaBerkas: string;
  xml: string;
  kosong: string[];
}

export async function buatDokumen(
  kode: string,
  vars: Record<string, any>,
  rawProps: any,
  opsi: { slug?: string; url?: string; buffer?: ArrayBuffer; namaTabel?: string } = {}
): Promise<Dokumen> {
  const buffer = opsi.buffer || (await unduhTemplate(await cariTemplate(kode, rawProps, opsi), kode));
  const data = { ...vars, generated_doc_timestamp: new Date().toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) } as Record<string, any>;
  const items = barisItem(data, opsi.namaTabel);
  const zip = new PizZip(buffer);
  const kosong = new Set<string>();
  let xml = "";
  for (const path of Object.keys(zip.files).filter((f) => /^word\/(document|header\d*|footer\d*)\.xml$/i.test(f))) {
    const hasil = isiXmlWord(zip.file(path)?.asText() || "", data, items);
    hasil.kosong.forEach((k) => kosong.add(k));
    zip.file(path, hasil.xml);
    if (path.toLowerCase() === "word/document.xml") xml = hasil.xml;
  }
  const blob = zip.generate({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
  return { blob, namaBerkas: `${kode}_${nomorDokumen(kode, data)}.docx`, xml, kosong: [...kosong] };
}

export function unduhBlob(blob: Blob, nama: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nama;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const anak = (el: Element, nama: string) => [...el.children].filter((c) => c.namespaceURI === W && c.localName === nama);

/** Menggambar paragraf dan tabel Word di jendela cetak. Semua teks dimasukkan lewat textContent. */
export function cetakDokumen(xml: string, judul: string): void {
  const win = window.open("", "_blank", "width=900,height=900");
  if (!win) throw new Error("Pop-up diblokir browser. Izinkan pop-up, atau pakai tombol unduh Word.");
  const doc = win.document;
  doc.title = judul.replace(/\.docx$/i, "");
  const gaya = doc.createElement("style");
  gaya.textContent = "body{font:13px/1.5 Arial,sans-serif;color:#111;padding:32px}p{margin:0 0 6px}table{width:100%;border-collapse:collapse;margin:10px 0 16px}td{border:1px solid #b5b5b5;padding:5px 8px;vertical-align:top}td p{margin:0}tr{break-inside:avoid}";
  doc.head.appendChild(gaya);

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
  const badan = new DOMParser().parseFromString(xml, "application/xml").getElementsByTagNameNS(W, "body")[0];
  if (badan) isi(badan, doc.body);
  win.focus();
  setTimeout(() => win.print(), 250);
}
