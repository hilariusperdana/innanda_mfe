export interface AlurkerjaFormMethods {
  getValues?: (name?: string) => any;
  setValue?: (name: string, value: any, options?: { shouldDirty?: boolean; shouldValidate?: boolean; shouldTouch?: boolean }) => void;
  watch?: (name?: string) => any;
  setError?: (name: string, error: { type?: string; message?: string }) => void;
  clearErrors?: (name?: string) => void;
  register?: (name: string, options?: { validate?: (value: any) => boolean | string }) => any;
}

export interface AlurkerjaMfeItem {
  name: string;
  label?: { en?: string; id?: string } | string;
  disabled?: boolean;
  defaultValue?: any;
  constraints?: {
    required?: boolean;
    required_if?: { expression?: string };
  };
  additional_mfe_config?: any;
}

export interface AlurkerjaMfeInputProps {
  props?: {
    form?: AlurkerjaFormMethods;
    item?: AlurkerjaMfeItem;
  };
  form?: AlurkerjaFormMethods;
  item?: AlurkerjaMfeItem;
  alurkerjaParams?: Record<string, any>;
}

/**
 * Compact row keys to stay safely within Camunda's VARCHAR(4000) process variable limit:
 * m  = Nama Material
 * u  = Satuan
 * g  = Lokasi Gudang
 * sj = Aktual Surat Jalan
 * op = Opname Terpakai
 * sl = Selisih (sj - op)
 * st = Status Kesesuaian ("Sesuai" | "Tidak Sesuai")
 * k  = Keterangan (termasuk catatan substitusi material)
 */
export interface CompactOpnameRow {
  m: string;
  u: string;
  g: string;
  sj: number;
  op: number;
  sl: number;
  st: "Sesuai" | "Tidak Sesuai";
  k: string;
}
