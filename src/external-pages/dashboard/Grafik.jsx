import React from 'react';
import { adalahBulan, angka, keAngka, namaBulan, namaLabel } from './data';

const WARNA = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)'];

// Props hover dan fokus yang sama untuk semua tanda grafik.
const petunjuk = (tip, isi) => ({
  onPointerMove: (e) => tip(isi, e.clientX, e.clientY),
  onPointerLeave: () => tip(null),
  onFocus: (e) => { const k = e.currentTarget.getBoundingClientRect(); tip(isi, k.left + k.width / 2, k.top); },
  onBlur: () => tip(null),
});

function batasAtas(maks) {
  if (maks <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(maks));
  return [1, 1.2, 1.6, 2, 2.4, 3, 4, 5, 6, 8, 10].map((k) => k * p).find((k) => k >= maks);
}

export function Batang({ baris, kolomLabel, kolomNilai, desimal, klik, tip }) {
  const data = baris.map((b) => ({ asli: b, nama: namaLabel(b[kolomLabel]), nilai: keAngka(b[kolomNilai]) ?? 0 }));
  const maks = Math.max(...data.map((d) => d.nilai), 0);
  const total = data.reduce((a, d) => a + d.nilai, 0);
  const isi = (d, nama) => ({ nilai: angka(d.nilai, desimal), nama, catatan: total > 0 && data.length > 1 ? `${angka((d.nilai / total) * 100, 1)}% dari total` : '' });

  if (data.every((d) => adalahBulan(d.nama))) {
    const atas = batasAtas(maks);
    return (
      <div className="dbx-tegak">
        {[0, 0.5, 1].map((g) => <div key={g} className="dbx-kisi" style={{ bottom: 38 + g * 144 }}><span>{angka(atas * g)}</span></div>)}
        {data.map((d, i) => {
          const Tag = klik ? 'button' : 'div';
          const nama = namaBulan(d.nama);
          return (
            <Tag key={d.nama} {...(klik ? { type: 'button', onClick: () => klik(d.asli, nama) } : { tabIndex: 0 })} className="dbx-pilar" aria-label={`${nama}: ${angka(d.nilai, desimal)}`} {...petunjuk(tip, isi(d, nama))}>
              {(data.length <= 6 || i === data.length - 1 || d.nilai === maks) && <b>{angka(d.nilai, desimal)}</b>}
              <i style={{ height: (d.nilai / atas) * 144 }} />
              <em>{nama.slice(0, 3)}{(i === 0 || nama.startsWith('Jan')) && <small>{nama.slice(4)}</small>}</em>
            </Tag>
          );
        })}
      </div>
    );
  }
  return (
    <div className="dbx-batang">
      {data.map((d, i) => {
        const Tag = klik && d.nilai > 0 ? 'button' : 'div';
        return (
          <Tag key={i} {...(Tag === 'button' ? { type: 'button', onClick: () => klik(d.asli, d.nama) } : { tabIndex: 0 })} className="dbx-baris" aria-label={`${d.nama}: ${angka(d.nilai, desimal)}`} {...petunjuk(tip, isi(d, d.nama))}>
            <span>{d.nama}</span>
            <span className="dbx-jalur">
              {d.nilai > 0 && <span className="dbx-isi" style={{ width: `calc((100% - 72px) * ${d.nilai / maks})` }} />}
              <span className="dbx-angka">{angka(d.nilai, desimal)}</span>
            </span>
          </Tag>
        );
      })}
    </div>
  );
}

export function Bagian({ baris, kolomLabel, kolomNilai, tip }) {
  const data = baris.map((b, i) => ({ nama: namaLabel(b[kolomLabel]), nilai: keAngka(b[kolomNilai]) ?? 0, warna: WARNA[i % WARNA.length] }));
  const total = data.reduce((a, d) => a + d.nilai, 0);
  // Pembulatan sisa terbesar, supaya persentase selalu berjumlah 100%.
  const bulat = data.map((d) => (total > 0 ? (d.nilai / total) * 100 : 0));
  const dasar = bulat.map(Math.floor);
  let sisa = total > 0 ? 100 - dasar.reduce((a, b) => a + b, 0) : 0;
  bulat.map((b, i) => [b - dasar[i], i]).sort((x, y) => y[0] - x[0]).forEach(([, i]) => { if (sisa > 0) { dasar[i] += 1; sisa -= 1; } });
  const persen = (i) => `${dasar[i]}%`;
  return (
    <div>
      <div className="dbx-utuh" aria-hidden="true">
        {data.map((d, i) => d.nilai > 0 && (
          <span key={d.nama} style={{ flex: `${d.nilai} 1 0`, background: d.warna }} {...petunjuk(tip, { nilai: angka(d.nilai), nama: d.nama, catatan: `${persen(i)} dari ${angka(total)}` })} />
        ))}
      </div>
      <ul className="dbx-legenda">
        {data.map((d, i) => <li key={d.nama}><i style={{ background: d.warna }} /><span>{d.nama}</span><span className="dbx-angka">{angka(d.nilai)}</span><span>{persen(i)}</span></li>)}
      </ul>
    </div>
  );
}
