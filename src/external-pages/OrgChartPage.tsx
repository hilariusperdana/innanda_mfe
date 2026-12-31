import React, { useEffect, useMemo, useRef, useState } from "react";
import { HURUF, kotakPesan, pasangTema, tombol, WARNA } from "../shared/tema";

export interface OrgRow {
  tempKey: string;
  id?: number;
  name: string;
  department: string;
  level: string;
  description?: string;
  parentTempKey: string | null;
}

interface TreeNode extends OrgRow {
  children: TreeNode[];
}

const DEPARTMENTS = [
  "BOD",
  "Operation",
  "Finance",
  "Tax & Accounting",
  "Procurement",
  "Logistic",
  "HR",
  "Engineering",
  "Permit",
  "Marketing",
  "IT",
];

const LEVELS: Array<{ key: string; label: string; rank: number }> = [
  { key: "Direktur", label: "Direktur", rank: 0 },
  { key: "Manager", label: "Manager", rank: 1 },
  { key: "SPV", label: "SPV", rank: 2 },
  { key: "Staff", label: "Staff", rank: 3 },
];

const STORAGE_KEY = "innanda_org_chart_draft_v1";

// Preloaded with the live 11-node org chart from innandadev
const INITIAL_INNANDA_ROWS: OrgRow[] = [
  { tempKey: "n618", id: 618, name: "Direktur", department: "BOD", level: "Direktur", description: "Dede Junaedy & Andhy Reynold", parentTempKey: null },
  { tempKey: "n620", id: 620, name: "ADM Manager", department: "Operation", level: "Manager", description: "Devy Christine", parentTempKey: "n618" },
  { tempKey: "n632", id: 632, name: "HRD", department: "HR", level: "Staff", description: "Maretta Fitria Sari", parentTempKey: "n620" },
  { tempKey: "n638", id: 638, name: "Logistic", department: "Logistic", level: "Staff", description: "Anwar & Febri Ramadhan", parentTempKey: "n620" },
  { tempKey: "n629", id: 629, name: "SPV Tax & Accounting", department: "Tax & Accounting", level: "SPV", description: "Nani Wahyuni", parentTempKey: "n618" },
  { tempKey: "n619", id: 619, name: "Finance", department: "Finance", level: "Staff", description: "Inesya Wulandari", parentTempKey: "n629" },
  { tempKey: "n622", id: 622, name: "Procurement", department: "Procurement", level: "Staff", description: "Violetta Ranny Pribadi", parentTempKey: "n629" },
  { tempKey: "n649", id: 649, name: "PM", department: "Operation", level: "Manager", description: "Misro & Pinarman", parentTempKey: "n618" },
  { tempKey: "n628", id: 628, name: "Waspang", department: "Operation", level: "Staff", description: "Pengawas Lapangan", parentTempKey: "n649" },
  { tempKey: "n639", id: 639, name: "Admin Project", department: "Operation", level: "Staff", description: "Admin Project", parentTempKey: "n649" },
  { tempKey: "n640", id: 640, name: "Admin Drafter", department: "Engineering", level: "Staff", description: "Admin Drafter", parentTempKey: "n649" },
];

let keySeq = 0;
const newTempKey = () => `org-${Date.now()}-${keySeq++}`;

const levelRank = (lvl: string): number => {
  const found = LEVELS.find((l) => l.key.toLowerCase() === String(lvl || "").toLowerCase());
  return found ? found.rank : 999;
};

function descendantKeys(rows: OrgRow[], rootKey: string): Set<string> {
  const blocked = new Set<string>();
  const stack = rows.filter((r) => r.parentTempKey === rootKey);
  while (stack.length) {
    const cur = stack.pop()!;
    if (!blocked.has(cur.tempKey)) {
      blocked.add(cur.tempKey);
      stack.push(...rows.filter((r) => r.parentTempKey === cur.tempKey));
    }
  }
  return blocked;
}

function getParentOptions(rows: OrgRow[], tempKey: string): OrgRow[] {
  const blocked = descendantKeys(rows, tempKey);
  return rows.filter((r) => r.tempKey !== tempKey && !blocked.has(r.tempKey));
}

function validateRows(rows: OrgRow[]): string | null {
  if (rows.length === 0) return "Minimal 1 jabatan wajib diisi.";
  const topRank = Math.min(...rows.map((r) => levelRank(r.level)));
  const byKey = new Map(rows.map((r) => [r.tempKey, r]));
  for (const r of rows) {
    if (!r.name.trim()) return "Nama jabatan wajib diisi pada setiap baris.";
    if (!r.department) return `Departemen wajib dipilih untuk "${r.name || "-"}".`;
    if (!r.level) return `Level wajib dipilih untuk "${r.name || "-"}".`;
    if (r.parentTempKey == null) {
      if (levelRank(r.level) > topRank) {
        return `"${r.name}" wajib memiliki atasan karena bukan level tertinggi di struktur.`;
      }
    } else {
      const parent = byKey.get(r.parentTempKey);
      if (!parent) return `Atasan tidak valid untuk "${r.name}".`;
      if (parent.tempKey === r.tempKey) return `"${r.name}" tidak boleh menjadi atasannya sendiri.`;
      if (levelRank(r.level) <= levelRank(parent.level)) {
        return `Level "${r.name}" (${r.level}) harus di bawah level atasannya "${parent.name}" (${parent.level}).`;
      }
    }
  }
  for (const start of rows) {
    let cur: OrgRow | undefined = start;
    const seen = new Set<string>();
    while (cur && cur.parentTempKey != null) {
      if (seen.has(cur.tempKey)) return "Struktur memiliki atasan yang melingkar.";
      seen.add(cur.tempKey);
      cur = byKey.get(cur.parentTempKey);
    }
  }
  return null;
}

function buildForest(rows: OrgRow[]): TreeNode[] {
  const map = new Map<string, TreeNode>();
  rows.forEach((r) => map.set(r.tempKey, { ...r, children: [] }));
  const roots: TreeNode[] = [];
  rows.forEach((r) => {
    const node = map.get(r.tempKey)!;
    if (r.parentTempKey && map.has(r.parentTempKey) && r.parentTempKey !== r.tempKey) {
      map.get(r.parentTempKey)!.children.push(node);
    } else {
      roots.push(node);
    }
  });
  return roots;
}

function loadSavedRows(): OrgRow[] {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
    if (!raw) return INITIAL_INNANDA_ROWS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    /* ignore broken draft */
  }
  return INITIAL_INNANDA_ROWS;
}

const CSS_ORG_TREE = `
.inn-org-tree, .inn-org-tree ul {
  display: flex;
  justify-content: center;
  padding: 0;
  margin: 0;
  list-style: none;
}
.inn-org-tree ul {
  padding-top: 22px;
  position: relative;
}
.inn-org-tree li {
  display: flex;
  flex-direction: column;
  align-items: center;
  position: relative;
  padding: 22px 10px 0 10px;
}
.inn-org-tree > li {
  padding-top: 0;
}
.inn-org-tree li::before, .inn-org-tree li::after {
  content: '';
  position: absolute;
  top: 0;
  right: 50%;
  border-top: 1.5px solid #cbd5e1;
  width: 50%;
  height: 22px;
}
.inn-org-tree li::after {
  right: auto;
  left: 50%;
  border-left: 1.5px solid #cbd5e1;
}
.inn-org-tree li:only-child::after, .inn-org-tree li:only-child::before {
  display: none;
}
.inn-org-tree li:only-child {
  padding-top: 0;
}
.inn-org-tree > li:only-child {
  padding-top: 0;
}
.inn-org-tree li:first-child::before, .inn-org-tree li:last-child::after {
  border: 0 none;
}
.inn-org-tree li:last-child::before {
  border-right: 1.5px solid #cbd5e1;
  border-top-right-radius: 6px;
}
.inn-org-tree li:first-child::after {
  border-top-left-radius: 6px;
}
.inn-org-tree ul::before {
  content: '';
  position: absolute;
  top: 0;
  left: 50%;
  border-left: 1.5px solid #cbd5e1;
  width: 0;
  height: 22px;
}
.dark .inn-org-tree li::before,
.dark .inn-org-tree li::after,
.dark .inn-org-tree ul::before {
  border-color: #475569;
}
@media print {
  .inn-org-no-print { display: none !important; }
  .inn-org-print-box { border: none !important; padding: 0 !important; }
}
`;

const STYLE_ID = "inn-org-chart-style";
function ensureOrgStyle() {
  if (typeof document === "undefined") return;
  let el = document.getElementById(STYLE_ID);
  if (!el) {
    el = document.createElement("style");
    el.id = STYLE_ID;
    document.head.appendChild(el);
  }
  if (el.textContent !== CSS_ORG_TREE) el.textContent = CSS_ORG_TREE;
}

function OrgNodeBranch({ node }: { node: TreeNode }) {
  return (
    <li>
      <div
        style={{
          minWidth: 168,
          maxWidth: 210,
          padding: "11px 14px",
          borderRadius: 12,
          background: WARNA.kartu,
          border: `1.5px solid #60a5fa`,
          boxShadow: "0 2px 8px rgba(34, 106, 190, 0.08)",
          textAlign: "center",
          boxSizing: "border-box",
        }}
      >
        <div
          style={{
            fontSize: 13.5,
            fontWeight: 700,
            color: WARNA.utama,
            lineHeight: 1.25,
            wordBreak: "break-word",
          }}
        >
          {node.name.trim() || "(Belum diisi)"}
        </div>
        <div
          style={{
            fontSize: 10.5,
            fontWeight: 600,
            letterSpacing: "0.04em",
            textTransform: "uppercase",
            color: WARNA.redup,
            marginTop: 4,
          }}
        >
          {node.level || "-"}
        </div>
        {node.department && (
          <div style={{ marginTop: 7 }}>
            <span
              style={{
                display: "inline-block",
                padding: "2px 10px",
                borderRadius: 6,
                fontSize: 10.5,
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.03em",
                background: "#3b82f6",
                color: "#fff",
              }}
            >
              {node.department}
            </span>
          </div>
        )}
        {node.description ? (
          <div style={{ fontSize: 10.5, color: WARNA.redup, marginTop: 6, lineHeight: 1.3 }}>
            {node.description}
          </div>
        ) : null}
      </div>

      {node.children.length > 0 && (
        <ul>
          {node.children.map((child) => (
            <OrgNodeBranch key={child.tempKey} node={child} />
          ))}
        </ul>
      )}
    </li>
  );
}

export default function OrgChartPage() {
  const [rows, setRows] = useState<OrgRow[]>(loadSavedRows);
  const [zoom, setZoom] = useState<number>(1);
  const [info, setInfo] = useState<{ type: "ok" | "info" | "galat"; text: string } | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    pasangTema();
    ensureOrgStyle();
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(rows));
    } catch {
      /* ignore quota errors */
    }
  }, [rows]);

  const errorMsg = useMemo(() => validateRows(rows), [rows]);
  const forest = useMemo(() => buildForest(rows), [rows]);

  const updateRow = (idx: number, patch: Partial<OrgRow>) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const addRow = () => {
    const defaultParent = rows[0]?.tempKey ?? null;
    setRows((prev) => [
      ...prev,
      {
        tempKey: newTempKey(),
        name: "",
        department: "Operation",
        level: "Staff",
        description: "",
        parentTempKey: defaultParent,
      },
    ]);
  };

  const removeRow = (idx: number) => {
    setRows((prev) => {
      const removedKey = prev[idx]?.tempKey;
      return prev
        .filter((_, i) => i !== idx)
        .map((r) => (r.parentTempKey === removedKey ? { ...r, parentTempKey: null } : r));
    });
  };

  const handleReset = () => {
    setRows(INITIAL_INNANDA_ROWS);
    setInfo({ type: "info", text: "Struktur dikembalikan ke data awal Innanda (11 node)." });
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(rows, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "struktur-organisasi-innanda.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setInfo({ type: "ok", text: `Berhasil mengunduh ${rows.length} jabatan sebagai JSON.` });
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed) || parsed.length === 0) {
        setInfo({ type: "galat", text: "File JSON harus berupa array jabatan yang tidak kosong." });
        return;
      }
      setRows(
        parsed.map((r: any) => ({
          tempKey: String(r.tempKey || newTempKey()),
          id: r.id != null ? Number(r.id) : undefined,
          name: String(r.name || "").trim(),
          department: String(r.department || "Operation"),
          level: String(r.level || "Staff"),
          description: String(r.description || ""),
          parentTempKey: r.parentTempKey ?? null,
        }))
      );
      setInfo({ type: "ok", text: `${parsed.length} jabatan berhasil dimuat dari "${file.name}".` });
    } catch (err: any) {
      setInfo({ type: "galat", text: `JSON gagal dibaca: ${err?.message || "format tidak valid."}` });
    } finally {
      if (importRef.current) importRef.current.value = "";
    }
  };

  const thStyle: React.CSSProperties = {
    padding: "10px 12px",
    fontSize: 11.5,
    fontWeight: 700,
    letterSpacing: "0.03em",
    textTransform: "uppercase",
    color: WARNA.redup,
    background: WARNA.halus,
    border: `1px solid ${WARNA.garis}`,
    textAlign: "left",
    whiteSpace: "nowrap",
  };
  const tdStyle: React.CSSProperties = {
    padding: "8px 10px",
    border: `1px solid ${WARNA.garis}`,
    verticalAlign: "middle",
    background: WARNA.kartu,
  };
  const inputStyle: React.CSSProperties = {
    width: "100%",
    boxSizing: "border-box",
    height: 36,
    padding: "0 10px",
    fontSize: 13,
    fontFamily: "inherit",
    border: "1px solid transparent",
    borderRadius: 8,
    background: "transparent",
    color: WARNA.teks,
  };

  return (
    <div
      className="inn-mfe"
      style={{
        width: "100%",
        maxWidth: "100%",
        minHeight: "100%",
        padding: 20,
        boxSizing: "border-box",
        fontFamily: HURUF,
        color: WARNA.teks,
      }}
    >
      {/* Header */}
      <div
        className="inn-org-no-print"
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
          marginBottom: 16,
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: 19, fontWeight: 700, color: WARNA.teks }}>
            Struktur Organisasi
          </h1>
          <div style={{ fontSize: 12.5, color: WARNA.redup, marginTop: 3 }}>
            Atur jabatan, departemen, level, dan atasan langsung. Bagan di bawah diperbarui otomatis secara real-time.
          </div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <input ref={importRef} type="file" accept=".json" onChange={handleImportJson} style={{ display: "none" }} />
          <button type="button" onClick={handleReset} style={tombol("biasa", "halaman")}>
            Reset Innanda (11)
          </button>
          <button type="button" onClick={() => importRef.current?.click()} style={tombol("biasa", "halaman")}>
            Import JSON
          </button>
          <button type="button" onClick={handleExportJson} style={tombol("lembut", "halaman")}>
            Export JSON
          </button>
          <button type="button" onClick={() => window.print()} style={tombol("utama", "halaman")}>
            Cetak / PDF
          </button>
        </div>
      </div>

      {info && (
        <div role="status" className="inn-org-no-print" style={{ ...kotakPesan(info.type), marginBottom: 12 }}>
          {info.text}
        </div>
      )}

      {/* Editable Table */}
      <div className="inn-org-no-print" style={{ marginBottom: 12 }}>
        <div
          style={{
            overflowX: "auto",
            border: `1px solid ${WARNA.garis}`,
            borderRadius: 10,
            background: WARNA.kartu,
          }}
        >
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 780 }}>
            <thead>
              <tr>
                <th style={{ ...thStyle, minWidth: 210 }}>Nama Jabatan *</th>
                <th style={{ ...thStyle, width: 190 }}>Departemen *</th>
                <th style={{ ...thStyle, width: 160 }}>Level *</th>
                <th style={{ ...thStyle, minWidth: 220 }}>Atasan Langsung</th>
                <th style={{ ...thStyle, width: 62, textAlign: "center" }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, idx) => {
                const parentOpts = getParentOptions(rows, row.tempKey);
                return (
                  <tr key={row.tempKey}>
                    <td style={tdStyle}>
                      <input
                        type="text"
                        aria-label={`Nama jabatan baris ${idx + 1}`}
                        value={row.name}
                        placeholder="Contoh: Manager Operasional"
                        onChange={(e) => updateRow(idx, { name: e.target.value })}
                        style={inputStyle}
                      />
                    </td>
                    <td style={tdStyle}>
                      <select
                        aria-label={`Departemen baris ${idx + 1}`}
                        value={row.department}
                        onChange={(e) => updateRow(idx, { department: e.target.value })}
                        style={inputStyle}
                      >
                        <option value="">-- Pilih Departemen --</option>
                        {!DEPARTMENTS.includes(row.department) && row.department && (
                          <option value={row.department}>{row.department}</option>
                        )}
                        {DEPARTMENTS.map((dept) => (
                          <option key={dept} value={dept}>
                            {dept}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td style={tdStyle}>
                      <select
                        aria-label={`Level baris ${idx + 1}`}
                        value={row.level}
                        onChange={(e) => updateRow(idx, { level: e.target.value })}
                        style={inputStyle}
                      >
                        <option value="">-- Pilih Level --</option>
                        {LEVELS.map((lv) => (
                          <option key={lv.key} value={lv.key}>
                            {lv.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td style={tdStyle}>
                      <select
                        aria-label={`Atasan langsung baris ${idx + 1}`}
                        value={row.parentTempKey ?? ""}
                        onChange={(e) =>
                          updateRow(idx, {
                            parentTempKey: e.target.value ? e.target.value : null,
                          })
                        }
                        style={inputStyle}
                      >
                        <option value="">-- Tanpa Atasan (Direktur) --</option>
                        {parentOpts.map((p) => (
                          <option key={p.tempKey} value={p.tempKey}>
                            {p.name || "(Tanpa nama)"}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td style={{ ...tdStyle, textAlign: "center" }}>
                      <button
                        type="button"
                        aria-label={`Hapus jabatan ${row.name || idx + 1}`}
                        onClick={() => removeRow(idx)}
                        style={{
                          width: 28,
                          height: 28,
                          borderRadius: 9999,
                          border: "none",
                          background: "transparent",
                          color: WARNA.merah,
                          fontSize: 16,
                          cursor: "pointer",
                        }}
                      >
                        ×
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10, marginTop: 12 }}>
          <button type="button" onClick={addRow} style={tombol("biasa", "halaman")}>
            + Tambah Jabatan
          </button>
          <span style={{ fontSize: 12, color: WARNA.redup }}>
            {rows.length} jabatan · tersimpan otomatis di draft browser
          </span>
        </div>

        {errorMsg && (
          <div role="alert" style={{ ...kotakPesan("peringatan"), marginTop: 12 }}>
            {errorMsg}
          </div>
        )}
      </div>

      {/* Divider */}
      <hr
        className="inn-org-no-print"
        style={{
          border: 0,
          borderTop: `1px dashed ${WARNA.garis}`,
          margin: "24px 0 18px 0",
        }}
      />

      {/* Live Org Chart Diagram */}
      <div className="inn-org-print-box">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
            marginBottom: 12,
          }}
        >
          <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 700, color: WARNA.utama }}>
            Bagan Struktur Organisasi
          </h2>
          <div className="inn-org-no-print" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.1).toFixed(2))))}
              style={tombol("biasa", "form")}
            >
              −
            </button>
            <span style={{ fontSize: 12, fontWeight: 600, minWidth: 44, textAlign: "center" }}>
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(2))))}
              style={tombol("biasa", "form")}
            >
              +
            </button>
          </div>
        </div>

        <div
          style={{
            border: `1px solid ${WARNA.garis}`,
            borderRadius: 14,
            background: WARNA.kartu,
            padding: "28px 20px",
            overflowX: "auto",
            minHeight: 260,
          }}
        >
          {forest.length === 0 ? (
            <div style={{ textAlign: "center", color: WARNA.redup, fontSize: 13, padding: 40 }}>
              Belum ada data jabatan. Klik <strong>+ Tambah Jabatan</strong> di atas untuk mulai menggambar bagan.
            </div>
          ) : (
            <div
              style={{
                transform: `scale(${zoom})`,
                transformOrigin: "top center",
                width: "fit-content",
                minWidth: "100%",
              }}
            >
              <ul className="inn-org-tree">
                {forest.map((root) => (
                  <OrgNodeBranch key={root.tempKey} node={root} />
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
