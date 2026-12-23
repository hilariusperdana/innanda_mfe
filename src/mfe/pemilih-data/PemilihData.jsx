import React, { useEffect, useMemo, useRef, useState } from 'react';
import { buatKlienLaporan } from '../../shared/laporan';
import { bacaConfig, bolehDipilih, isiTemplate, judulKolom, kosong } from './config';
import { pasangTema } from '../../shared/tema';
import { useTinggi } from '../../shared/useTinggi';
import { useSesi } from '../../shared/useSesi';
import { CSS } from './styles';

pasangTema();

const teksLabel = (item) => {
  const l = item?.label;
  if (!l) return '';
  return typeof l === 'string' ? l : l.id || l.en || '';
};

const tampil = (v) => {
  if (kosong(v)) return '-';
  if (typeof v === 'boolean') return v ? 'Ya' : 'Tidak';
  if (typeof v === 'number') return v.toLocaleString('id-ID');
  return String(v);
};

// Field form AlurKerja: memilih satu baris dari Database Table.
// Props dari form AlurKerja: item (konfigurasi field), props.form (react-hook-form), alurkerjaParams (token, workspace).
export default function PemilihData(semua) {
  const item = semua.item || semua.props?.item || {};
  const alurkerjaParams = semua.alurkerjaParams || {};
  const form = semua.props?.form ?? semua.form ?? null;

  // Objek item bisa dibuat ulang setiap render host; bandingkan isinya supaya data tidak diambil berulang.
  const kunciCfg = JSON.stringify(item.additional_mfe_config ?? item.edit_tabs?.mfeConfig?.additional_mfe_config ?? null);
  const cfg = useMemo(() => bacaConfig(item), [kunciCfg]); // eslint-disable-line react-hooks/exhaustive-deps
  const nama = item.name || 'pilihan';
  const label = teksLabel(item);
  const wajib = Boolean(item.constraints?.required);
  const hanyaBaca = Boolean(item.disabled) || cfg.hanyaBaca;
  const pesanWajib = `${label || 'Pilihan'} wajib dipilih.`;

  const awal = form?.getValues?.(nama) ?? alurkerjaParams.variables?.[nama];
  const [nilai, setNilai] = useState(kosong(awal) ? '' : String(awal));
  const [baris, setBaris] = useState([]);
  const [status, setStatus] = useState({ memuat: true, galat: null });
  const [cari, setCari] = useState('');
  const [buka, setBuka] = useState(false);
  const [sorot, setSorot] = useState(0);
  const [galatForm, setGalatForm] = useState('');
  const [ulang, setUlang] = useState(0);
  const daftarRef = useRef(null);
  const akarRef = useTinggi();

  // Kolom yang baru tampil bisa lebih dulu ada daripada token dari App; tunggu tokennya supaya permintaan pertama tidak ditolak.
  const { token, siap } = useSesi({ alurkerjaParams });
  const tenant = alurkerjaParams.activeTenant;
  const klien = useMemo(() => buatKlienLaporan({ alurkerjaParams: { token, activeTenant: tenant } }, cfg.raw), [token, tenant, cfg.raw]);
  const kunciFilter = JSON.stringify([cfg.tabel, cfg.questionId, cfg.dashboardId, cfg.parameter, cfg.filter, cfg.urut]);

  useEffect(() => {
    if (!cfg.tabel && !cfg.questionId) {
      setStatus({ memuat: false, galat: 'Sumber data belum diisi di konfigurasi field (kunci "tabel" atau "question_id").' });
      return undefined;
    }
    if (!siap) return undefined;
    let aktif = true;
    setStatus({ memuat: true, galat: null });
    // Sumber question: saringan filter dijalankan di sini; sumber tabel: diteruskan ke API.
    const cocok = (b) => Object.entries(cfg.filter).every(([k, v]) => String(b?.[k] ?? '') === String(v));
    const muat = cfg.questionId
      ? klien.jalankan(cfg.questionId, cfg.parameter, cfg.dashboardId).then((rows) => rows.filter(cocok))
      : klien.baris(cfg.tabel, cfg.filter, cfg.urut);
    muat
      .then((r) => { if (aktif) { setBaris(r); setStatus({ memuat: false, galat: null }); } })
      .catch((e) => { if (aktif) setStatus({ memuat: false, galat: e.message || String(e) }); });
    return () => { aktif = false; };
  }, [klien, kunciFilter, ulang, siap]);

  // Field wajib: daftarkan aturan supaya form menolak dikirim selama belum ada pilihan.
  const wajibRef = useRef(wajib);
  wajibRef.current = wajib;
  useEffect(() => {
    if (!form?.register || hanyaBaca) return;
    try {
      form.register(nama, { validate: (v) => !wajibRef.current || !kosong(v) || pesanWajib });
    } catch { /* form host tidak mendukung register */ }
  }, [form, nama, hanyaBaca, pesanWajib]);

  // Tampilkan pesan galat dari form (misalnya setelah tombol kirim ditekan).
  useEffect(() => {
    if (!form) return undefined;
    const perbarui = () => {
      const errs = form.control?._formState?.errors || form.formState?.errors || {};
      const g = errs[nama];
      setGalatForm(g ? String(g.message || pesanWajib) : '');
    };
    let lepas = null;
    try {
      if (typeof form.subscribe === 'function') lepas = form.subscribe({ formState: { errors: true, submitCount: true }, callback: perbarui });
      else if (form.control?._subjects?.state?.subscribe) lepas = form.control._subjects.state.subscribe({ next: perbarui });
    } catch { /* abaikan */ }
    return () => {
      try { if (typeof lepas === 'function') lepas(); else lepas?.unsubscribe?.(); } catch { /* abaikan */ }
    };
  }, [form, nama, pesanWajib]);

  const labelBaris = (b) => isiTemplate(cfg.kolomLabel, b) || String(b?.[cfg.kolomNilai] ?? '');
  const pilihan = useMemo(
    () => baris.filter((b) => !kosong(b?.[cfg.kolomNilai]) && bolehDipilih(b, cfg)),
    [baris, cfg],
  );
  const tersaring = useMemo(() => {
    const q = cari.trim().toLowerCase();
    if (!q) return pilihan;
    return pilihan.filter((b) => [labelBaris(b), b[cfg.kolomNilai], ...cfg.kolomInfo.map((k) => b[k])]
      .some((v) => !kosong(v) && String(v).toLowerCase().includes(q)));
  }, [pilihan, cari, cfg]);
  const terpilih = useMemo(() => baris.find((b) => String(b?.[cfg.kolomNilai]) === nilai) || null, [baris, nilai, cfg.kolomNilai]);

  useEffect(() => { setSorot(0); }, [cari, buka]);
  useEffect(() => {
    daftarRef.current?.querySelector('[data-sorot="ya"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [sorot]);

  function tulis(b) {
    const v = b ? String(b[cfg.kolomNilai]) : '';
    setNilai(v);
    setCari('');
    setBuka(false);
    if (!form?.setValue) return;
    form.setValue(nama, v, { shouldDirty: true, shouldValidate: true });
    for (const [field, kolom] of Object.entries(cfg.isiField)) {
      form.setValue(field, b && !kosong(b[kolom]) ? b[kolom] : '', { shouldDirty: true });
    }
    if (v) form.clearErrors?.(nama);
  }

  function tombol(e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setBuka(true); setSorot((s) => Math.min(s + 1, tersaring.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSorot((s) => Math.max(s - 1, 0)); }
    else if (e.key === 'Enter') { if (buka && tersaring[sorot]) { e.preventDefault(); tulis(tersaring[sorot]); } }
    else if (e.key === 'Escape') { setBuka(false); }
  }

  const info = (b) => cfg.kolomInfo.filter((k) => !kosong(b?.[k]));
  const idDaftar = `pdx-daftar-${nama}`;

  return (
    <div className="pdx" ref={akarRef}>
      <style>{CSS}</style>
      {label && !cfg.raw.tanpa_label && (
        <div className="pdx-label">{label}{wajib && !hanyaBaca && <span className="pdx-wajib" aria-hidden="true"> *</span>}</div>
      )}

      {nilai ? (
        <div className="pdx-kartu" data-hanya-baca={hanyaBaca ? 'ya' : 'tidak'}>
          <div className="pdx-kartu-atas">
            <div>
              <div className="pdx-judul">{terpilih ? labelBaris(terpilih) : nilai}</div>
              {terpilih && labelBaris(terpilih) !== nilai && <div className="pdx-sub">{nilai}</div>}
            </div>
            {!hanyaBaca && <button type="button" className="pdx-tombol" onClick={() => tulis(null)}>Ganti</button>}
          </div>
          {terpilih && info(terpilih).length > 0 && (
            <dl className="pdx-info">
              {info(terpilih).map((k) => (
                <div key={k}><dt>{judulKolom(k, cfg.judulKolom)}</dt><dd>{tampil(terpilih[k])}</dd></div>
              ))}
            </dl>
          )}
          {!terpilih && !status.memuat && !status.galat && <div className="pdx-sub">Rincian tidak ditemukan di tabel.</div>}
        </div>
      ) : hanyaBaca ? (
        <div className="pdx-kartu" data-hanya-baca="ya"><div className="pdx-sub">-</div></div>
      ) : status.memuat ? (
        <div className="pdx-status">Memuat data…</div>
      ) : status.galat ? (
        <div className="pdx-galat" role="alert">
          <span>{status.galat}</span>
          <button type="button" className="pdx-tombol" onClick={() => setUlang((n) => n + 1)}>Coba lagi</button>
        </div>
      ) : pilihan.length === 0 ? (
        <div className="pdx-status">{cfg.pesanKosong}</div>
      ) : (
        <div className="pdx-pemilih">
          <div className="pdx-kotak">
            <input
              className="pdx-cari"
              type="text"
              role="combobox"
              aria-expanded={buka}
              aria-controls={idDaftar}
              aria-label={label || 'Pilih data'}
              value={cari}
              placeholder={cfg.placeholder}
              onChange={(e) => { setCari(e.target.value); setBuka(true); }}
              onFocus={() => setBuka(true)}
              onClick={() => setBuka(true)}
              onBlur={() => setTimeout(() => setBuka(false), 150)}
              onKeyDown={tombol}
              aria-invalid={galatForm ? 'true' : 'false'}
            />
            <svg className="pdx-panah" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 6l4 4 4-4" /></svg>
          </div>
          {buka && (
            <ul className="pdx-daftar" id={idDaftar} role="listbox" ref={daftarRef}>
              {tersaring.length === 0 && <li className="pdx-status">Tidak ada yang cocok.</li>}
              {tersaring.map((b, i) => (
                <li
                  key={String(b[cfg.kolomNilai])}
                  role="option"
                  aria-selected={i === sorot}
                  data-sorot={i === sorot ? 'ya' : 'tidak'}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setSorot(i)}
                  onClick={() => tulis(b)}
                >
                  <span className="pdx-opsi">{labelBaris(b)}</span>
                  {info(b).length > 0 && <span className="pdx-opsi-info">{info(b).map((k) => tampil(b[k])).join(' · ')}</span>}
                </li>
              ))}
            </ul>
          )}
          <div className="pdx-jumlah">{pilihan.length} pilihan</div>
        </div>
      )}
      {galatForm && !nilai && <div className="pdx-galat-form" role="alert">{galatForm}</div>}
    </div>
  );
}
