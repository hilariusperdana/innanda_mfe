export interface DynamicColumnDef {
  key: string;
  label: string;
  type: "text" | "number" | "select" | "formula" | "status";
  options?: string[];
  /** Pilihan diambil dari Master Data, format "slug-tabel:kolom" (mis. "Master-Vendor-UZ5rw:vendor_name"). `options` jadi cadangan. */
  optionsMaster?: string;
  /** Master kedua yang pilihannya ikut ditawarkan, format "slug-tabel:kolom:kolom label". Dipakai selama kode lama masih beredar. */
  masterTambahan?: string;
  /** Kolom Master Data yang ikut tampil di teks pilihan: "kode · label". Nilai yang tersimpan tetap kodenya. */
  labelMaster?: string;
  /** Saat pilihan berubah, isi kunci baris lain dari rekaman master: { kunciBaris: "kolom_master" }. Kunci boleh bukan kolom (mis. `gid`). */
  isiMaster?: Record<string, string>;
  /** Hanya tawarkan rekaman master yang kolom `kolom`-nya sama dengan nilai field atau variabel proses `dariField` (mis. gudang di provinsi project).
   *  Bila nilainya kosong atau tidak ada rekaman aktif yang cocok, semua pilihan tetap tampil. */
  saringMaster?: { kolom: string; dariField: string };
  formula?: string; // e.g. "sj - op", "qty * harga", "SUM_GROUP"
  statusField?: string; // field key to evaluate for status badge (0 => matchText, !=0 => mismatchText)
  matchText?: string;
  mismatchText?: string;
  required?: boolean;
  total?: boolean;
  placeholder?: string;
  width?: number;
  excelAliases?: string[];
  readOnly?: boolean;
  position?: "beforeGroup" | "afterGroup";
  headerBg?: string;
}

export interface DynamicGroupDef {
  groupLabel: string; // e.g. "Volume"
  defaultColumns: string[]; // e.g. ["Lokasi 1", "Lokasi 2", ...]
  allowAddRemove?: boolean;
  totalLabel?: string; // e.g. "Total Volume"
  totalKey?: string; // e.g. "totalVol"
}

export interface SyncTotalRule {
  columnKey: string;
  targetField: string;
}

/** Kolom angka yang diisi dari hasil question, dicocokkan lewat isi kolom kunci. */
export interface IsiDataRule {
  question_id: string | number;
  dashboard_id?: string | number;
  /** "LIVE" bila question membaca Database Table. */
  mode?: string;
  parameter?: Record<string, any>;
  /** { kunciBaris: "kolom_question" } */
  kunci: Record<string, string>;
  /** { kunciBaris: "kolom_question" } */
  isi: Record<string, string>;
}

export interface DynamicTableConfig {
  preset?: string;
  title?: string;
  subtitle?: string;
  columns?: DynamicColumnDef[];
  extraColumns?: DynamicColumnDef[];
  readOnlyColumns?: string[];
  /** Kolom yang tidak ditampilkan; datanya tetap tersimpan. */
  sembunyikanKolom?: string[];
  /** Kolom yang disembunyikan selama semua barisnya kosong. */
  sembunyikanKolomKosong?: string[];
  isiData?: IsiDataRule;
  readOnlyGroup?: boolean;
  syncTotalToField?: SyncTotalRule | SyncTotalRule[];
  dynamicGroup?: DynamicGroupDef;
  enableExcel?: boolean;
  enableTemplate?: boolean;
  readOnly?: boolean;
  templateFileName?: string;
}

/** Isi variabel proses dari `dynamic_table`. */
export interface TableStatePayload {
  g?: string[]; // dynamicGroup column names (if dynamicGroup enabled)
  r: Record<string, any>[];
}
