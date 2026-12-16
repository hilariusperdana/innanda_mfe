import React from "react";
import { createRoot } from "react-dom/client";
import { useForm } from "react-hook-form";
import DynamicTableField from "./mfe/DynamicTableField";

const SAMPLE_CONFIGS: Record<string, any> = {
  opname_bali: { preset: "opname_bali" },
  dokumen_boq: { preset: "dokumen_boq" },
  rab: { preset: "rab" },
  custom_surat_jalan: {
    title: "Contoh Custom: Surat Jalan Pengiriman Barang",
    subtitle: "Format tabel custom didefinisikan 100% dari additional_mfe_config tanpa coding ulang MFE.",
    enableExcel: true,
    enableTemplate: true,
    templateFileName: "Template_Surat_Jalan.xlsx",
    columns: [
      { key: "kode", label: "Kode Barang", type: "text", required: true, width: 130, placeholder: "MAT-001" },
      { key: "nama", label: "Nama Barang", type: "text", required: true, width: 220, placeholder: "Kabel FO 24 Core" },
      { key: "satuan", label: "Satuan", type: "select", options: ["Meter", "Batang", "Pcs", "Roll", "Unit"], width: 95 },
      { key: "kirim", label: "Qty Kirim", type: "number", total: true, width: 100 },
      { key: "terima", label: "Qty Diterima", type: "number", total: true, width: 110 },
      { key: "selisih", label: "Selisih", type: "formula", formula: "kirim - terima", total: true, width: 90 },
      { key: "status", label: "Status", type: "status", statusField: "selisih", matchText: "Lengkap", mismatchText: "Kurang/Lebih", width: 120 },
    ],
  },
};

function StandalonePreview() {
  const form = useForm<Record<string, any>>({ defaultValues: {} });
  const [selectedKey, setSelectedKey] = React.useState<string>("dokumen_boq");
  const [jsonText, setJsonText] = React.useState<string>(JSON.stringify(SAMPLE_CONFIGS.dokumen_boq, null, 2));
  const [parsedConfig, setParsedConfig] = React.useState<any>(SAMPLE_CONFIGS.dokumen_boq);
  const [jsonErr, setJsonErr] = React.useState<string | null>(null);
  const [readOnly, setReadOnly] = React.useState(false);

  const selectSample = (k: string) => {
    setSelectedKey(k);
    const txt = JSON.stringify(SAMPLE_CONFIGS[k], null, 2);
    setJsonText(txt);
    setParsedConfig(SAMPLE_CONFIGS[k]);
    setJsonErr(null);
  };

  const onJsonChange = (val: string) => {
    setJsonText(val);
    try {
      const obj = JSON.parse(val);
      setParsedConfig(obj);
      setJsonErr(null);
    } catch (e: any) {
      setJsonErr(e?.message || "JSON tidak valid");
    }
  };

  return (
    <div style={{ maxWidth: 1260, margin: "0 auto" }}>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 14 }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
          <h2 style={{ margin: 0, fontSize: 18, color: "#0f172a", marginRight: 8 }}>
            Universal MFE Table (`dynamic_table`)
          </h2>
          {[
            ["dokumen_boq", "Preset: Dokumen BOQ"],
            ["opname_bali", "Preset: Opname Bali"],
            ["rab", "Preset: RAB"],
            ["custom_surat_jalan", "Contoh Custom: Surat Jalan"],
          ].map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => selectSample(k)}
              style={{
                padding: "6px 11px",
                fontSize: 12,
                fontWeight: 600,
                borderRadius: 6,
                border: "1px solid #cbd5e1",
                cursor: "pointer",
                background: selectedKey === k ? "#0f172a" : "#ffffff",
                color: selectedKey === k ? "#ffffff" : "#334155",
              }}
            >
              {lbl}
            </button>
          ))}
        </div>

        <label style={{ fontSize: 13, color: "#334155", display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
          <input type="checkbox" checked={readOnly} onChange={(e) => setReadOnly(e.target.checked)} />
          Mode Read-Only (Reviewer)
        </label>
      </div>

      <DynamicTableField
        props={{
          form,
          item: {
            name: `table_${selectedKey}`,
            disabled: readOnly,
            constraints: { required: true },
            additional_mfe_config: parsedConfig,
          },
        }}
        alurkerjaParams={{}}
      />

      {/* Live Config Playground */}
      <div style={{ marginTop: 18, background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 10, padding: 14 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: "#0f172a", marginBottom: 6 }}>
          Live <code>additional_mfe_config</code> (Copy-paste JSON ini ke properti MFE di AlurKerja Form Builder)
        </div>
        <textarea
          value={jsonText}
          onChange={(e) => onJsonChange(e.target.value)}
          rows={10}
          style={{
            width: "100%",
            boxSizing: "border-box",
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
            fontSize: 12,
            padding: 10,
            borderRadius: 8,
            border: `1px solid ${jsonErr ? "#ef4444" : "#cbd5e1"}`,
            background: "#f8fafc",
            color: "#0f172a",
          }}
        />
        {jsonErr && <div style={{ color: "#dc2626", fontSize: 12, marginTop: 4 }}>JSON Error: {jsonErr}</div>}
      </div>
    </div>
  );
}

const el = document.getElementById("root");
if (el) {
  createRoot(el).render(<StandalonePreview />);
}
