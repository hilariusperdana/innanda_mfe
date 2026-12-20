import React, { useEffect, useMemo, useState } from 'react';
import { kolomAngka, kunciUrut, unduhCsv } from './data';

const PILIHAN = [10, 20, 50, 100];

const kolomProjectId = (nama) => ['project id', 'id project'].includes(String(nama || '').trim().toLowerCase());
const kolomSurveyId = (nama) => ['survey id', 'id survey'].includes(String(nama || '').trim().toLowerCase());
const kolomPrId = (nama) => ['nomor pr', 'no pr', 'pr id', 'id pr', 'nomor permintaan pembelian'].includes(String(nama || '').trim().toLowerCase());
const kolomPoId = (nama) => ['nomor po', 'no po', 'po id', 'id po'].includes(String(nama || '').trim().toLowerCase());
const kolomInvoiceId = (nama) => ['no invoice', 'nomor invoice', 'no. invoice', 'invoice no', 'invoice number'].includes(String(nama || '').trim().toLowerCase());

export default function Tabel({ judul, kolom, baris, awal = 10, onProjectClick, onSurveyClick, onPrClick, onPoClick, onInvoiceClick }) {
  const [cari, setCari] = useState('');
  const [jumlah, setJumlah] = useState(awal);
  const [halaman, setHalaman] = useState(1);
  const [urut, setUrut] = useState({ kolom: null, arah: 1 });

  const angka = useMemo(() => new Set(kolom.filter((k) => kolomAngka(baris, k))), [kolom, baris]);
  const hasil = useMemo(() => {
    const q = cari.trim().toLowerCase();
    let b = q ? baris.filter((r) => kolom.some((k) => String(r[k] ?? '').toLowerCase().includes(q))) : baris;
    if (urut.kolom) {
      b = [...b].sort((x, y) => {
        const a = kunciUrut(x[urut.kolom]), c = kunciUrut(y[urut.kolom]);
        if (a === null || c === null) return a === c ? 0 : a === null ? 1 : -1; // yang kosong selalu di bawah
        if (typeof a === typeof c) return (a < c ? -1 : a > c ? 1 : 0) * urut.arah;
        return (typeof a === 'number' ? -1 : 1) * urut.arah;
      });
    }
    return b;
  }, [baris, kolom, cari, urut]);

  const perHalaman = jumlah === 'semua' ? Math.max(hasil.length, 1) : jumlah;
  const total = Math.max(1, Math.ceil(hasil.length / perHalaman));
  const kini = Math.min(halaman, total);
  const mulai = (kini - 1) * perHalaman;
  const tampil = hasil.slice(mulai, mulai + perHalaman);
  useEffect(() => setHalaman(1), [cari, jumlah, urut]);

  const gantiUrut = (k) => setUrut((u) => (u.kolom !== k ? { kolom: k, arah: 1 } : u.arah === 1 ? { kolom: k, arah: -1 } : { kolom: null, arah: 1 }));

  return (
    <div>
      <div className="dbx-alat-tabel">
        <input className="dbx-kolom dbx-cari" type="search" placeholder="Cari di tabel ini" aria-label={`Cari di ${judul}`} value={cari} onChange={(e) => setCari(e.target.value)} />
        <button type="button" className="dbx-tombol" onClick={() => unduhCsv(judul, kolom, hasil)}>Unduh CSV</button>
      </div>
      <div className="dbx-gulir" tabIndex={0} role="region" aria-label={`Tabel ${judul}`}>
        <table>
          <thead>
            <tr>
              {kolom.map((k) => (
                <th key={k} className={angka.has(k) ? 'kanan' : undefined} aria-sort={urut.kolom === k ? (urut.arah === 1 ? 'ascending' : 'descending') : 'none'}>
                  <button type="button" onClick={() => gantiUrut(k)}>{k.trim()}{urut.kolom === k && <span aria-hidden="true">{urut.arah === 1 ? '↑' : '↓'}</span>}</button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tampil.map((r, i) => (
              <tr key={mulai + i}>
                {kolom.map((k) => {
                  const v = r[k] === null || r[k] === undefined || r[k] === '' ? '-' : String(r[k]);
                  const tautanProject = kolomProjectId(k) && v !== '-' && typeof onProjectClick === 'function';
                  const tautanSurvey = kolomSurveyId(k) && v !== '-' && typeof onSurveyClick === 'function';
                  const tautanPr = kolomPrId(k) && v !== '-' && typeof onPrClick === 'function';
                  const tautanPo = kolomPoId(k) && v !== '-' && typeof onPoClick === 'function';
                  const tautanInvoice = kolomInvoiceId(k) && v !== '-' && typeof onInvoiceClick === 'function';
                  return (
                    <td key={k} className={angka.has(k) ? 'kanan' : undefined}>
                      <div title={v.length > 40 ? v : undefined}>
                        {tautanProject ? (
                          <button type="button" className="dbx-tautan" onClick={() => onProjectClick(v)} title={`Preview project ${v}`}>{v}</button>
                        ) : tautanSurvey ? (
                          <button type="button" className="dbx-tautan" onClick={() => onSurveyClick(v)} title={`Preview survey ${v}`}>{v}</button>
                        ) : tautanPr ? (
                          <button type="button" className="dbx-tautan" onClick={() => onPrClick(v)} title={`Preview PR ${v}`}>{v}</button>
                        ) : tautanPo ? (
                          <button type="button" className="dbx-tautan" onClick={() => onPoClick(v)} title={`Preview PO ${v}`}>{v}</button>
                        ) : tautanInvoice ? (
                          <button type="button" className="dbx-tautan" onClick={() => onInvoiceClick(v)} title={`Preview invoice ${v}`}>{v}</button>
                        ) : v}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
            {!tampil.length && <tr><td colSpan={kolom.length}>Tidak ada baris yang cocok dengan pencarian "{cari}".</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="dbx-kaki">
        <label>Tampilkan
          <select className="dbx-kolom" value={String(jumlah)} onChange={(e) => setJumlah(e.target.value === 'semua' ? 'semua' : Number(e.target.value))}>
            {PILIHAN.map((n) => <option key={n} value={n}>{n} baris</option>)}
            <option value="semua">Semua</option>
          </select>
        </label>
        <div className="dbx-halaman">
          <span className="dbx-angka">{hasil.length ? `${mulai + 1}–${mulai + tampil.length} dari ${hasil.length}` : '0 baris'}</span>
          {total > 1 && (
            <>
              <button type="button" className="dbx-tombol" disabled={kini === 1} onClick={() => setHalaman(kini - 1)}>Sebelumnya</button>
              <button type="button" className="dbx-tombol" disabled={kini === total} onClick={() => setHalaman(kini + 1)}>Berikutnya</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
