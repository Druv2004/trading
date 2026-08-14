import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api, { shortDate } from "@/lib/api";
import { PageHeader, StatusBadge, Empty } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function AdminSupport() {
  const qc = useQueryClient();
  const { data: tickets = [] } = useQuery({ queryKey: ["admin-tickets"], queryFn: async () => (await api.get("/admin/tickets")).data });
  const [reply, setReply] = useState({});

  const send = async (id) => {
    if (!reply[id]) return;
    await api.post(`/tickets/${id}/reply`, { message: reply[id] });
    setReply({ ...reply, [id]: "" }); qc.invalidateQueries({ queryKey: ["admin-tickets"] }); toast.success("Reply sent");
  };

  return (
    <div className="space-y-6" data-testid="admin-support">
      <PageHeader title="Support Tickets" subtitle="Respond to user requests" />
      {tickets.length === 0 ? <Empty>No tickets.</Empty> : (
        <div className="space-y-3">
          {tickets.map((t) => (
            <div key={t.id} className="sys-card p-5">
              <div className="flex items-center justify-between"><div><span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{t.category}</span><h4 className="mt-1 font-head font-semibold text-slate-900">{t.subject}</h4><div className="text-xs text-slate-400">by {t.user_name}</div></div><StatusBadge status={t.status} /></div>
              <div className="mt-3 space-y-2">
                {t.messages.map((m, i) => (
                  <div key={i} className={`max-w-md rounded-lg px-3 py-2 text-sm ${m.from === "admin" ? "ml-auto bg-blue-50" : "bg-slate-50"}`}><div className="mb-0.5 text-[10px] uppercase text-slate-400">{m.from}</div>{m.message}</div>
                ))}
              </div>
              <div className="mt-3 flex gap-2"><Input value={reply[t.id] || ""} onChange={(e) => setReply({ ...reply, [t.id]: e.target.value })} placeholder="Reply as admin..." /><Button onClick={() => send(t.id)} className="bg-blue-600 hover:bg-blue-700">Send</Button></div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
