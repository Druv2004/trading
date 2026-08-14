import React from "react";
import { useQuery } from "@tanstack/react-query";
import api, { money } from "@/lib/api";
import { StatCard, PageHeader } from "@/components/common";
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, PieChart, Pie, Cell } from "recharts";
import { Users, UserCheck, DollarSign, TrendingUp, ArrowUpFromLine, Gift, Crown, Award, Clock } from "lucide-react";

const COLORS = ["#2563EB", "#D97706", "#10B981", "#8B5CF6", "#EF4444", "#0EA5E9"];

export default function AdminDashboard() {
  const { data: o } = useQuery({ queryKey: ["admin-overview"], queryFn: async () => (await api.get("/admin/overview")).data });
  const { data: a } = useQuery({ queryKey: ["admin-analytics"], queryFn: async () => (await api.get("/admin/analytics")).data });
  if (!o) return null;

  return (
    <div className="space-y-6" data-testid="admin-dashboard">
      <PageHeader title="Admin Dashboard" subtitle="Platform overview and financials" />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard testid="admin-stat-users" label="Total Users" value={o.total_users} sub={`${o.verified_users} verified`} icon={Users} />
        <StatCard label="Verified Users" value={o.verified_users} sub={`${o.unverified_users} unverified`} icon={UserCheck} accent="green" />
        <StatCard testid="admin-stat-deposits" label="Total Deposits" value={money(o.total_deposits)} sub={`${money(o.deposits_today)} today`} icon={DollarSign} accent="gold" />
        <StatCard label="Active Investment" value={money(o.active_investment)} icon={TrendingUp} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Return Credits" value={money(o.total_return_credits)} icon={TrendingUp} accent="green" />
        <StatCard label="Referral Bonuses" value={money(o.total_referral_bonus)} icon={Gift} accent="gold" />
        <StatCard label="Team Bonuses" value={money(o.total_team_bonus)} icon={Users} />
        <StatCard label="Rank / Royalty" value={money(o.total_rank_rewards + o.total_royalty)} icon={Crown} accent="gold" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard testid="admin-stat-pending-wd" label="Pending Withdrawals" value={o.pending_withdrawals} sub={money(o.pending_withdrawal_amount)} icon={Clock} accent="gold" />
        <StatCard label="Approved / Processing" value={o.approved_withdrawals} icon={ArrowUpFromLine} />
        <StatCard label="Rejected" value={o.rejected_withdrawals} icon={ArrowUpFromLine} accent="slate" />
        <StatCard label="Total Withdrawn" value={money(o.total_withdrawals)} icon={DollarSign} accent="green" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="sys-card p-6 lg:col-span-2">
          <h3 className="font-head text-lg font-semibold text-slate-900">Deposit volume</h3>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={a?.deposits || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#94a3b8" }} tickFormatter={(v) => v?.slice(5)} />
                <YAxis tick={{ fontSize: 11, fill: "#94a3b8" }} />
                <Tooltip formatter={(v) => money(v)} />
                <Bar dataKey="amount" fill="#2563EB" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="sys-card p-6">
          <h3 className="font-head text-lg font-semibold text-slate-900">Package distribution</h3>
          <div className="mt-2 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={a?.package_distribution || []} dataKey="value" nameKey="name" innerRadius={45} outerRadius={80} paddingAngle={2}>
                  {(a?.package_distribution || []).map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
