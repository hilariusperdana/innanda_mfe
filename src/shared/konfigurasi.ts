// Satu-satunya tempat nilai yang berbeda antar workspace. Saat pindah ke workspace lain (mis. production),
// tambahkan satu baris di WORKSPACE; komponen lain tidak perlu diubah.
interface KonfigurasiWorkspace {
  tenantId: string;
  masterPreset: string;
  masterTemplate: string;
  masterTemplateEmail: string;
  masterPindahBuku: string;
  masterKurs: string;
}

const WORKSPACE: Record<string, KonfigurasiWorkspace> = {
  innandadev: {
    tenantId: "87",
    masterPreset: "Master-Preset-Tabel-MFE-Iy302",
    masterTemplate: "Master-Template-Dokumen-YhzHf",
    masterTemplateEmail: "Master-Template-Email",
    masterPindahBuku: "Pindah-Buku-CkDBa",
    masterKurs: "Master-Kurs",
  },
};

export const WORKSPACE_BAWAAN = "innandadev";

export const konfigurasiWorkspace = (slug: string): KonfigurasiWorkspace => WORKSPACE[slug] || WORKSPACE[WORKSPACE_BAWAAN];

export const tenantIdTerdaftar = (slug: string): string => WORKSPACE[slug]?.tenantId || "";
