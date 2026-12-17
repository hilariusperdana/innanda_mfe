// Gaya komponen, semua kelas berawalan pdx- supaya tidak bentrok dengan halaman AlurKerja.
// Isian aktif memakai kartu putih dan garis biru; abu-abu hanya untuk isian yang terkunci, supaya keduanya tidak tertukar.
const garis = 'var(--inn-garis)';
const teks = 'var(--inn-teks)';
const redup = 'var(--inn-redup)';
const latar = 'var(--inn-kartu)';
const biru = 'var(--inn-utama)';
const sorot = 'var(--inn-utama-lembut)';
const garisBiru = 'var(--inn-utama-garis)';

export const CSS = `
.pdx { font: inherit; color: ${teks}; display: flex; flex-direction: column; gap: 6px; }
.pdx-label { font-size: 14px; font-weight: 500; }
.pdx-wajib { color: var(--inn-merah); }
.pdx-pemilih { display: flex; flex-direction: column; gap: 4px; }
.pdx-kotak { position: relative; }
.pdx-cari { box-sizing: border-box; width: 100%; height: 40px; padding: 0 38px 0 12px; border: 1px solid ${garisBiru}; border-radius: 10px; background: ${latar}; color: inherit; font: inherit; font-size: 14px; outline: none; cursor: pointer; }
.pdx-cari::placeholder { color: ${teks}; opacity: .72; }
.pdx-cari:hover { border-color: ${biru}; }
.pdx-cari:focus { border-color: ${biru}; box-shadow: 0 0 0 3px color-mix(in srgb, ${biru} 18%, transparent); cursor: text; }
.pdx-cari[aria-invalid="true"] { border-color: var(--inn-merah); }
.pdx-panah { position: absolute; right: 12px; top: 50%; width: 16px; height: 16px; transform: translateY(-50%); color: ${biru}; pointer-events: none; transition: transform .12s; }
.pdx-cari[aria-expanded="true"] + .pdx-panah { transform: translateY(-50%) rotate(180deg); }
.pdx-daftar { list-style: none; margin: 0; padding: 4px; max-height: 280px; overflow-y: auto; border: 1px solid ${garisBiru}; border-radius: 10px; background: ${latar}; }
.pdx-daftar li[role="option"] { display: flex; flex-direction: column; gap: 2px; padding: 8px 10px; border-radius: 6px; cursor: pointer; }
.pdx-daftar li[data-sorot="ya"] { background: ${sorot}; }
.pdx-opsi { font-size: 14px; }
.pdx-opsi-info { font-size: 12px; color: ${redup}; }
.pdx-jumlah { font-size: 12px; color: ${redup}; }
.pdx-status { font-size: 13px; color: ${redup}; padding: 10px 12px; border: 1px dashed ${garis}; border-radius: 10px; }
.pdx-daftar .pdx-status { border: 0; }
.pdx-galat { display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 13px; color: var(--inn-merah); background: var(--inn-merah-lembut); border: 1px solid var(--inn-merah-garis); border-radius: 10px; padding: 10px 12px; }
.pdx-galat-form { font-size: 12px; color: var(--inn-merah); }
.pdx-kartu { border: 1px solid ${garisBiru}; border-radius: 10px; padding: 10px 12px; background: ${sorot}; display: flex; flex-direction: column; gap: 8px; }
.pdx-kartu[data-hanya-baca="ya"] { border-color: ${garis}; background: var(--inn-halus); }
.pdx-kartu[data-hanya-baca="ya"] .pdx-judul { font-weight: 500; }
.pdx-kartu-atas { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.pdx-judul { font-size: 14px; font-weight: 600; }
.pdx-sub { font-size: 12px; color: ${redup}; }
.pdx-info { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 6px 16px; margin: 0; }
.pdx-info dt { font-size: 12px; color: ${redup}; }
.pdx-info dd { margin: 0; font-size: 13px; overflow-wrap: anywhere; }
.pdx-tombol { flex: none; height: 30px; padding: 0 14px; border: 1px solid ${garisBiru}; border-radius: 9999px; background: ${latar}; color: ${biru}; font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
.pdx-tombol:hover { background: ${biru}; border-color: ${biru}; color: var(--inn-utama-di); }
`;
