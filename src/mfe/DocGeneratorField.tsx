import React, { useMemo, useRef, useState } from "react";
import PizZip from "pizzip";
import { AlurkerjaMfeInputProps } from "../shared/types/alurkerja";

export interface DocGeneratorConfig {
  templateCode?: string; // "PR" | "PO" | "INVOICE" | ...
  title?: string;
  subtitle?: string;
  templateUrl?: string;
  masterDataSlug?: string;
}

const DEFAULT_BASE_TPL_URL = "https://hilariusperdana.github.io/innanda_mfe/templates";

function parseCfg(raw: any): DocGeneratorConfig {
  if (!raw) return {};
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return {};
    }
  }
  return typeof raw === "object" ? raw : {};
}

function escapeXml(str: string): string {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildContext(formValues: Record<string, any>): Record<string, string> {
  const ctx: Record<string, string> = {};
  for (const [k, v] of Object.entries(formValues || {})) {
    if (v === null || v === undefined) continue;
    if (typeof v === "object") {
      try {
        ctx[k] = JSON.stringify(v);
      } catch {
        ctx[k] = String(v);
      }
    } else {
      ctx[k] = String(v);
    }
  }
  const nowStr = new Date().toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
  ctx.generated_doc_timestamp = ctx.generated_doc_timestamp || nowStr;
  ctx.generated_date = ctx.generated_date || nowStr;

  // Convenient aliases so PR/PO/Invoice templates always match form fields
  ctx.project_id = ctx.project_id || ctx.projectId || ctx.idProject || ctx.kodeProject || "PRJ-DEMO-0001";
  ctx.spk_id = ctx.spk_id || ctx.no_spk || ctx.nomorKontrakSPK || ctx.nomorOrderProvider || "SPK-DEMO-0001";
  ctx.pr_id = ctx.pr_id || ctx.no_pr || ctx.nomorPR || "PR-DEMO-0001";
  ctx.po_id = ctx.po_id || ctx.no_po || ctx.nomorPO || "PO-DEMO-0001";
  ctx.no_invoice = ctx.no_invoice || ctx.nomorInvoice || "INV-DEMO-0001";
  ctx.provider = ctx.provider || ctx.provider_id || "Dummy Provider";
  ctx.vendor_id = ctx.vendor_id || ctx.vendor || "Dummy Vendor";
  ctx.gudang_id = ctx.gudang_id || ctx.gudang || ctx.wilayahProject || ctx.lokasiProject || "Dummy Gudang Region 1";
  ctx.nilai_jual = ctx.nilai_jual || ctx.nominalPenagihan || ctx.nominalInvoice || ctx.nilaiTagihan || "0";
  return ctx;
}

/**
 * Replace {{ key }} and ${key} inside Word XML, even if Microsoft Word split a tag across multiple <w:t> runs.
 */
function replacePlaceholdersInWordXml(xml: string, ctx: Record<string, string>): string {
  // First merge split runs inside {{ ... }} or ${ ... } within same paragraph
  const merged = xml.replace(/(?:\{\{|\$\{)[\s\S]*?(?:\}\}|\})/g, (match) => {
    const plain = match.replace(/<[^>]+>/g, "");
    if (/^(?:\{\{\s*[a-zA-Z0-9_.\-]+\s*\}\}|\$\{\s*[a-zA-Z0-9_.\-]+\s*\})$/.test(plain)) {
      return plain;
    }
    return match;
  });

  const replacer = (_: string, rawKey: string) => {
    const key = rawKey.trim();
    const val = ctx[key] !== undefined ? ctx[key] : "";
    return escapeXml(val);
  };

  let out = merged.replace(/\{\{\s*([a-zA-Z0-9_.\-]+)\s*\}\}/g, replacer);
  out = out.replace(/\$\{\s*([a-zA-Z0-9_.\-]+)\s*\}/g, replacer);
  return out;
}

function extractPlainLinesFromDocxXml(xml: string): string[] {
  const paras = xml.split(/<\/w:p>/g);
  const lines: string[] = [];
  for (const p of paras) {
    const txt = p
      .replace(/<[^>]+>/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/\s+/g, " ")
      .trim();
    if (txt) lines.push(txt);
  }
  return lines;
}

export default function DocGeneratorField(rawProps: AlurkerjaMfeInputProps) {
  const form = rawProps?.props?.form || rawProps?.form;
  const item = rawProps?.props?.item || rawProps?.item;
  const fieldName = item?.name || "generatedDoc";

  const cfg = useMemo(() => parseCfg(item?.additional_mfe_config), [item?.additional_mfe_config]);
  const templateCode = (cfg.templateCode || "PR").toUpperCase();
  const defaultTemplateUrl = cfg.templateUrl || `${DEFAULT_BASE_TPL_URL}/${templateCode}.docx`;
  const masterDataSlug = cfg.masterDataSlug || "Master-Template-Dokumen-YhzHf";

  const labelText = useMemo(() => {
    if (cfg.title) return cfg.title;
    if (typeof item?.label === "string") return item.label;
    return item?.label?.id || item?.label?.en || `Generate Dokumen ${templateCode}`;
  }, [cfg.title, item?.label, templateCode]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [customBuf, setCustomBuf] = useState<{ name: string; buffer: ArrayBuffer } | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  async function resolveTemplateArrayBuffer(): Promise<{ buffer: ArrayBuffer; sourceLabel: string }> {
    if (customBuf) {
      return { buffer: customBuf.buffer, sourceLabel: `Custom: ${customBuf.name}` };
    }

    // 1. Try reading template_url from AlurKerja Master Data (same-origin) if available
    let targetUrl = defaultTemplateUrl;
    try {
      const mdRes = await fetch(`/api/v1/master-data/${masterDataSlug}/records?limit=50`, { credentials: "include" });
      if (mdRes.ok) {
        const mdJson = await mdRes.json();
        const records = mdJson?.data?.content || mdJson?.data || mdJson?.records || [];
        if (Array.isArray(records)) {
          const found = records.find((r: any) => {
            const d = r?.data || r;
            return String(d?.template_code || "").toUpperCase() === templateCode;
          });
          const d = found?.data || found;
          if (d?.template_url && typeof d.template_url === "string") {
            targetUrl = d.template_url;
          }
        }
      }
    } catch {
      // Fallback silently to defaultTemplateUrl (GitHub Pages)
    }

    const res = await fetch(targetUrl);
    if (!res.ok) {
      throw new Error(`Gagal mengunduh template ${templateCode} (${res.status})`);
    }
    return { buffer: await res.arrayBuffer(), sourceLabel: `${templateCode}.docx` };
  }

  async function renderDocx(): Promise<{ blob: Blob; filename: string; renderedXml: string }> {
    const { buffer } = await resolveTemplateArrayBuffer();
    const formValues = (form?.getValues ? form.getValues() : {}) || {};
    const ctx = buildContext(formValues);

    const zip = new PizZip(buffer);
    let mainDocXml = "";
    const xmlTargets = Object.keys(zip.files).filter((f) => /^word\/(document|header\d*|footer\d*)\.xml$/i.test(f));

    for (const path of xmlTargets) {
      const xml = zip.file(path)?.asText() || "";
      const replaced = replacePlaceholdersInWordXml(xml, ctx);
      zip.file(path, replaced);
      if (path.toLowerCase() === "word/document.xml") {
        mainDocXml = replaced;
      }
    }

    const blob = zip.generate({
      type: "blob",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });

    const idTag = (ctx.po_id || ctx.pr_id || ctx.no_invoice || ctx.project_id || "DOC").replace(/[^A-Za-z0-9_-]+/g, "_");
    const filename = `${templateCode}_${idTag}.docx`;

    // Record generated filename into form value so AlurKerja History captures it
    if (form?.setValue) {
      form.setValue(fieldName, filename, { shouldDirty: true });
    }

    return { blob, filename, renderedXml: mainDocXml };
  }

  const handleDownloadDocx = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const { blob, filename } = await renderDocx();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus({ type: "ok", text: `Dokumen "${filename}" berhasil di-generate & diunduh dari template ${templateCode}.` });
    } catch (err: any) {
      setStatus({ type: "err", text: err?.message || "Gagal merender dokumen .docx" });
    } finally {
      setBusy(false);
    }
  };

  const handlePrintPdf = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const { renderedXml, filename } = await renderDocx();
      const lines = extractPlainLinesFromDocxXml(renderedXml);
      const win = window.open("", "_blank", "width=850,height=900");
      if (!win) {
        throw new Error("Pop-up diblokir browser. Izinkan pop-up atau gunakan tombol Download .docx.");
      }
      win.document.write(`<!doctype html><html><head><title>${filename.replace(/\.docx$/i, ".pdf")}</title>
        <style>
          body { font-family: Arial, sans-serif; padding: 32px; color: #0f172a; line-height: 1.5; }
          .hdr { border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 18px; display:flex; justify-content:space-between; }
          .line { margin: 6px 0; font-size: 13px; }
          .line:first-child { font-size: 16px; font-weight: 700; }
        </style>
      </head><body>
        <div class="hdr"><strong>PT INNANDA INDAH</strong><span>${templateCode}</span></div>
        ${lines.map((l) => `<div class="line">${escapeXml(l)}</div>`).join("")}
      </body></html>`);
      win.document.close();
      win.focus();
      setTimeout(() => win.print(), 250);
      setStatus({ type: "ok", text: `Preview cetak PDF untuk "${filename}" dibuka.` });
    } catch (err: any) {
      setStatus({ type: "err", text: err?.message || "Gagal membuka preview PDF" });
    } finally {
      setBusy(false);
    }
  };

  const handleCustomTemplateUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buffer = await file.arrayBuffer();
    setCustomBuf({ name: file.name, buffer });
    setStatus({ type: "ok", text: `Template kustom "${file.name}" siap dipakai untuk generate.` });
  };

  return (
    <div
      style={{
        width: "100%",
        background: "#f8fafc",
        border: "1px solid #cbd5e1",
        borderRadius: 10,
        padding: 14,
        boxSizing: "border-box",
        fontFamily: "Inter, system-ui, -apple-system, sans-serif",
      }}
    >
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 600, color: "#0f172a" }}>{labelText}</div>
          <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>
            {cfg.subtitle || `Template: ${customBuf ? customBuf.name : `${templateCode}.docx (Master Template Dokumen)`} — terisi otomatis dari data proses`}
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
          <input ref={fileInputRef} type="file" accept=".docx" onChange={handleCustomTemplateUpload} style={{ display: "none" }} />
          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            style={{ padding: "6px 10px", fontSize: 12, fontWeight: 500, color: "#334155", background: "#ffffff", border: "1px solid #cbd5e1", borderRadius: 6, cursor: "pointer" }}
          >
            Ganti Template (.docx)
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handlePrintPdf}
            style={{ padding: "6px 10px", fontSize: 12, fontWeight: 600, color: "#1d4ed8", background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 6, cursor: "pointer" }}
          >
            Cetak / Save PDF
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleDownloadDocx}
            style={{ padding: "6px 12px", fontSize: 12, fontWeight: 600, color: "#ffffff", background: "#059669", border: "none", borderRadius: 6, cursor: "pointer" }}
          >
            {busy ? "Memproses..." : `Download ${templateCode} (.docx)`}
          </button>
        </div>
      </div>

      {status && (
        <div
          style={{
            marginTop: 10,
            padding: "8px 10px",
            borderRadius: 6,
            fontSize: 12,
            background: status.type === "ok" ? "#ecfdf5" : "#fef2f2",
            border: `1px solid ${status.type === "ok" ? "#a7f3d0" : "#fecaca"}`,
            color: status.type === "ok" ? "#065f46" : "#b91c1c",
          }}
        >
          {status.text}
        </div>
      )}
    </div>
  );
}
