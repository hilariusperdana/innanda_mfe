import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useForm } from 'react-hook-form';
import { BOQ, pasangApiContoh, VAR_PO } from './data-contoh';
import DynamicTableField from '../mfe/DynamicTableField';
import DocGeneratorField from '../mfe/DocGeneratorField';
import DokumenBoqField from '../mfe/DokumenBoqField';
import OpnameTableField from '../mfe/OpnameTableField';
import PemilihData from '../mfe/pemilih-data/PemilihData';
import Dashboard from '../external-pages/dashboard/Dashboard';
import HistoryViewerPage from '../external-pages/HistoryViewerPage';
import TablePresetBuilderPage from '../external-pages/TablePresetBuilderPage';

pasangApiContoh();
const params = new URLSearchParams(window.location.search);
if (params.has('gelap')) document.documentElement.classList.add('dark');
const alurkerjaParams = { token: 'contoh', activeTenant: 'innandadev' };

// Form sungguhan (react-hook-form, sama dengan App) supaya aturan wajib isi dan nilai terkirim bisa dilihat.
function DalamForm({ Komponen, nama, config, awal = {}, wajib = true, baca = false }) {
  const form = useForm({ defaultValues: awal });
  const [terkirim, setTerkirim] = useState('');
  const item = { name: nama, label: { id: 'Field contoh' }, disabled: baca, constraints: { required: wajib }, additional_mfe_config: config };
  return (
    <form onSubmit={form.handleSubmit((v) => setTerkirim(`Terkirim: ${JSON.stringify(v, null, 1)}`), (e) => setTerkirim(`Ditolak: ${Object.entries(e).map(([k, v]) => `${k}: ${v.message}`).join('; ')}`))}>
      {/* Sama dengan App: pembungkus bertinggi tetap 500px. */}
      <div style={{ height: '500px', width: '100%' }}><Komponen item={item} props={{ form, item }} alurkerjaParams={alurkerjaParams} /></div>
      <p><button type="submit">Kirim (contoh)</button></p>
      {terkirim && <pre id="hasil">{terkirim}</pre>}
    </form>
  );
}

const boq = JSON.stringify(BOQ);
const halaman = {
  boq: ['Tabel BOQ', () => <DalamForm Komponen={DynamicTableField} nama="dokumenBOQ" config={{ preset: 'dokumen_boq' }} />],
  logistik: ['Tabel logistik', () => <DalamForm Komponen={DynamicTableField} nama="dokumenBOQ" config={{ preset: 'dokumen_boq_logistik' }} awal={{ dokumenBOQ: boq }} />],
  po: ['Tabel PO', () => <DalamForm Komponen={DynamicTableField} nama="dokumenBOQVendor" config={{ preset: 'dokumen_boq_po' }} awal={{ dokumenBOQVendor: VAR_PO.dokumenBOQVendor }} />],
  opname: ['Tabel opname', () => <DalamForm Komponen={DynamicTableField} nama="opname" config={{ preset: 'opname_bali' }} />],
  kustom: ['Tabel kolom sendiri', () => <DalamForm Komponen={DynamicTableField} nama="kustom" config={{ title: 'Surat jalan', col_1: 'Nama Barang', col_2: 'Satuan:select:Pcs|Meter', col_3: 'Qty:number', col_4: 'Harga:number', col_5: 'Jumlah:formula:col_3*col_4' }} />],
  salah: ['Preset salah ketik', () => <DalamForm Komponen={DynamicTableField} nama="salah" config={{ preset: 'dokumen_bog' }} />],
  dokumen: ['Generator dokumen', () => <DalamForm Komponen={DocGeneratorField} nama="docGeneratorPO" config={{ templateCode: 'PO' }} awal={VAR_PO} wajib={false} />],
  pemilih: ['Pemilih data', () => <DalamForm Komponen={PemilihData} nama="project_id" config={{ tabel: 'contoh_project', kolom_nilai: 'kode', kolom_label: '{kode} · {nama}', kolom_info: ['nomor_kontrak', 'nilai'], isi_field: { namaProject: 'nama' } }} />],
  boq_lama: ['BOQ versi awal', () => <DalamForm Komponen={DokumenBoqField} nama="dokumenBOQ" config={{}} />],
  opname_lama: ['Opname versi awal', () => <DalamForm Komponen={OpnameTableField} nama="opname" config={{}} />],
  dashboard: ['Dashboard', () => <Dashboard item={{ additional_mfe_config: { dashboard_id: '1', deskripsi: 'Semua data di halaman ini rekaan.' } }} alurkerjaParams={alurkerjaParams} />],
  riwayat: ['Riwayat', () => <HistoryViewerPage alurkerjaParams={alurkerjaParams} />],
  preset: ['Kelola preset', () => <TablePresetBuilderPage alurkerjaParams={alurkerjaParams} />],
};

const pilih = halaman[params.get('k')] ? params.get('k') : 'boq';
const Isi = halaman[pilih][1];
const alamat = (k) => `?k=${k}${params.has('gelap') ? '&gelap' : ''}`;
createRoot(document.getElementById('root')).render(
  <>
    <nav aria-label="Komponen">
      {Object.entries(halaman).map(([k, [nama]]) => <a key={k} href={alamat(k)} aria-current={k === pilih ? 'page' : undefined}>{nama}</a>)}
      <a href={`?k=${pilih}${params.has('gelap') ? '' : '&gelap'}`}>{params.has('gelap') ? 'Mode terang' : 'Mode gelap'}</a>
    </nav>
    <Isi />
  </>,
);
