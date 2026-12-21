// Pengganti API AlurKerja untuk pratinjau: semua nama dan angka di sini rekaan, tidak ada permintaan ke server.
const kolom = (key, label, type = 'text', lain = {}) => ({ key, label, type, ...lain });
const GRUP = { groupLabel: 'Volume', defaultColumns: ['NAMA LOKASI 1', 'NAMA LOKASI 2', 'NAMA LOKASI 3'], allowAddRemove: true, totalLabel: 'Total Volume', totalKey: '_gt' };
const DASAR = [kolom('d', 'DESIGNATOR', 'text', { required: true, width: 150 }), kolom('u', 'URAIAN', 'text', { required: true, width: 220 }), kolom('s', 'SATUAN', 'select', { options: ['Pcs', 'Meter', 'Batang'], width: 90 })];
const kunci = (k) => k.map((c) => ({ ...c, readOnly: true }));
const kanan = (key, label, type, lain) => kolom(key, label, type, { position: 'afterGroup', headerBg: '#fef08a', ...lain });
const LOGISTIK = [kanan('stock_area', 'Stock Di Area', 'number', { total: true }), kanan('permintaan', 'Permintaan', 'number', { total: true }), kanan('ket', 'KETERANGAN', 'text'), kanan('vendor', 'Vendor Tujuan', 'select', { options: ['Vendor Cadangan'], optionsMaster: 'Master-Vendor-UZ5rw:vendor_name', width: 150 })];
export const PRESET = {
  dokumen_boq: { title: 'Dokumen BOQ Kebutuhan Material', dynamicGroup: GRUP, columns: DASAR },
  dokumen_boq_logistik: { title: 'Tabel Material & Pengiriman', readOnlyGroup: true, dynamicGroup: { ...GRUP, allowAddRemove: false }, columns: [...kunci(DASAR), ...LOGISTIK] },
  dokumen_boq_po: { title: 'Tabel Material PO', readOnlyGroup: true, syncTotalToField: { columnKey: 'amount', targetField: 'totalNilaiPO' }, dynamicGroup: { ...GRUP, allowAddRemove: false }, columns: [...kunci(DASAR), ...kunci(LOGISTIK), kanan('unit_price', 'Unit Price (Rp)', 'number', { headerBg: '#dcfce7', width: 130 }), kanan('amount', 'Amount (Rp)', 'formula', { formula: 'permintaan * unit_price', total: true, headerBg: '#dcfce7', readOnly: true })] },
  opname_bali: { title: 'Daftar Material Opname', columns: [kolom('m', 'Nama Material', 'text', { required: true, width: 190 }), kolom('u', 'Satuan', 'select', { options: ['Meter', 'Batang', 'Pcs'] }), kolom('g', 'Lokasi Gudang', 'text', { required: true }), kolom('sj', 'Aktual SJ', 'number', { total: true }), kolom('op', 'Opname Terpakai', 'number', { total: true }), kolom('sl', 'Selisih', 'formula', { formula: 'sj - op', total: true, readOnly: true }), kolom('st', 'Status', 'status', { statusField: 'sl', readOnly: true }), kolom('k', 'Keterangan')] },
  opname_gudang: { title: 'Tabel Stock Opname Gudang', subtitle: 'Nama, satuan, dan stok sistem terisi otomatis dari Nomor Material dan Lokasi Gudang.', columns: [kolom('n', 'Nomor Material', 'select', { required: true, width: 150, optionsMaster: 'Master-Material:kode_material', labelMaster: 'uraian_material', isiMaster: { m: 'uraian_material', u: 'satuan' } }), kolom('m', 'Nama Material', 'text', { width: 190 }), kolom('u', 'Satuan', 'text', { width: 75 }), kolom('g', 'Lokasi Gudang', 'select', { required: true, width: 150, optionsMaster: 'Master-Gudang:nama_gudang', isiMaster: { gid: 'gudang_id' } }), kolom('sis', 'Stok Sistem', 'number', { total: true, width: 95 }), kolom('fis', 'Stok Fisik', 'number', { total: true, width: 95, headerBg: '#fef08a' }), kolom('sl', 'Selisih', 'formula', { formula: 'fis - sis', total: true, readOnly: true, width: 85 }), kolom('st', 'Status', 'status', { statusField: 'sl', readOnly: true }), kolom('k', 'Keterangan', 'text', { width: 150 })] },
  site_list: { title: 'Daftar Site', subtitle: 'Unggah Excel atau tambah baris.', templateFileName: 'Template_Site.xlsx', columns: [kolom('site_id', 'SITE ID', 'text', { required: true, excelAliases: ['site id', 'site'] }), kolom('cluster', 'CLUSTER'), kolom('kota', 'KOTA')] },
};
export const BOQ = { g: ['Blok A', 'Blok B'], r: [{ d: 'OTB 24 Core', u: 'Kotak terminasi 24 core', s: 'Pcs', _g: [2, 1] }, { d: 'KBL 24C', u: 'Kabel udara 24 core', s: 'Meter', _g: [500, 450] }, { d: 'TB 7', u: 'Tiang besi 7 meter', s: 'Batang', _g: [12, 0] }] };
const BOQ_PO = { g: BOQ.g, r: BOQ.r.map((b, i) => ({ ...b, stock_area: 0, permintaan: b._g[0] + b._g[1], ket: '', vendor: 'Vendor Utara', unit_price: [350000, 8500, 1250000][i], amount: (b._g[0] + b._g[1]) * [350000, 8500, 1250000][i] })) };
export const VAR_PO = { pr_id: 'PR-2030-014', po_id: 'PO-2030-009', tanggalPO: '15-01-2030', vendor: 'Vendor Utara', mataUang: 'IDR', persenDp: 20, termOfPayment: '30 Hari', deliveryDate: '28-01-2030', subtotal: 24125000, nilaiPpn: 2653750, grandTotal: 26778750, nilaiDp: 5355750, dokumenBOQVendor: JSON.stringify(BOQ_PO) };
export const VAR_SJ = { sj_id: 'SJ-20300117-0421', proyekSJ: 'MyRepublic / Perluasan jaringan kawasan A', pekerjaanSJ: 'Penarikan kabel udara', lokasiSJ: 'Kawasan A, Blok B', tanggalSJ: '17 Januari 2030', namaPengambil: '', catatanCetakSJ: '', tabelSuratJalan: JSON.stringify({ r: [{ u: 'Kabel udara 24 core', s: 'Meter', qty: 1500, ket: 'Haspel 1' }, { u: 'Tiang besi 7 meter', s: 'Batang', qty: 12, ket: '' }, { u: 'Klem tiang', s: 'Pcs', qty: 48, ket: '' }] }) };
const panjang = JSON.stringify({ g: BOQ.g, r: Array.from({ length: 90 }, (_, i) => ({ d: `KODE-${i + 1}`, u: `Material contoh nomor ${i + 1}`, s: 'Pcs', _g: [i + 1, 2] })) });
const potongan = Object.fromEntries(Array.from({ length: Math.ceil(panjang.length / 3600) }, (_, i) => [i ? `dokumenBOQ_${i + 1}` : 'dokumenBOQ', panjang.slice(i * 3600, (i + 1) * 3600)]));

const instance = (id, key, nama, state, langkah, variables) => ({ proc_inst_id: String(id), proc_def_key: key, process_name: nama, state, start_user_name: 'Pengguna Contoh', start_time: `2030-01-${String(10 + (id % 18)).padStart(2, '0')}T09:15:00+07:00`, end_time: state === 'COMPLETED' ? '2030-01-29T16:40:00+07:00' : null, last_task_name: langkah, current_tasks: [], variables });
const INSTANCES = {
  ACTIVE: [
    instance(101, 'PR02_PenunjukanLangsungProject', 'Eksekusi Project', 'ACTIVE', '[Admin Project] Mengajukan Dana Project', { project_id: 'PRJ-2030-001', namaProject: 'Perluasan jaringan kawasan A', provider: 'Provider Satu', penyediaInnanda: true, nilai_kontrak: 125000000, dokumenBOQ_chunks: Object.keys(potongan).length, ...potongan }),
    instance(102, 'PR03_PengadaanMaterial', 'Pengadaan Material', 'ACTIVE', '[Procurement] Membuat Purchase Order (PO)', VAR_PO),
  ],
  COMPLETED: [instance(90, 'PR06_OpnameProject', 'Opname Project', 'COMPLETED', 'Opname Selesai', { project_id: 'PRJ-2030-001', adaSelisih: 'true', tabelOpnameProject: JSON.stringify({ r: [{ m: 'Kabel udara 24 core', u: 'Meter', g: 'Gudang Utara', sj: 1500, op: 1480, sl: 20, st: 'Tidak Sesuai', k: 'Sisa dikembalikan' }, { m: 'Tiang besi 7 meter', u: 'Batang', g: 'Gudang Utara', sj: 12, op: 12, sl: 0, st: 'Sesuai', k: '' }] }) })],
};

const tabelQ = (id, title, kolomnya) => ({ id, title, description: '', visualization_type: 'table', chart_config: {}, parameters: [], query: `SELECT ${kolomnya.map((k) => `1 AS "${k}"`).join(', ')} FROM x` });
const grafikQ = (id, title, jenis, a, b) => ({ id, title, description: '', visualization_type: jenis, parameters: [], chart_config: jenis === 'pie' ? { label_column: a, value_column: b } : { x_axis: a, y_axis: [b] }, query: `SELECT 1 AS "${a}", 2 AS "${b}" FROM x` });
const angkaQ = (id, title) => ({ id, title, description: '', visualization_type: 'number', parameters: [], chart_config: { value_column: 'N' }, query: 'SELECT 1 AS "N" FROM x' });
const questions = [angkaQ(1, '1.1 Menunggu dibayar (Rp)'), angkaQ(2, '1.2 Rata-rata proses (hari)'), angkaQ(3, '1.3 Lewat batas waktu'), grafikQ(4, '1.4 Uang keluar per bulan (Rp juta)', 'bar', 'Bulan', 'Nominal'), grafikQ(6, '1.5 Status tagihan', 'pie', 'Status', 'Jumlah'), grafikQ(5, '1.7 Laba kotor per pelanggan (Rp juta)', 'bar', 'Pelanggan', 'Laba'), tabelQ(7, '1.6 Daftar tagihan', ['Nomor', 'Pelanggan', 'Nilai', 'Status'])];
const HASIL = {
  1: [{ N: '126500000' }], 2: [{ N: '3.25' }], 3: [{ N: 0 }],
  4: [820, 1140.5, 960, 1480, 1310, 1725].map((n, i) => ({ Bulan: `2030-0${i + 1}: 1`, Nominal: String(n) })),
  5: [['Sumber Makmur', 1885.3], ['Cahaya Timur', 809.3], ['Mitra Bersama', 350.2], ['Karya Utama', -126.7]].map(([Pelanggan, Laba]) => ({ Pelanggan, Laba })),
  6: [{ Status: 'Lunas: 24', Jumlah: 24 }, { Status: 'Belum: 13', Jumlah: 13 }, { Status: 'Batal: 2', Jumlah: 2 }],
  7: Array.from({ length: 23 }, (_, i) => ({ Nomor: `INV-${String(i + 1).padStart(3, '0')}`, Pelanggan: ['Sumber Makmur', 'Cahaya Timur', 'Mitra Bersama'][i % 3], Nilai: (12500000 + i * 3750000).toLocaleString('id-ID'), Status: i % 3 ? 'Lunas' : 'Belum' })),
};
const DASHBOARD = { name: 'Contoh dashboard', layout_config: { tabs: [{ id: 'a', name: 'Ringkasan' }, { id: 'b', name: 'Daftar' }] }, questions, dashboard_items: [[1, 0, 0, 4], [2, 4, 0, 4], [3, 8, 0, 4], [4, 0, 4, 7], [6, 7, 4, 5], [5, 0, 8, 6], [7, 0, 9, 12]].map(([id, x, y, w]) => ({ i: `k${id}`, type: 'question', question_id: id, x, y, w, h: 4, tab: id < 7 ? 'a' : 'b' })) };
const MATERIAL = Array.from({ length: 60 }, (_, i) => ({ kode_material: `MAT-${String(i + 1).padStart(4, '0')}`, uraian_material: [`Kabel udara ${(i % 4 + 1) * 12} core`, `Tiang besi ${i % 3 + 6} meter`, `Kotak terminasi ${(i % 5 + 1) * 8} port`][i % 3], satuan: ['Meter', 'Batang', 'Unit'][i % 3], status_aktif: i !== 4 }));
const GUDANG = ['Utara', 'Selatan', 'Timur'].map((g, i) => ({ gudang_id: `GDG-${i + 1}`, nama_gudang: `Gudang ${g}`, active: true }));
const SALDO = [['MAT-0003', 'Gudang Utara', '45'], ['MAT-0002', 'Gudang Selatan', '120'], ['MAT-0001', 'gudang utara ', '2500.5']].map(([material_code, nama_gudang, qty_stok]) => ({ material_code, nama_gudang, qty_stok }));
HASIL[70] = SALDO;
const potong = (nama, isi) => ({ [`${nama}_chunks`]: Math.ceil(isi.length / 3600), ...Object.fromEntries([1, 2, 3].map((i) => [i === 1 ? nama : `${nama}_${i}`, isi.slice((i - 1) * 3600, i * 3600)])) });
const barisSurvey = (n, kode) => JSON.stringify({ g: ['Blok A'], r: Array.from({ length: n }, (_, i) => ({ d: `${kode}-${i + 1}`, u: `Material contoh nomor ${i + 1} untuk kawasan`, s: 'Pcs', n: '', _g: [i + 1] })) });
const SURVEY = [['SRV-001', 'Kawasan A (90 baris)', barisSurvey(90, 'KBL')], ['SRV-002', 'Kawasan B (2 baris)', barisSurvey(2, 'TB')], ['SRV-003', 'Kawasan C (tanpa BOQ)', '']].map(([kode, nama, boq], i) => ({ id: i + 1, kode, nama, ...potong('boq', boq) }));
const PROJECT = [['PRJ-001', 'Pemasangan jaringan kawasan A', 125000000], ['PRJ-002', 'Perluasan jaringan kawasan B', 87500000], ['PRJ-003', 'Relokasi tiang kawasan C', 42000000]].map(([kode, nama, nilai], i) => ({ id: i + 1, kode, nama, nilai, nomor_kontrak: `K-2030-01${i}`, status: 'DRAFT' }));

let presetTersimpan = Object.entries(PRESET).map(([kode, cfg], i) => ({ id: i + 1, data: { kode_preset: kode, nama_preset: cfg.title, deskripsi: '', status: 'Aktif', konfigurasi_json: JSON.stringify(cfg) } }));
const jawab = (isi, status = 200) => new Response(JSON.stringify(isi), { status });

export function pasangApiContoh() {
  const asli = window.fetch.bind(window);
  const uji = new URLSearchParams(window.location.search);
  window.localStorage.setItem('app_act-env-mode:innandadev', 'TEST');
  window.fetch = async (url, opsi = {}) => {
    const u = String(url);
    if (!/\/api\/v1\//.test(u)) return asli(url, opsi);
    await new Promise((r) => setTimeout(r, 150));
    if (uji.get('api') === 'gagal') return jawab({ success: false }, 500);
    if (/Master-Preset/.test(u)) {
      if (opsi.method === 'POST' || opsi.method === 'PUT') {
        const data = JSON.parse(opsi.body);
        const id = opsi.method === 'PUT' ? Number(u.split('/').pop()) : presetTersimpan.length + 1;
        presetTersimpan = [{ id, data }, ...presetTersimpan.filter((p) => p.id !== id)];
        return jawab({ success: true, data: { id } });
      }
      return jawab({ data: { content: presetTersimpan } });
    }
    if (/Master-Vendor/.test(u)) return jawab({ data: { content: ['Vendor Utara', 'Vendor Selatan', 'Vendor Lama'].map((v, i) => ({ id: i, data: { vendor_name: v, active: i < 2 } })) } });
    if (/Master-Material/.test(u)) return jawab({ data: { content: MATERIAL.map((data, id) => ({ id, data })) } });
    if (/Master-Gudang/.test(u)) return jawab({ data: { content: GUDANG.map((data, id) => ({ id, data })) } });
    if (/Master-Template/.test(u)) return jawab({ data: { content: [] } });
    if (/-instances/.test(u)) { const d = INSTANCES[/state=COMPLETED/.test(u) ? 'COMPLETED' : 'ACTIVE']; return jawab({ data: { data: d, total: d.length, total_pages: 1 } }); }
    if (/schema\/tables\/contoh_survey/.test(u)) return jawab({ success: true, data: { rows: SURVEY, total: SURVEY.length } });
    if (/schema\/tables/.test(u)) return jawab({ success: true, data: { rows: PROJECT, total: PROJECT.length } });
    const q = u.match(/question\/(\d+)\/execute-query/);
    if (q) return jawab({ success: true, data: { results: HASIL[q[1]] || [] } });
    if (/\/dashboard\//.test(u)) return jawab(DASHBOARD);
    return jawab({ success: false, message: 'tidak dikenal' }, 404);
  };
}
