// Semua warna berasal dari shared/tema; di sini hanya diberi nama pendek. Urutan --s1..--s4 sudah diuji untuk buta warna.
export const CSS = `
.dbx{--s1:var(--inn-seri-1);--s2:var(--inn-seri-2);--s3:var(--inn-seri-3);--s4:var(--inn-seri-4);--utama:var(--inn-utama);--utama-isi:var(--inn-utama);--utama-di:var(--inn-utama-di);--utama-lembut:var(--inn-utama-lembut);--uji:var(--inn-kuning);--uji-lembut:var(--inn-kuning-lembut);--uji-garis:var(--inn-kuning-garis);--live:var(--inn-hijau);--live-lembut:var(--inn-hijau-lembut);--live-garis:var(--inn-hijau-garis);--kartu:var(--inn-kartu);--teks:var(--inn-teks);--redup:var(--inn-redup);--garis:var(--inn-garis);--halus:var(--inn-halus);
  position:relative;container-type:inline-size;color:var(--teks);font-size:14px;line-height:1.5;text-align:left}
.dbx *{box-sizing:border-box}
.dbx h2,.dbx h3,.dbx p{margin:0}
.dbx button,.dbx input,.dbx select{font:inherit;color:inherit}
.dbx button{cursor:pointer;background:none;border:0;padding:0}
.dbx :focus-visible{outline:2px solid var(--utama);outline-offset:2px}
.dbx-kepala{display:flex;flex-wrap:wrap;gap:12px 24px;align-items:flex-end;justify-content:space-between;margin-bottom:20px}
.dbx-kepala h2{font-size:22px;line-height:1.3;font-weight:600;letter-spacing:-.01em}
.dbx-kepala p{color:var(--redup);max-width:65ch}
.dbx-alat{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;color:var(--redup);font-size:13px}
.dbx-mode{padding:2px 10px;border:1px solid var(--uji-garis);border-radius:999px;background:var(--uji-lembut);color:var(--uji);font-weight:500}
.dbx-mode[data-live=true]{border-color:var(--live-garis);background:var(--live-lembut);color:var(--live)}
.dbx .dbx-tombol{height:34px;padding:0 14px;border:1px solid var(--garis);border-radius:999px;background:var(--kartu);color:var(--teks);font-size:13px;white-space:nowrap}
.dbx .dbx-tombol:hover:not(:disabled){background:var(--halus)}
.dbx .dbx-tombol:disabled{opacity:.45;cursor:default}
.dbx-tab{display:flex;gap:8px;width:100%;overflow-x:auto;overflow-y:hidden;margin-bottom:20px;padding-bottom:2px}
.dbx .dbx-tab button{flex:1 1 0;min-width:max-content;display:inline-flex;align-items:center;justify-content:center;height:40px;padding:0 16px;border:1px solid var(--garis);border-radius:999px;background:var(--kartu);color:var(--teks);font-size:13.5px;font-weight:500;white-space:nowrap;box-shadow:0 1px 2px rgba(0,0,0,.05);transition:background .15s,border-color .15s,color .15s}
.dbx .dbx-tab button:hover{background:var(--halus);border-color:var(--utama)}
.dbx .dbx-tab button[aria-selected=true]{background:var(--utama);border-color:var(--utama);color:var(--utama-di);font-weight:600;box-shadow:0 2px 8px rgba(0,0,0,.16)}
.dbx-saring{display:flex;flex-wrap:wrap;gap:12px;margin-bottom:20px}
.dbx-isian{display:grid;gap:4px;font-size:13px;color:var(--redup)}
.dbx-periode{display:flex;flex-wrap:wrap;gap:8px 10px;align-items:center;flex:1 1 100%}
.dbx-label{font-size:12px;font-weight:500;letter-spacing:.04em;text-transform:uppercase;color:var(--redup);margin-right:2px}
.dbx-pilih{position:relative}
.dbx .dbx-field{display:inline-flex;align-items:center;gap:8px;height:36px;min-width:170px;padding:0 12px;border:1px solid var(--garis);border-radius:10px;background:var(--kartu);color:var(--teks);font-size:13.5px;white-space:nowrap}
.dbx .dbx-field:hover{background:var(--halus)}
.dbx .dbx-field[data-aktif=true]{border-color:var(--utama);background:var(--utama-lembut);color:var(--utama)}
.dbx-field[data-aktif=true] svg{color:var(--utama)}
.dbx-field svg{width:16px;height:16px;flex:none;color:var(--redup)}
.dbx-field .kosong{color:var(--redup)}
.dbx-chips{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.dbx .dbx-chip{height:30px;padding:0 12px;border:1px solid var(--garis);border-radius:999px;background:var(--kartu);color:var(--teks);font-size:13px;white-space:nowrap}
.dbx .dbx-chip:hover{background:var(--halus)}
.dbx .dbx-chip[aria-pressed=true]{background:var(--utama-lembut);border-color:var(--utama);color:var(--utama);font-weight:500}
.dbx-pop{position:absolute;z-index:30;top:calc(100% + 6px);left:0;width:284px;padding:12px;border:1px solid var(--garis);border-radius:14px;background:var(--kartu);box-shadow:0 12px 32px rgba(0,0,0,.14)}
.dbx-pop-kepala{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px}
.dbx-pop-kepala b{font-size:14px;font-weight:600}
.dbx .dbx-ikon{width:30px;height:30px;border-radius:8px;font-size:18px;line-height:1;color:var(--redup)}
.dbx .dbx-ikon:hover{background:var(--halus);color:var(--teks)}
.dbx-grid-bulan{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.dbx .dbx-sel{height:36px;border-radius:8px;font-size:13px}
.dbx .dbx-sel:hover{background:var(--halus)}
.dbx .dbx-sel[aria-pressed=true]{background:var(--utama-isi);color:var(--utama-di);font-weight:500}
.dbx-kal{display:grid;grid-template-columns:repeat(7,1fr);row-gap:2px;text-align:center}
.dbx-kal .hari{padding:4px 0;font-size:11.5px;color:var(--redup)}
.dbx .dbx-tgl{height:34px;font-size:13px;font-variant-numeric:tabular-nums;border-radius:0}
.dbx .dbx-tgl:hover{background:var(--halus);border-radius:8px}
.dbx .dbx-tgl[data-luar=true]{color:var(--redup);opacity:.55}
.dbx .dbx-tgl[data-dalam=true]{background:var(--utama-lembut);border-radius:0}
.dbx .dbx-tgl[data-hariini=true]{box-shadow:inset 0 0 0 1px var(--utama);border-radius:8px}
.dbx .dbx-tgl[data-ujung=true]{background:var(--utama-isi);color:var(--utama-di);border-radius:8px;font-weight:600;opacity:1}
.dbx-pop-kaki{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:10px;font-size:12.5px;color:var(--redup)}
.dbx .dbx-teks{padding:4px 6px;border-radius:6px;font-size:13px;color:var(--utama);text-decoration:underline;text-underline-offset:3px}
.dbx .dbx-teks:hover{background:var(--halus)}
.dbx .dbx-teks[aria-pressed=true]{font-weight:600}
.dbx-catatan{flex:1 1 100%;margin:0;font-size:12.5px;color:var(--redup)}
.dbx-kolom{height:36px;padding:0 12px;border:1px solid var(--garis);border-radius:10px;background:var(--kartu);color:var(--teks)}
.dbx-grid{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:16px;align-items:stretch}
.dbx-kartu{grid-column:span var(--lebar,12);display:flex;flex-direction:column;min-width:0;padding:18px 20px;border:1px solid var(--garis);border-radius:14px;background:var(--kartu);container-type:inline-size;transition:opacity .15s}
.dbx-kartu[data-muat=true]{opacity:.55}
.dbx-judul{display:flex;flex-wrap:wrap;gap:8px 16px;justify-content:space-between;align-items:flex-start;margin-bottom:14px}
.dbx-judul h3{font-size:15px;font-weight:600;line-height:1.4}
.dbx-judul p{font-size:13px;color:var(--redup);max-width:75ch}
.dbx-nilai{font-size:24px;font-size:clamp(16px,7.5cqw,24px);font-weight:600;line-height:1.25;letter-spacing:-.015em;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.dbx-nilai[data-nol=true]{color:var(--redup)}
.dbx-nilai-klik{font-family:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer;text-align:left;text-decoration:underline dotted;text-underline-offset:4px;text-decoration-color:var(--garis)}
.dbx-nilai-klik[data-nol=true]{color:var(--redup)}
.dbx-nilai-klik:hover,.dbx-nilai-klik:focus-visible{color:var(--utama);outline:none}
.dbx-batang{display:grid;grid-template-columns:fit-content(50%) minmax(0,1fr);gap:2px 12px}
.dbx .dbx-baris{display:grid;grid-column:1/-1;grid-template-columns:subgrid;align-items:center;width:100%;min-height:30px;padding:2px 6px;border-radius:8px;text-align:left}
.dbx .dbx-baris:hover,.dbx .dbx-baris:focus-visible{background:var(--halus)}
.dbx-baris>span:first-child{color:var(--redup);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dbx-jalur{display:flex;align-items:center;gap:8px;min-width:0}
.dbx-isi{height:14px;border-radius:0 4px 4px 0;background:var(--s1);flex:0 0 auto;min-width:2px}
.dbx-angka{font-variant-numeric:tabular-nums;white-space:nowrap}
.dbx-angka.negatif{color:#dc2626;font-weight:600}
.dbx-baris-divergen{min-height:34px}
.dbx-jalur-divergen{display:grid;grid-template-columns:minmax(0,1fr) max-content;gap:10px;align-items:center;width:100%}
.dbx-plot{position:relative;height:18px;min-width:0}
.dbx-garis-tengah{position:absolute;left:50%;top:-4px;bottom:-4px;width:2px;margin-left:-1px;background:var(--redup);opacity:.45;pointer-events:none}
.dbx-isi-div{position:absolute;top:2px;height:14px;min-width:2px}
.dbx-isi-div.positif{left:50%;background:var(--s1);border-radius:0 4px 4px 0}
.dbx-isi-div.negatif{right:50%;background:#dc2626;border-radius:4px 0 0 4px}
.dbx-batang-divergen{grid-template-columns:fit-content(40%) minmax(0,1fr) max-content}
.dbx-batang-divergen .dbx-jalur-divergen{display:contents}
.dbx-batang-divergen .dbx-angka{text-align:right}
.dbx-div-info{display:grid;grid-column:1/-1;grid-template-columns:subgrid;margin-top:2px;padding:0 6px;font-size:11.5px;color:var(--redup)}
.dbx-div-sumbu{display:grid;grid-template-columns:1fr auto 1fr;gap:6px}
.dbx-div-sumbu>span:last-child{text-align:right}
.dbx-tegak{position:relative;display:flex;gap:8px;height:204px;padding-left:56px}
.dbx-kisi{position:absolute;left:0;right:0;border-top:1px solid var(--garis);font-size:12px;color:var(--redup);font-variant-numeric:tabular-nums}
.dbx-kisi span{position:absolute;left:0;top:-9px;background:var(--kartu);padding-right:8px}
.dbx .dbx-pilar{position:relative;flex:1 1 0;min-width:0;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;padding-bottom:38px}
.dbx-pilar i{display:block;width:24px;max-width:70%;min-height:2px;border-radius:4px 4px 0 0;background:var(--s1)}
.dbx-pilar b{font-weight:500;font-size:12px;margin-bottom:4px;white-space:nowrap}
.dbx-pilar em{position:absolute;top:calc(100% - 34px);font-style:normal;font-size:12px;line-height:16px;color:var(--redup);text-align:center;white-space:nowrap}
.dbx-pilar small{display:block;font-size:12px}
.dbx-utuh{display:flex;gap:2px;height:10px;margin-bottom:14px;border-radius:999px;overflow:hidden;background:var(--halus)}
.dbx-donat-bungkus{display:flex;flex-direction:column;align-items:center;gap:10px}
.dbx-donat{display:block;width:160px;max-width:70%;height:auto;overflow:visible}
.dbx-donat path,.dbx-donat circle{cursor:default;transition:opacity .15s}
.dbx-donat-klik path,.dbx-donat-klik circle{cursor:pointer}
.dbx-donat path{stroke:var(--kartu);stroke-width:2;stroke-linejoin:round}
.dbx-donat path:hover,.dbx-donat path:focus,.dbx-donat circle:hover,.dbx-donat circle:focus{opacity:.82;outline:none}
.dbx-donat text{fill:var(--teks);font-family:inherit}
.dbx-donat-nilai{font-size:22px;font-weight:600}
.dbx-donat-label{fill:var(--redup)!important;font-size:11px}
.dbx-donat-bungkus .dbx-legenda{width:100%}
.dbx-tautan{color:var(--utama);font-weight:500;text-decoration:underline;text-underline-offset:2px}
button.dbx-tautan{background:none;border:0;padding:0;font:inherit;cursor:pointer;text-align:left;color:var(--utama);text-decoration:underline}
.dbx-tautan:hover{color:var(--teks)}
.dbx-legenda{display:grid;gap:2px;margin:0;padding:0;list-style:none}
.dbx-legenda li{display:grid;grid-template-columns:10px minmax(0,1fr) auto 48px;gap:10px;align-items:center;min-height:28px}
.dbx-legenda li.dbx-legenda-klik{cursor:pointer}
.dbx-legenda li.dbx-legenda-klik:hover,.dbx-legenda li.dbx-legenda-klik:focus-visible{background:var(--halus);border-radius:8px;outline:none}
.dbx-legenda i{width:10px;height:10px;border-radius:3px}
.dbx-legenda li>span:last-child{color:var(--redup);text-align:right;font-variant-numeric:tabular-nums}
.dbx-alat-tabel{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;justify-content:space-between;margin-bottom:8px}
.dbx-cari{width:min(280px,100%)}
.dbx-gulir{overflow-x:auto;margin:0 -20px;padding:0 20px}
.dbx table{width:100%;border-collapse:collapse;font-size:13.5px}
.dbx th{padding:0;text-align:left;font-weight:500;color:var(--redup);border-bottom:1px solid var(--garis);white-space:nowrap}
.dbx th button{display:inline-flex;gap:4px;padding:9px 10px;white-space:nowrap}
.dbx th button:hover{color:var(--teks)}
.dbx td{padding:9px 10px;border-bottom:1px solid var(--garis);vertical-align:top;white-space:nowrap}
.dbx td>div{max-width:320px;overflow:hidden;text-overflow:ellipsis}
.dbx tbody tr:last-child td{border-bottom:0}
.dbx tbody tr:hover td{background:var(--halus)}
.dbx .kanan{text-align:right;font-variant-numeric:tabular-nums}
.dbx td.kanan>div{margin-left:auto}
.dbx-kaki{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;justify-content:space-between;margin-top:12px;color:var(--redup);font-size:13px}
.dbx-kaki label{display:inline-flex;gap:8px;align-items:center}
.dbx-halaman{display:flex;gap:8px;align-items:center}
.dbx-kosong{padding:18px;border-radius:10px;background:var(--halus);color:var(--redup)}
.dbx-kosong b{display:block;color:var(--teks);font-weight:600}
.dbx-galat{display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;padding:14px 18px;border:1px solid var(--garis);border-radius:10px;background:var(--halus)}
.dbx-rangka{height:14px;border-radius:6px;background:var(--halus)}
.dbx-tip{position:absolute;z-index:20;pointer-events:none;max-width:260px;padding:8px 12px;border:1px solid var(--garis);border-radius:10px;background:var(--kartu);box-shadow:0 6px 20px rgba(0,0,0,.12);font-size:13px}
.dbx-tip b{display:block;font-size:14px;font-weight:600}
.dbx-tip span{color:var(--redup)}
.dbx-panel{position:fixed;inset:0;margin:auto;width:min(860px,calc(100vw - 32px));max-height:calc(100dvh - 64px);overflow:auto;padding:20px;border:1px solid var(--garis);border-radius:16px;background:var(--kartu);color:var(--teks);box-sizing:border-box;box-shadow:0 18px 60px rgba(0,0,0,.25)}
.dbx-panel::backdrop{background:rgba(0,0,0,.4)}
@container (max-width:860px){.dbx-kartu{grid-column:span 12}.dbx-kartu[data-jenis=number]{grid-column:span 6}}
@container (max-width:460px){.dbx-kartu[data-jenis=number]{grid-column:span 12}}
@media (prefers-reduced-motion:reduce){.dbx-kartu{transition:none}}
`;
