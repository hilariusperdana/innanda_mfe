export interface DynamicColumnDef {
  key: string;
  label: string;
  type: "text" | "number" | "select" | "formula" | "status";
  options?: string[];
  /** Pilihan diambil dari Master Data, format "slug-tabel:kolom" (mis. "Master-Vendor-UZ5rw:vendor_name"). `options` jadi cadangan. */
  optionsMaster?: string;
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

export interface DynamicTableConfig {
  preset?: string;
  title?: string;
  subtitle?: string;
  columns?: DynamicColumnDef[];
  extraColumns?: DynamicColumnDef[];
  readOnlyColumns?: string[];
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
