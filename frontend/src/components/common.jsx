import React from "react";
import { LOGO_URL, downloadExport } from "@/lib/api";
import { AlertTriangle, Download } from "lucide-react";
import { toast } from "sonner";

export const DISCLAIMER =
  "Investment/trading returns are not guaranteed and may vary. Past performance does not guarantee future results.";

export function Logo({ size = 36, showText = true, textClass = "text-white", admin = false }) {
  return (
    <div className="flex items-center gap-2.5" data-testid="brand-logo">
      <img src={LOGO_URL} alt="StableYourShield" style={{ width: size, height: size }} className="rounded-md object-contain" />
      {showText && (
        <div className="leading-tight">
          <span className={`font-head font-bold tracking-tight ${textClass}`} style={{ fontSize: size * 0.44 }}>
            StableYourShield
          </span>
          {admin && <span className="ml-2 rounded bg-gold px-1.5 py-0.5 text-[10px] font-semibold text-white align-middle">ADMIN</span>}
        </div>
      )}
    </div>
  );
}

export function StatCard({ label, value, sub, icon: Icon, accent = "blue", testid }) {
  const accents = {
    blue: "bg-blue-50 text-blue-600",
    gold: "bg-amber-50 text-amber-600",
    green: "bg-emerald-50 text-emerald-600",
    slate: "bg-slate-100 text-slate-600",
  };
  return (
    <div className="sys-card sys-stat p-5" data-testid={testid}>
      <div className="flex items-start justify-between">
        <span className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</span>
        {Icon && <span className={`grid h-9 w-9 place-items-center rounded-lg ${accents[accent]}`}><Icon size={18} /></span>}
      </div>
      <div className="mt-3 font-mono text-2xl font-semibold text-slate-900">{value}</div>
      {sub && <div className="mt-1 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

const STATUS_STYLES = {
  active: "bg-emerald-100 text-emerald-700", verified: "bg-emerald-100 text-emerald-700",
  confirmed: "bg-emerald-100 text-emerald-700", completed: "bg-emerald-100 text-emerald-700",
  approved: "bg-emerald-100 text-emerald-700", success: "bg-emerald-100 text-emerald-700",
  pending: "bg-amber-100 text-amber-700", confirming: "bg-amber-100 text-amber-700",
  processing: "bg-blue-100 text-blue-700", under_review: "bg-amber-100 text-amber-700",
  awaiting_payment: "bg-slate-100 text-slate-600", unverified: "bg-slate-100 text-slate-600",
  suspended: "bg-orange-100 text-orange-700", hold: "bg-orange-100 text-orange-700",
  failed: "bg-red-100 text-red-700", rejected: "bg-red-100 text-red-700",
  blocked: "bg-red-100 text-red-700", cancelled: "bg-slate-200 text-slate-600",
  expired: "bg-slate-200 text-slate-600",
};

export function StatusBadge({ status }) {
  const s = (status || "").toLowerCase();
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${STATUS_STYLES[s] || "bg-slate-100 text-slate-600"}`}>
      {s.replace(/_/g, " ")}
    </span>
  );
}

export function DisclaimerBar({ className = "" }) {
  return (
    <div className={`flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 ${className}`} data-testid="disclaimer-bar">
      <AlertTriangle size={15} className="mt-0.5 shrink-0" />
      <span>{DISCLAIMER}</span>
    </div>
  );
}

export function PageHeader({ title, subtitle, action }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-head text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Empty({ children }) {
  return <div className="grid place-items-center rounded-xl border border-dashed border-slate-200 bg-white py-14 text-sm text-slate-400">{children}</div>;
}

export function ExportButtons({ dataset }) {
  const go = async (fmt) => {
    try { await downloadExport(dataset, fmt); toast.success(`${fmt.toUpperCase()} exported`); }
    catch { toast.error("Export failed"); }
  };
  return (
    <div className="flex gap-2">
      <button onClick={() => go("csv")} data-testid={`export-${dataset}-csv`} className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50">
        <Download size={15} /> CSV
      </button>
      <button onClick={() => go("pdf")} data-testid={`export-${dataset}-pdf`} className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50">
        <Download size={15} /> PDF
      </button>
    </div>
  );
}
