import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buatKlienLaporan } from '../../shared/laporan';
import { angka, keAngka, keteranganKosong, urutanKolom } from './data';
import { Bagian, Batang } from './Grafik';
import Tabel from './Tabel';
import Periode, { hitungPeriode, JENIS_SAH } from './Periode';
import BatasGalat from '../../shared/BatasGalat';
import { pasangTema } from '../../shared/tema';
import { useTinggi } from '../../shared/useTinggi';
import { muatUlangSesi, useJagaSesi } from '../../shared/useSesi';
import { tokenKedaluwarsa } from '../../shared/sesi';
import { CSS } from './styles';

pasangTema();

// Preview dibuka dari modal; dimuat terpisah supaya dashboard awal lebih ringan.
const ProjectPreviewPage = React.lazy(() => import('../ProjectPreviewPage'));
const SurveyPreviewPage = React.lazy(() => import('../SurveyPreviewPage'));
const DetailPrPoPage = React.lazy(() => import('../DetailPrPoPage'));
const KursManualPage = React.lazy(() => import('../KursManualPage'));

const JUMLAH = 'Jumlah_Data'; // pembatas baris di query; di sini diganti halaman dan dropdown
const tanpaNomor = (t) => t.replace(/^\d+(\.\w+)*\s+/, '');
const PREVIEW_ITEM = {
  additional_mfe_config: {
    dashboard_id: '97', q_summary: '879', q_survey: '880', q_docs: '881', q_boq: '882', q_proses: '883', judul: 'Preview Project',
  },
};
const SURVEY_PREVIEW_ITEM = {
  additional_mfe_config: {
    dashboard_id: '97', q_survey: '884', q_docs: '885', judul: 'Preview Survey',
  },
};
const PR_PREVIEW_ITEM = {
  additional_mfe_config: {
    dashboard_id: '97', q_summary: '908', q_material: '909', q_docs: '910', q_proses: '911', jenis: 'PR', judul: 'Preview PR',
  },
};
const PO_PREVIEW_ITEM = {
  additional_mfe_config: {
    dashboard_id: '97', q_summary: '912', q_material: '913', q_docs: '914', q_proses: '915', jenis: 'PO', judul: 'Preview PO',
  },
};
const INVOICE_PREVIEW_ITEM = {
  additional_mfe_config: {
    dashboard_id: '97', q_summary: '921', q_material: '922', q_docs: '923', q_proses: '924', jenis: 'INVOICE', judul: 'Preview Invoice',
  },
};

const ambilConfig = (item) => {
  const c = item?.additional_mfe_config || item?.edit_tabs?.mfeConfig?.additional_mfe_config || {};
  return c.additional_mfe_config && typeof c.additional_mfe_config === 'object' ? c.additional_mfe_config : c;
};

function Kosong({ judul, pesan, onRetry }) {
  return (
    <div className="dbx-kosong">
      <b>{judul}</b>{pesan}
      {onRetry && <div style={{ marginTop: 10 }}><button type="button" className="dbx-tombol" onClick={onRetry}>Coba lagi</button></div>}
    </div>
  );
}

function Isi({ q, hasil, baris, klik, tip, judul, adaPeriode, klikProject, klikSurvey, klikPr, klikPo, klikInvoice, onRetry }) {
  const cfg = q.chart_config || {};
  if (hasil.galat) return <Kosong judul="Data belum bisa ditampilkan" pesan={hasil.galat} onRetry={onRetry} />;
  const kolom = urutanKolom(q.query, hasil.baris);
  const desimal = cfg.value_format?.decimals;
  if (q.visualization_type === 'number') {
    const n = keAngka(hasil.baris[0]?.[cfg.value_column || kolom[0]]);
    const satuan = (q.title.match(/\((Rp|hari)\)\s*$/) || [])[1];
    const isiNilai = `${satuan === 'Rp' ? 'Rp' : ''}${angka(n ?? 0, desimal)}${satuan === 'hari' ? ' hari' : ''}`;
    if (klik) {
      return <button type="button" className="dbx-nilai dbx-nilai-klik" data-nol={!n} onClick={() => klik(hasil.baris[0] || {}, isiNilai)} title="Klik untuk melihat rincian">{isiNilai}</button>;
    }
    return <div className="dbx-nilai" data-nol={!n}>{isiNilai}</div>;
  }
  const kosong = keteranganKosong(hasil.baris, kolom);
  if (kosong) return <Kosong {...kosong} judul={adaPeriode ? 'Tidak ada data pada periode ini' : kosong.judul} pesan={adaPeriode ? 'Coba periode lain, atau pilih Semua waktu.' : kosong.pesan} />;
  // Grafik yang semua nilainya nol tidak menyampaikan apa-apa.
  const grafik = ['bar', 'line', 'area', 'pie', 'funnel'].includes(q.visualization_type);
  const kolomNilai = ['pie', 'funnel'].includes(q.visualization_type) ? (cfg.value_column || kolom[1]) : (cfg.y_axis || [kolom[1]])[0];
  if (grafik && hasil.baris.every((b) => !keAngka(b[kolomNilai]))) return <Kosong judul={adaPeriode ? 'Tidak ada data pada periode ini' : 'Belum ada data'} pesan={adaPeriode ? 'Coba periode lain, atau pilih Semua waktu.' : ''} />;
  if (['bar', 'line', 'area'].includes(q.visualization_type)) {
    return <Batang baris={hasil.baris} kolomLabel={cfg.x_axis || kolom[0]} kolomNilai={(cfg.y_axis || [kolom[1]])[0]} desimal={desimal} klik={klik} tip={tip} />;
  }
  if (['pie', 'funnel'].includes(q.visualization_type)) {
    return <Bagian baris={hasil.baris} kolomLabel={cfg.label_column || kolom[0]} kolomNilai={cfg.value_column || kolom[1]} tip={tip} klik={klik} jenis={q.visualization_type} />;
  }
  return <Tabel judul={judul} kolom={kolom} baris={hasil.baris} awal={baris} onProjectClick={klikProject} onSurveyClick={klikSurvey} onPrClick={klikPr} onPoClick={klikPo} onInvoiceClick={klikInvoice} />;
}

function Saringan({ p, nilai, ubah, klien, dashId }) {
  const [opsi, setOpsi] = useState(null);
  const f = p.field_filter;
  useEffect(() => {
    if (f?.source?.kind === 'custom_list') setOpsi(f.source.options || []);
    else if (f?.source?.kind === 'question') {
      klien.jalankan(f.source.question_id, [], dashId).then((b) => setOpsi(b.map((r) => String(r[f.source.value_column])).map((v) => ({ label: v, value: v })))).catch(() => setOpsi(null));
    }
  }, [klien, dashId, p.name]);
  const label = p.filter_label || p.name.replace(/_/g, ' ');
  return (
    <label className="dbx-isian">{label}
      {opsi ? (
        <select className="dbx-kolom" value={nilai} onChange={(e) => ubah(e.target.value)}>
          <option value="">Semua</option>
          {opsi.map((o) => <option key={o.value} value={o.value}>{o.label || o.value}</option>)}
        </select>
      ) : <input className="dbx-kolom" type={p.type === 'number' ? 'number' : p.type === 'date' ? 'date' : 'text'} value={nilai} onChange={(e) => ubah(e.target.value)} />}
    </label>
  );
}

function Rincian({ buka, tutup, klikProject, klikSurvey, klikPr, klikPo, klikInvoice }) {
  const ref = useRef(null);
  useEffect(() => { const d = ref.current; if (buka && !d.open) d.showModal(); if (!buka && d.open) d.close(); }, [buka]);
  return (
    <dialog ref={ref} className="dbx-panel" onClose={tutup} onClick={(e) => e.target === ref.current && tutup()} aria-label={buka?.judul}>
      {buka && (
        <>
          <div className="dbx-judul"><div><h3>{buka.judul}</h3><p>{buka.nilai}</p></div><button type="button" className="dbx-tombol" onClick={tutup}>Tutup</button></div>
          {buka.galat ? <Kosong judul="Rincian belum bisa ditampilkan" pesan={buka.galat} />
            : !buka.hasil ? <div className="dbx-rangka" aria-label="Memuat rincian" />
              : buka.hasil.length ? <Tabel judul={buka.judul} kolom={buka.kolom} baris={buka.hasil} onProjectClick={klikProject} onSurveyClick={klikSurvey} onPrClick={klikPr} onPoClick={klikPo} onInvoiceClick={klikInvoice} />
                : <Kosong judul="Tidak ada rincian" pesan="Tidak ada data untuk pilihan ini." />}
        </>
      )}
    </dialog>
  );
}

export default function Dashboard({ item, props, alurkerjaParams }) {
  const kunciConfig = JSON.stringify(ambilConfig(item || props?.item)); // App bisa mengirim objek baru dengan isi yang sama
  const config = useMemo(() => JSON.parse(kunciConfig), [kunciConfig]);
  const params = alurkerjaParams || {};
  useJagaSesi({ alurkerjaParams: params });
  const klien = useMemo(() => buatKlienLaporan({ alurkerjaParams: params }, config), [params.token, params.activeTenant, config]);
  const dashId = config.dashboard_id;
  const akar = useTinggi();
  const freshRef = useRef(false);
  const [dash, setDash] = useState(null);
  const [galat, setGalat] = useState(null);
  const [tab, setTab] = useState(null);
  const [hasil, setHasil] = useState({});
  const [muat, setMuat] = useState({});
  const [saring, setSaring] = useState({});
  const [waktu, setWaktu] = useState(null);
  const [mode, setMode] = useState(() => klien.mode());
  const [versi, setVersi] = useState(0);
  const [tip, setTip] = useState(null);
  const [buka, setBuka] = useState(null);
  const [previewProject, setPreviewProject] = useState(null);
  const [previewSurvey, setPreviewSurvey] = useState(null);
  const [previewPr, setPreviewPr] = useState(null);
  const [previewPo, setPreviewPo] = useState(null);
  const [previewInvoice, setPreviewInvoice] = useState(null);
  const pDari = config.param_dari || 'tgl_dari', pSampai = config.param_sampai || 'tgl_sampai';
  const pakaiPeriode = config.filter_periode !== 'tidak';
  const kunciPeriode = `dbx-periode:${dashId}`;
  const [periode, setPeriode] = useState(() => { try { const s = JSON.parse(window.localStorage.getItem(kunciPeriode)); if (JENIS_SAH.includes(s?.jenis)) return s; } catch { /* abaikan */ } return { jenis: config.periode_awal || 'semua' }; });
  useEffect(() => { try { window.localStorage.setItem(kunciPeriode, JSON.stringify(periode)); } catch { /* abaikan */ } }, [kunciPeriode, periode]);
  const rentang = useMemo(() => (pakaiPeriode ? hitungPeriode(periode) : null), [pakaiPeriode, periode]);
  const kunciRentang = rentang ? `${rentang.dari}|${rentang.sampai}` : '';
  const [rentangAktif, setRentangAktif] = useState(kunciRentang);
  useEffect(() => { const t = setTimeout(() => setRentangAktif(kunciRentang), 400); return () => clearTimeout(t); }, [kunciRentang]); // tunggu isian selesai
  const nilaiPeriode = useMemo(() => { if (!rentangAktif) return {}; const [d, s2] = rentangAktif.split('|'); return { [pDari]: d, [pSampai]: s2 }; }, [rentangAktif, pDari, pSampai]);

  // Ikuti tombol Test/Live di App tanpa perlu memuat ulang halaman.
  useEffect(() => { const t = setInterval(() => setMode(klien.mode()), 1500); return () => clearInterval(t); }, [klien]);

  // Komponen lain di halaman yang sama (mis. pindah buku) bisa meminta kartu saldo dimuat ulang.
  const segarkan = useCallback(() => { freshRef.current = true; setVersi((v) => v + 1); }, []);
  useEffect(() => {
    const muatUlang = () => segarkan();
    window.addEventListener('innanda_pindah_buku_updated', muatUlang);
    return () => window.removeEventListener('innanda_pindah_buku_updated', muatUlang);
  }, [segarkan]);

  useEffect(() => {
    if (!previewProject && !previewSurvey && !previewPr && !previewPo && !previewInvoice) return undefined;
    const h = (e) => { if (e.key === 'Escape') { setPreviewProject(null); setPreviewSurvey(null); setPreviewPr(null); setPreviewPo(null); setPreviewInvoice(null); } };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [previewProject, previewSurvey, previewPr, previewPo, previewInvoice]);

  useEffect(() => {
    if (!dashId) { setGalat({ jenis: 'konfigurasi', pesan: 'dashboard_id belum diisi di konfigurasi komponen.' }); return undefined; }
    if (!params.token) return undefined; // App mengirim token sesaat setelah komponen tampil
    let aktif = true;
    setGalat(null);
    klien.dashboard(dashId, { segarkan: freshRef.current }).then((d) => { if (!aktif) return; setDash(d); setTab((t) => t || d.layout_config?.tabs?.[0]?.id || 'semua'); })
      .catch((e) => { freshRef.current = false; if (!aktif) return; if (e.jenis === 'sesi' && tokenKedaluwarsa(params.token)) muatUlangSesi(); setGalat({ jenis: e.jenis, pesan: e.message }); });
    return () => { aktif = false; };
  }, [klien, dashId, versi]);

  const pertanyaan = useMemo(() => Object.fromEntries((dash?.questions || []).map((q) => [q.id, q])), [dash]);
  const tabs = dash?.layout_config?.tabs || [];
  const kartu = useMemo(() => (dash?.dashboard_items || [])
    .filter((i) => i.type === 'question' && pertanyaan[i.question_id] && (!tabs.length || (tabs.some((t) => t.id === i.tab) ? i.tab : tabs[0].id) === tab))
    .sort((a, b) => a.y - b.y || a.x - b.x), [dash, tab, pertanyaan]);
  const saringan = useMemo(() => {
    const m = new Map();
    for (const k of kartu) for (const p of pertanyaan[k.question_id].parameters || []) if (p.name !== JUMLAH && p.name !== pDari && p.name !== pSampai && !p.name.startsWith('__') && !m.has(p.name)) m.set(p.name, p);
    return [...m.values()];
  }, [kartu, pertanyaan]);

  const parameter = useCallback((q, tambahan = {}) => [...(q.parameters || []), ...Object.keys(tambahan).filter((n) => !(q.parameters || []).some((p) => p.name === n)).map((name) => ({ name }))]
    .map((p) => ({ name: p.name, default_value: p.name === JUMLAH ? 'Semua' : String(tambahan[p.name] ?? saring[p.name] ?? p.default_value ?? '') }))
    .filter((p) => p.default_value !== ''), [saring]);

  useEffect(() => {
    if (!kartu.length) return undefined;
    let aktif = true;
    const ids = [...new Set(kartu.map((k) => k.question_id))];
    setMuat(Object.fromEntries(ids.map((i) => [i, true])));
    Promise.all(ids.map((id) => klien.jalankan(id, parameter(pertanyaan[id], nilaiPeriode), dashId, { segarkan: freshRef.current })
      .then((b) => ({ baris: b }), (e) => {
        if (aktif && e.jenis === 'sesi') {
          setGalat({ jenis: 'sesi', pesan: e.message });
          if (tokenKedaluwarsa(params.token)) muatUlangSesi();
        }
        return { baris: [], galat: e.message };
      })
      .then((h) => { if (!aktif) return; setHasil((s) => ({ ...s, [id]: h })); setMuat((s) => ({ ...s, [id]: false })); })))
      .then(() => { if (aktif) { freshRef.current = false; setWaktu(new Date()); } });
    return () => { aktif = false; };
  }, [kartu, klien, parameter, mode, nilaiPeriode, versi]);

  const tampilTip = useCallback((isi, x, y) => {
    if (!isi) { setTip(null); return; }
    const a = akar.current.getBoundingClientRect();
    setTip({ ...isi, kiri: Math.min(x - a.left + 14, a.width - 200), atas: y - a.top + 16 });
  }, []);

  const bukaRincian = (k, q) => (barisAsli, nama) => {
    const isi = {};
    for (const [kol, par] of Object.entries(k.drill_down.param_map || {})) if (kol in barisAsli) isi[par] = barisAsli[kol];
    const rinci = pertanyaan[k.drill_down.question_id];
    const dasar = { judul: tanpaNomor(q.title), nilai: nama };
    setTip(null); setBuka(dasar);
    klien.jalankan(k.drill_down.question_id, parameter(rinci || {}, { ...nilaiPeriode, ...isi }), dashId)
      .then((b) => setBuka({ ...dasar, hasil: b, kolom: urutanKolom(rinci?.query, b) }), (e) => {
        if (e.jenis === 'sesi' && tokenKedaluwarsa(params.token)) muatUlangSesi();
        setBuka({ ...dasar, galat: e.message });
      });
  };

  const ukuran = [10, 20, 50, 100].includes(Number(config.baris_awal)) ? Number(config.baris_awal) : 10;
  return (
    <div className="dbx" ref={akar}>
      <style>{CSS}</style>
      <header className="dbx-kepala">
        <div>{config.tanpa_judul !== 'ya' && <h2>{config.judul || dash?.name || 'Dashboard'}</h2>}{config.deskripsi && <p>{config.deskripsi}</p>}</div>
        <div className="dbx-alat">
          <span className="dbx-mode" data-live={mode !== 'TEST'}>{mode === 'TEST' ? 'Data uji (Test)' : 'Data Live'}</span>
          {waktu && <span>Diperbarui {waktu.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</span>}
          <button type="button" className="dbx-tombol" onClick={segarkan}>Perbarui</button>
        </div>
      </header>
      {galat && (
        <div className="dbx-galat" role="alert"><span>{galat.pesan}</span>
          {galat.jenis !== 'konfigurasi' && <button type="button" className="dbx-tombol" onClick={() => (galat.jenis === 'sesi' ? window.location.reload() : segarkan())}>{galat.jenis === 'sesi' ? 'Muat ulang halaman' : 'Coba lagi'}</button>}
        </div>
      )}
      {!dash && !galat && <div className="dbx-rangka" aria-label="Memuat dashboard" />}
      {(pakaiPeriode || saringan.length > 0) && (
        <div className="dbx-saring">{pakaiPeriode && <Periode nilai={periode} ubah={setPeriode} rentang={rentang} />}{saringan.map((p) => <Saringan key={p.name} p={p} klien={klien} dashId={dashId} nilai={saring[p.name] ?? p.default_value ?? ''} ubah={(v) => setSaring((s) => ({ ...s, [p.name]: v }))} />)}</div>
      )}
      {tabs.length > 1 && (
        <div className="dbx-tab" role="tablist">
          {tabs.map((t) => <button key={t.id} type="button" role="tab" aria-selected={t.id === tab} onClick={() => setTab(t.id)}>{t.name}</button>)}
        </div>
      )}
      <div className="dbx-grid" role="tabpanel">
        {kartu.map((k) => {
          const q = pertanyaan[k.question_id], h = hasil[q.id];
          const angkaSaja = q.visualization_type === 'number';
          const judul = angkaSaja ? tanpaNomor(q.title).replace(/\s*\((Rp|hari)\)\s*$/, '') : tanpaNomor(q.title);
          return (
            <section key={k.i} className="dbx-kartu" data-jenis={q.visualization_type} data-muat={!!(muat[q.id] && h)} style={{ '--lebar': k.w }} aria-label={judul}>
              <div className="dbx-judul"><div><h3>{judul}</h3>{q.description && <p>{q.description}</p>}</div></div>
              {h ? <Isi q={q} hasil={h} baris={ukuran} judul={judul} adaPeriode={!!rentangAktif} tip={tampilTip} klik={k.drill_down?.question_id ? bukaRincian(k, q) : null} klikProject={setPreviewProject} klikSurvey={setPreviewSurvey} klikPr={setPreviewPr} klikPo={setPreviewPo} klikInvoice={setPreviewInvoice} onRetry={segarkan} /> : <div className="dbx-rangka" aria-label="Memuat data" />}
            </section>
          );
        })}
      </div>
      {config.komponen_tambahan === 'kurs_manual' && tab === (config.tab_kurs_manual || 't2') && (
        <React.Suspense fallback={<div className="dbx-kosong" role="status">Memuat panel kurs…</div>}>
          <BatasGalat judul="Panel update kurs gagal ditampilkan">
            <KursManualPage alurkerjaParams={params} item={{ additional_mfe_config: { judul: config.judul_kurs || 'Update Kurs Manual', inline: true } }} inline />
          </BatasGalat>
        </React.Suspense>
      )}
      {tip && <div className="dbx-tip" role="status" style={{ left: tip.kiri, top: tip.atas }}><b>{tip.nilai}</b><span>{tip.nama}{tip.catatan ? ` · ${tip.catatan}` : ''}</span></div>}
      <Rincian buka={buka} tutup={() => setBuka(null)} klikProject={setPreviewProject} klikSurvey={setPreviewSurvey} klikPr={setPreviewPr} klikPo={setPreviewPo} klikInvoice={setPreviewInvoice} />
      {previewProject && (
        <div
          role="dialog" aria-modal="true" aria-label={`Preview Project ${previewProject}`}
          onClick={() => setPreviewProject(null)}
          style={{ position: 'fixed', inset: 0, zIndex: 9998, background: 'rgba(0,0,0,.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: 'min(1120px, 100%)', maxHeight: '92vh', display: 'flex', flexDirection: 'column', background: 'var(--kartu)', border: '1px solid var(--garis)', borderRadius: 14, overflow: 'hidden', boxShadow: '0 18px 60px rgba(0,0,0,.3)' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '12px 18px', borderBottom: '1px solid var(--garis)' }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 600 }}>Preview Project</div>
                <div style={{ fontSize: 12, color: 'var(--redup)' }}>{previewProject}</div>
              </div>
              <button type="button" className="dbx-tombol" onClick={() => setPreviewProject(null)}>Tutup</button>
            </div>
            <div style={{ overflow: 'auto', padding: 16, background: 'var(--halus)' }}>
              <React.Suspense fallback={<div className="dbx-kosong" role="status">Memuat preview project…</div>}>
                <BatasGalat judul="Preview project gagal ditampilkan">
                  <ProjectPreviewPage alurkerjaParams={params} item={PREVIEW_ITEM} projectId={previewProject} inline />
                </BatasGalat>
              </React.Suspense>
            </div>
          </div>
        </div>
      )}
      {previewSurvey && (
        <div
          role="dialog" aria-modal="true" aria-label={`Preview Survey ${previewSurvey}`}
          onClick={() => setPreviewSurvey(null)}
          style={{ position: 'fixed', inset: 0, zIndex: 9998, background: 'rgba(0,0,0,.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: 'min(1120px, 100%)', maxHeight: '92vh', display: 'flex', flexDirection: 'column', background: 'var(--kartu)', border: '1px solid var(--garis)', borderRadius: 14, overflow: 'hidden', boxShadow: '0 18px 60px rgba(0,0,0,.3)' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '12px 18px', borderBottom: '1px solid var(--garis)' }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 600 }}>Preview Survey</div>
                <div style={{ fontSize: 12, color: 'var(--redup)' }}>{previewSurvey}</div>
              </div>
              <button type="button" className="dbx-tombol" onClick={() => setPreviewSurvey(null)}>Tutup</button>
            </div>
            <div style={{ overflow: 'auto', padding: 16, background: 'var(--halus)' }}>
              <React.Suspense fallback={<div className="dbx-kosong" role="status">Memuat preview survey…</div>}>
                <BatasGalat judul="Preview survey gagal ditampilkan">
                  <SurveyPreviewPage alurkerjaParams={params} item={SURVEY_PREVIEW_ITEM} surveyId={previewSurvey} inline />
                </BatasGalat>
              </React.Suspense>
            </div>
          </div>
        </div>
      )}
      {previewPr && (
        <div
          role="dialog" aria-modal="true" aria-label={`Preview PR ${previewPr}`}
          onClick={() => setPreviewPr(null)}
          style={{ position: 'fixed', inset: 0, zIndex: 9998, background: 'rgba(0,0,0,.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: 'min(1120px, 100%)', maxHeight: '92vh', display: 'flex', flexDirection: 'column', background: 'var(--kartu)', border: '1px solid var(--garis)', borderRadius: 14, overflow: 'hidden', boxShadow: '0 18px 60px rgba(0,0,0,.3)' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '12px 18px', borderBottom: '1px solid var(--garis)' }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 600 }}>Preview PR</div>
                <div style={{ fontSize: 12, color: 'var(--redup)' }}>{previewPr}</div>
              </div>
              <button type="button" className="dbx-tombol" onClick={() => setPreviewPr(null)}>Tutup</button>
            </div>
            <div style={{ overflow: 'auto', padding: 16, background: 'var(--halus)' }}>
              <React.Suspense fallback={<div className="dbx-kosong" role="status">Memuat preview PR…</div>}>
                <BatasGalat judul="Preview PR gagal ditampilkan">
                  <DetailPrPoPage alurkerjaParams={params} item={PR_PREVIEW_ITEM} entityId={previewPr} inline />
                </BatasGalat>
              </React.Suspense>
            </div>
          </div>
        </div>
      )}
      {previewPo && (
        <div
          role="dialog" aria-modal="true" aria-label={`Preview PO ${previewPo}`}
          onClick={() => setPreviewPo(null)}
          style={{ position: 'fixed', inset: 0, zIndex: 9998, background: 'rgba(0,0,0,.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: 'min(1120px, 100%)', maxHeight: '92vh', display: 'flex', flexDirection: 'column', background: 'var(--kartu)', border: '1px solid var(--garis)', borderRadius: 14, overflow: 'hidden', boxShadow: '0 18px 60px rgba(0,0,0,.3)' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '12px 18px', borderBottom: '1px solid var(--garis)' }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 600 }}>Preview PO</div>
                <div style={{ fontSize: 12, color: 'var(--redup)' }}>{previewPo}</div>
              </div>
              <button type="button" className="dbx-tombol" onClick={() => setPreviewPo(null)}>Tutup</button>
            </div>
            <div style={{ overflow: 'auto', padding: 16, background: 'var(--halus)' }}>
              <React.Suspense fallback={<div className="dbx-kosong" role="status">Memuat preview PO…</div>}>
                <BatasGalat judul="Preview PO gagal ditampilkan">
                  <DetailPrPoPage alurkerjaParams={params} item={PO_PREVIEW_ITEM} entityId={previewPo} inline />
                </BatasGalat>
              </React.Suspense>
            </div>
          </div>
        </div>
      )}
      {previewInvoice && (
        <div
          role="dialog" aria-modal="true" aria-label={`Preview Invoice ${previewInvoice}`}
          onClick={() => setPreviewInvoice(null)}
          style={{ position: 'fixed', inset: 0, zIndex: 9998, background: 'rgba(0,0,0,.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: 'min(1120px, 100%)', maxHeight: '92vh', display: 'flex', flexDirection: 'column', background: 'var(--kartu)', border: '1px solid var(--garis)', borderRadius: 14, overflow: 'hidden', boxShadow: '0 18px 60px rgba(0,0,0,.3)' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '12px 18px', borderBottom: '1px solid var(--garis)' }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 600 }}>Preview Invoice</div>
                <div style={{ fontSize: 12, color: 'var(--redup)' }}>{previewInvoice}</div>
              </div>
              <button type="button" className="dbx-tombol" onClick={() => setPreviewInvoice(null)}>Tutup</button>
            </div>
            <div style={{ overflow: 'auto', padding: 16, background: 'var(--halus)' }}>
              <React.Suspense fallback={<div className="dbx-kosong" role="status">Memuat preview invoice…</div>}>
                <BatasGalat judul="Preview invoice gagal ditampilkan">
                  <DetailPrPoPage alurkerjaParams={params} item={INVOICE_PREVIEW_ITEM} entityId={previewInvoice} inline />
                </BatasGalat>
              </React.Suspense>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
