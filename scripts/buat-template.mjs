// Membuat ulang template Word bawaan PR dan PO ke folder templates/. Jalankan: node scripts/buat-template.mjs
// Template ini sementara, sampai format resmi (kop, logo, penomoran) diterima. Penanda ${...} dijelaskan di README.
// INVOICE tidak dibuat di sini lagi: templates/INVOICE.docx mengikuti contoh tagihan Innanda (surat permohonan + kwitansi), lihat README.
import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import PizZip from "pizzip";

const folder = resolve(dirname(fileURLToPath(import.meta.url)), "..", "templates");
const aman = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const p = (teks, { tebal = false, ukuran = 20, warna = "191919", sesudah = 60, rata = "left" } = {}) =>
  `<w:p><w:pPr><w:spacing w:after="${sesudah}"/><w:jc w:val="${rata}"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>${tebal ? "<w:b/>" : ""}<w:color w:val="${warna}"/><w:sz w:val="${ukuran}"/></w:rPr><w:t xml:space="preserve">${aman(teks)}</w:t></w:r></w:p>`;
const sel = (teks, lebar, { tebal = false, latar = "", rata = "left" } = {}) =>
  `<w:tc><w:tcPr><w:tcW w:w="${lebar}" w:type="dxa"/>${latar ? `<w:shd w:val="clear" w:color="auto" w:fill="${latar}"/>` : ""}</w:tcPr>${p(teks, { tebal, ukuran: 18, sesudah: 20, rata })}</w:tc>`;
const garis = ["top", "left", "bottom", "right", "insideH", "insideV"].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="B5B5B5"/>`).join("");
const tabel = (lebar, baris) =>
  `<w:tbl><w:tblPr><w:tblW w:w="${lebar.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblBorders>${garis}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="90" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${lebar.map((l) => `<w:gridCol w:w="${l}"/>`).join("")}</w:tblGrid>${baris.join("")}</w:tbl>${p("", { sesudah: 80 })}`;
const tr = (isi) => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${isi.join("")}</w:tr>`;

const rincian = (pasangan) => tabel([2800, 6560], pasangan.map(([a, b]) => tr([sel(a, 2800, { latar: "EDF9FF" }), sel(b, 6560)])));
const item = (kolom) => {
  const l = kolom.map((k) => k[2]);
  return tabel(l, [
    tr(kolom.map(([judul, , lebar]) => sel(judul, lebar, { tebal: true, latar: "EDF9FF" }))),
    tr(kolom.map(([, penanda, lebar, rata]) => sel(penanda, lebar, { rata: rata || "left" }))),
  ]);
};

const dokumen = (judul, isi, catatan) =>
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${
    p("PT INNANDA INDAH", { tebal: true, ukuran: 24, warna: "226ABE" })}${p(judul, { tebal: true, ukuran: 32, sesudah: 200 })}${isi.join("")}${catatan ? p(catatan, { ukuran: 18, sesudah: 120 }) : ""}${
    p("Dibuat dari AlurKerja pada ${generated_doc_timestamp}", { ukuran: 16, warna: "666666" })
  }<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1273" w:bottom="1134" w:left="1273" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;

const DOKUMEN = {
  PR: dokumen("Purchase Request", [
    rincian([["Nomor PR", "${pr_id}"], ["Project terkait", "${daftarProjectTerkait}"], ["Vendor", "${vendor}"], ["Latar belakang", "${latarBelakangPR}"], ["Usia pemakaian", "${usiaPemakaian} ${satuanUsiaPemakaian}"], ["Place of delivery", "${placeOfDelivery}"], ["PIC penerima", "${namaPICPenerima} (${teleponPICPenerima})"], ["Deskripsi", "${deskripsiPR}"]]),
    item([["No", "${no}", 600], ["Designator", "${designator}", 2300], ["Uraian material", "${uraian}", 4060], ["Satuan", "${satuan}", 1100], ["Jumlah", "${qty}", 1300, "right"]]),
  ], "Purchase Request diterbitkan tanpa harga dan memerlukan persetujuan Direktur sebelum menjadi Purchase Order."),
  PO: dokumen("Purchase Order", [
    rincian([["Nomor PO", "${po_id}"], ["Tanggal PO", "${tanggal_po}"], ["Referensi PR", "${pr_id}"], ["Vendor", "${vendor}"], ["Place of delivery", "${placeOfDelivery}"], ["PIC penerima", "${namaPICPenerima} (${teleponPICPenerima})"], ["Tanggal kirim", "${tanggal_kirim}"], ["Term of payment", "${term_of_payment}"], ["Mata uang", "${mata_uang}"]]),
    item([["No", "${no}", 560], ["Kode material", "${material_code}", 1800], ["Uraian", "${uraian}", 2900], ["Jumlah", "${qty}", 900, "right"], ["Satuan", "${satuan}", 900], ["Harga satuan", "${harga_satuan}", 1100, "right"], ["Subtotal", "${subtotal}", 1200, "right"]]),
    rincian([["Subtotal", "${subtotal_po}"], ["PPN", "${nilai_ppn}"], ["Grand total", "${grand_total_po}"], ["DP (${dp_persen}%)", "${nilai_dp}"]]),
  ]),
};

for (const [kode, xml] of Object.entries(DOKUMEN)) {
  const zip = new PizZip();
  zip.file("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file("_rels/.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file("word/document.xml", xml);
  writeFileSync(resolve(folder, `${kode}.docx`), zip.generate({ type: "nodebuffer", compression: "DEFLATE" }));
  console.log(`templates/${kode}.docx`);
}
