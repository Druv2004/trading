import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api, { money, shortDate, formatApiError } from "@/lib/api";
import { PageHeader, StatusBadge, Empty, ExportButtons } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

const TABS = ["pending", "under_review", "approved", "processing", "completed", "rejected"];

export default function AdminWithdrawals() {
  const qc = useQueryClient();
  const [tab, setTab] = useState("pending");
  const { data: wds = [] } = useQuery({ queryKey: ["admin-wds", tab], queryFn: async () => (await api.get(`/admin/withdrawals?status=${tab}`)).data });

  const act = async (w, action) => {
    try {
      if (action === "approve" && !window.confirm(`Approve withdrawal of ${money(w.amount)} on ${w.network} to ${w.wallet_address}?`)) return;
      let body = { action };
      if (action === "process" || action === "complete") { body.tx_hash = window.prompt("Blockchain transaction hash:") || ""; }
      if (action === "reject") { body.reason = window.prompt("Rejection reason:") || ""; }
      await api.post(`/admin/withdrawals/${w.id}/action`, body);
      toast.success(`Withdrawal ${action}`); qc.invalidateQueries({ queryKey: ["admin-wds"] });
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };

  return (
    <div className="space-y-6" data-testid="admin-withdrawals">
      <PageHeader title="Withdrawal Management" subtitle="Review, approve and process payouts" action={<ExportButtons dataset="withdrawals" />} />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex-wrap">{TABS.map((t) => <TabsTrigger key={t} value={t} data-testid={`wd-tab-${t}`} className="capitalize">{t.replace("_", " ")}</TabsTrigger>)}</TabsList>
      </Tabs>
      {wds.length === 0 ? <Empty>No {tab.replace("_", " ")} withdrawals.</Empty> : (
        <div className="sys-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 text-left text-xs uppercase text-slate-400"><tr><th className="px-4 py-3">User</th><th className="px-4 py-3 text-right">Amount</th><th className="px-4 py-3 text-right">Balance</th><th className="px-4 py-3">Network</th><th className="px-4 py-3">Wallet</th><th className="px-4 py-3">Date</th><th className="px-4 py-3"></th></tr></thead>
            <tbody>{wds.map((w) => (
              <tr key={w.id} className="border-b border-slate-100 hover:bg-slate-50" data-testid="wd-row">
                <td className="px-4 py-3 font-medium text-slate-900">{w.user_name}</td>
                <td className="mono px-4 py-3 text-right">{money(w.amount)}<div className="text-[10px] text-slate-400">fee {money(w.fee)}</div></td>
                <td className="mono px-4 py-3 text-right text-slate-500">{money(w.user_available)}</td>
                <td className="px-4 py-3 text-slate-500">{w.network}</td>
                <td className="mono px-4 py-3 text-xs text-slate-400">{w.wallet_address.slice(0, 12)}…</td>
                <td className="px-4 py-3 text-slate-500">{shortDate(w.created_at)}</td>
                <td className="px-4 py-3"><div className="flex flex-wrap gap-1">
                  {w.status === "pending" && <><Button size="sm" className="bg-emerald-600 hover:bg-emerald-700" onClick={() => act(w, "approve")} data-testid={`wd-approve-${w.id}`}>Approve</Button><Button size="sm" variant="outline" className="text-red-600" onClick={() => act(w, "reject")}>Reject</Button><Button size="sm" variant="outline" onClick={() => act(w, "hold")}>Hold</Button></>}
                  {w.status === "approved" && <Button size="sm" className="bg-blue-600 hover:bg-blue-700" onClick={() => act(w, "process")}>Process</Button>}
                  {w.status === "processing" && <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700" onClick={() => act(w, "complete")}>Complete</Button>}
                  {w.status === "under_review" && <><Button size="sm" className="bg-emerald-600 hover:bg-emerald-700" onClick={() => act(w, "approve")}>Approve</Button><Button size="sm" variant="outline" className="text-red-600" onClick={() => act(w, "reject")}>Reject</Button></>}
                  {w.status === "completed" && w.tx_hash && <span className="mono text-xs text-slate-400">{w.tx_hash.slice(0, 14)}…</span>}
                </div></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
