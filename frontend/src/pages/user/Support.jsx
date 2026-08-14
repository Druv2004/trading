import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api, { shortDate, formatApiError } from "@/lib/api";
import { PageHeader, StatusBadge, Empty } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { MessageCircle, Plus } from "lucide-react";

const CATS = ["Deposit", "Withdrawal", "Investment", "Referral", "Account", "Verification", "Technical Issue", "Other"];

export default function Support() {
  const qc = useQueryClient();
  const { data: tickets = [] } = useQuery({ queryKey: ["tickets"], queryFn: async () => (await api.get("/tickets")).data });
  const [f, setF] = useState({ category: "Deposit", subject: "", message: "" });
  const [open, setOpen] = useState(false);
  const [reply, setReply] = useState({});

  const create = async () => {
    if (!f.subject || !f.message) { toast.error("Fill subject and message"); return; }
    try { await api.post("/tickets", f); toast.success("Ticket created"); setOpen(false); setF({ category: "Deposit", subject: "", message: "" }); qc.invalidateQueries({ queryKey: ["tickets"] }); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };
  const sendReply = async (id) => {
    if (!reply[id]) return;
    await api.post(`/tickets/${id}/reply`, { message: reply[id] }); setReply({ ...reply, [id]: "" }); qc.invalidateQueries({ queryKey: ["tickets"] });
  };

  return (
    <div className="space-y-6" data-testid="user-support">
      <PageHeader title="Support" subtitle="24×7 assistance — we usually reply within a day"
        action={<Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button className="bg-blue-600 hover:bg-blue-700" data-testid="new-ticket-btn"><Plus size={16} className="mr-1.5" />New ticket</Button></DialogTrigger>
          <DialogContent><DialogHeader><DialogTitle>Create support ticket</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div><Label>Category</Label><Select value={f.category} onValueChange={(v) => setF({ ...f, category: v })}><SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger><SelectContent>{CATS.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select></div>
              <div><Label>Subject</Label><Input className="mt-1.5" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} data-testid="ticket-subject" /></div>
              <div><Label>Message</Label><Textarea className="mt-1.5" rows={4} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} data-testid="ticket-message" /></div>
              <Button onClick={create} className="w-full bg-blue-600 hover:bg-blue-700" data-testid="ticket-submit">Submit ticket</Button>
            </div>
          </DialogContent></Dialog>} />
      {tickets.length === 0 ? <Empty>No tickets yet.</Empty> : (
        <div className="space-y-3">
          {tickets.map((t) => (
            <div key={t.id} className="sys-card p-5">
              <div className="flex items-center justify-between"><div><span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{t.category}</span><h4 className="mt-1 font-head font-semibold text-slate-900">{t.subject}</h4></div><StatusBadge status={t.status} /></div>
              <div className="mt-3 space-y-2">
                {t.messages.map((m, i) => (
                  <div key={i} className={`max-w-md rounded-lg px-3 py-2 text-sm ${m.from === "admin" ? "ml-auto bg-blue-50 text-slate-800" : "bg-slate-50 text-slate-700"}`}>
                    <div className="mb-0.5 text-[10px] uppercase text-slate-400">{m.from}</div>{m.message}
                  </div>
                ))}
              </div>
              <div className="mt-3 flex gap-2"><Input value={reply[t.id] || ""} onChange={(e) => setReply({ ...reply, [t.id]: e.target.value })} placeholder="Reply..." /><Button variant="outline" onClick={() => sendReply(t.id)}><MessageCircle size={15} /></Button></div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
