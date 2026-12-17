import React, { useMemo, useRef, useState } from "react";
import type { AlurkerjaMfeInputProps } from "../shared/types/alurkerja";
import { cetakDokumen } from "../shared/cetak";
import { buatDokumen, unduhBlob, type Dokumen } from "../shared/dokumen";
import { judulPenanda } from "../shared/isi-dokumen";
import { HURUF, kotakPesan, tombol, WARNA } from "../shared/tema";
import { useTinggi } from "../shared/useTinggi";
import { adaVersiBaru } from "../shared/versi";

export interface DocGeneratorConfig {
  templateCode?: string; // "PR" | "PO" | "INVOICE" | ...
  title?: string;
  subtitle?: string;
  templateUrl?: string;
  masterDataSlug?: string;
  /** Nama variabel tabel untuk rincian item. Bawaan: dokumenBOQVendor, dokumenBOQ, lalu tabelRAB. */
  tableField?: string;
  /** Tombol "Ganti Template". Bawaan: tampil, kecuali surat jalan yang formatnya sudah resmi. */
  gantiTemplate?: boolean | string;
}

const FORMAT_RESMI = ["SURAT_JALAN"];

function parseCfg(raw: any): DocGeneratorConfig {
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) || {};
    } catch {
      return {};
    }
  }
  return raw && typeof raw === "object" ? raw : {};
}

const polos = (vars: any): Record<string, any> =>
  Object.fromEntries(Object.entries(vars || {}).map(([k, v]: [string, any]) => [k, v && typeof v === "object" && "value" in v ? v.value : v]));

export default function DocGeneratorField(rawProps: AlurkerjaMfeInputProps) {
  const form = rawProps?.props?.form || rawProps?.form;
  const item = rawProps?.props?.item || rawProps?.item;
  const fieldName = item?.name || "generatedDoc";

  const cfg = useMemo(() => parseCfg(item?.additional_mfe_config), [item?.additional_mfe_config]);
  const templateCode = (cfg.templateCode || "PR").toUpperCase();
  const labelText = cfg.title || (typeof item?.label === "string" ? item.label : item?.label?.id || item?.label?.en) || `Dokumen ${templateCode}`;

  const bolehGanti = cfg.gantiTemplate === undefined || cfg.gantiTemplate === "" ? !FORMAT_RESMI.includes(templateCode) : [true, "ya", "true"].includes(cfg.gantiTemplate);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const akarRef = useTinggi();
  const [customBuf, setCustomBuf] = useState<{ name: string; buffer: ArrayBuffer } | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ type: "ok" | "peringatan" | "galat"; text: string } | null>(null);

  const jalankan = async (tindakan: (d: Dokumen) => string) => {
    setBusy(true);
    setStatus(null);
    try {
      const p = rawProps?.alurkerjaParams || {};
      const isian = Object.fromEntries(Object.entries(polos(form?.getValues?.())).filter(([, v]) => v !== undefined && v !== null && v !== ""));
      const vars = { ...polos(p.variables), ...polos(p.processVariables), ...polos(p.task?.variables), ...isian };
      const usang = adaVersiBaru();
      const d = await buatDokumen(templateCode, vars, rawProps, { slug: cfg.masterDataSlug, url: cfg.templateUrl, buffer: customBuf?.buffer, namaTabel: cfg.tableField });
      const pesan = tindakan(d);
      form?.setValue?.(fieldName, d.namaBerkas, { shouldDirty: true });
      const catatan = [
        (await usang) ? "Halaman ini masih memakai komponen versi lama, jadi hasil cetaknya bisa memakai format lama. Muat ulang halaman (Ctrl + F5), lalu cetak lagi." : "",
        d.kosong.length ? `Belum ada data untuk: ${[...new Set(d.kosong.map(judulPenanda))].join(", ")}. Di dokumen ditulis "-"; lengkapi form lalu buat ulang.` : "",
        d.meluap ? "Isinya terlalu banyak untuk satu halaman. Bagi barangnya ke dua dokumen." : "",
      ].filter(Boolean);
      setStatus({ type: catatan.length ? "peringatan" : "ok", text: [pesan, ...catatan].join(" ") });
    } catch (err: any) {
      setStatus({ type: "galat", text: err?.message || "Dokumen gagal dibuat." });
    } finally {
      setBusy(false);
    }
  };

  const handleCustomTemplateUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCustomBuf({ name: file.name, buffer: await file.arrayBuffer() });
    setStatus({ type: "ok", text: `Template "${file.name}" dipakai untuk dokumen ini.` });
    e.target.value = "";
  };

  return (
    <div ref={akarRef} className="inn-mfe" style={{ width: "100%", background: WARNA.kartu, color: WARNA.teks, border: `1px solid ${WARNA.garis}`, borderRadius: 12, padding: 14, boxSizing: "border-box", fontFamily: HURUF }}>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 600 }}>{labelText}</div>
          <div style={{ fontSize: 12, color: WARNA.redup, marginTop: 2 }}>
            {cfg.subtitle || (customBuf ? `Template: ${customBuf.name}` : "Terisi otomatis dari data proses dan tabel material.")}
          </div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
          {bolehGanti && (
            <>
              <input ref={fileInputRef} type="file" accept=".docx" onChange={handleCustomTemplateUpload} style={{ display: "none" }} />
              <button type="button" disabled={busy} onClick={() => fileInputRef.current?.click()} style={tombol("biasa")}>Ganti Template</button>
            </>
          )}
          <button type="button" disabled={busy} onClick={() => jalankan((d) => { cetakDokumen(d.xml, d.namaBerkas, d); return "Jendela cetak dibuka."; })} style={tombol("lembut")}>Cetak / PDF</button>
          <button type="button" disabled={busy} onClick={() => jalankan((d) => { unduhBlob(d.blob, d.namaBerkas); return `${d.namaBerkas} diunduh.`; })} style={tombol("utama")}>{busy ? "Memproses…" : `Unduh ${templateCode} (Word)`}</button>
        </div>
      </div>
      {status && <div role="status" style={{ ...kotakPesan(status.type), marginTop: 10 }}>{status.text}</div>}
    </div>
  );
}
