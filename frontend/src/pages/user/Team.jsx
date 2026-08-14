import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import api, { money, shortDate } from "@/lib/api";
import { StatCard, PageHeader, Empty } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Users, UserCheck, UserX, TrendingUp, Copy, Share2, ChevronRight } from "lucide-react";

export default function Team() {
  const { data: t } = useQuery({ queryKey: ["team"], queryFn: async () => (await api.get("/team")).data });
  const [expanded, setExpanded] = useState({});
  if (!t) return null;

  const refUrl = `${window.location.origin}/register?ref=${t.referral_code}`;
  const byParent = {};
  t.members.forEach((m) => { const p = m.sponsor_id; (byParent[p] = byParent[p] || []).push(m); });

  // roots = direct members (level 1)
  const roots = t.members.filter((m) => m.level === 1);

  const renderNode = (m) => {
    const kids = byParent[m.id] || [];
    const open = expanded[m.id];
    return (
      <div className="ml-0" key={m.id}>
        <div className="flex items-center gap-2 rounded-lg border border-slate-100 bg-white px-3 py-2">
          {kids.length > 0 ? <button onClick={() => setExpanded({ ...expanded, [m.id]: !open })}><ChevronRight size={16} className={`text-slate-400 transition ${open ? "rotate-90" : ""}`} /></button> : <span className="w-4" />}
          <div className="grid h-7 w-7 place-items-center rounded-full bg-blue-100 text-xs font-semibold text-blue-700">{m.name[0]}</div>
          <span className="text-sm font-medium text-slate-800">{m.name}</span>
          <span className={`ml-1 rounded-full px-2 py-0.5 text-[10px] ${m.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{m.active ? "Active" : "Inactive"}</span>
          <span className="ml-auto mono text-xs text-slate-500">{money(m.invested)}</span>
          <span className="rounded bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-400">L{m.level}</span>
        </div>
        {open && kids.length > 0 && <div className="ml-6 mt-1 space-y-1 border-l border-slate-200 pl-3">{kids.map((k) => renderNode(k))}</div>}
      </div>
    );
  };

  return (
    <div className="space-y-6" data-testid="user-team">
      <PageHeader title="My Team" subtitle="Your referral network and downline" />
      <div className="sys-card flex flex-wrap items-center gap-3 p-5">
        <Share2 className="text-blue-600" size={20} />
        <div className="flex-1">
          <div className="text-xs text-slate-500">Your referral link</div>
          <div className="mono truncate text-sm text-slate-800">{refUrl}</div>
        </div>
        <Button variant="outline" onClick={() => { navigator.clipboard.writeText(refUrl); toast.success("Referral link copied"); }} data-testid="copy-ref-link"><Copy size={15} className="mr-1.5" />Copy link</Button>
        <div className="rounded-lg bg-blue-50 px-3 py-2 text-center"><div className="text-[10px] uppercase text-slate-400">Code</div><div className="mono font-semibold text-blue-700">{t.referral_code}</div></div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Direct Referrals" value={t.direct_referrals} icon={UserCheck} accent="blue" />
        <StatCard label="Total Team" value={t.total_team} icon={Users} accent="slate" />
        <StatCard label="Active / Inactive" value={`${t.active_members} / ${t.inactive_members}`} icon={UserX} accent="green" />
        <StatCard label="Team Investment" value={money(t.total_team_investment)} icon={TrendingUp} accent="gold" />
      </div>

      <div className="sys-card p-6">
        <h3 className="mb-4 font-head text-lg font-semibold text-slate-900">Referral tree</h3>
        {roots.length === 0 ? <Empty>No referrals yet. Share your link to grow your team.</Empty> : (
          <div className="space-y-1">
            <div className="flex items-center gap-2 rounded-lg bg-navy px-3 py-2 text-white"><div className="grid h-7 w-7 place-items-center rounded-full bg-gold text-xs font-bold">YOU</div><span className="text-sm font-medium">You</span><span className="ml-auto text-xs text-slate-300">{t.direct_referrals} direct</span></div>
            <div className="ml-6 space-y-1 border-l border-slate-200 pl-3">{roots.map((m) => renderNode(m))}</div>
          </div>
        )}
      </div>
    </div>
  );
}
