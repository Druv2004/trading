import React from "react";
import { useQuery } from "@tanstack/react-query";
import api, { money } from "@/lib/api";
import { PageHeader, DisclaimerBar } from "@/components/common";
import { Progress } from "@/components/ui/progress";
import { Award, Crown, Check } from "lucide-react";

export default function RankRewards() {
  const { data } = useQuery({ queryKey: ["rank"], queryFn: async () => (await api.get("/rank")).data });
  if (!data) return null;
  const { ranks, royalty, current, next, total_team, directs } = data;

  const progressValue = next ? Math.min(100, ((next.basis === "direct" ? directs : total_team) / next.requirement) * 100) : 100;
  const have = next ? (next.basis === "direct" ? directs : total_team) : 0;

  return (
    <div className="space-y-6" data-testid="user-rank">
      <PageHeader title="Rank & Rewards" subtitle="Your progress and lifetime royalty tiers" />

      <div className="sys-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-amber-50 text-amber-600"><Award size={26} /></span>
            <div><div className="text-xs uppercase text-slate-400">Current rank</div><div className="font-head text-2xl font-bold text-slate-900">{current?.name || "Unranked"}</div>{current && <div className="mono text-sm text-emerald-600">Reward {money(current.reward)}</div>}</div>
          </div>
          {next && <div className="text-right"><div className="text-xs uppercase text-slate-400">Next rank</div><div className="font-head text-lg font-semibold text-slate-900">{next.name}</div><div className="mono text-sm text-slate-500">{money(next.reward)}</div></div>}
        </div>
        {next && (
          <div className="mt-5">
            <div className="mb-1.5 flex justify-between text-sm"><span className="text-slate-500">{next.basis === "direct" ? "Direct members" : "Team members"}</span><span className="mono font-medium text-slate-900">{have} / {next.requirement}</span></div>
            <Progress value={progressValue} className="h-2.5" />
            <p className="mt-2 text-xs text-slate-500">{Math.max(0, next.requirement - have)} more {next.basis === "direct" ? "direct referrals" : "team members"} to reach {next.name}.</p>
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="sys-card p-6">
          <h3 className="mb-4 flex items-center gap-2 font-head text-lg font-semibold text-slate-900"><Award size={18} /> Rank ladder</h3>
          <div className="space-y-2">
            {ranks.map((r) => {
              const achieved = current && r.level <= current.level;
              return (
                <div key={r.level} className={`flex items-center gap-3 rounded-lg border px-4 py-2.5 ${achieved ? "border-emerald-200 bg-emerald-50" : "border-slate-100"}`}>
                  <span className={`grid h-7 w-7 place-items-center rounded-full text-xs font-semibold ${achieved ? "bg-emerald-500 text-white" : "bg-slate-100 text-slate-500"}`}>{achieved ? <Check size={14} /> : r.level}</span>
                  <div className="flex-1"><div className="text-sm font-medium text-slate-900">{r.name}</div><div className="text-xs text-slate-400">{r.requirement} {r.basis} members</div></div>
                  <span className="mono text-sm font-semibold text-amber-600">{money(r.reward)}</span>
                </div>
              );
            })}
          </div>
        </div>
        <div className="sys-card p-6">
          <h3 className="mb-4 flex items-center gap-2 font-head text-lg font-semibold text-slate-900"><Crown size={18} /> Lifetime royalty tiers</h3>
          <div className="space-y-2">
            {royalty.map((r) => {
              const achieved = total_team >= r.team_size;
              return (
                <div key={r.team_size} className={`flex items-center justify-between rounded-lg border px-4 py-2.5 ${achieved ? "border-blue-200 bg-blue-50" : "border-slate-100"}`}>
                  <span className="text-sm font-medium text-slate-900">Team {r.team_size.toLocaleString()}+</span>
                  <span className="mono text-sm font-semibold text-blue-700">{r.percent}% / month</span>
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-xs text-slate-400">Royalty is calculated monthly on eligible team turnover per admin configuration.</p>
        </div>
      </div>
      <DisclaimerBar />
    </div>
  );
}
