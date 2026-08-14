import React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api, { money, shortDate, formatApiError } from "@/lib/api";
import { PageHeader, StatusBadge, Empty, ExportButtons } from "@/components/common";
import { Button } from "@/components/ui/button";

export default function AdminDeposits() {
  const qc = useQueryClient();
  const { data: deps = [] } = useQuery({ queryKey: ["admin-deposits"], queryFn: async () => (await api.get("/admin/deposits")).data });

  const act = async (id, kind) => {
    try {
      if (kind === "approve") { if (!window.confirm("Approve and credit this deposit?")) return; await api.post(`/admin/deposits/${id}/approve`); }
      else { const reason = window.prompt("Rejection reason:") || ""; await api.post(`/admin/deposits/${id}/reject`, { reason }); }
      toast.success(`Deposit ${kind}d`); qc.invalidateQueries({ queryKey: ["admin-deposits"] });
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };

  return (
    <div className="space-y-6" data-testid="admin-deposits">
      <PageHeader title="Deposit Management" subtitle="Review and confirm crypto deposits" action={<ExportButtons dataset="deposits" />} />
      {deps.length === 0 ? <Empty>No deposits.</Empty> : (
        <div className="sys-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 text-left text-xs uppercase text-slate-400"><tr><th className="px-4 py-3">User</th><th className="px-4 py-3">Package</th><th className="px-4 py-3 text-right">Amount</th><th className="px-4 py-3">Network</th><th className="px-4 py-3">Tx Hash</th><th className="px-4 py-3">Date</th><th className="px-4 py-3">Status</th><th className="px-4 py-3"></th></tr></thead>
            <tbody>{deps.map((d) => (
              <tr key={d.id} className="border-b border-slate-100 hover:bg-slate-50" data-testid="deposit-row">
                <td className="px-4 py-3"><div className="font-medium text-slate-900">{d.user_name}</div><div className="text-xs text-slate-400">{d.user_email}</div></td>
                <td className="px-4 py-3">{d.package_name}</td>
                <td className="mono px-4 py-3 text-right">{money(d.amount)}</td>
                <td className="px-4 py-3 text-slate-500">{d.network}</td>
                <td className="mono px-4 py-3 text-xs text-slate-400">{d.tx_hash ? d.tx_hash.slice(0, 12) + "…" : "—"}</td>
                <td className="px-4 py-3 text-slate-500">{shortDate(d.created_at)}</td>
                <td className="px-4 py-3"><StatusBadge status={d.status} /></td>
                <td className="px-4 py-3">{["pending", "confirming", "under_review", "awaiting_payment"].includes(d.status) && (
                  <div className="flex gap-1"><Button size="sm" className="bg-emerald-600 hover:bg-emerald-700" onClick={() => act(d.id, "approve")} data-testid={`approve-dep-${d.id}`}>Approve</Button><Button size="sm" variant="outline" className="text-red-600" onClick={() => act(d.id, "reject")}>Reject</Button></div>
                )}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
