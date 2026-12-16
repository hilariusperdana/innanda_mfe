import React, { useEffect, useMemo, useState } from "react";
import PizZip from "pizzip";

interface HistoryRecord {
  instance_id: string;
  process_key: string;
  process_name: string;
  status: "Completed" | "Active";
  requester: string;
  started_at: string;
  completed_at?: string;
  current_step?: string;
  variables: Record<string, any>;
}

const SNAPSHOT_URL = "https://hilariusperdana.github.io/innanda_mfe/history_snapshot.json";
const TPL_BASE_URL = "https://hilariusperdana.github.io/innanda_mfe/templates";

// Hide noisy technical variables from business summary
const HIDDEN_KEYS = new Set([
  "tenantId",
  "initiator",
  "requestor",
  "generated_doc_status",
  "generated_doc_timestamp",
  "dokumenBOQ",
  "tabelOpnameProject",
  "tabelOpnameGudang",
  "tabelRAB",
  "docGeneratorPR",
  "docGeneratorPO",
  "docGeneratorInvoice",
  "docGeneratorInvoiceRetensi",
]);

const NICE_LABELS: Record<string, string> = {
  project_id: "ID Project",
  spk_id: "Nomor SPK / Kontrak",
  pr_id: "Nomor PR",
  po_id: "Nomor PO",
  sj_id: "Nomor Surat Jalan",
  no_invoice: "Nomor Invoice",
  no_invoice_retensi: "Nomor Invoice Retensi",
  payment_id: "ID Pembayaran",
  payment_po_id: "ID Pembayaran PO",
  opname_id: "ID Opname Project",
  opname_gudang_id: "ID Opname Gudang",
  rab_id: "ID RAB",
  bast_id: "ID BAST",
  do_provider_id: "Nomor DO Provider",
  provider: "Provider / Customer",
  vendor: "Vendor",
  gudang: "Gudang / Region",
  wilayahProject: "Wilayah Project",
  namaProject: "Nama Project",
  jenisPermohonan: "Jenis Permohonan",
  keperluanPembayaran: "Keperluan Pembayaran",
  nominalPermohonan: "Nominal Permohonan (Rp)",
  nominalPenagihan: "Nominal Penagihan (Rp)",
  nominalInvoice: "Nominal Invoice (Rp)",
  nilai_kontrak: "Nilai Kontrak (Rp)",
  metodePembayaran: "Metode Pembayaran",
  stokTersedia: "Stok Gudang Tersedia",
  stokAreaLainTersedia: "Stok Gudang Area Lain",
  penyediaInnanda: "Pengadaan via Innanda",
  penyediaProvider: "Pengadaan via Provider",
  keputusanDirektur: "Keputusan Direktur",
  adaSelisih: "Ada Selisih Opname",
  selisihValid: "Selisih Valid",
  dokumen_terbit: "Dokumen Terbit",
  catatanVerifikasi: "Catatan Verifikasi",
};

function prettyLabel(key: string): string {
  if (NICE_LABELS[key]) return NICE_LABELS[key];
  return key
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^./, (c) => c.toUpperCase());
}

function prettyValue(key: string, raw: any): string {
  if (raw === null || raw === undefined || raw === "") return "-";
  const s = String(raw).trim();
  if (s.toLowerCase() === "true") return "Ya";
  if (s.toLowerCase() === "false") return "Tidak";
  if (/nominal|nilai|harga|subtotal|total/i.test(key) && /^\d+(\.\d+)?$/.test(s)) {
    return "Rp " + Number(s).toLocaleString("id-ID");
  }
  return s;
}

function tryParseTable(val: any): { g?: string[]; r: Record<string, any>[] } | null {
  if (!val) return null;
  let obj = val;
  if (typeof val === "string") {
    try {
      obj = JSON.parse(val);
    } catch {
      return null;
    }
  }
  if (obj && typeof obj === "object" && Array.isArray(obj.r)) {
    return obj;
  }
  return null;
}

function escapeXml(str: string): string {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

async function downloadFilledDocx(templateCode: string, vars: Record<string, any>) {
  const res = await fetch(`${TPL_BASE_URL}/${templateCode}.docx`);
  if (!res.ok) throw new Error(`Template ${templateCode}.docx tidak ditemukan`);
  const buf = await res.arrayBuffer();
  const zip = new PizZip(buf);

  const ctx: Record<string, string> = {};
  for (const [k, v] of Object.entries(vars || {})) {
    ctx[k] = v === null || v === undefined ? "" : String(v);
  }
  ctx.generated_doc_timestamp = new Date().toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
  ctx.vendor_id = ctx.vendor_id || ctx.vendor || "VND-DUMMY-1";
  ctx.gudang_id = ctx.gudang_id || ctx.gudang || "GDG-DUMMY-1";
  ctx.nilai_jual = ctx.nilai_jual || ctx.nominalPenagihan || ctx.nominalInvoice || "0";

  const xmlTargets = Object.keys(zip.files).filter((f) => /^word\/(document|header\d*|footer\d*)\.xml$/i.test(f));
  for (const path of xmlTargets) {
    let xml = zip.file(path)?.asText() || "";
    xml = xml.replace(/\{\{\s*([a-zA-Z0-9_.\-]+)\s*\}\}/g, (_, k) => escapeXml(ctx[k.trim()] ?? ""));
    xml = xml.replace(/\$\{\s*([a-zA-Z0-9_.\-]+)\s*\}/g, (_, k) => escapeXml(ctx[k.trim()] ?? ""));
    zip.file(path, xml);
  }

  const blob = zip.generate({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
  const idTag = (ctx.po_id || ctx.pr_id || ctx.no_invoice || ctx.project_id || "DOC").replace(/[^A-Za-z0-9_-]+/g, "_");
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${templateCode}_${idTag}.docx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function RenderMfeTable({ title, payload }: { title: string; payload: { g?: string[]; r: Record<string, any>[] } }) {
  const rows = payload.r || [];
  if (rows.length === 0) return null;

  const isBoq = Array.isArray(payload.g) && payload.g.length > 0;
  const isOpname = rows[0] && ("sj" in rows[0] || "op" in rows[0]);
  const isRab = rows[0] && ("item" in rows[0] && "harga" in rows[0]);

  const thS: React.CSSProperties = { padding: "7px 8px", background: "#f1f5f9", border: "1px solid #cbd5e1", fontSize: 11, fontWeight: 700, color: "#334155", textAlign: "left" };
  const tdS: React.CSSProperties = { padding: "6px 8px", border: "1px solid #e2e8f0", fontSize: 12, color: "#0f172a" };

  return (
    <div style={{ marginTop: 14 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: "#0f172a", marginBottom: 6 }}>{title}</div>
      <div style={{ overflowX: "auto", border: "1px solid #cbd5e1", borderRadius: 8 }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            {isBoq ? (
              <tr>
                <th style={{ ...thS, width: 34, textAlign: "center" }}>No</th>
                <th style={thS}>Designator</th>
                <th style={thS}>Uraian Material</th>
                <th style={thS}>Satuan</th>
                {(payload.g || []).map((g, i) => (
                  <th key={i} style={{ ...thS, textAlign: "right" }}>{g}</th>
                ))}
                <th style={{ ...thS, textAlign: "right", background: "#fef9c3", color: "#854d0e" }}>Total Vol</th>
              </tr>
            ) : isOpname ? (
              <tr>
                <th style={{ ...thS, width: 34, textAlign: "center" }}>No</th>
                <th style={thS}>Nama Material</th>
                <th style={thS}>Satuan</th>
                <th style={thS}>Gudang</th>
                <th style={{ ...thS, textAlign: "right" }}>Aktual SJ</th>
                <th style={{ ...thS, textAlign: "right" }}>Opname</th>
                <th style={{ ...thS, textAlign: "right" }}>Selisih</th>
                <th style={{ ...thS, textAlign: "center" }}>Status</th>
                <th style={thS}>Keterangan</th>
              </tr>
            ) : isRab ? (
              <tr>
                <th style={{ ...thS, width: 34, textAlign: "center" }}>No</th>
                <th style={thS}>Uraian Pekerjaan / Material</th>
                <th style={thS}>Satuan</th>
                <th style={{ ...thS, textAlign: "right" }}>Qty</th>
                <th style={{ ...thS, textAlign: "right" }}>Harga Satuan</th>
                <th style={{ ...thS, textAlign: "right", background: "#fef9c3", color: "#854d0e" }}>Subtotal</th>
                <th style={thS}>Keterangan</th>
              </tr>
            ) : (
              <tr>
                <th style={{ ...thS, width: 34, textAlign: "center" }}>No</th>
                {Object.keys(rows[0]).map((k) => <th key={k} style={thS}>{k}</th>)}
              </tr>
            )}
          </thead>
          <tbody>
            {rows.map((r, idx) => (
              <tr key={idx} style={{ background: idx % 2 === 0 ? "#fff" : "#f8fafc" }}>
                <td style={{ ...tdS, textAlign: "center", color: "#64748b" }}>{idx + 1}</td>
                {isBoq ? (
                  <>
                    <td style={tdS}><strong>{r.d}</strong></td>
                    <td style={tdS}>{r.u}</td>
                    <td style={tdS}>{r.s}</td>
                    {(payload.g || []).map((_, gi) => (
                      <td key={gi} style={{ ...tdS, textAlign: "right" }}>{Number(r[`_g${gi}`] ?? r._g?.[gi] ?? 0).toLocaleString("id-ID")}</td>
                    ))}
                    <td style={{ ...tdS, textAlign: "right", fontWeight: 700, background: "#fefce8", color: "#854d0e" }}>
                      {Number(r._gt ?? 0).toLocaleString("id-ID")}
                    </td>
                  </>
                ) : isOpname ? (
                  <>
                    <td style={tdS}><strong>{r.m}</strong></td>
                    <td style={tdS}>{r.u}</td>
                    <td style={tdS}>{r.g}</td>
                    <td style={{ ...tdS, textAlign: "right" }}>{Number(r.sj ?? 0).toLocaleString("id-ID")}</td>
                    <td style={{ ...tdS, textAlign: "right" }}>{Number(r.op ?? 0).toLocaleString("id-ID")}</td>
                    <td style={{ ...tdS, textAlign: "right", fontWeight: 700, color: Number(r.sl ?? 0) === 0 ? "#15803d" : "#b45309" }}>
                      {Number(r.sl ?? 0).toLocaleString("id-ID")}
                    </td>
                    <td style={{ ...tdS, textAlign: "center" }}>
                      <span style={{
                        padding: "2px 8px", borderRadius: 999, fontSize: 11, fontWeight: 600,
                        background: r.st === "Sesuai" ? "#dcfce7" : "#fef3c7",
                        color: r.st === "Sesuai" ? "#166534" : "#92400e",
                      }}>
                        {r.st || "Sesuai"}
                      </span>
                    </td>
                    <td style={tdS}>{r.k || "-"}</td>
                  </>
                ) : isRab ? (
                  <>
                    <td style={tdS}><strong>{r.item}</strong></td>
                    <td style={tdS}>{r.satuan}</td>
                    <td style={{ ...tdS, textAlign: "right" }}>{Number(r.qty ?? 0).toLocaleString("id-ID")}</td>
                    <td style={{ ...tdS, textAlign: "right" }}>Rp {Number(r.harga ?? 0).toLocaleString("id-ID")}</td>
                    <td style={{ ...tdS, textAlign: "right", fontWeight: 700, background: "#fefce8", color: "#854d0e" }}>
                      Rp {Number(r.subtotal ?? 0).toLocaleString("id-ID")}
                    </td>
                    <td style={tdS}>{r.ket || "-"}</td>
                  </>
                ) : (
                  Object.keys(rows[0]).map((k) => <td key={k} style={tdS}>{String(r[k] ?? "-")}</td>)
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function parseJwtExp(jwt: string): number | null {
  try {
    const payload = JSON.parse(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    const typ = String(payload?.typ || "").toLowerCase();
    // Reject Refresh or ID tokens — only accept Bearer access tokens
    if (typ && typ !== "bearer") return null;
    const exp = typeof payload?.exp === "number" ? payload.exp : 0;
    // Allow 5 min clock skew across devices
    if (exp > 0 && exp * 1000 < Date.now() - 300000) return null;
    return exp;
  } catch {
    return null;
  }
}

function collectValidJwts(rawProps?: any): string[] {
  const jwtRe = /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g;
  const scored = new Map<string, number>();
  const addIfValid = (tok: string) => {
    const exp = parseJwtExp(tok);
    if (exp !== null) scored.set(tok, exp);
  };
  try {
    if (rawProps) {
      const propStr = JSON.stringify(rawProps, (_, v) => (typeof v === "function" ? undefined : v));
      for (const tok of (propStr || "").match(jwtRe) || []) addIfValid(tok);
    }
  } catch {
    // ignore circular refs
  }
  try {
    for (const st of [window.localStorage, window.sessionStorage]) {
      for (let i = 0; i < st.length; i++) {
        const k = st.key(i) || "";
        const v = st.getItem(k) || "";
        for (const tok of v.match(jwtRe) || []) addIfValid(tok);
      }
    }
    for (const tok of (document.cookie || "").match(jwtRe) || []) addIfValid(tok);
  } catch {
    // ignore
  }
  // Sort by newest exp descending so the freshest access token is tried first
  return Array.from(scored.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([tok]) => tok);
}

async function fetchWithSession(url: string, baseHeaders: Record<string, string>, rawProps?: any): Promise<Response> {
  // 1. Try valid Bearer access tokens first (with x-active-tenant!)
  const tokens = collectValidJwts(rawProps);
  let lastRes: Response | null = null;
  for (const tok of tokens) {
    const res = await fetch(url, {
      credentials: "include",
      headers: { ...baseHeaders, Authorization: `Bearer ${tok}` },
    });
    if (res.status !== 401) return res;
    lastRes = res;
  }

  // 2. Fallback to cookie-only session
  const res = await fetch(url, { credentials: "include", headers: baseHeaders });
  return res.status !== 401 ? res : lastRes || res;
}

function normalizeLiveList(json: any, defaultStatus: "Completed" | "Active"): HistoryRecord[] {
  const arr =
    (Array.isArray(json?.data?.data) ? json.data.data : null) ||
    json?.data?.content ||
    json?.data?.items ||
    json?.data?.instances ||
    json?.data?.requests ||
    json?.content ||
    json?.items ||
    json?.instances ||
    (Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : []);
  if (!Array.isArray(arr)) return [];
  return arr
    .map((item: any): HistoryRecord | null => {
      const id = String(item?.processInstanceId || item?.process_instance_id || item?.proc_inst_id || item?.instanceId || item?.id || "");
      if (!id) return null;
      const rawVars = item?.variables || item?.process_variables || item?.processVariables || {};
      const flatVars: Record<string, any> = {};
      if (Array.isArray(rawVars)) {
        rawVars.forEach((v: any) => {
          if (v?.name) flatVars[v.name] = v.value;
        });
      } else if (rawVars && typeof rawVars === "object") {
        Object.entries(rawVars).forEach(([k, v]: [string, any]) => {
          flatVars[k] = v && typeof v === "object" && "value" in v ? v.value : v;
        });
      }
      const stRaw = String(item?.state || item?.status || defaultStatus).toLowerCase();
      const status: "Completed" | "Active" = stRaw.includes("comp") || stRaw.includes("end") || stRaw.includes("finish") ? "Completed" : "Active";
      const pkey = item?.proc_def_key || item?.processDefinitionKey || item?.process_key || "";
      const pname = item?.proc_def_name || item?.process_name || item?.processName || item?.processDefinitionName || pkey || "Proses";
      const reqUser = item?.requester_name || item?.requesterName || item?.start_user_id || item?.started_by || item?.startedBy || flatVars.initiator || "User";
      const sTime = item?.start_time || item?.startTime || item?.created_at || item?.createdAt || "";
      const eTime = item?.end_time || item?.endTime || item?.completed_at || item?.completedAt || "";
      return {
        instance_id: id,
        process_key: pkey,
        process_name: pname,
        status,
        requester: String(reqUser),
        started_at: String(sTime).slice(0, 16).replace("T", " "),
        completed_at: eTime ? String(eTime).slice(0, 16).replace("T", " ") : undefined,
        variables: flatVars,
      };
    })
    .filter(Boolean) as HistoryRecord[];
}

export default function HistoryViewerPage(rawProps?: any) {
  const [records, setRecords] = useState<HistoryRecord[]>([]);
  const [serverTotals, setServerTotals] = useState<{ completed: number; active: number }>({ completed: 0, active: 0 });
  const [pageIdx, setPageIdx] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [apiError, setApiError] = useState<string>("");
  const [scope, setScope] = useState<"my" | "related">("my");
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [procFilter, setProcFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [dateMode, setDateMode] = useState<"all" | "single" | "range">("all");
  const [singleDate, setSingleDate] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dlMsg, setDlMsg] = useState<string>("");

  const loadData = async (activeScope: "my" | "related" = scope, pageToLoad = 0, append = false, includeCompleted = showAllHistory) => {
    setLoading(true);
    setApiError("");
    const headers: Record<string, string> = { Accept: "application/json", "Content-Type": "application/json" };
    const seg = (window.location.pathname || "").split("/").filter(Boolean)[0];
    if (seg && seg !== "app" && seg !== "studio") {
      headers["x-active-tenant"] = seg;
    }
    const isTest =
      document.body?.innerText?.includes("You are in Test Mode") ||
      window.location.href.toLowerCase().includes("test") ||
      window.localStorage.getItem("isTestMode") === "true";
    if (isTest) {
      headers["x-act-env"] = "TEST";
    }
    const basePath = activeScope === "my" ? "/api/v1/report/my-instances" : "/api/v1/report/related-instances";

    const nextBatch: HistoryRecord[] = [];
    const errs: string[] = [];
    let totComp = serverTotals.completed;
    let totAct = serverTotals.active;
    let moreFlag = false;

    const statesToFetch: Array<{ st: "ACTIVE" | "COMPLETED"; countOnly?: boolean }> = includeCompleted
      ? [{ st: "ACTIVE" }, { st: "COMPLETED" }]
      : [{ st: "ACTIVE" }, { st: "COMPLETED", countOnly: true }];

    for (const { st, countOnly } of statesToFetch) {
      const url = countOnly
        ? `${basePath}?page=0&limit=1&state=${st}&show_variable=false`
        : `${basePath}?page=${pageToLoad}&limit=50&state=${st}&order_by=start_time&order=desc&show_variable=true`;
      try {
        const res = await fetchWithSession(url, headers, rawProps);
        if (res.ok) {
          const json = await res.json();
          const tCount = typeof json?.data?.total === "number" ? json.data.total : undefined;
          const tPages = typeof json?.data?.total_pages === "number" ? json.data.total_pages : 1;
          if (st === "COMPLETED" && tCount !== undefined) totComp = tCount;
          if (st === "ACTIVE" && tCount !== undefined) totAct = tCount;
          if (!countOnly && pageToLoad + 1 < tPages) moreFlag = true;

          if (!countOnly) {
            const parsed = normalizeLiveList(json, st === "COMPLETED" ? "Completed" : "Active");
            nextBatch.push(...parsed);
          }
        } else if (!countOnly) {
          errs.push(`${st}: HTTP ${res.status}`);
        }
      } catch (e: any) {
        if (!countOnly) errs.push(`${st}: ${e?.message || "Network error"}`);
      }
    }

    setServerTotals({ completed: totComp, active: totAct });
    setPageIdx(pageToLoad);
    setHasMore(moreFlag);

    setRecords((prev) => {
      const merged = append ? [...prev] : [];
      const seen = new Set(merged.map((x) => x.instance_id));
      for (const rec of nextBatch) {
        if (!seen.has(rec.instance_id)) {
          seen.add(rec.instance_id);
          merged.push(rec);
        }
      }
      if (!append) {
        setSelectedId(merged.length > 0 ? merged[0].instance_id : null);
      }
      return merged;
    });

    if (errs.length > 0 && nextBatch.length === 0 && !append) {
      setApiError(`Gagal memuat API Live (${basePath}) — ${errs.join(" | ")}`);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadData(scope, 0, false, showAllHistory);
  }, [scope, showAllHistory]);

  const processList = useMemo(() => {
    const s = new Set<string>();
    records.forEach((r) => s.add(r.process_name));
    return Array.from(s).sort();
  }, [records]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      if (procFilter !== "ALL" && r.process_name !== procFilter) return false;
      if (statusFilter !== "ALL" && r.status !== statusFilter) return false;
      const recDate = (r.started_at || "").slice(0, 10); // YYYY-MM-DD
      if (dateMode === "single" && singleDate) {
        if (recDate !== singleDate) return false;
      } else if (dateMode === "range") {
        if (dateFrom && recDate && recDate < dateFrom) return false;
        if (dateTo && recDate && recDate > dateTo) return false;
        if ((dateFrom || dateTo) && !recDate) return false;
      }
      if (!q) return true;
      const hay = `${r.instance_id} ${r.process_name} ${JSON.stringify(r.variables)}`.toLowerCase();
      return hay.includes(q);
    });
  }, [records, search, procFilter, statusFilter, dateMode, singleDate, dateFrom, dateTo]);

  const selected = useMemo(
    () => filtered.find((r) => r.instance_id === selectedId) || filtered[0] || null,
    [filtered, selectedId]
  );

  const stats = useMemo(() => {
    const completed = serverTotals.completed || records.filter((r) => r.status === "Completed").length;
    const active = serverTotals.active || records.filter((r) => r.status === "Active").length;
    const withTable = records.filter((r) =>
      Boolean(r.variables?.dokumenBOQ || r.variables?.tabelOpnameProject || r.variables?.tabelOpnameGudang || r.variables?.tabelRAB)
    ).length;
    return { total: completed + active, completed, active, withTable };
  }, [records, serverTotals]);

  const handleDocDownload = async (code: string) => {
    if (!selected) return;
    setDlMsg(`Menyiapkan ${code}.docx...`);
    try {
      await downloadFilledDocx(code, selected.variables);
      setDlMsg(`Dokumen ${code} berhasil diunduh!`);
    } catch (err: any) {
      setDlMsg(err?.message || "Gagal mengunduh dokumen");
    }
  };

  const AK = {
    primary: "#0070f3",
    primarySoft: "#eff6ff",
    text: "#111827",
    textSecondary: "#4b5563",
    textMuted: "#6b7280",
    border: "#e5e7eb",
    borderInput: "#d1d5db",
    bgSubtle: "#f9fafb",
    bgCard: "#ffffff",
    green: "#16a34a",
    greenSoft: "#f0fdf4",
    greenBorder: "#bbf7d0",
  };

  const inpS: React.CSSProperties = {
    height: 36,
    boxSizing: "border-box",
    padding: "0 12px",
    fontSize: 13,
    border: `1px solid ${AK.borderInput}`,
    borderRadius: 10,
    background: AK.bgCard,
    color: AK.text,
    outline: "none",
  };

  const btnPillSecondary: React.CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    height: 36,
    padding: "0 16px",
    fontSize: 12.5,
    fontWeight: 500,
    background: AK.bgCard,
    color: AK.text,
    border: `1px solid ${AK.borderInput}`,
    borderRadius: 9999,
    cursor: "pointer",
    whiteSpace: "nowrap",
  };

  const btnPillPrimary: React.CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    height: 36,
    padding: "0 18px",
    fontSize: 12.5,
    fontWeight: 600,
    background: AK.primary,
    color: "#ffffff",
    border: "none",
    borderRadius: 9999,
    cursor: "pointer",
    whiteSpace: "nowrap",
  };

  return (
    <div style={{ fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif", color: AK.text, width: "100%", maxWidth: "100%", boxSizing: "border-box" }}>
      <div style={{ border: `1px solid ${AK.border}`, borderRadius: 16, background: AK.bgCard, overflow: "hidden" }}>
        {/* Top Action Toolbar (Native AlurKerja v2 Style — no duplicate H2 title) */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
            padding: "14px 18px",
            borderBottom: `1px solid ${AK.border}`,
            background: AK.bgSubtle,
          }}
        >
          {/* Left: Pill Segmented Scope Switcher */}
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div style={{ display: "inline-flex", background: "#e5e7eb", padding: 3, borderRadius: 9999, gap: 2 }}>
              <button
                type="button"
                onClick={() => setScope("my")}
                style={{
                  padding: "6px 15px",
                  borderRadius: 9999,
                  border: "none",
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: "pointer",
                  background: scope === "my" ? "#ffffff" : "transparent",
                  color: scope === "my" ? AK.text : AK.textSecondary,
                  boxShadow: scope === "my" ? "0 1px 3px rgba(0,0,0,0.08)" : "none",
                }}
              >
                My Requests
              </button>
              <button
                type="button"
                onClick={() => setScope("related")}
                style={{
                  padding: "6px 15px",
                  borderRadius: 9999,
                  border: "none",
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: "pointer",
                  background: scope === "related" ? "#ffffff" : "transparent",
                  color: scope === "related" ? AK.text : AK.textSecondary,
                  boxShadow: scope === "related" ? "0 1px 3px rgba(0,0,0,0.08)" : "none",
                }}
              >
                Related Requests
              </button>
            </div>
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 600,
                padding: "4px 11px",
                borderRadius: 9999,
                background: apiError ? "#fef2f2" : AK.greenSoft,
                color: apiError ? "#b91c1c" : "#166534",
                border: `1px solid ${apiError ? "#fecaca" : AK.greenBorder}`,
              }}
            >
              {apiError ? "● API Error" : "● Live API"}
            </span>
          </div>

          {/* Right: Pill Action Buttons */}
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => {
                setShowAllHistory((prev) => !prev);
                setStatusFilter("ALL");
              }}
              style={{
                ...btnPillSecondary,
                borderColor: showAllHistory ? AK.primary : AK.borderInput,
                background: showAllHistory ? AK.primarySoft : AK.bgCard,
                color: showAllHistory ? AK.primary : AK.text,
              }}
            >
              {showAllHistory ? "Tampilkan Aktif Saja" : `Lihat Semua History (${stats.total})`}
            </button>
            <button
              type="button"
              onClick={() => loadData(scope, 0, false, showAllHistory)}
              style={btnPillPrimary}
            >
              Refresh
            </button>
          </div>
        </div>

        <div style={{ padding: 16 }}>
          {/* API Error Banner (if any) */}
          {apiError && (
            <div style={{ marginBottom: 14, padding: "10px 14px", borderRadius: 12, background: "#fef2f2", border: "1px solid #fecaca", color: "#b91c1c", fontSize: 12.5 }}>
              {apiError}
            </div>
          )}

          {/* Neutral AlurKerja KPI Cards */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10, marginBottom: 14 }}>
            {[
              { label: "Total Transaksi", val: stats.total, dot: AK.primary },
              { label: "Selesai (Completed)", val: stats.completed, dot: AK.green },
              { label: "Berjalan (Active)", val: stats.active, dot: "#d97706" },
              { label: "Memuat Tabel MFE", val: stats.withTable, dot: "#7c3aed" },
            ].map((k) => (
              <div key={k.label} style={{ background: AK.bgSubtle, border: `1px solid ${AK.border}`, borderRadius: 12, padding: "12px 14px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 500, color: AK.textSecondary }}>
                  <span style={{ width: 8, height: 8, borderRadius: 9999, background: k.dot, flexShrink: 0 }} />
                  {k.label}
                </div>
                <div style={{ fontSize: 22, fontWeight: 700, color: AK.text, marginTop: 4 }}>{k.val}</div>
              </div>
            ))}
          </div>

          {/* Rounded Filter Bar */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 14, alignItems: "center" }}>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari ID Project, PR, PO, Invoice, Provider, atau Vendor..."
              style={{ ...inpS, flex: "1 1 240px" }}
            />
            <select value={procFilter} onChange={(e) => setProcFilter(e.target.value)} style={inpS}>
              <option value="ALL">Semua Proses ({records.length})</option>
              {processList.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={inpS}>
              <option value="ALL">Semua Status</option>
              <option value="Completed">Completed</option>
              <option value="Active">Active</option>
            </select>
            <select value={dateMode} onChange={(e) => setDateMode(e.target.value as "all" | "single" | "range")} style={inpS}>
              <option value="all">Semua Tanggal</option>
              <option value="single">Tanggal Satuan</option>
              <option value="range">Rentang Tanggal</option>
            </select>
            {dateMode === "single" && (
              <input type="date" value={singleDate} onChange={(e) => setSingleDate(e.target.value)} style={inpS} />
            )}
            {dateMode === "range" && (
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} title="Dari Tanggal" style={inpS} />
                <span style={{ fontSize: 12, color: AK.textMuted, fontWeight: 500 }}>s/d</span>
                <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} title="Sampai Tanggal" style={inpS} />
              </div>
            )}
            {(search || procFilter !== "ALL" || statusFilter !== "ALL" || dateMode !== "all") && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setProcFilter("ALL");
                  setStatusFilter("ALL");
                  setDateMode("all");
                  setSingleDate("");
                  setDateFrom("");
                  setDateTo("");
                }}
                style={btnPillSecondary}
              >
                Reset Filter
              </button>
            )}
          </div>

          {/* Main Split View */}
          <div style={{ display: "grid", gridTemplateColumns: "minmax(270px, 320px) minmax(0, 1fr)", gap: 14, alignItems: "start" }}>
            {/* Left List */}
            <div style={{ background: AK.bgCard, border: `1px solid ${AK.border}`, borderRadius: 12, maxHeight: 620, overflowY: "auto" }}>
              {loading ? (
                <div style={{ padding: 20, fontSize: 13, color: AK.textMuted }}>Memuat riwayat proses...</div>
              ) : filtered.length === 0 ? (
                <div style={{ padding: 20, fontSize: 13, color: AK.textMuted }}>Tidak ada transaksi yang cocok.</div>
              ) : (
                filtered.map((item) => {
                  const isSel = selected?.instance_id === item.instance_id;
                  const docId = item.variables?.po_id || item.variables?.pr_id || item.variables?.no_invoice || item.variables?.project_id || `#${item.instance_id}`;
                  return (
                    <div
                      key={item.instance_id}
                      onClick={() => { setSelectedId(item.instance_id); setDlMsg(""); }}
                      style={{
                        padding: "11px 14px",
                        borderBottom: `1px solid ${AK.border}`,
                        cursor: "pointer",
                        background: isSel ? AK.primarySoft : AK.bgCard,
                        borderLeft: isSel ? `3px solid ${AK.primary}` : "3px solid transparent",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                        <span style={{ fontSize: 12.5, fontWeight: 600, color: AK.text }}>{item.process_name}</span>
                        <span style={{
                          fontSize: 10.5, fontWeight: 600, padding: "2px 8px", borderRadius: 9999,
                          background: item.status === "Completed" ? AK.greenSoft : "#fffbeb",
                          color: item.status === "Completed" ? "#166534" : "#b45309",
                          border: `1px solid ${item.status === "Completed" ? AK.greenBorder : "#fde68a"}`,
                        }}>
                          {item.status}
                        </span>
                      </div>
                      <div style={{ fontSize: 11.5, color: isSel ? AK.primary : AK.textSecondary, marginTop: 4, fontWeight: 600 }}>{docId}</div>
                      <div style={{ fontSize: 11, color: AK.textMuted, marginTop: 2 }}>
                        {item.variables?.provider || item.variables?.vendor || item.variables?.jenisPermohonan || item.requester} • {item.started_at}
                      </div>
                    </div>
                  );
                })
              )}
              {hasMore && !loading && (
                <div style={{ padding: 10, textAlign: "center", borderTop: `1px solid ${AK.border}` }}>
                  <button
                    type="button"
                    onClick={() => loadData(scope, pageIdx + 1, true, showAllHistory)}
                    style={{ ...btnPillSecondary, width: "100%", justifyContent: "center" }}
                  >
                    Muat Lebih Banyak ({records.length} / {showAllHistory ? stats.total : stats.active})
                  </button>
                </div>
              )}
            </div>

            {/* Right Detail Panel */}
            <div style={{ background: AK.bgCard, border: `1px solid ${AK.border}`, borderRadius: 12, padding: 18, minHeight: 420, minWidth: 0 }}>
              {!selected ? (
                <div style={{ color: AK.textMuted, fontSize: 13 }}>Pilih transaksi di sebelah kiri untuk melihat detail lengkap &amp; tabelnya.</div>
              ) : (
                <>
                  <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-start", gap: 10, paddingBottom: 12, borderBottom: `1px solid ${AK.border}` }}>
                    <div>
                      <div style={{ fontSize: 16, fontWeight: 600, color: AK.text }}>{selected.process_name}</div>
                      <div style={{ fontSize: 12, color: AK.textMuted, marginTop: 3 }}>
                        Instance #{selected.instance_id} • Pemohon: <strong style={{ color: AK.textSecondary }}>{selected.requester}</strong> • Mulai: {selected.started_at}
                        {selected.completed_at ? ` • Selesai: ${selected.completed_at}` : ""}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      {selected.process_key === "PR03_PengadaanMaterial" && (
                        <>
                          <button type="button" onClick={() => handleDocDownload("PR")} style={btnPillSecondary}>
                            Download PR (.docx)
                          </button>
                          <button type="button" onClick={() => handleDocDownload("PO")} style={btnPillPrimary}>
                            Download PO (.docx)
                          </button>
                        </>
                      )}
                      {(selected.process_key === "PR09_ProsesInvoice" || selected.process_key === "PR13_PenagihanInvoiceRetensi") && (
                        <button type="button" onClick={() => handleDocDownload("INVOICE")} style={btnPillPrimary}>
                          Download Invoice (.docx)
                        </button>
                      )}
                    </div>
                  </div>

                  {dlMsg && (
                    <div style={{ marginTop: 10, padding: "8px 12px", fontSize: 12, borderRadius: 10, background: AK.greenSoft, color: "#166534", border: `1px solid ${AK.greenBorder}` }}>
                      {dlMsg}
                    </div>
                  )}

                  {/* Clean Business Fields Grid */}
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))", gap: 10, marginTop: 14 }}>
                    {Object.entries(selected.variables || {})
                      .filter(([k, v]) => !HIDDEN_KEYS.has(k) && v !== null && v !== undefined && String(v).trim() !== "")
                      .map(([k, v]) => {
                        const valStr = prettyValue(k, v);
                        const isBadge = valStr === "Ya" || valStr === "Tidak" || valStr === "APPROVED" || valStr === "APPROVE";
                        return (
                          <div key={k} style={{ background: AK.bgSubtle, border: `1px solid ${AK.border}`, borderRadius: 10, padding: "9px 12px" }}>
                            <div style={{ fontSize: 11, fontWeight: 500, color: AK.textMuted }}>{prettyLabel(k)}</div>
                            <div style={{ fontSize: 13, fontWeight: 600, color: AK.text, marginTop: 3, wordBreak: "break-word" }}>
                              {isBadge ? (
                                <span style={{
                                  display: "inline-block", padding: "2px 9px", borderRadius: 9999, fontSize: 11, fontWeight: 600,
                                  background: valStr === "Tidak" ? "#fffbeb" : AK.greenSoft,
                                  color: valStr === "Tidak" ? "#b45309" : "#166534",
                                  border: `1px solid ${valStr === "Tidak" ? "#fde68a" : AK.greenBorder}`,
                                }}>
                                  {valStr}
                                </span>
                              ) : valStr}
                            </div>
                          </div>
                        );
                      })}
                  </div>

                  {/* Render All Embedded MFE Tables Visually */}
                  {tryParseTable(selected.variables?.dokumenBOQ) && (
                    <RenderMfeTable title="Tabel BOQ / PR / PO Material" payload={tryParseTable(selected.variables.dokumenBOQ)!} />
                  )}
                  {tryParseTable(selected.variables?.tabelOpnameProject) && (
                    <RenderMfeTable title="Tabel Opname Material Project (8 Kolom)" payload={tryParseTable(selected.variables.tabelOpnameProject)!} />
                  )}
                  {tryParseTable(selected.variables?.tabelOpnameGudang) && (
                    <RenderMfeTable title="Tabel Stock Opname Material Gudang (8 Kolom)" payload={tryParseTable(selected.variables.tabelOpnameGudang)!} />
                  )}
                  {tryParseTable(selected.variables?.tabelRAB) && (
                    <RenderMfeTable title="Tabel Rincian RAB Material & Jasa" payload={tryParseTable(selected.variables.tabelRAB)!} />
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
