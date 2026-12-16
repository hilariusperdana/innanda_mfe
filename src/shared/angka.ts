// Membaca angka dari Excel atau isian teks dengan kebiasaan penulisan Indonesia.
// "1.250.000" dan "12.500" = ribuan; "12,5" dan "2.5" = desimal; "Rp 5.000,-" dan "(1.250)" juga dikenali.
export function parseNumber(val: any): number {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (typeof val !== "string") return 0;
  let t = val.replace(/[\s ]/g, "").replace(/rp\.?|idr/gi, "");
  const negatif = /^-./.test(t) || /^\(.*\)$/.test(t);
  t = t.replace(/^[-+(]+/, "");
  const depan = t.match(/^[\d.,]+/);
  if (!depan) return 0;
  let s = depan[0].replace(/[.,]+$/, "");
  const titik = s.lastIndexOf(".");
  const koma = s.lastIndexOf(",");
  if (titik >= 0 && koma >= 0) {
    s = koma > titik ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (koma >= 0) {
    s = s.indexOf(",") !== koma ? s.replace(/,/g, "") : s.replace(",", ".");
  } else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, "");
  }
  const n = parseFloat(s);
  if (!Number.isFinite(n)) return 0;
  return negatif ? -n : n;
}

export const angkaId = (n: any): string => parseNumber(n).toLocaleString("id-ID");
