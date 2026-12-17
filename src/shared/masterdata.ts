// Membaca Master Data dengan token pengguna. Hasil disimpan selama halaman terbuka; kegagalan tidak disimpan supaya bisa dicoba lagi.
import type { DynamicColumnDef, DynamicTableConfig } from "./types/tabel.ts";
import { konfigurasiWorkspace } from "./konfigurasi.ts";
import { ambilApi, idWorkspace, slugWorkspace } from "./sesi.ts";
import { kolomMaster, samakanKolom, susunPilihan, type PilihanMaster } from "./tabel.ts";

export interface BarisMaster {
  id?: string | number;
  data: Record<string, any>;
}

const simpanan = new Map<string, Promise<BarisMaster[]>>();

export const jalurMaster = (slugTabel: string, rawProps?: any): string =>
  `${window.location.origin}/api/v1/probis/masterdata/${encodeURIComponent(idWorkspace(slugWorkspace(rawProps)))}/${encodeURIComponent(slugTabel)}/records`;

async function ambilSemua(slugTabel: string, rawProps?: any): Promise<BarisMaster[]> {
  const hasil: BarisMaster[] = [];
  for (let halaman = 0; halaman < 20; halaman++) {
    const res = await ambilApi(`${jalurMaster(slugTabel, rawProps)}?paginated=true&page=${halaman}&size=100&order=desc&orderBy=created_at`, {}, rawProps);
    if (!res.ok) throw new Error(res.status === 401 || res.status === 403 ? "Akun Anda belum diizinkan membaca Master Data." : `Master Data gagal dibaca (HTTP ${res.status}).`);
    const json = await res.json();
    const daftar = json?.data?.content || json?.data?.data || json?.data?.records || json?.data || [];
    const baris = Array.isArray(daftar) ? daftar : [];
    hasil.push(...baris.map((b: any) => (b?.data && typeof b.data === "object" ? { id: b.id ?? b.data.id, data: b.data } : { id: b?.id, data: b || {} })));
    if (baris.length < 100) break;
  }
  return hasil;
}

export function bacaMaster(slugTabel: string, rawProps?: any, segarkan = false): Promise<BarisMaster[]> {
  const kunci = `${slugWorkspace(rawProps)}/${slugTabel}`;
  if (segarkan) simpanan.delete(kunci);
  let janji = simpanan.get(kunci);
  if (!janji) {
    janji = ambilSemua(slugTabel, rawProps);
    simpanan.set(kunci, janji);
    janji.catch(() => simpanan.delete(kunci));
  }
  return janji;
}

export const slugPreset = (rawProps?: any): string => konfigurasiWorkspace(slugWorkspace(rawProps)).masterPreset;
export const slugTemplate = (rawProps?: any): string => konfigurasiWorkspace(slugWorkspace(rawProps)).masterTemplate;

/** Preset tabel yang aktif, dengan kunci `kode_preset`. */
export async function bacaPreset(rawProps?: any, segarkan = false): Promise<Record<string, DynamicTableConfig>> {
  const hasil: Record<string, DynamicTableConfig> = {};
  for (const { data } of await bacaMaster(slugPreset(rawProps), rawProps, segarkan)) {
    if (data.status === "Nonaktif" || !data.kode_preset || !data.konfigurasi_json) continue;
    try {
      hasil[String(data.kode_preset).trim()] = JSON.parse(data.konfigurasi_json);
    } catch {
      /* JSON preset rusak: dilewati, form akan melaporkan presetnya tidak ditemukan */
    }
  }
  return hasil;
}

/** Pilihan kolom `select` yang bersumber dari Master Data, per kunci kolom. `gagal` = kolom yang masternya tidak terbaca. */
export async function bacaPilihan(columns: DynamicColumnDef[], rawProps?: any): Promise<{ pilihan: Record<string, PilihanMaster>; gagal: string[] }> {
  const pilihan: Record<string, PilihanMaster> = {};
  const gagal: string[] = [];
  await Promise.all(
    columns
      .filter((c) => c.type === "select" && c.optionsMaster)
      .map(async (c) => {
        const slugTabel = String(c.optionsMaster).split(":")[0].trim();
        const kolom = kolomMaster(c);
        if (!slugTabel || !kolom) return;
        try {
          const daftar = (await bacaMaster(slugTabel, rawProps)).map(({ data }) => data);
          const [slugKedua, kolomKedua, labelKedua] = String(c.masterTambahan || "").split(":").map((x) => x.trim());
          // Master kedua hanya pelengkap: bila tidak terbaca, pilihan utama tetap tampil.
          const kedua = slugKedua && kolomKedua ? await bacaMaster(slugKedua, rawProps).catch(() => []) : [];
          const susunan = susunPilihan([...daftar, ...samakanKolom(kedua.map(({ data }) => data), kolomKedua, kolom, labelKedua, c.labelMaster)], kolom, c.labelMaster);
          if (susunan.opsi.length) pilihan[c.key] = susunan;
        } catch {
          gagal.push(c.key); // kolom memakai `options` dari preset
        }
      })
  );
  return { pilihan, gagal };
}

// Halaman Kelola Preset mengirim kabar ini setelah menyimpan, supaya form di tab yang sama memakai preset terbaru.
if (typeof window !== "undefined") window.addEventListener("innanda_presets_updated", () => simpanan.clear());
