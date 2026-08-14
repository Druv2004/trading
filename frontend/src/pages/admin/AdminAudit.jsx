import React from "react";
import { useQuery } from "@tanstack/react-query";
import api, { shortDate } from "@/lib/api";
import { PageHeader, Empty } from "@/components/common";
import { ScrollText } from "lucide-react";

export default function AdminAudit() {
  const { data: logs = [] } = useQuery({ queryKey: ["audit"], queryFn: async () => (await api.get("/admin/audit-logs")).data });
  return (
    <div className="space-y-6" data-testid="admin-audit">
      <PageHeader title="Audit Logs" subtitle="Immutable record of administrative actions" />
      {logs.length === 0 ? <Empty>No audit records.</Empty> : (
        <div className="sys-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 text-left text-xs uppercase text-slate-400"><tr><th className="px-4 py-3">Time</th><th className="px-4 py-3">Admin</th><th className="px-4 py-3">Action</th><th className="px-4 py-3">Target</th><th className="px-4 py-3">Detail</th><th className="px-4 py-3">IP</th></tr></thead>
            <tbody>{logs.map((l) => (
              <tr key={l.id} className="border-b border-slate-100 hover:bg-slate-50">
                <td className="px-4 py-3 text-slate-500">{shortDate(l.created_at)}</td>
                <td className="px-4 py-3 font-medium text-slate-900">{l.admin_name}</td>
                <td className="px-4 py-3"><span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs">{l.action}</span></td>
                <td className="px-4 py-3 text-slate-500">{l.target}</td>
                <td className="px-4 py-3 max-w-xs truncate text-xs text-slate-400">{l.new_value ? JSON.stringify(l.new_value) : "—"}</td>
                <td className="mono px-4 py-3 text-xs text-slate-400">{l.ip}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
