// Membaca additional_mfe_config dan menyiapkan aturan pemilihan baris.
const keObjek = (x) => {
  if (typeof x === 'string') {
    try { return JSON.parse(x); } catch { return null; }
  }
  return x && typeof x === 'object' ? x : null;
};

const keDaftar = (x) => {
  if (Array.isArray(x)) return x.map(String).filter(Boolean);
  if (typeof x === 'string') return x.split(',').map((s) => s.trim()).filter(Boolean);
  return [];
};

// "a=b&c=d" atau { a: "b" } menjadi { a: "b" }
const keFilter = (x) => {
  const o = keObjek(x);
  if (o && !Array.isArray(o)) return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)]));
  if (typeof x === 'string' && x.includes('=')) return Object.fromEntries(new URLSearchParams(x));
  return {};
};

export function bacaConfig(item) {
  let c = keObjek(item?.additional_mfe_config) || keObjek(item?.edit_tabs?.mfeConfig?.additional_mfe_config) || {};
  if (keObjek(c.additional_mfe_config)) c = keObjek(c.additional_mfe_config);
  const isiField = keObjek(c.isi_field) || {};
  return {
    tabel: String(c.tabel || '').trim(),
    questionId: c.question_id ? String(c.question_id).trim() : '',
    dashboardId: c.dashboard_id ? String(c.dashboard_id).trim() : '',
    parameter: keObjek(c.parameter) || {},
    kolomNilai: String(c.kolom_nilai || 'id'),
    kolomLabel: String(c.kolom_label || c.kolom_nilai || 'id'),
    kolomInfo: keDaftar(c.kolom_info),
    filter: keFilter(c.filter),
    kecualikanTerisi: keDaftar(c.kecualikan_terisi),
    isiField: Object.fromEntries(Object.entries(isiField).map(([f, k]) => [String(f), String(k)])),
    judulKolom: keObjek(c.judul_kolom) || {},
    urut: { kolom: c.urut ? String(c.urut) : '', arah: String(c.urutan || 'asc') },
    placeholder: c.placeholder ? String(c.placeholder) : 'Cari lalu pilih…',
    pesanKosong: c.pesan_kosong ? String(c.pesan_kosong) : 'Belum ada data yang bisa dipilih.',
    hanyaBaca: c.hanya_baca === true || c.hanya_baca === 'ya',
    raw: c,
  };
}

const kosong = (v) => v === undefined || v === null || String(v).trim() === '';

// "{a} · {b}" diisi dari baris; tanpa kurung kurawal dianggap nama kolom.
// Bagian yang kosong dibuang bersama pemisah "·" atau "|" di sebelahnya.
export function isiTemplate(tpl, baris) {
  if (!tpl.includes('{')) return kosong(baris?.[tpl]) ? '' : String(baris[tpl]);
  return tpl
    .split(/\s*[·|]\s*/)
    .map((bagian) => bagian.replace(/\{([^}]+)\}/g, (_, k) => (kosong(baris?.[k.trim()]) ? '' : String(baris[k.trim()]))).trim())
    .filter(Boolean)
    .join(' · ');
}

export const bolehDipilih = (baris, cfg) => cfg.kecualikanTerisi.every((k) => kosong(baris?.[k]));

export const judulKolom = (k, peta = {}) => peta[k] || k.replace(/_/g, ' ').replace(/^\w/, (h) => h.toUpperCase());

export { kosong };
