import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import api, { money } from "@/lib/api";
import { StatCard, PageHeader, DisclaimerBar } from "@/components/common";
import { Button } from "@/components/ui/button";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, PieChart, Pie, Cell } from "recharts";
import { Wallet, TrendingUp, Users, Award, ArrowDownToLine, ArrowUpFromLine, Gift, Crown, PiggyBank, Landmark } from "lucide-react";

const COLORS = ["#2563EB", "#D97706", "#10B981", "#8B5CF6", "#EF4444"];

export default function Overview() {
  const { data: d } = useQuery({ queryKey: ["dashboard"], queryFn: async () => (await api.get("/dashboard")).data });
  const { data: series = [] } = useQuery({ queryKey: ["earnings"], queryFn: async () => (await api.get("/dashboard/earnings-series")).data });
  if (!d) return null;

  const dist = [
    { name: "Returns", value: d.total_returns },
    { name: "Direct Bonus", value: d.direct_bonus },
    { name: "Team Income", value: d.team_income },
    { name: "Royalty", value: d.royalty_income },
    { name: "Rank Rewards", value: d.rank_rewards },
  ].filter((x) => x.value > 0);

  return (
    <div className="space-y-6" data-testid="user-overview">
      <PageHeader title="Dashboard" subtitle="Your portfolio at a glance"
        action={<div className="flex gap-2"><Link to="/dashboard/deposit"><Button className="bg-blue-600 hover:bg-blue-700"><ArrowDownToLine size={16} className="mr-1.5" />Deposit</Button></Link><Link to="/dashboard/withdraw"><Button variant="outline"><ArrowUpFromLine size={16} className="mr-1.5" />Withdraw</Button></Link></div>} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard testid="stat-total-inv" label="Total Investment" value={money(d.total_investment)} icon={PiggyBank} />
        <StatCard testid="stat-active-inv" label="Active Investment" value={money(d.active_investment)} icon={TrendingUp} accent="green" />
        <StatCard testid="stat-available" label="Available Balance" value={money(d.available_balance)} sub={`Reserved ${money(d.reserved_balance)}`} icon={Wallet} accent="gold" />
        <StatCard testid="stat-returns" label="Total Returns" value={money(d.total_returns)} icon={Landmark} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Direct Bonus" value={money(d.direct_bonus)} icon={Gift} accent="gold" />
        <StatCard label="Team Income" value={money(d.team_income)} icon={Users} />
        <StatCard label="Royalty Income" value={money(d.royalty_income)} icon={Crown} accent="gold" />
        <StatCard label="Rank Rewards" value={money(d.rank_rewards)} icon={Award} accent="green" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="sys-card p-6 lg:col-span-2">
          <h3 className="font-head text-lg font-semibold text-slate-900">Earnings over time</h3>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={series}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#94a3b8" }} tickFormatter={(v) => v?.slice(5)} />
                <YAxis tick={{ fontSize: 11, fill: "#94a3b8" }} />
                <Tooltip formatter={(v) => money(v)} />
                <Line type="monotone" dataKey="earnings" stroke="#2563EB" strokeWidth={2.5} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="sys-card p-6">
          <h3 className="font-head text-lg font-semibold text-slate-900">Income distribution</h3>
          {dist.length ? (
            <div className="mt-2 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={dist} dataKey="value" nameKey="name" innerRadius={50} outerRadius={80} paddingAngle={2}>
                    {dist.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip formatter={(v) => money(v)} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : <div className="grid h-64 place-items-center text-sm text-slate-400">No income yet</div>}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Total Team" value={d.total_team} sub={`${d.direct_referrals} direct`} icon={Users} accent="slate" />
        <StatCard label="Current Rank" value={d.rank?.name || "Unranked"} sub={d.next_rank ? `Next: ${d.next_rank.name}` : "Top rank"} icon={Award} accent="gold" />
        <StatCard label="Pending Withdrawal" value={money(d.pending_withdrawal)} sub={`Withdrawn ${money(d.total_withdrawn)}`} icon={ArrowUpFromLine} accent="slate" />
      </div>

      <DisclaimerBar />
    </div>
  );
}
