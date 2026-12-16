// Gaya komponen, semua kelas berawalan pdx- supaya tidak bentrok dengan halaman AlurKerja.
// Permukaan mengikuti token form AlurKerja lebih dulu, lalu tema bersama.
const garis = 'var(--form-border, var(--inn-garis))';
const teks = 'var(--form-fg, var(--inn-teks))';
const redup = 'var(--form-fg-muted, var(--inn-redup))';
const latar = 'var(--form-surface, var(--inn-kartu))';
const sorot = 'var(--inn-utama-lembut)';

export const CSS = `
.pdx { font: inherit; color: ${teks}; display: flex; flex-direction: column; gap: 6px; }
.pdx-label { font-size: 14px; font-weight: 500; }
.pdx-wajib { color: var(--inn-merah); }
.pdx-pemilih { display: flex; flex-direction: column; gap: 4px; }
.pdx-cari { box-sizing: border-box; width: 100%; height: 40px; padding: 0 12px; border: 1px solid ${garis}; border-radius: 10px; background: ${latar}; color: inherit; font: inherit; font-size: 14px; outline: none; }
.pdx-cari:focus { border-color: var(--inn-utama); box-shadow: 0 0 0 3px color-mix(in srgb, var(--inn-utama) 18%, transparent); }
.pdx-cari[aria-invalid="true"] { border-color: var(--inn-merah); }
.pdx-daftar { list-style: none; margin: 0; padding: 4px; max-height: 280px; overflow-y: auto; border: 1px solid ${garis}; border-radius: 10px; background: ${latar}; }
.pdx-daftar li[role="option"] { display: flex; flex-direction: column; gap: 2px; padding: 8px 10px; border-radius: 6px; cursor: pointer; }
.pdx-daftar li[data-sorot="ya"] { background: ${sorot}; }
.pdx-opsi { font-size: 14px; }
.pdx-opsi-info { font-size: 12px; color: ${redup}; }
.pdx-jumlah { font-size: 12px; color: ${redup}; }
.pdx-status { font-size: 13px; color: ${redup}; padding: 10px 12px; border: 1px dashed ${garis}; border-radius: 10px; }
.pdx-daftar .pdx-status { border: 0; }
.pdx-galat { display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 13px; color: var(--inn-merah); background: var(--inn-merah-lembut); border: 1px solid var(--inn-merah-garis); border-radius: 10px; padding: 10px 12px; }
.pdx-galat-form { font-size: 12px; color: var(--inn-merah); }
.pdx-kartu { border: 1px solid ${garis}; border-radius: 10px; padding: 10px 12px; background: ${latar}; display: flex; flex-direction: column; gap: 8px; }
.pdx-kartu-atas { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.pdx-judul { font-size: 14px; font-weight: 600; }
.pdx-sub { font-size: 12px; color: ${redup}; }
.pdx-info { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 6px 16px; margin: 0; }
.pdx-info dt { font-size: 12px; color: ${redup}; }
.pdx-info dd { margin: 0; font-size: 13px; overflow-wrap: anywhere; }
.pdx-tombol { flex: none; height: 30px; padding: 0 12px; border: 1px solid ${garis}; border-radius: 6px; background: transparent; color: inherit; font: inherit; font-size: 13px; cursor: pointer; }
.pdx-tombol:hover { background: ${sorot}; }
`;
