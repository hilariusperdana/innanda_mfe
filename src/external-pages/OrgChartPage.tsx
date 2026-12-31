import React, { useEffect, useMemo, useRef, useState } from "react";
import { bacaMaster, type BarisMaster } from "../shared/masterdata";
import { HURUF, kotakPesan, lencana, pasangTema, tombol, WARNA } from "../shared/tema";

const DEFAULT_MASTER_SLUG = "Master-Struktur-Organisasi-QVKz2";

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

const CARD_W = 180;
const CARD_H = 104;
const H_GAP = 22;
const V_GAP = 54;
const ROW_STEP = CARD_H + V_GAP;
const LABEL_COL_W = 92;
const PAD_X = 24;
const PAD_Y = 20;

interface LaidOutNode {
  node: TreeNode;
  x: number; // left coordinate
  y: number; // top coordinate
  rowIdx: number;
  cx: number; // horizontal center
}

interface LaidOutEdge {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  busY: number;
}

function computeLevelAlignedLayout(roots: TreeNode[]): {
  nodes: LaidOutNode[];
  edges: LaidOutEdge[];
  width: number;
  height: number;
  activeLevels: Array<{ rowIdx: number; label: string; y: number }>;
} {
  // Determine which distinct level ranks exist so there are no huge empty gaps
  const allRows: TreeNode[] = [];
  const collect = (n: TreeNode) => {
    allRows.push(n);
    n.children.forEach(collect);
  };
  roots.forEach(collect);

  const presentRanks = Array.from(new Set(allRows.map((n) => levelRank(n.level)))).sort((a, b) => a - b);
  const rankToRow = new Map<number, number>();
  presentRanks.forEach((rk, i) => rankToRow.set(rk, i));

  // Subtree leaf-slot X assignment (tidy bottom-up centering)
  let nextLeafX = LABEL_COL_W + PAD_X;
  const cxByKey = new Map<string, number>();

  const assignX = (n: TreeNode): number => {
    if (n.children.length === 0) {
      const cx = nextLeafX + CARD_W / 2;
      nextLeafX += CARD_W + H_GAP;
      cxByKey.set(n.tempKey, cx);
      return cx;
    }
    const childCenters = n.children.map(assignX);
    const cx = (childCenters[0] + childCenters[childCenters.length - 1]) / 2;
    cxByKey.set(n.tempKey, cx);
    return cx;
  };
  roots.forEach((r, idx) => {
    if (idx > 0) nextLeafX += H_GAP;
    assignX(r);
  });

  const nodes: LaidOutNode[] = [];
  const edges: LaidOutEdge[] = [];
  const nodeByKey = new Map<string, LaidOutNode>();

  const place = (n: TreeNode, parent: LaidOutNode | null) => {
    const rawRow = rankToRow.get(levelRank(n.level)) ?? 0;
    // Always keep child strictly below parent if someone picks a wrong level
    const rowIdx = parent ? Math.max(rawRow, parent.rowIdx + 1) : rawRow;
    const cx = cxByKey.get(n.tempKey) ?? LABEL_COL_W + PAD_X + CARD_W / 2;
    const placed: LaidOutNode = {
      node: n,
      x: cx - CARD_W / 2,
      y: PAD_Y + rowIdx * ROW_STEP,
      rowIdx,
      cx,
    };
    nodes.push(placed);
    nodeByKey.set(n.tempKey, placed);
    if (parent) {
      // Place horizontal bus just above the child's own row so skipped-level lines drop cleanly straight down
      const busY = placed.y - V_GAP / 2;
      edges.push({
        fromX: parent.cx,
        fromY: parent.y + CARD_H,
        toX: placed.cx,
        toY: placed.y,
        busY,
      });
    }
    n.children.forEach((c) => place(c, placed));
  };
  roots.forEach((r) => place(r, null));

  const maxRow = nodes.reduce((m, n) => Math.max(m, n.rowIdx), 0);
  const maxX = nodes.reduce((m, n) => Math.max(m, n.x + CARD_W), LABEL_COL_W + PAD_X + CARD_W);

  const activeLevels: Array<{ rowIdx: number; label: string; y: number }> = [];
  for (let r = 0; r <= maxRow; r++) {
    const sampleRank = presentRanks[r];
    const lvObj = LEVELS.find((l) => l.rank === sampleRank);
    activeLevels.push({
      rowIdx: r,
      label: lvObj ? lvObj.label.toUpperCase() : `LEVEL ${r + 1}`,
      y: PAD_Y + r * ROW_STEP,
    });
  }

  return {
    nodes,
    edges,
    width: maxX + PAD_X,
    height: PAD_Y * 2 + (maxRow + 1) * CARD_H + maxRow * V_GAP,
    activeLevels,
  };
}

function OrgDiagramCanvas({ forest, zoom }: { forest: TreeNode[]; zoom: number }) {
  const layout = useMemo(() => computeLevelAlignedLayout(forest), [forest]);

  return (
    <div
      style={{
        width: layout.width * zoom,
        height: layout.height * zoom,
        margin: "0 auto",
        position: "relative",
      }}
    >
      <div
        style={{
          position: "relative",
          width: layout.width,
          height: layout.height,
          transform: `scale(${zoom})`,
          transformOrigin: "top left",
        }}
      >
        {/* Subtle horizontal level bands & labels */}
        {layout.activeLevels.map((lv) => (
          <div
            key={lv.rowIdx}
            style={{
              position: "absolute",
              left: 0,
              top: lv.y,
              width: layout.width,
              height: CARD_H,
              display: "flex",
              alignItems: "center",
              pointerEvents: "none",
              borderBottom: `1px dashed ${WARNA.garis}`,
            }}
          >
            <div
              style={{
                width: LABEL_COL_W - 8,
                fontSize: 10,
                fontWeight: 700,
                letterSpacing: "0.06em",
                color: WARNA.redup,
                textAlign: "right",
                paddingRight: 10,
                boxSizing: "border-box",
              }}
            >
              {lv.label}
            </div>
          </div>
        ))}

        {/* Orthogonal SVG connectors */}
        <svg
          width={layout.width}
          height={layout.height}
          style={{ position: "absolute", left: 0, top: 0, pointerEvents: "none", overflow: "visible" }}
        >
          {layout.edges.map((e, i) => {
            const d = `M ${e.fromX} ${e.fromY} L ${e.fromX} ${e.busY} L ${e.toX} ${e.busY} L ${e.toX} ${e.toY}`;
            return (
              <path
                key={i}
                d={d}
                fill="none"
                stroke="#94a3b8"
                strokeWidth={1.5}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            );
          })}
        </svg>

        {/* Positioned node cards aligned by level row */}
        {layout.nodes.map(({ node, x, y }) => (
          <div
            key={node.tempKey}
            style={{
              position: "absolute",
              left: x,
              top: y,
              width: CARD_W,
              height: CARD_H,
              padding: "10px 12px",
              borderRadius: 12,
              background: WARNA.kartu,
              border: "1.5px solid #60a5fa",
              boxShadow: "0 2px 8px rgba(34, 106, 190, 0.08)",
              textAlign: "center",
              boxSizing: "border-box",
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              alignItems: "center",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                fontSize: 13,
                fontWeight: 700,
                color: WARNA.utama,
                lineHeight: 1.2,
                wordBreak: "break-word",
                maxWidth: "100%",
              }}
            >
              {node.name.trim() || "(Belum diisi)"}
            </div>
            <div
              style={{
                fontSize: 10,
                fontWeight: 600,
                letterSpacing: "0.04em",
                textTransform: "uppercase",
                color: WARNA.redup,
                marginTop: 3,
              }}
            >
              {node.level || "-"}
            </div>
            {node.department && (
              <div style={{ marginTop: 6 }}>
                <span
                  style={{
                    display: "inline-block",
                    padding: "2px 9px",
                    borderRadius: 6,
                    fontSize: 10,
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
              <div
                style={{
                  fontSize: 10,
                  color: WARNA.redup,
                  marginTop: 5,
                  lineHeight: 1.2,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  maxWidth: "100%",
                }}
              >
                {node.description}
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

function mapMasterToRows(records: BarisMaster[]): OrgRow[] {
  const mapped = records
    .map(({ id, data }) => {
      const code = String(data.kode_jabatan || data.kode || id || newTempKey()).trim();
      const parentCode = String(data.atasan_langsung || "").trim();
      return {
        tempKey: code,
        id: id != null ? Number(id) : undefined,
        name: String(data.nama_jabatan || data.name || "").trim(),
        department: String(data.departemen || data.department || "Operation").trim(),
        level: String(data.level || "Staff").trim(),
        description: String(data.keterangan || data.description || "").trim(),
        parentTempKey: parentCode ? parentCode : null,
      };
    })
    .filter((r) => r.name);
  const validKeys = new Set(mapped.map((r) => r.tempKey));
  return mapped.map((r) => ({
    ...r,
    parentTempKey: r.parentTempKey && validKeys.has(r.parentTempKey) ? r.parentTempKey : null,
  }));
}

export default function OrgChartPage(rawProps: any) {
  const [rows, setRows] = useState<OrgRow[]>(loadSavedRows);
  const [zoom, setZoom] = useState<number>(1);
  const [info, setInfo] = useState<{ type: "ok" | "info" | "galat"; text: string } | null>(null);
  const [sumber, setSumber] = useState<"master" | "lokal">("lokal");
  const [loadingMaster, setLoadingMaster] = useState<boolean>(false);
  const importRef = useRef<HTMLInputElement | null>(null);

  const masterSlug =
    rawProps?.item?.additional_mfe_config?.masterSlug ||
    rawProps?.props?.item?.additional_mfe_config?.masterSlug ||
    DEFAULT_MASTER_SLUG;

  const muatMaster = async (segarkan = false) => {
    setLoadingMaster(true);
    try {
      const records = await bacaMaster(masterSlug, rawProps, segarkan);
      const parsed = mapMasterToRows(records);
      if (parsed.length > 0) {
        setRows(parsed);
        setSumber("master");
        if (segarkan) {
          setInfo({ type: "ok", text: `Berhasil memuat ${parsed.length} jabatan dari Master Data (${masterSlug}).` });
        }
      } else if (segarkan) {
        setInfo({ type: "info", text: `Tabel Master Data "${masterSlug}" masih kosong.` });
      }
    } catch (err: any) {
      setSumber("lokal");
      if (segarkan) {
        setInfo({ type: "galat", text: err?.message || "Gagal membaca Master Data. Menampilkan draft lokal." });
      }
    } finally {
      setLoadingMaster(false);
    }
  };

  useEffect(() => {
    pasangTema();
    ensureOrgStyle();
    void muatMaster(false);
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
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <h1 style={{ margin: 0, fontSize: 19, fontWeight: 700, color: WARNA.teks }}>
              Struktur Organisasi
            </h1>
            <span style={lencana(sumber === "master" ? "ok" : "info")}>
              {sumber === "master" ? `Master Data · ${rows.length}` : "Draft Lokal"}
            </span>
          </div>
          <div style={{ fontSize: 12.5, color: WARNA.redup, marginTop: 3 }}>
            Atur jabatan, departemen, level, dan atasan langsung. Otomatis memuat dari Master Data <code>{masterSlug}</code>.
          </div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <input ref={importRef} type="file" accept=".json" onChange={handleImportJson} style={{ display: "none" }} />
          <button type="button" disabled={loadingMaster} onClick={() => void muatMaster(true)} style={tombol("biasa", "halaman")}>
            {loadingMaster ? "Memuat…" : "Muat Master Data"}
          </button>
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
            <OrgDiagramCanvas forest={forest} zoom={zoom} />
          )}
        </div>
      </div>
    </div>
  );
}
