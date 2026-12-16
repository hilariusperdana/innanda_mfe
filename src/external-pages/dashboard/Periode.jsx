import React, { useEffect, useRef, useState } from 'react';

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const BULAN_PANJANG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const HARI = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const CEPAT = [['semua', 'Semua waktu'], ['hari_ini', 'Hari ini'], ['7_hari', '7 hari'], ['bulan_ini', 'Bulan ini'], ['tahun_ini', 'Tahun ini']];
// Pilihan yang masih berlaku; pilihan lama yang tersimpan di browser (mis. 30 hari) dikembalikan ke Semua waktu.
export const JENIS_SAH = [...CEPAT.map(([v]) => v), 'bulan', 'tahun', 'rentang'];

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const geser = (d, hari) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + hari);
const keTanggal = (s) => new Date(`${s}T00:00:00`);
const ISO = /^\d{4}-\d{2}-\d{2}$/;

// Mengubah pilihan periode menjadi tanggal awal dan akhir (keduanya ikut dihitung), atau null bila tanpa batas.
export function hitungPeriode(p, kini = new Date()) {
  const h = new Date(kini.getFullYear(), kini.getMonth(), kini.getDate());
  const y = h.getFullYear(), m = h.getMonth();
  switch (p?.jenis) {
    case 'hari_ini': return { dari: iso(h), sampai: iso(h) };
    case '7_hari': return { dari: iso(geser(h, -6)), sampai: iso(h) };
    case '30_hari': return { dari: iso(geser(h, -29)), sampai: iso(h) };
    case 'bulan_ini': return { dari: iso(new Date(y, m, 1)), sampai: iso(new Date(y, m + 1, 0)) };
    case 'bulan_lalu': return { dari: iso(new Date(y, m - 1, 1)), sampai: iso(new Date(y, m, 0)) };
    case 'tahun_ini': return { dari: `${y}-01-01`, sampai: `${y}-12-31` };
    case 'tahun': { const th = Number(p.tahun ?? y); return { dari: `${th}-01-01`, sampai: `${th}-12-31` }; }
    case 'bulan': {
      const bl = Number(p.bulan ?? m), th = Number(p.tahun ?? y);
      return { dari: iso(new Date(th, bl, 1)), sampai: iso(new Date(th, bl + 1, 0)) };
    }
    case 'rentang': {
      const a = ISO.test(p.dari || '') ? p.dari : '', b = ISO.test(p.sampai || '') ? p.sampai : '';
      if (!a && !b) return null;
      return a && b && a > b ? { dari: b, sampai: a } : { dari: a, sampai: b };
    }
    default: return null;
  }
}

const fmt = (s) => keTanggal(s).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
export function labelPeriode(r) {
  if (!r) return 'Semua data';
  if (r.dari && r.sampai) return r.dari === r.sampai ? fmt(r.dari) : `${fmt(r.dari)} – ${fmt(r.sampai)}`;
  return r.dari ? `Sejak ${fmt(r.dari)}` : `Sampai ${fmt(r.sampai)}`;
}

// Menutup panel saat klik di luar atau menekan Escape.
function useTutupLuar(ref, buka, setBuka) {
  useEffect(() => {
    if (!buka) return undefined;
    const klik = (e) => { if (ref.current && !ref.current.contains(e.target)) setBuka(false); };
    const tombol = (e) => { if (e.key === 'Escape') setBuka(false); };
    document.addEventListener('pointerdown', klik);
    document.addEventListener('keydown', tombol);
    return () => { document.removeEventListener('pointerdown', klik); document.removeEventListener('keydown', tombol); };
  }, [buka]);
}

const Kalender = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" />
  </svg>
);

function Field({ buka, setBuka, aktif, label, teks, kosong }) {
  return (
    <button type="button" className="dbx-field" data-aktif={aktif} aria-haspopup="dialog" aria-expanded={buka} aria-label={`${label}: ${teks || kosong}`} onClick={() => setBuka(!buka)}>
      <Kalender /><span className={teks ? undefined : 'kosong'}>{teks || kosong}</span>
    </button>
  );
}

function PilihBulan({ nilai, ubah }) {
  const kini = new Date();
  const aktif = nilai.jenis === 'bulan' || nilai.jenis === 'tahun';
  const [buka, setBuka] = useState(false);
  const [tahun, setTahun] = useState(kini.getFullYear());
  const ref = useRef(null);
  useTutupLuar(ref, buka, setBuka);
  useEffect(() => { if (buka) setTahun(Number(aktif ? nilai.tahun ?? kini.getFullYear() : kini.getFullYear())); }, [buka]);
  const pilih = (perubahan) => { ubah(perubahan); setBuka(false); };
  const teks = nilai.jenis === 'bulan' ? `${BULAN_PANJANG[Number(nilai.bulan)]} ${nilai.tahun}` : nilai.jenis === 'tahun' ? `Tahun ${nilai.tahun}` : '';
  return (
    <div className="dbx-pilih" ref={ref}>
      <Field buka={buka} setBuka={setBuka} aktif={aktif} label="Bulan dan tahun" teks={teks} kosong="Pilih bulan" />
      {buka && (
        <div className="dbx-pop" role="dialog" aria-label="Pilih bulan dan tahun">
          <div className="dbx-pop-kepala">
            <button type="button" className="dbx-ikon" aria-label="Tahun sebelumnya" onClick={() => setTahun(tahun - 1)}>‹</button>
            <b>{tahun}</b>
            <button type="button" className="dbx-ikon" aria-label="Tahun berikutnya" onClick={() => setTahun(tahun + 1)}>›</button>
          </div>
          <div className="dbx-grid-bulan">
            {BULAN.map((b, i) => (
              <button key={b} type="button" className="dbx-sel" aria-label={`${BULAN_PANJANG[i]} ${tahun}`} aria-pressed={nilai.jenis === 'bulan' && Number(nilai.bulan) === i && Number(nilai.tahun) === tahun} onClick={() => pilih({ jenis: 'bulan', bulan: i, tahun })}>{b}</button>
            ))}
          </div>
          <div className="dbx-pop-kaki">
            <button type="button" className="dbx-teks" aria-pressed={nilai.jenis === 'tahun' && Number(nilai.tahun) === tahun} onClick={() => pilih({ jenis: 'tahun', tahun })}>Setahun penuh {tahun}</button>
            {aktif && <button type="button" className="dbx-teks" onClick={() => pilih({ jenis: 'semua' })}>Hapus</button>}
          </div>
        </div>
      )}
    </div>
  );
}

function PilihRentang({ nilai, ubah, rentang }) {
  const [buka, setBuka] = useState(false);
  const [awal, setAwal] = useState(null); // tanggal pertama yang diklik, menunggu tanggal kedua
  const [arah, setArah] = useState(null);
  const [lihat, setLihat] = useState(() => new Date());
  const ref = useRef(null);
  useTutupLuar(ref, buka, setBuka);
  useEffect(() => {
    if (!buka) return;
    setAwal(null); setArah(null);
    const d = rentang?.dari || rentang?.sampai;
    const t = d ? keTanggal(d) : new Date();
    setLihat(new Date(t.getFullYear(), t.getMonth(), 1));
  }, [buka]);

  const y = lihat.getFullYear(), m = lihat.getMonth();
  const mulai = new Date(y, m, 1 - ((new Date(y, m, 1).getDay() + 6) % 7));
  const hari = Array.from({ length: 42 }, (_, i) => geser(mulai, i));
  const a = awal || rentang?.dari || null;
  const b = awal ? (arah || awal) : rentang?.sampai || null;
  const [lo, hi] = a && b && a > b ? [b, a] : [a, b];
  const hariIni = iso(new Date());

  const klik = (s) => {
    if (!awal) { setAwal(s); return; }
    const [x, z] = awal <= s ? [awal, s] : [s, awal];
    ubah({ jenis: 'rentang', dari: x, sampai: z });
    setBuka(false);
  };

  return (
    <div className="dbx-pilih" ref={ref}>
      <Field buka={buka} setBuka={setBuka} aktif={nilai.jenis === 'rentang'} label="Rentang tanggal" teks={rentang ? labelPeriode(rentang) : ''} kosong="Semua tanggal" />
      {buka && (
        <div className="dbx-pop" role="dialog" aria-label="Pilih rentang tanggal">
          <div className="dbx-pop-kepala">
            <button type="button" className="dbx-ikon" aria-label="Bulan sebelumnya" onClick={() => setLihat(new Date(y, m - 1, 1))}>‹</button>
            <b>{BULAN_PANJANG[m]} {y}</b>
            <button type="button" className="dbx-ikon" aria-label="Bulan berikutnya" onClick={() => setLihat(new Date(y, m + 1, 1))}>›</button>
          </div>
          <div className="dbx-kal" onPointerLeave={() => setArah(null)}>
            {HARI.map((h) => <span key={h} className="hari">{h}</span>)}
            {hari.map((d) => {
              const s = iso(d);
              const ujung = s === lo || s === hi;
              return (
                <button key={s} type="button" className="dbx-tgl" aria-label={fmt(s)} aria-pressed={ujung}
                  data-luar={d.getMonth() !== m} data-dalam={!!(lo && hi && s > lo && s < hi)} data-ujung={ujung} data-hariini={s === hariIni}
                  onPointerEnter={() => awal && setArah(s)} onFocus={() => awal && setArah(s)} onClick={() => klik(s)}>
                  {d.getDate()}
                </button>
              );
            })}
          </div>
          <div className="dbx-pop-kaki">
            <span>{awal ? 'Sekarang klik tanggal akhir' : 'Klik tanggal awal, lalu tanggal akhir'}</span>
            {nilai.jenis === 'rentang' && <button type="button" className="dbx-teks" onClick={() => { ubah({ jenis: 'semua' }); setBuka(false); }}>Hapus</button>}
          </div>
        </div>
      )}
    </div>
  );
}

export default function Periode({ nilai, ubah, rentang }) {
  return (
    <div className="dbx-periode" role="group" aria-label="Filter waktu">
      <span className="dbx-label">Filter waktu</span>
      <PilihBulan nilai={nilai} ubah={ubah} />
      <PilihRentang nilai={nilai} ubah={ubah} rentang={rentang} />
      <div className="dbx-chips">
        {CEPAT.map(([v, l]) => <button key={v} type="button" className="dbx-chip" aria-pressed={nilai.jenis === v} onClick={() => ubah({ jenis: v })}>{l}</button>)}
      </div>
      {rentang && <p className="dbx-catatan">Tanggal mengikuti tiap kartu: tanggal pengajuan, bayar, PO, atau invoice dibuat.</p>}
    </div>
  );
}
