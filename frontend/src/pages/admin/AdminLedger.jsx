import React from "react";
import { useQuery } from "@tanstack/react-query";
import api, { money, shortDate } from "@/lib/api";
import { PageHeader, Empty, ExportButtons } from "@/components/common";

const LABEL = { deposit: "Deposit", return_credit: "Return Credit", direct_lead_bonus: "Direct Bonus", team_bonus: "Team Income", royalty: "Royalty", rank_reward: "Rank Reward", withdrawal: "Withdrawal", admin_credit: "Admin Credit", admin_debit: "Admin Debit" };

export default function AdminLedger() {
  const { data: ls = [] } = useQuery({ queryKey: ["admin-ledger"], queryFn: async () => (await api.get("/admin/ledger")).data });
  return (
    <div className="space-y-6" data-testid="admin-ledger">
      <PageHeader title="Financial Ledger" subtitle="Immutable record of every balance change" action={<ExportButtons dataset="ledger" />} />
      {ls.length === 0 ? <Empty>No ledger entries.</Empty> : (
        <div className="sys-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 text-left text-xs uppercase text-slate-400"><tr><th className="px-4 py-3">Date</th><th className="px-4 py-3">User</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Reason</th><th className="px-4 py-3 text-right">Amount</th><th className="px-4 py-3 text-right">Balance</th><th className="px-4 py-3">By</th></tr></thead>
            <tbody>{ls.map((l) => (
              <tr key={l.id} className="border-b border-slate-100 hover:bg-slate-50">
                <td className="px-4 py-3 text-slate-500">{shortDate(l.created_at)}</td>
                <td className="px-4 py-3 font-medium text-slate-900">{l.user_name}</td>
                <td className="px-4 py-3"><span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs">{LABEL[l.type] || l.type}</span></td>
                <td className="px-4 py-3 max-w-xs truncate text-slate-500">{l.reason}</td>
                <td className="mono px-4 py-3 text-right font-semibold text-slate-900">{money(l.amount)}</td>
                <td className="mono px-4 py-3 text-right text-slate-500">{money(l.new_balance)}</td>
                <td className="px-4 py-3 text-xs text-slate-400">{l.created_by}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
