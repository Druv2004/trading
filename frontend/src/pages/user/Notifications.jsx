import React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import api, { shortDate } from "@/lib/api";
import { PageHeader, Empty } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Bell, CheckCircle2, AlertTriangle, Info } from "lucide-react";

const ICON = { success: CheckCircle2, warning: AlertTriangle, info: Info };
const COLOR = { success: "text-emerald-600 bg-emerald-50", warning: "text-amber-600 bg-amber-50", info: "text-blue-600 bg-blue-50" };

export default function Notifications() {
  const qc = useQueryClient();
  const { data: ns = [] } = useQuery({ queryKey: ["notifs"], queryFn: async () => (await api.get("/notifications")).data });
  const readAll = async () => { await api.post("/notifications/read-all"); qc.invalidateQueries({ queryKey: ["notifs"] }); };

  return (
    <div className="space-y-6" data-testid="user-notifications">
      <PageHeader title="Notifications" subtitle="Account, deposit, return and withdrawal alerts"
        action={<Button variant="outline" onClick={readAll} data-testid="mark-read-all">Mark all read</Button>} />
      {ns.length === 0 ? <Empty>No notifications.</Empty> : (
        <div className="space-y-2">
          {ns.map((n) => { const Icon = ICON[n.type] || Info; return (
            <div key={n.id} className={`sys-card flex items-start gap-3 p-4 ${!n.read ? "border-l-4 border-l-blue-500" : ""}`}>
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${COLOR[n.type] || COLOR.info}`}><Icon size={18} /></span>
              <div className="flex-1"><div className="font-medium text-slate-900">{n.title}</div><div className="text-sm text-slate-500">{n.message}</div></div>
              <span className="text-xs text-slate-400">{shortDate(n.created_at)}</span>
            </div>
          ); })}
        </div>
      )}
    </div>
  );
}
