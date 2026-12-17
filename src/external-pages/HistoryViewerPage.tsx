import React, { useEffect, useMemo, useRef, useState } from "react";
import type { DynamicColumnDef, DynamicTableConfig } from "../shared/types/tabel";
import { parseNumber } from "../shared/angka";
import { buatDokumen, unduhBlob } from "../shared/dokumen";
import { judulPenanda } from "../shared/isi-dokumen";
import { bacaPreset } from "../shared/masterdata";
import { ambilApi, modeLingkungan, slugWorkspace } from "../shared/sesi";
import { bacaTabel, cocokkanPreset, gabungPotongan, kosong, totalGrup, variabelPotongan, type TabelTersimpan } from "../shared/tabel";
import { HURUF, kotakPesan, lencana, tombol, WARNA } from "../shared/tema";
import { useSesi } from "../shared/useSesi";
import { useTinggi } from "../shared/useTinggi";

type Status = "Completed" | "Active";

interface HistoryRecord {
  instance_id: string;
  process_key: string;
  process_name: string;
  status: Status;
  requester: string;
  started_at: string;
  completed_at?: string;
  langkah: string;
  petugas: string;
  variables: Record<string, any>;
}

const LABEL_STATUS: Record<Status, string> = { Completed: "Selesai", Active: "Berjalan" };

// Hide noisy technical variables from business summary
const HIDDEN_KEYS = new Set([
  "tenantId",
  "initiator",
  "requestor",
  "generated_doc_status",
  "generated_doc_timestamp",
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
  dokumenBOQ: "Tabel BOQ Material",
  dokumenBOQVendor: "Tabel Material PR / PO per Vendor",
  tabelOpnameProject: "Tabel Opname Material Project",
  tabelOpnameGudang: "Tabel Stock Opname Gudang",
  tabelRAB: "Rincian RAB Material & Jasa",
};

const prettyLabel = (key: string): string =>
  NICE_LABELS[key] || key.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());

function prettyValue(key: string, raw: any): string {
  if (kosong(raw)) return "-";
  if (Array.isArray(raw)) return raw.map((v) => prettyValue(key, v)).join(", ") || "-";
  if (typeof raw === "object") return String(raw.filename || raw.file_name || raw.name || raw.label || JSON.stringify(raw).slice(0, 160));
  const s = String(raw).trim();
  if (s.toLowerCase() === "true") return "Ya";
  if (s.toLowerCase() === "false") return "Tidak";
  if (/nominal|nilai|harga|subtotal|total|budget/i.test(key) && !/volume|item|qty|persen/i.test(key) && /^\d+(\.\d+)?$/.test(s)) return `Rp ${Number(s).toLocaleString("id-ID")}`;
  return s;
}

interface TabelBernama {
  nama: string;
  isi: TabelTersimpan;
}

/** Semua tabel di variabel proses, dengan potongan (nama_2 … nama_10) yang sudah disatukan. */
const daftarTabel = (vars: Record<string, any>): TabelBernama[] =>
  Object.keys(vars || {})
    .filter((k) => typeof vars[k] === "string" && /^\s*[[{]/.test(vars[k]) && !variabelPotongan(k, vars))
    .map((nama) => ({ nama, isi: bacaTabel(gabungPotongan(vars, nama)) }))
    .filter((t): t is TabelBernama => Boolean(t.isi));

function TabelProses({ nama, isi, presets }: TabelBernama & { presets: Record<string, DynamicTableConfig> }) {
  const preset = useMemo(() => cocokkanPreset(isi, presets), [isi, presets]);
  const kolom: DynamicColumnDef[] = useMemo(() => {
    const semua = preset?.columns || [...new Set(isi.r.flatMap((b) => Object.keys(b)))].filter((k) => !k.startsWith("_")).map((k): DynamicColumnDef => ({ key: k, label: prettyLabel(k), type: "text" }));
    // Kolom tahap berikutnya yang belum diisi siapa pun tidak perlu tampil.
    return semua.filter((c) => c.required || isi.r.some((b) => !kosong(b[c.key]) && b[c.key] !== 0));
  }, [preset, isi]);
  const kiri = kolom.filter((c) => !isi.g.length || c.position !== "afterGroup");
  const kanan = kolom.filter((c) => !kiri.includes(c));
  const th: React.CSSProperties = { padding: "7px 8px", background: WARNA.halus, border: `1px solid ${WARNA.garis}`, fontSize: 11, fontWeight: 600, color: WARNA.teks, textAlign: "left", whiteSpace: "nowrap" };
  const td: React.CSSProperties = { padding: "6px 8px", border: `1px solid ${WARNA.garis}`, fontSize: 12 };
  const tdTotal: React.CSSProperties = { ...td, textAlign: "right", fontWeight: 700, background: WARNA.utamaLembut, color: WARNA.utama };
  const angka = (c: DynamicColumnDef) => c.type === "number" || c.type === "formula";

  const sel = (b: Record<string, any>, c: DynamicColumnDef) => {
    if (angka(c)) return <td key={c.key} style={{ ...td, textAlign: "right", fontWeight: c.type === "formula" ? 700 : 400 }}>{parseNumber(b[c.key]).toLocaleString("id-ID")}</td>;
    if (c.type === "status") return <td key={c.key} style={td}><span style={lencana(b[c.key] === (c.matchText || "Sesuai") ? "ok" : "peringatan")}>{b[c.key] || "-"}</span></td>;
    return <td key={c.key} style={td}>{kosong(b[c.key]) ? "-" : String(b[c.key])}</td>;
  };

  return (
    <div style={{ marginTop: 16 }}>
      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>{NICE_LABELS[nama] || preset?.title || prettyLabel(nama)} <span style={{ fontWeight: 400, color: WARNA.redup }}>({isi.r.length} baris)</span></div>
      <div className="inn-gulir">
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={{ ...th, width: 34, textAlign: "center" }}>No</th>
              {kiri.map((c) => <th key={c.key} style={{ ...th, textAlign: angka(c) ? "right" : "left" }}>{c.label}</th>)}
              {isi.g.map((g, i) => <th key={`g${i}`} style={{ ...th, textAlign: "right" }}>{g}</th>)}
              {isi.g.length > 0 && <th style={{ ...th, textAlign: "right", background: WARNA.utamaLembut, color: WARNA.utama }}>{preset?.dynamicGroup?.totalLabel || "Total Volume"}</th>}
              {kanan.map((c) => <th key={c.key} style={{ ...th, textAlign: angka(c) ? "right" : "left" }}>{c.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {isi.r.map((b, i) => (
              <tr key={i}>
                <td style={{ ...td, textAlign: "center", color: WARNA.redup }}>{i + 1}</td>
                {kiri.map((c) => sel(b, c))}
                {isi.g.map((_, gi) => <td key={`g${gi}`} style={{ ...td, textAlign: "right" }}>{parseNumber(b._g?.[gi]).toLocaleString("id-ID")}</td>)}
                {isi.g.length > 0 && <td style={tdTotal}>{totalGrup(b).toLocaleString("id-ID")}</td>}
                {kanan.map((c) => sel(b, c))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const waktu = (t: any): string => (t ? String(t).slice(0, 16).replace("T", " ") : "");

function normalizeLiveList(json: any, defaultStatus: Status): HistoryRecord[] {
  const arr = [json?.data?.data, json?.data?.content, json?.data?.items, json?.data?.instances, json?.data, json].find(Array.isArray) || [];
  return arr
    .map((item: any): HistoryRecord | null => {
      const id = String(item?.proc_inst_id || item?.processInstanceId || item?.process_instance_id || item?.id || "");
      if (!id) return null;
      const rawVars = item?.variables || {};
      const vars: Record<string, any> = Array.isArray(rawVars)
        ? Object.fromEntries(rawVars.filter((v: any) => v?.name).map((v: any) => [v.name, v.value]))
        : Object.fromEntries(Object.entries(rawVars).map(([k, v]: [string, any]) => [k, v && typeof v === "object" && "value" in v ? v.value : v]));
      const st = String(item?.state || defaultStatus).toLowerCase();
      const status: Status = /comp|end|finish/.test(st) ? "Completed" : "Active";
      const aktif: any[] = Array.isArray(item?.current_tasks) ? item.current_tasks : [];
      const langkahAktif = aktif.map((t) => t?.name || t?.task_name || t?.act_name).filter(Boolean).join(", ");
      const pkey = item?.proc_def_key || item?.processDefinitionKey || "";
      return {
        instance_id: id,
        process_key: pkey,
        process_name: item?.process_name || item?.proc_def_name || pkey || "Proses",
        status,
        requester: String(item?.start_user_name || item?.start_user_id || vars.initiator || "-"),
        started_at: waktu(item?.start_time),
        completed_at: waktu(item?.end_time) || undefined,
        langkah: status === "Active" ? langkahAktif || item?.last_task_name || item?.last_usertask_act_name || "" : item?.last_task_name || "",
        petugas: status === "Active" ? aktif.map((t) => t?.assignee_name || t?.assignee).filter(Boolean).join(", ") || item?.last_usertask_assignee || "" : "",
        variables: vars,
      };
    })
    .filter(Boolean) as HistoryRecord[];
}

/** Dokumen yang bisa dibuat dari suatu proses, hanya bila nomornya sudah terbit. Salinan uji memakai key asli + akhiran. Proses sebelum 18 Des 2026 berkode PRxx, sesudahnya Txx. */
const dokumenProses = ({ process_key: key, variables: v }: HistoryRecord): string[] => {
  const ada = (...nama: string[]) => nama.some((n) => !kosong(v[n]));
  if (/^(PR|T)03_PengadaanMaterial/.test(key)) return [ada("pr_id") && "PR", ada("po_id") && "PO"].filter(Boolean) as string[];
  return /^(PR|T)(09|13)_/.test(key) && ada("no_invoice", "nomorInvoice", "no_invoice_retensi") ? ["INVOICE"] : [];
};

export default function HistoryViewerPage(rawProps?: any) {
  const slug = slugWorkspace(rawProps);
  const [mode, setMode] = useState(() => modeLingkungan(slug));
  const [records, setRecords] = useState<HistoryRecord[]>([]);
  const [serverTotals, setServerTotals] = useState({ completed: 0, active: 0 });
  const [pageIdx, setPageIdx] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [apiError, setApiError] = useState("");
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
  const [dlMsg, setDlMsg] = useState<{ jenis: "ok" | "info" | "peringatan" | "galat"; teks: string } | null>(null);
  const [presets, setPresets] = useState<Record<string, DynamicTableConfig>>({});
  const urutanMuat = useRef(0);

  const { token, siap } = useSesi(rawProps);
  const akarRef = useTinggi();

  // Ikuti tombol Test/Live di App tanpa perlu memuat ulang halaman.
  useEffect(() => {
    const t = setInterval(() => setMode(modeLingkungan(slug)), 1500);
    return () => clearInterval(t);
  }, [slug]);

  useEffect(() => {
    if (siap) bacaPreset(rawProps).then(setPresets, () => undefined);
  }, [siap, token]);

  const loadData = async (pageToLoad = 0) => {
    const urutan = ++urutanMuat.current;
    setLoading(true);
    setApiError("");
    const basePath = `/api/v1/report/${scope === "my" ? "my" : "related"}-instances`;
    const batch: HistoryRecord[] = [];
    const errs: string[] = [];
    const totals = { ...serverTotals };
    let more = false;

    await Promise.all(
      (["ACTIVE", "COMPLETED"] as const).map(async (st) => {
        const countOnly = st === "COMPLETED" && !showAllHistory;
        const q = countOnly ? "page=0&limit=1&show_variable=false" : `page=${pageToLoad}&limit=50&order_by=start_time&order=desc&show_variable=true`;
        try {
          const res = await ambilApi(`${basePath}?${q}&state=${st}`, { headers: { "x-act-env": mode } }, rawProps);
          if (!res.ok) {
            if (!countOnly) errs.push(res.status === 401 ? "sesi sudah berakhir, muat ulang halaman" : `HTTP ${res.status}`);
            return;
          }
          const json = await res.json();
          if (typeof json?.data?.total === "number") totals[st === "ACTIVE" ? "active" : "completed"] = json.data.total;
          if (countOnly) return;
          if (pageToLoad + 1 < (json?.data?.total_pages || 1)) more = true;
          batch.push(...normalizeLiveList(json, st === "COMPLETED" ? "Completed" : "Active"));
        } catch {
          if (!countOnly) errs.push("server tidak dapat dihubungi");
        }
      })
    );
    if (urutan !== urutanMuat.current) return; // sudah ada permintaan yang lebih baru

    batch.sort((a, b) => b.started_at.localeCompare(a.started_at));
    const dasar = pageToLoad > 0 ? records : [];
    const ada = new Set(dasar.map((r) => r.instance_id));
    const gabungan = [...dasar, ...batch.filter((r) => !ada.has(r.instance_id))];
    setServerTotals(totals);
    setPageIdx(pageToLoad);
    setHasMore(more);
    setRecords(gabungan);
    if (pageToLoad === 0) setSelectedId((id) => (gabungan.some((r) => r.instance_id === id) ? id : gabungan[0]?.instance_id ?? null));
    if (errs.length > 0 && batch.length === 0) setApiError(`Data riwayat gagal dimuat: ${[...new Set(errs)].join("; ")}.`);
    setLoading(false);
  };

  useEffect(() => {
    if (siap) loadData(0);
  }, [scope, showAllHistory, mode, siap, token]);

  const processList = useMemo(() => [...new Set(records.map((r) => r.process_name))].sort(), [records]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      if (procFilter !== "ALL" && r.process_name !== procFilter) return false;
      if (statusFilter !== "ALL" && r.status !== statusFilter) return false;
      const recDate = r.started_at.slice(0, 10); // YYYY-MM-DD
      if (dateMode === "single" && singleDate && recDate !== singleDate) return false;
      if (dateMode === "range" && ((dateFrom && recDate < dateFrom) || (dateTo && recDate > dateTo))) return false;
      return !q || `${r.instance_id} ${r.process_name} ${r.langkah} ${r.requester} ${JSON.stringify(r.variables)}`.toLowerCase().includes(q);
    });
  }, [records, search, procFilter, statusFilter, dateMode, singleDate, dateFrom, dateTo]);

  const selected = useMemo(() => filtered.find((r) => r.instance_id === selectedId) || filtered[0] || null, [filtered, selectedId]);
  const tabel = useMemo(() => (selected ? daftarTabel(selected.variables) : []), [selected]);
  const dimuat = showAllHistory ? serverTotals.completed + serverTotals.active : serverTotals.active;

  const handleDocDownload = async (code: string) => {
    if (!selected) return;
    setDlMsg({ jenis: "info", teks: `Menyiapkan dokumen ${code}…` });
    try {
      const d = await buatDokumen(code, selected.variables, rawProps);
      unduhBlob(d.blob, d.namaBerkas);
      setDlMsg(d.kosong.length ? { jenis: "peringatan", teks: `${d.namaBerkas} diunduh. Belum ada data untuk: ${[...new Set(d.kosong.map(judulPenanda))].join(", ")}.` } : { jenis: "ok", teks: `${d.namaBerkas} diunduh.` });
    } catch (err: any) {
      setDlMsg({ jenis: "galat", teks: err?.message || "Dokumen gagal dibuat." });
    }
  };

  const inpS: React.CSSProperties = { height: 36, boxSizing: "border-box", padding: "0 12px", fontSize: 13, fontFamily: "inherit", border: `1px solid ${WARNA.garis}`, borderRadius: 10, background: WARNA.kartu, color: WARNA.teks };
  const segmen = (aktif: boolean): React.CSSProperties => ({
    padding: "6px 15px", borderRadius: 9999, border: "none", fontSize: 12.5, fontWeight: 600, fontFamily: "inherit", cursor: "pointer",
    background: aktif ? WARNA.kartu : "transparent", color: aktif ? WARNA.utama : WARNA.redup, boxShadow: aktif ? "0 1px 3px rgba(0,0,0,.1)" : "none",
  });
  const adaSaringan = Boolean(search) || procFilter !== "ALL" || statusFilter !== "ALL" || dateMode !== "all";

  return (
    <div ref={akarRef} className="inn-mfe" style={{ fontFamily: HURUF, color: WARNA.teks, width: "100%", maxWidth: "100%", boxSizing: "border-box" }}>
      <div style={{ border: `1px solid ${WARNA.garis}`, borderRadius: 16, background: WARNA.kartu, overflow: "hidden" }}>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "14px 18px", borderBottom: `1px solid ${WARNA.garis}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div style={{ display: "inline-flex", background: WARNA.halus, padding: 3, borderRadius: 9999, gap: 2 }}>
              <button type="button" aria-pressed={scope === "my"} onClick={() => setScope("my")} style={segmen(scope === "my")}>My Requests</button>
              <button type="button" aria-pressed={scope === "related"} onClick={() => setScope("related")} style={segmen(scope === "related")}>Related Requests</button>
            </div>
            <span style={lencana(mode === "TEST" ? "peringatan" : "ok")}>{mode === "TEST" ? "Data uji (Test)" : "Data Live"}</span>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <button type="button" aria-pressed={showAllHistory} onClick={() => { setShowAllHistory((v) => !v); setStatusFilter("ALL"); }} style={tombol(showAllHistory ? "lembut" : "biasa", "halaman")}>
              {showAllHistory ? "Tampilkan yang berjalan saja" : `Lihat semua riwayat (${serverTotals.completed + serverTotals.active})`}
            </button>
            <button type="button" onClick={() => loadData(0)} style={tombol("utama", "halaman")}>Perbarui</button>
          </div>
        </div>

        <div style={{ padding: 16 }}>
          {apiError && <div role="alert" style={{ ...kotakPesan("galat"), marginBottom: 14 }}>{apiError}</div>}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10, marginBottom: 14 }}>
            {[
              { label: "Total transaksi", val: serverTotals.completed + serverTotals.active, dot: WARNA.seri1 },
              { label: "Selesai", val: serverTotals.completed, dot: WARNA.seri4 },
              { label: "Berjalan", val: serverTotals.active, dot: WARNA.seri2 },
            ].map((k) => (
              <div key={k.label} style={{ border: `1px solid ${WARNA.garis}`, borderRadius: 12, padding: "12px 14px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: WARNA.redup }}>
                  <span style={{ width: 8, height: 8, borderRadius: 9999, background: k.dot, flexShrink: 0 }} />
                  {k.label}
                </div>
                <div style={{ fontSize: 22, fontWeight: 600, marginTop: 4 }}>{k.val.toLocaleString("id-ID")}</div>
              </div>
            ))}
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 14, alignItems: "center" }}>
            <input type="text" aria-label="Cari transaksi" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari project, PR, PO, invoice, provider, vendor, atau langkah…" style={{ ...inpS, flex: "1 1 240px" }} />
            <select aria-label="Proses" value={procFilter} onChange={(e) => setProcFilter(e.target.value)} style={{ ...inpS, maxWidth: 260 }}>
              <option value="ALL">Semua proses</option>
              {processList.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            {showAllHistory && (
              <select aria-label="Status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={inpS}>
                <option value="ALL">Semua status</option>
                <option value="Active">Berjalan</option>
                <option value="Completed">Selesai</option>
              </select>
            )}
            <select aria-label="Tanggal mulai" value={dateMode} onChange={(e) => setDateMode(e.target.value as "all" | "single" | "range")} style={inpS}>
              <option value="all">Semua tanggal</option>
              <option value="single">Satu tanggal</option>
              <option value="range">Rentang tanggal</option>
            </select>
            {dateMode === "single" && <input type="date" aria-label="Tanggal" value={singleDate} onChange={(e) => setSingleDate(e.target.value)} style={inpS} />}
            {dateMode === "range" && (
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <input type="date" aria-label="Dari tanggal" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} style={inpS} />
                <span style={{ fontSize: 12, color: WARNA.redup }}>s.d.</span>
                <input type="date" aria-label="Sampai tanggal" value={dateTo} onChange={(e) => setDateTo(e.target.value)} style={inpS} />
              </div>
            )}
            {adaSaringan && (
              <button
                type="button"
                onClick={() => { setSearch(""); setProcFilter("ALL"); setStatusFilter("ALL"); setDateMode("all"); setSingleDate(""); setDateFrom(""); setDateTo(""); }}
                style={tombol("biasa", "halaman")}
              >
                Hapus saringan
              </button>
            )}
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "flex-start" }}>
            <div style={{ flex: "1 1 280px", minWidth: 0, border: `1px solid ${WARNA.garis}`, borderRadius: 12, maxHeight: 640, overflowY: "auto" }}>
              {loading && records.length === 0 ? (
                <div style={{ padding: 20, fontSize: 13, color: WARNA.redup }}>Memuat riwayat proses…</div>
              ) : filtered.length === 0 ? (
                <div style={{ padding: 20, fontSize: 13, color: WARNA.redup }}>{records.length ? "Tidak ada transaksi yang cocok dengan saringan." : "Belum ada transaksi."}</div>
              ) : (
                filtered.map((r) => {
                  const dipilih = selected?.instance_id === r.instance_id;
                  const v = r.variables;
                  const nomor = [v.po_id, v.pr_id, v.no_invoice, v.project_id, v.namaProject].find((x) => !kosong(x)) || `#${r.instance_id}`;
                  return (
                    <button
                      key={r.instance_id}
                      type="button"
                      aria-pressed={dipilih}
                      onClick={() => { setSelectedId(r.instance_id); setDlMsg(null); }}
                      style={{ display: "block", width: "100%", textAlign: "left", font: "inherit", color: "inherit", padding: "11px 14px", border: "none", borderBottom: `1px solid ${WARNA.garis}`, boxShadow: dipilih ? `inset 3px 0 0 ${WARNA.utama}` : "none", background: dipilih ? WARNA.utamaLembut : "transparent", cursor: "pointer" }}
                    >
                      <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                        <span style={{ fontSize: 12.5, fontWeight: 600 }}>{r.process_name}</span>
                        <span style={lencana(r.status === "Completed" ? "ok" : "peringatan")}>{LABEL_STATUS[r.status]}</span>
                      </span>
                      <span style={{ display: "block", fontSize: 12, fontWeight: 600, marginTop: 4, color: dipilih ? WARNA.utama : WARNA.teks }}>{String(nomor)}</span>
                      {r.status === "Active" && r.langkah && <span style={{ display: "block", fontSize: 12, marginTop: 2 }}>Di: {r.langkah}</span>}
                      <span style={{ display: "block", fontSize: 11.5, color: WARNA.redup, marginTop: 2 }}>{r.requester} · {r.started_at}</span>
                    </button>
                  );
                })
              )}
              {hasMore && (
                <div style={{ padding: 10 }}>
                  <button type="button" disabled={loading} onClick={() => loadData(pageIdx + 1)} style={{ ...tombol("biasa", "halaman"), width: "100%", justifyContent: "center" }}>
                    {loading ? "Memuat…" : `Muat lebih banyak (${records.length} dari ${dimuat})`}
                  </button>
                </div>
              )}
            </div>

            <div style={{ flex: "999 1 440px", border: `1px solid ${WARNA.garis}`, borderRadius: 12, padding: 18, minHeight: 420, minWidth: 0, boxSizing: "border-box" }}>
              {!selected ? (
                <div style={{ color: WARNA.redup, fontSize: 13 }}>Pilih transaksi untuk melihat rincian dan tabelnya.</div>
              ) : (
                <>
                  <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-start", gap: 10, paddingBottom: 12, borderBottom: `1px solid ${WARNA.garis}` }}>
                    <div>
                      <div style={{ fontSize: 16, fontWeight: 600 }}>{selected.process_name}</div>
                      <div style={{ fontSize: 12.5, color: WARNA.redup, marginTop: 3 }}>
                        #{selected.instance_id} · Pemohon {selected.requester} · Mulai {selected.started_at}
                        {selected.completed_at ? ` · Selesai ${selected.completed_at}` : ""}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      {dokumenProses(selected).map((kode, i, semua) => (
                        <button key={kode} type="button" onClick={() => handleDocDownload(kode)} style={tombol(i === semua.length - 1 ? "utama" : "biasa", "halaman")}>Unduh {kode === "INVOICE" ? "Invoice" : kode} (Word)</button>
                      ))}
                    </div>
                  </div>

                  {selected.langkah && (
                    <div style={{ ...kotakPesan(selected.status === "Active" ? "info" : "ok"), marginTop: 12 }}>
                      {selected.status === "Active" ? "Langkah terakhir yang dibuka: " : "Berakhir di: "}
                      <strong>{selected.langkah}</strong>
                      {selected.petugas && ` · dikerjakan ${selected.petugas}`}
                    </div>
                  )}
                  {dlMsg && <div role="status" style={{ ...kotakPesan(dlMsg.jenis), marginTop: 10 }}>{dlMsg.teks}</div>}

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))", gap: 10, marginTop: 14 }}>
                    {Object.entries(selected.variables)
                      .filter(([k, v]) => !HIDDEN_KEYS.has(k) && !/^trx[A-Z]/.test(k) && !kosong(v) && !variabelPotongan(k, selected.variables) && !tabel.some((t) => t.nama === k) && !(typeof v === "string" && /^\s*[[{]/.test(v)))
                      .map(([k, v]) => {
                        const teks = prettyValue(k, v);
                        return (
                          <div key={k} style={{ border: `1px solid ${WARNA.garis}`, borderRadius: 10, padding: "9px 12px", minWidth: 0 }}>
                            <div style={{ fontSize: 11.5, color: WARNA.redup }}>{prettyLabel(k)}</div>
                            <div style={{ fontSize: 13, fontWeight: 500, marginTop: 3, overflowWrap: "anywhere" }}>
                              {["Ya", "Tidak"].includes(teks) || /^APPROVED?$/.test(teks) ? <span style={lencana(teks === "Tidak" ? "peringatan" : "ok")}>{teks}</span> : teks}
                            </div>
                          </div>
                        );
                      })}
                  </div>

                  {tabel.map((t) => <TabelProses key={t.nama} {...t} presets={presets} />)}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
