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
  const adaNegatif = data.some((d) => d.nilai < 0);
  if (adaNegatif) {
    const maksAbs = Math.max(...data.map((d) => Math.abs(d.nilai)), 0) || 1;
    // Label, plot, dan angka satu kisi untuk semua baris, supaya garis nol sejajar.
    return (
      <div>
        <div className="dbx-batang dbx-batang-divergen">
          {data.map((d, i) => {
            const Tag = klik && d.nilai !== 0 ? 'button' : 'div';
            const lebar = Math.min(50, (Math.abs(d.nilai) / maksAbs) * 50);
            return (
              <Tag key={i} {...(Tag === 'button' ? { type: 'button', onClick: () => klik(d.asli, d.nama) } : { tabIndex: 0 })} className="dbx-baris dbx-baris-divergen" aria-label={`${d.nama}: ${angka(d.nilai, desimal)}`} {...petunjuk(tip, isi(d, d.nama))}>
                <span>{d.nama}</span>
                <span className="dbx-jalur dbx-jalur-divergen">
                  <span className="dbx-plot">
                    <span className="dbx-garis-tengah" aria-hidden="true" />
                    {d.nilai !== 0 && <span className={`dbx-isi-div ${d.nilai < 0 ? 'negatif' : 'positif'}`} style={{ width: `${lebar}%` }} />}
                  </span>
                  <span className={`dbx-angka${d.nilai < 0 ? ' negatif' : ''}`}>{angka(d.nilai, desimal)}</span>
                </span>
              </Tag>
            );
          })}
          <div className="dbx-div-info" aria-hidden="true"><span /><span className="dbx-div-sumbu"><span>← Rugi</span><span>0</span><span>Laba →</span></span><span /></div>
        </div>
      </div>
    );
  }
  return (
    <div className="dbx-batang">
      {data.map((d, i) => {
        const Tag = klik && d.nilai !== 0 ? 'button' : 'div';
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

export function Bagian({ baris, kolomLabel, kolomNilai, tip, klik, jenis = 'pie' }) {
  const data = baris.map((b, i) => ({ asli: b, nama: namaLabel(b[kolomLabel]), nilai: keAngka(b[kolomNilai]) ?? 0, warna: WARNA[i % WARNA.length] }));
  const bisaKlik = typeof klik === 'function';
  const total = data.reduce((a, d) => a + d.nilai, 0);
  // Pembulatan sisa terbesar, supaya persentase selalu berjumlah 100%.
  const bulat = data.map((d) => (total > 0 ? (d.nilai / total) * 100 : 0));
  const dasar = bulat.map(Math.floor);
  let sisa = total > 0 ? 100 - dasar.reduce((a, b) => a + b, 0) : 0;
  bulat.map((b, i) => [b - dasar[i], i]).sort((x, y) => y[0] - x[0]).forEach(([, i]) => { if (sisa > 0) { dasar[i] += 1; sisa -= 1; } });
  const persen = (i) => `${dasar[i]}%`;
  const klikItem = (d) => (bisaKlik && d.nilai > 0 ? {
    role: 'button',
    tabIndex: 0,
    onClick: () => klik(d.asli, d.nama),
    onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); klik(d.asli, d.nama); } },
  } : {});
  const legenda = (
    <ul className="dbx-legenda">
      {data.map((d, i) => {
        const k = klikItem(d);
        return <li key={d.nama} {...k} className={bisaKlik && d.nilai > 0 ? 'dbx-legenda-klik' : undefined}><i style={{ background: d.warna }} /><span>{d.nama}</span><span className="dbx-angka">{angka(d.nilai)}</span><span>{persen(i)}</span></li>;
      })}
    </ul>
  );
  if (jenis === 'funnel') {
    return (
      <div>
        <div className="dbx-utuh" aria-hidden="true">
          {data.map((d, i) => d.nilai > 0 && (
            <span key={d.nama} style={{ flex: `${d.nilai} 1 0`, background: d.warna, ...(bisaKlik ? { cursor: 'pointer' } : null) }} onClick={bisaKlik ? () => klik(d.asli, d.nama) : undefined} {...petunjuk(tip, { nilai: angka(d.nilai), nama: d.nama, catatan: `${persen(i)} dari ${angka(total)}` })} />
          ))}
        </div>
        {legenda}
      </div>
    );
  }
  const potong = [];
  let mulai = -Math.PI / 2;
  data.forEach((d, i) => {
    if (d.nilai <= 0 || total <= 0) return;
    const akhir = mulai + (d.nilai / total) * Math.PI * 2;
    potong.push({ d, i, mulai, akhir });
    mulai = akhir;
  });
  const rLuar = 74, rDalam = 44, tengah = 90;
  const titik = (r, a) => [tengah + r * Math.cos(a), tengah + r * Math.sin(a)];
  const busur = (a, b) => {
    const [ox1, oy1] = titik(rLuar, a), [ox2, oy2] = titik(rLuar, b);
    const [ix2, iy2] = titik(rDalam, b), [ix1, iy1] = titik(rDalam, a);
    const besar = b - a > Math.PI ? 1 : 0;
    return `M ${ox1} ${oy1} A ${rLuar} ${rLuar} 0 ${besar} 1 ${ox2} ${oy2} L ${ix2} ${iy2} A ${rDalam} ${rDalam} 0 ${besar} 0 ${ix1} ${iy1} Z`;
  };
  const isiPotong = (d, i) => ({ nilai: angka(d.nilai), nama: d.nama, catatan: `${persen(i)} dari ${angka(total)}` });
  const satu = potong.length === 1;
  return (
    <div className="dbx-donat-bungkus">
      <svg className={`dbx-donat${bisaKlik ? ' dbx-donat-klik' : ''}`} viewBox="0 0 180 180" role="img" aria-label={`Total ${angka(total)}`}>
        {satu
          ? <circle cx={tengah} cy={tengah} r={(rLuar + rDalam) / 2} fill="none" stroke={potong[0].d.warna} strokeWidth={rLuar - rDalam} tabIndex={0} aria-label={`${potong[0].d.nama}: ${angka(potong[0].d.nilai)} (${persen(potong[0].i)})`} {...petunjuk(tip, isiPotong(potong[0].d, potong[0].i))} {...klikItem(potong[0].d)} />
          : potong.map((p) => (
            <path key={p.d.nama} d={busur(p.mulai, p.akhir)} fill={p.d.warna} tabIndex={0} aria-label={`${p.d.nama}: ${angka(p.d.nilai)} (${persen(p.i)})`} {...petunjuk(tip, isiPotong(p.d, p.i))} {...klikItem(p.d)} />
          ))}
        <text x={tengah} y="86" textAnchor="middle" className="dbx-donat-nilai">{angka(total)}</text>
        <text x={tengah} y="103" textAnchor="middle" className="dbx-donat-label">Total</text>
      </svg>
      {legenda}
    </div>
  );
}
