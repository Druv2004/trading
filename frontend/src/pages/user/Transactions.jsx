import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import api, { money, shortDate } from "@/lib/api";
import { PageHeader, Empty } from "@/components/common";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const TYPES = [["", "All"], ["deposit", "Deposits"], ["return_credit", "Returns"], ["direct_lead_bonus", "Direct Bonus"], ["team_bonus", "Team Income"], ["royalty", "Royalty"], ["rank_reward", "Rank Reward"], ["withdrawal", "Withdrawals"], ["admin_credit", "Adjustments"]];
const LABEL = { deposit: "Deposit", return_credit: "Return Credit", direct_lead_bonus: "Direct Lead Bonus", team_bonus: "Team Income", royalty: "Royalty", rank_reward: "Rank Reward", withdrawal: "Withdrawal", admin_credit: "Admin Credit", admin_debit: "Admin Debit" };

export default function Transactions() {
  const [type, setType] = useState("");
  const { data: txs = [] } = useQuery({ queryKey: ["txs", type], queryFn: async () => (await api.get("/transactions" + (type ? `?type=${type}` : ""))).data });

  const isDebit = (t) => t === "withdrawal" || t === "admin_debit";

  return (
    <div className="space-y-6" data-testid="user-transactions">
      <PageHeader title="Transactions" subtitle="Your complete financial ledger with calculation trail"
        action={<Select value={type || "all"} onValueChange={(v) => setType(v === "all" ? "" : v)}><SelectTrigger className="w-44" data-testid="tx-filter"><SelectValue /></SelectTrigger><SelectContent>{TYPES.map(([v, l]) => <SelectItem key={v || "all"} value={v || "all"}>{l}</SelectItem>)}</SelectContent></Select>} />
      {txs.length === 0 ? <Empty>No transactions found.</Empty> : (
        <div className="sys-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 text-left text-xs uppercase text-slate-400"><tr><th className="px-4 py-3">Date</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Details</th><th className="px-4 py-3 text-right">Amount</th><th className="px-4 py-3 text-right">Balance</th></tr></thead>
            <tbody>{txs.map((t) => (
              <tr key={t.id} className="border-b border-slate-100 hover:bg-slate-50" data-testid="tx-row">
                <td className="px-4 py-3 text-slate-500">{shortDate(t.created_at)}</td>
                <td className="px-4 py-3"><span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">{LABEL[t.type] || t.type}</span></td>
                <td className="px-4 py-3 max-w-xs truncate text-slate-500">{t.reason}</td>
                <td className={`mono px-4 py-3 text-right font-semibold ${isDebit(t.type) ? "text-red-600" : "text-emerald-600"}`}>{isDebit(t.type) ? "-" : "+"}{money(t.amount)}</td>
                <td className="mono px-4 py-3 text-right text-slate-500">{money(t.new_balance)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
