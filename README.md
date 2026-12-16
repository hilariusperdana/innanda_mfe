# innanda_mfe — AlurKerja v2 MFE & External Pages (PT Innanda Indah)

Repo ini adalah **source of truth + GitHub Pages output** untuk seluruh MFE Form Field dan External Page PT Innanda Indah (workspace `innandadev`).

- URL remote: `https://hilariusperdana.github.io/innanda_mfe/remoteEntry.js`
- Module Federation name / component scope: `inn_opname`
- GitHub Pages dipublish dari folder **`docs/`** branch `main`.

## Struktur repo

```
innanda_mfe_ghpages/
├─ src/
│  ├─ index.js                         # entry standalone preview
│  ├─ bootstrap.tsx                    # preview lokal (bukan yang dipakai AlurKerja)
│  ├─ mfe/                             # MFE Form Field (di dalam form BPMN)
│  │  ├─ DynamicTableField.tsx         # expose: dynamic_table
│  │  ├─ DocGeneratorField.tsx         # expose: doc_generator
│  │  ├─ DokumenBoqField.tsx           # expose: dokumen_boq
│  │  └─ OpnameTableField.tsx          # expose: opname_table_field
│  ├─ external-pages/                  # Komponen External Page
│  │  ├─ TablePresetBuilderPage.tsx    # expose: table_preset_builder
│  │  └─ HistoryViewerPage.tsx         # expose: history_viewer
│  └─ shared/types/alurkerja.ts        # tipe bersama
├─ templates/                          # template .docx (PR, PO, INVOICE)
├─ scripts/postbuild.mjs               # copy templates + .nojekyll ke docs/
├─ docs/                               # HASIL BUILD (GitHub Pages root)
├─ webpack.config.js
├─ package.json / package-lock.json
├─ tsconfig.json
└─ .github/workflows/ci.yml             (optional, cek build saat PR)
```

## Komponen yang sudah terpasang

| component_name | Jenis | File | Dipakai di |
|---|---|---|---|
| `dynamic_table` | MFE Form | `src/mfe/DynamicTableField.tsx` | BOQ, Logistik, PO, Opname, RAB (preset Master Data) |
| `doc_generator` | MFE Form | `src/mfe/DocGeneratorField.tsx` | Generator dokumen .docx (PR, PO, Invoice) |
| `dokumen_boq` | MFE Form | `src/mfe/DokumenBoqField.tsx` | BOQ versi awal |
| `opname_table_field` | MFE Form | `src/mfe/OpnameTableField.tsx` | Opname versi awal |
| `table_preset_builder` | External Page | `src/external-pages/TablePresetBuilderPage.tsx` | External Page `kelola-preset-tabel-mfe` |
| `history_viewer` | External Page | `src/external-pages/HistoryViewerPage.tsx` | External Page `riwayat-monitoring-proses` |

## Cara memuat di AlurKerja

Semua form MFE dan External Page memakai remote yang sama:

- `url` / `mfe_url`: `https://hilariusperdana.github.io/innanda_mfe/remoteEntry.js`
- `component_scope`: `inn_opname`
- `component_name`: nama expose di tabel atas

External Page di AlurKerja adalah halaman Page Builder berisi field:

```json
{
  "ui_type": "EXTERNAL_MICRO_FRONTEND_FORM",
  "url": "https://hilariusperdana.github.io/innanda_mfe/remoteEntry.js",
  "mfe_url": "https://hilariusperdana.github.io/innanda_mfe/remoteEntry.js",
  "component_scope": "inn_opname",
  "component_name": "table_preset_builder"
}
```

## Menambah MFE Form baru

1. Buat komponen di `src/mfe/NamaField.tsx` (default export, props mengikuti `shared/types/alurkerja.ts`).
2. Daftarkan expose di `webpack.config.js` (bagian `exposes`), mis. `"./nama_field": "./src/mfe/NamaField.tsx"`.
3. Jalankan build:
   ```bash
   npm install
   npm run build
   ```
   Output masuk ke `docs/` (chunk lama otomatis dibersihkan, template & `.nojekyll` disalin).
4. Commit source + `docs/`. Setelah push ke `main`, GitHub Pages langsung menyajikan build baru.
5. Di AlurKerja Form Builder pasang field Micro Frontend dengan `component_scope: inn_opname` dan `component_name: nama_field`.

## Menambah External Page baru

1. Buat komponen halaman di `src/external-pages/NamaPage.tsx`.
2. Daftarkan expose di `webpack.config.js`.
3. Build seperti di atas, commit + push.
4. Di AlurKerja (workspace `innandadev`) buat/halaman External Page via Page Builder (atau MCP `create_external_page`) dengan field `EXTERNAL_MICRO_FRONTEND_FORM` yang menunjuk `url`, `component_scope: inn_opname`, dan `component_name` expose baru. Tidak perlu repo/remoteEntry baru.

## Build & Deploy

```bash
npm install
npm run build   # webpack -> docs/ + postbuild templates/.nojekyll
```

**Pengaturan GitHub Pages (sekali saja):**
- Settings → Pages → Build and deployment → **Deploy from a branch**
- Branch: `main`, folder: **`/docs`**

Dengan folder `/docs`, URL publik tetap sama: `https://hilariusperdana.github.io/innanda_mfe/remoteEntry.js`.

Jangan edit isi `docs/` manual — selalu generate dari `npm run build`.

## Konvensi penamaan
- File komponen: `PascalCase.tsx`
- Expose / `component_name`: `snake_case`
- MFE form di `src/mfe/`, external page di `src/external-pages/`
- File docx template di `templates/`

## Catatan
- Folder `addons/innanda-opname-table/` tetap ada untuk kebutuhan metadata/addon publish (`index.json`, `views/dist`). Jika ada komponen baru, sinkronkan `views/dist` bila jalur addon publish masih dipakai.
- Riwayat git lama berisi chunk build lama; build baru ke `docs/` sudah bersih dan hanya berisi chunk aktif.
