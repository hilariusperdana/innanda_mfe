// Mengambil template Word, mengisinya, lalu mengunduhnya. Tampilan cetaknya di cetak.ts.
import PizZip from "pizzip";
import { bahanCetak, type BahanCetak } from "./cetak";
import { barisItem, isiXmlWord, kodeTemplate, lengkapiInvoice, lengkapiPO, nomorDokumen } from "./isi-dokumen";
import { bacaMaster, slugTemplate } from "./masterdata";
import { denganVersi } from "./versi";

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
  return [...new Set([dariMaster, opsi.url || "", alamatBawaan(kode)].filter(Boolean).map(denganVersi))];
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

export interface Dokumen extends BahanCetak {
  blob: Blob;
  namaBerkas: string;
  xml: string;
  kosong: string[];
  meluap: boolean;
}

export async function buatDokumen(
  kode: string,
  vars: Record<string, any>,
  rawProps: any,
  opsi: { slug?: string; url?: string; buffer?: ArrayBuffer; namaTabel?: string } = {}
): Promise<Dokumen> {
  const kodeT = kodeTemplate(kode, vars);
  // Alamat di konfigurasi field menunjuk template umum, jadi tidak dipakai untuk template khusus provider.
  const buffer = opsi.buffer || (await unduhTemplate(await cariTemplate(kodeT, rawProps, kodeT === kode ? opsi : { slug: opsi.slug }), kodeT));
  const lengkap = kode === "PO" ? lengkapiPO(vars, barisItem(vars, opsi.namaTabel)) : kode === "INVOICE" ? lengkapiInvoice(vars) : vars;
  const data = {
    ...lengkap,
    generated_doc_timestamp: new Date().toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }),
    tanggal_cetak: new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" }),
  } as Record<string, any>;
  const items = barisItem(data, opsi.namaTabel);
  const zip = new PizZip(buffer);
  const kosong = new Set<string>();
  let xml = "";
  let meluap = false;
  for (const path of Object.keys(zip.files).filter((f) => /^word\/(document|header\d*|footer\d*)\.xml$/i.test(f))) {
    const hasil = isiXmlWord(zip.file(path)?.asText() || "", data, items);
    hasil.kosong.forEach((k) => kosong.add(k));
    zip.file(path, hasil.xml);
    if (path.toLowerCase() === "word/document.xml") ({ xml, meluap } = hasil);
  }
  const blob = zip.generate({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
  return { blob, namaBerkas: `${kode}_${nomorDokumen(kode, data)}.docx`, xml, kosong: [...kosong], meluap, ...bahanCetak(zip, xml) };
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
