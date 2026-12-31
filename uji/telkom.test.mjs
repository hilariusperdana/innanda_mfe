import test from "node:test";
import assert from "node:assert/strict";
import { bahanCetak, cetakDokumen } from "../src/shared/cetak.ts";
import { kodeTemplate, lengkapiInvoice } from "../src/shared/isi-dokumen.ts";
import { DATA, isiTemplate, jendelaTiruan } from "./bantuan-cetak.mjs";

export const TELKOM = {
  ...DATA.INVOICE, provider: "Telkom / Telkom Akses", penerimaTagihan: "PT. TELKOM AKSES", namaProject: "PEKERJAAN CONTOH OSP FO WITEL CONTOH", nomorPO: "",
  nomorKHS: "00001/HK.810/TA-000000/11-2021, Tgl 01-11-2021", nomorSPK: "4400000001/HK.810/TA-000000/07.2024", tanggalSP: "18-07-2024",
  nomorAmandemenSP: "2698/HK-810/TA.0000/10-2025", tanggalAmandemenSP: "01-10-2025", nomorBAST: "2699/HK-810/TA.0000/10-2025", tanggalBAST: "01-10-2025",
  tabelAmandemenKHS: JSON.stringify({ r: [1, 2, 3].map((i) => ({ nomor: `2117${i}/HK.820/TA-000000/05-202${i}`, tanggal: `31-05-202${i}` })) }),
  tagihanPokokTeks: "16.618.310", tagihanPpnTeks: "1.828.014", dpp: 15233451,
};
const halaman = (ubah = {}) => {
  const { zip, xml, kosong } = isiTemplate("INVOICE_TELKOM", lengkapiInvoice({ ...TELKOM, ...ubah }));
  const j = jendelaTiruan();
  cetakDokumen(xml, "INVOICE_contoh.docx", bahanCetak(zip, xml));
  return { doc: j.window.document, xml, kosong, teks: j.window.document.body.textContent };
};

test("template Telkom hanya untuk INVOICE provider Telkom", () => {
  for (const p of ["Telkom / Telkom Akses", "Telkom", "telkom akses"]) assert.equal(kodeTemplate("INVOICE", { provider: p }), "INVOICE_TELKOM");
  for (const p of ["Fiber Star", "MyRepublic", "Surge", "", undefined]) assert.equal(kodeTemplate("INVOICE", { provider: p }), "INVOICE");
  assert.equal(kodeTemplate("PO", { provider: "Telkom" }), "PO");
});

test("invoice Telkom: tiga halaman, dasar tagihan lengkap, total termasuk PPN tanpa PPh", () => {
  const { doc, xml, kosong, teks } = halaman();
  assert.equal([...doc.querySelectorAll("p")].filter((p) => p.style.breakBefore === "page").length, 2);
  const inv = teks.slice(teks.lastIndexOf("INVOICE"));
  for (const t of ["KHS Ke-1", "KHS Ke-2", "KHS Ke-3", "21173/HK.820/TA-000000/05-2023, Tgl 31-05-2023", "4400000001/HK.810/TA-000000/07.2024, Tgl 18-07-2024", "2699/HK-810/TA.0000/10-2025, Tgl 01-10-2025", "001/IIN-INV/XII/2026", "16.618.310", "15.233.451", "1.828.014", "18.446.324"]) assert.ok(inv.includes(t), t);
  assert.doesNotMatch(xml, /\$\{/);
  assert.deepEqual(kosong, []);
});

test("invoice Telkom tanpa amandemen KHS: barisnya hilang, bukan strip", () => {
  for (const t of [undefined, "", JSON.stringify({ r: [{}] })]) {
    const { teks } = halaman({ tabelAmandemenKHS: t });
    assert.doesNotMatch(teks, /Amandemen KHS/);
    assert.match(teks, /Surat Pesanan\/SP/);
  }
});
