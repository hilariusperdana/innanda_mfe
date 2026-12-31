# innanda_mfe

Komponen Micro Frontend untuk workspace AlurKerja PT Innanda Indah: field form BPMN dan halaman khusus (External Page). Repo ini sekaligus menyimpan source (`src/`) dan hasil build yang disajikan GitHub Pages (`docs/`).

| | |
|---|---|
| Alamat remote | `https://hilariusperdana.github.io/innanda_mfe/remoteEntry.js` |
| Component scope | `inn_opname` (sama untuk semua komponen) |
| Workspace | `innandadev` |
| GitHub Pages | branch `main`, folder `/docs` |

## Daftar komponen

| `component_name` | Jenis | Kegunaan | Source |
|---|---|---|---|
| `dynamic_table` | Field form | Tabel yang kolomnya diatur dari preset Master Data: BOQ, logistik, PO, opname, RAB, daftar site | `src/mfe/DynamicTableField.tsx` |
| `doc_generator` | Field form | Membuat dokumen Word atau PDF (PR, PO, Invoice, Surat Jalan) dari data proses | `src/mfe/DocGeneratorField.tsx` |
| `pemilih_data` | Field form | Memilih satu baris Database Table atau question, lalu mengisi field lain | `src/mfe/pemilih-data/` |
| `dokumen_boq` | Field form | BOQ versi awal. Masih dipakai pengadaan non-project; form baru pakai `dynamic_table` | `src/mfe/DokumenBoqField.tsx` |
| `opname_table_field` | Field form | Opname versi awal. Form baru pakai `dynamic_table` | `src/mfe/OpnameTableField.tsx` |
| `dashboard_viewer` | Halaman | Menampilkan dashboard Analytics dengan filter waktu, tabel dinamis, dan CSV | `src/external-pages/dashboard/` |
| `history_viewer` | Halaman | Riwayat proses: langkah berjalan, data, tabel, dan unduh dokumen | `src/external-pages/HistoryViewerPage.tsx` |
| `table_preset_builder` | Halaman | Mengelola preset `dynamic_table` | `src/external-pages/TablePresetBuilderPage.tsx` |
| `pindah_buku` | Halaman | Form pindah buku Bank ↔ Tunai untuk Finance (menulis ke Master Data `Pindah Buku`) | `src/external-pages/PindahBukuPage.tsx` |

Halaman yang terpasang di `innandadev`:

| Halaman (slug) | Komponen |
|---|---|
| `riwayat-monitoring-proses` | `history_viewer` |
| `kelola-preset-tabel-mfe` | `table_preset_builder` |
| `uji-dashboard-keuangan` | `dashboard_viewer` + `pindah_buku` |
| `uji-dashboard-project`, `uji-dashboard-pengadaan` | `dashboard_viewer` |

Alamat halaman di App: `/innandadev/app/external-page/<slug>`.

## Memasang di AlurKerja

Di Form Builder atau External Page, tambahkan komponen **External Micro Frontend Form**:

| Isian | Nilai |
|---|---|
| Url | alamat remote di atas |
| Component Scope | `inn_opname` |
| Component Name | nama dari daftar komponen |
| Height | `auto`. Bila terlanjur diisi angka, komponen tetap menyesuaikan tinggi isinya |
| Key | nama variabel proses yang menyimpan nilainya |

Pengaturan tiap komponen diisi di **Configuration** (`additional_mfe_config`). Bentuk JSON-nya:

```json
{
  "ui_type": "EXTERNAL_MICRO_FRONTEND_FORM",
  "name": "dokumenBOQ",
  "url": "https://hilariusperdana.github.io/innanda_mfe/remoteEntry.js",
  "mfe_url": "https://hilariusperdana.github.io/innanda_mfe/remoteEntry.js",
  "component_scope": "inn_opname",
  "component_name": "dynamic_table",
  "height": "auto",
  "constraints": { "required": true },
  "additional_mfe_config": { "preset": "dokumen_boq" }
}
```

Bila field **Required**, form menolak dikirim selama isinya belum sah. Field yang disembunyikan logika form tidak menahan pengiriman.

## Konfigurasi komponen

### `dynamic_table`

Pakai salah satu:

1. **Preset** (disarankan): `{ "preset": "dokumen_boq" }`. Isi preset dikelola di halaman Kelola Preset Tabel MFE dan tersimpan di Master Data. Kode yang salah atau nonaktif menampilkan pesan, bukan tabel lain.
2. **Kolom langsung**, satu isian per kolom: `col_1` = `Nama Barang`, `col_2` = `Satuan:select:Pcs|Meter`, `col_3` = `Qty:number`, `col_4` = `Jumlah:formula:col_3*2`. Tambahkan `:disabled` di akhir untuk mengunci kolom.

| Kunci | Isi |
|---|---|
| `preset` | Kode preset |
| `title`, `subtitle` | Judul dan keterangan tabel |
| `readOnly` | `true` untuk seluruh tabel (sama dengan field disabled) |
| `readOnlyColumns`, `readOnlyGroup` | Mengunci kolom tertentu atau grup volume |
| `extraColumns` | Kolom tambahan di atas preset |
| `syncTotalToField` | Menyalin total kolom ke field lain, mis. `amount->totalNilaiPO` |
| `enableExcel`, `enableTemplate`, `templateFileName` | Tombol Excel dan nama berkas template |
| `sembunyikanKolom`, `sembunyikanKolomKosong` | Kolom yang tidak ditampilkan: selalu, atau selama semua barisnya kosong. Datanya tetap tersimpan |
| `isiData` | Mengisi kolom angka dari hasil question, mis. stok per gudang. Lihat di bawah |

Pengaturan per kolom di preset: `key`, `label`, `type` (`text`, `number`, `select`, `formula`, `status`), `required`, `readOnly`, `total`, `options`, `optionsMaster`, `masterTambahan`, `labelMaster`, `isiMaster`, `saringMaster`, `formula`, `excelAliases`, `position`, `headerBg`, `width`.

- **Pilihan dari Master Data:** `optionsMaster` berisi `slug-tabel:kolom`, mis. `Master-Vendor-UZ5rw:vendor_name`. Baris nonaktif dilewati. `options` dipakai bila Master Data tidak terbaca. `masterTambahan` (`slug-tabel:kolom:kolom label`) menambah pilihan dari master kedua, mis. selama kode lama masih dipakai. `labelMaster` menambahkan nama di teks pilihan (`kode · nama`); yang tersimpan tetap kodenya. Lebih dari 25 pilihan tampil sebagai isian yang bisa dicari, dan isi di luar daftar ditolak.
- **Kolom otomatis:** `isiMaster` di kolom pilihan mengisi kunci baris lain dari rekaman yang dipilih, mis. `{"m": "uraian_material", "u": "satuan"}`. Kunci boleh bukan kolom (mis. `gid` untuk ID gudang). Kolom tujuannya selalu terkunci, tidak perlu diisi di Excel, dan ikut kosong bila pilihannya dihapus.
- **Pilihan master yang disaring:** `saringMaster` di kolom pilihan, mis. `{"kolom": "provinsi", "dariField": "provinsiStok"}`, hanya menawarkan rekaman yang kolom itu sama dengan nilai field atau variabel proses `dariField` (huruf besar, spasi, dan awalan "Provinsi" diabaikan). Bila nilainya kosong atau tidak ada rekaman aktif yang cocok, semua pilihan tampil. Isian di luar daftar yang tersaring ditandai seperti isian di luar master. Dipakai Gudang Sumber di Cek Ketersediaan Stok T-03.
- **Angka dari question:** `isiData` mencocokkan isi kolom kunci (tanpa membedakan huruf besar) dan dihitung ulang setiap kunci berubah atau form dibuka. Yang tidak ditemukan menjadi 0; kolom di `readOnlyColumns` tidak disentuh.

  ```json
  {"question_id": 870, "dashboard_id": 93, "mode": "LIVE", "kunci": {"n": "material_code", "g": "nama_gudang"}, "isi": {"sis": "qty_stok"}}
  ```
- **Tabel hanya-baca** (`readOnly`) mengikuti nilai form, jadi bisa diisi field lain, mis. `isi_field` milik `pemilih_data` (sertakan `nama_chunks` dan `nama_2` … `nama_10`).
- **Unggah Excel di tahap lanjutan:** bila ada kolom terkunci, Excel hanya mengisi kolom yang terbuka. Baris dicocokkan dari kolom teks wajib (designator dan uraian); baris yang tidak dikenal dilewati dan disebutkan.
- **Angka di Excel:** `1.250.000` dan `12.500` dibaca ribuan; `12,5` dan `2.5` dibaca desimal.

> `key` kolom adalah kontrak data. Mengganti atau menghapus `key` membuat isi proses yang sedang berjalan tidak terbaca. Perubahan preset langsung berlaku di semua form, jadi sebaiknya hanya menambah kolom.

**Bentuk data.** Nilai disimpan sebagai teks JSON `{"g": ["Lokasi 1"], "r": [{"d": "...", "_g": [1]}]}`; `g` dan `_g` hanya ada bila grup kolom aktif. Karena batas variabel Camunda, teks dipotong per 3.600 karakter:

| Variabel | Isi |
|---|---|
| `nama` | Potongan pertama |
| `nama_chunks` | Jumlah potongan |
| `nama_2` … `nama_10` | Potongan berikutnya (paling banyak 36.000 karakter) |

Proses yang membawa tabel ke proses lain harus ikut membawa semua variabel itu.

### `doc_generator`

| Kunci | Isi |
|---|---|
| `templateCode` | `PR`, `PO`, `INVOICE`, `SURAT_JALAN`, `SURAT_PENGEMBALIAN` (pengembalian sisa material T-06, format surat jalan), atau `BA_OPNAME_GUDANG` (berita acara opname gudang T-10, mengikuti BA resmi Innanda: per gudang dan pemilik, baris per haspel, lima penanda tangan) |
| `title`, `subtitle` | Teks di form |
| `tableField` | Variabel tabel untuk rincian item. Bawaan: `dokumenBOQVendor`, `dokumenBOQ`, lalu `tabelRAB` |
| `gantiTemplate` | `ya` / `tidak` untuk tombol Ganti Template. Bawaan: tampil, kecuali `SURAT_JALAN` yang formatnya sudah resmi |
| `masterDataSlug`, `templateUrl` | Hanya bila sumber templatenya berbeda |

Template dicari berurutan: kolom `template_url` di Master Template Dokumen, `templateUrl`, lalu `templates/` di repo ini.

Nama pemberi dan yang mengetahui di surat jalan tercetak di `templates/SURAT_JALAN.docx`, bukan dari form.

Penanda di template Word ditulis `${nama}` atau `{{nama}}`:

- **Data umum:** nama variabel form, atau nama baku seperti `pr_id`, `po_id`, `no_invoice`, `project_id`, `vendor`, `tanggal_po`, `grand_total_po`, `nilai_jual`, `dpp`, `ppn`, `pph`. Padanan ke nama variabel form ada di `SUMBER` (`src/shared/isi-dokumen.ts`).
- **Rincian item:** baris tabel Word yang memuat `${uraian}`, `${designator}`, atau `${material_code}` diulang untuk setiap baris tabel. Penanda lain di baris itu: `${no}`, `${satuan}`, `${qty}`, `${harga_satuan}`, `${subtotal}`, `${keterangan}`. Penanda lain di baris item yang bukan kolom tabel (mis. `${mata_uang}` di kolom harga PO) diambil dari data proses. `${keterangan}` memakai kolom `ket`, `keterangan`, atau project pemilik baris (`prj`, tabel PR T-03V).

Data yang belum ada ditulis `-` dan disebutkan di form. SURAT_JALAN mengikuti formulir kertas.

**PR dan PO** (22 Des 2026) mengikuti format Innanda: Template Purchase Request (PR) dan contoh PO No.094. Keduanya dibuat dengan `_tools/template_pr_po.py` di vault Innanda, bukan `npm run template`.
- **PR:** kop berlogo dengan PR Nomor, Tanggal PR, dan Deskripsi PR; di bawah header Vendor, Project Terkait, Place of Delivery, PIC Penerima (keputusan workshop 9 Des); tabel 13 baris (No, Kode Material / Item, Uraian, Satuan, Qty, Keterangan); Justifikasi (Latar Belakang, Life Expectation); kotak Requested By / Verified By / Approved By; Catatan. `${tanggal_pr}` memakai `tanggalPR` bila ada, bila tidak tanggal dokumen dibuat (`tanggal_cetak`).
- **PO:** ikon logo dan alamat perusahaan; kotak VENDOR dan Place Of Delivery; Date, Currency, Delivery Date, PR Ref.; tabel 10 baris (Description Of Goods, Unit, Quantity, Unit Price, Amount); Term Of Payment, Down Payment, Remark; Subtotal, Discount, VAT, Freight Cost, Total; catatan untuk vendor; kotak Ordered / Prepared / Approved / Confirmed By. Discount dan Freight Cost tertulis 0 karena form PO belum punya isiannya.

**INVOICE** (T-09 Proses Invoice, 19 Des 2026) mengikuti contoh tagihan Innanda ke Fiberstar: halaman 1 Surat Permohonan Pembayaran, halaman 2 Kwitansi, dengan nomor urut yang sama: permohonan `001/IIN-PP/…`, kwitansi `001/IIN-KWT/…`, invoice `001/IIN-INV/…` (`no_invoice`). Faktur pajak tetap dari Coretax. Penanda: `noSuratPermohonan`, `nomorKwitansi`, `penerimaTagihan`, `alamatPenerimaTagihan`, `namaProject`, `keteranganPekerjaanInvoice`, `po_id`, `wilayahProject`, `tagihanPokokTeks`, `tagihanPpnTeks`, `tagihanPphTeks`, `tarifPph` (2,65% atau 4%, dipilih Finance), `nilaiTagihanTeks`, `terbilangTagihan`, `tanggal_invoice`. Nilai dan terbilang disiapkan skrip T-09 saat Finance menyetujui. Template dibuat dengan `_tools/template_invoice.py` di vault Innanda, bukan `npm run template`.

**INVOICE untuk Telkom** memakai `INVOICE_TELKOM.docx` (`template_invoice.py <keluaran> --telkom`), dipilih otomatis bila `provider` diawali "Telkom". Isinya surat permohonan, kwitansi, dan halaman Invoice: `nomorKHS`, `tabelAmandemenKHS` (satu baris per amandemen), `nomorSPK`, `tanggalSP`, `nomorAmandemenSP`, `tanggalAmandemenSP`, `nomorBAST`, `tanggalBAST`, `dpp`, dan `totalDenganPpnTeks` (nilai BAST + PPN, dihitung di `lengkapiInvoice`). Penanda `${namaTabel.kolom}` mengulang barisnya per baris tabel form; `${namaTabel.no}` adalah nomor urut.

**Cetak / PDF:** template yang memuat gambar (mis. logo) dicetak mengikuti format Word-nya; template tanpa gambar dicetak polos. Semua dokumen berukuran A4 portrait.

**Satu halaman:** tabel item yang teks alternatifnya di Word berisi `satu-halaman; baris:25` (SURAT_JALAN) ditambah baris kosong sampai 25. Bila isinya banyak, baris kosong dikurangi, baris dirapatkan, lalu huruf tabel dikecilkan sampai 6 pt supaya tetap satu halaman, sekitar 71 barang bernama satu baris. Lewat dari itu data tetap ditulis semua dan form memberi peringatan.

### `pemilih_data`

| Kunci | Isi |
|---|---|
| `tabel` | Nama Database Table. API-nya hanya untuk Owner/Admin SOP |
| `question_id`, `dashboard_id`, `parameter` | Pengganti `tabel` supaya anggota biasa bisa membaca: question di dashboard yang terbuka untuk mereka |
| `mode` | `LIVE` bila question membaca Database Table, karena tabelnya hanya ada di skema Live |
| `kolom_nilai`, `kolom_label` | Kolom yang disimpan, dan teks pilihan mis. `{kode} · {nama}` |
| `kolom_info`, `judul_kolom` | Rincian baris terpilih dan judulnya |
| `filter`, `kecualikan_terisi` | Saringan, mis. `{"status": "DRAFT"}`, dan kolom yang harus masih kosong |
| `isi_field` | Field form yang ikut diisi, mis. `{"namaProject": "nama"}` |
| `urut`, `urutan`, `placeholder`, `pesan_kosong`, `hanya_baca`, `tanpa_label` | Urutan dan tampilan |

### `dashboard_viewer`

| Kunci | Isi |
|---|---|
| `dashboard_id` | ID dashboard di Studio (wajib) |
| `judul`, `deskripsi`, `tanpa_judul` | Teks pembuka; `tanpa_judul` = `ya` bila judul sudah ada di External Page |
| `baris_awal` | 10, 20, 50, atau 100 |
| `filter_periode`, `periode_awal` | `tidak` untuk menyembunyikan filter waktu; pilihan awal mis. `bulan_ini` |
| `param_dari`, `param_sampai` | Nama parameter tanggal (bawaan `tgl_dari`, `tgl_sampai`) |

Susunan kartu dan query tetap diatur di Studio. Filter waktu dikirim ke setiap question; query memakainya lewat blok opsional, misalnya:

```sql
[[AND c.start_time_ >= CAST({{tgl_dari}} AS date)]] [[AND c.start_time_ < CAST({{tgl_sampai}} AS date) + 1]]
```

`history_viewer` dan `table_preset_builder` tidak memerlukan konfigurasi.

## Pengembangan

Perlu Node.js 24.

```bash
npm install
npm run dev        # http://localhost:3099, pratinjau semua komponen dengan data rekaan
npm run periksa    # pemeriksaan tipe dan uji logika (uji/)
npm run build      # hasil ke docs/
```

Pratinjau memakai form sungguhan (react-hook-form) dan API rekaan. Tambahan di alamat: `?k=<komponen>`, `&gelap` untuk mode gelap, `&api=gagal` untuk melihat pesan saat server gagal.

```
src/
  mfe/               field form
  external-pages/    halaman khusus
  shared/            dipakai bersama:
    konfigurasi.ts     nilai yang berbeda per workspace (ID, slug Master Data)
    sesi.ts            token, workspace, dan mode Test/Live
    masterdata.ts      membaca Master Data dan preset
    laporan.ts         API laporan untuk dashboard dan pemilih data
    tabel.ts           hitungan, potongan variabel, pencocokan Excel
    angka.ts           membaca angka format Indonesia
    isi-dokumen.ts     mengisi template Word
    satu-halaman.ts    menjaga surat jalan tetap satu halaman
    cetak.ts           menggambar dokumen Word di jendela cetak
    versi.ts           mengenali halaman yang masih memakai rilis lama
    tema.ts            warna, tombol, kotak pesan, kotak tabel bergulir
    useSesi.ts, useTinggi.ts   menunggu token; tinggi mengikuti isi
  pratinjau/         halaman contoh lokal
templates/           template Word; dibuat dari _tools/ di vault Innanda (lihat bagian doc_generator)
scripts/rilis.mjs    merapikan docs/ setelah build
uji/                 uji logika; uji/acuan/ = hasil cetak PR, PO, INVOICE yang tidak boleh berubah
docs/                hasil build, jangan diedit manual
```

### Menambah komponen

1. Buat file di `src/mfe/` atau `src/external-pages/` dengan default export. Props yang diterima: `item` (konfigurasi field), `props.form` (form), dan `alurkerjaParams` (token, workspace).
2. Daftarkan di `exposes` pada `webpack.config.js`, nama `snake_case`.
3. Tambahkan ke `src/pratinjau/index.jsx` supaya bisa dilihat lokal.
4. Pakai `WARNA`, `tombol()`, dan `kotakPesan()` dari `shared/tema.ts`, serta `ambilApi()` dari `shared/sesi.ts`.
5. Pasang `ref={useTinggi()}` di elemen terluar. AlurKerja membungkus komponen dengan tinggi tetap dan memotong isi yang lebih panjang; ref ini membuat pembungkusnya mengikuti isi.
6. Bungkus tabel dengan `<div className="inn-gulir">` supaya kepala kolom dan bilah gulirnya selalu terlihat.

### Warna

Biru mengikuti warna resmi AlurKerja: `#226ABE`, `#297FE4`, `#3F97FF`, `#EDF9FF`. Permukaan, teks, dan garis mengikuti tema App, termasuk mode gelap. Semua warna diatur di `src/shared/tema.ts`; jangan menulis kode warna di komponen. Urutan warna grafik sudah diuji untuk buta warna, jadi uji ulang bila diganti.

## Rilis

```bash
npm run periksa
npm run build
git add -A && git commit -m "..."
git push origin main
```

GitHub Pages menyajikan versi baru dalam 1–2 menit. Semua form di AlurKerja memakai alamat yang sama, jadi perubahan langsung berlaku tanpa deploy ulang BPMN.

- **Tab yang sudah terbuka tetap memakai kode lama** sampai halaman dimuat ulang (Ctrl + F5), padahal berkas template yang diunduhnya sudah baru. `doc_generator` mengenalinya dengan membandingkan versinya dengan `docs/rilis.json`, lalu meminta pengguna memuat ulang.
- Cache `remoteEntry.js` bertahan sekitar 10 menit. Karena itu `docs/` menyimpan berkas dari 3 rilis terakhir (`docs/rilis.json`), supaya form yang memakai cache lama tetap termuat.
- Untuk kembali ke versi sebelumnya: `git revert` commit rilisnya, lalu push.

## Pindah workspace atau hosting

1. Tambahkan workspace baru di `src/shared/konfigurasi.ts`: ID workspace, slug Master Preset, dan slug Master Template Dokumen.
2. Sesuaikan `optionsMaster` di preset, karena slug Master Data berbeda di tiap workspace.
3. Bila hosting berganti, ubah `url` dan `mfe_url` di form dan External Page, serta `template_url` di Master Template Dokumen. Template bawaan mengikuti lokasi `remoteEntry.js` secara otomatis.

## Keamanan

- Data diambil dengan token pengguna yang sedang login, jadi hak akses mengikuti AlurKerja. Token tidak disimpan atau dicatat.
- Repo ini publik. Jangan menulis token, kata sandi, email, atau data asli di kode, contoh, maupun pesan commit.
- Komponen berjalan dengan akses pengguna, jadi siapa pun yang bisa push ke `main` ikut menentukan kode yang berjalan di AlurKerja. Untuk production, gunakan hosting dan repo milik Javan.

## Batasan yang diketahui

- API laporan (`/api/v1/report/...`) adalah API yang dipakai App sendiri dan belum didokumentasikan, jadi bisa berubah.
- Proses dengan cabang paralel hanya menampilkan satu langkah terakhir di halaman riwayat.
- Folder `addons/innanda-opname-table/` (metadata addon) tidak ada di repo ini. Bila jalur addon masih dipakai, samakan `views/dist`-nya dengan `docs/`.
