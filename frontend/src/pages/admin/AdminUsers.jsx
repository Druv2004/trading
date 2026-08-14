import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api, { money, shortDate, formatApiError } from "@/lib/api";
import { PageHeader, StatusBadge, Empty, ExportButtons } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search, Eye } from "lucide-react";

export default function AdminUsers() {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [detail, setDetail] = useState(null);
  const [adj, setAdj] = useState({ amount: "", direction: "credit", reason: "" });
  const { data: users = [] } = useQuery({ queryKey: ["admin-users", q], queryFn: async () => (await api.get("/admin/users" + (q ? `?q=${q}` : ""))).data });

  const openDetail = async (id) => { const { data } = await api.get(`/admin/users/${id}`); setDetail(data); };
  const action = async (id, act) => {
    try { await api.post(`/admin/users/${id}/action`, { action: act }); toast.success(`User ${act}ed`); qc.invalidateQueries({ queryKey: ["admin-users"] }); if (detail) openDetail(id); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };
  const doAdjust = async () => {
    try { await api.post("/admin/adjustment", { user_id: detail.user.id, amount: Number(adj.amount), direction: adj.direction, reason: adj.reason }); toast.success("Adjustment posted to ledger"); setAdj({ amount: "", direction: "credit", reason: "" }); openDetail(detail.user.id); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };

  return (
    <div className="space-y-6" data-testid="admin-users">
      <PageHeader title="User Management" subtitle="Search, review and manage all users" action={<ExportButtons dataset="users" />} />
      <div className="relative max-w-md"><Search size={16} className="absolute left-3 top-3 text-slate-400" /><Input className="pl-9" placeholder="Search name, email, phone, referral code" value={q} onChange={(e) => setQ(e.target.value)} data-testid="user-search" /></div>
      {users.length === 0 ? <Empty>No users found.</Empty> : (
        <div className="sys-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 text-left text-xs uppercase text-slate-400"><tr><th className="px-4 py-3">User</th><th className="px-4 py-3">Phone</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Invested</th><th className="px-4 py-3 text-right">Available</th><th className="px-4 py-3">Directs</th><th className="px-4 py-3"></th></tr></thead>
            <tbody>{users.map((u) => (
              <tr key={u.id} className="border-b border-slate-100 hover:bg-slate-50" data-testid="user-row">
                <td className="px-4 py-3"><div className="font-medium text-slate-900">{u.name}</div><div className="text-xs text-slate-400">{u.email}</div></td>
                <td className="px-4 py-3 text-slate-500">{u.phone}</td>
                <td className="px-4 py-3"><StatusBadge status={u.status} /></td>
                <td className="mono px-4 py-3 text-right">{money(u.total_invested)}</td>
                <td className="mono px-4 py-3 text-right">{money(u.available)}</td>
                <td className="px-4 py-3 text-center">{u.directs}</td>
                <td className="px-4 py-3"><Button size="sm" variant="outline" onClick={() => openDetail(u.id)} data-testid={`view-user-${u.id}`}><Eye size={14} /></Button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}

      <Dialog open={!!detail} onOpenChange={(v) => !v && setDetail(null)}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          {detail && (<>
            <DialogHeader><DialogTitle>{detail.user.name} <StatusBadge status={detail.user.status} /></DialogTitle></DialogHeader>
            <div className="grid gap-2 text-sm sm:grid-cols-2">
              <Info k="Email" v={detail.user.email} /><Info k="Phone" v={detail.user.phone} />
              <Info k="Referral" v={detail.user.referral_code} /><Info k="Sponsor" v={detail.sponsor || "—"} />
              <Info k="Direct referrals" v={detail.directs} /><Info k="Total team" v={detail.total_team} />
              <Info k="Registered" v={shortDate(detail.user.created_at)} /><Info k="Last login" v={shortDate(detail.user.last_login)} />
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {["available", "total_invested", "total_returns", "total_withdrawn"].map((k) => (
                <div key={k} className="rounded-lg bg-slate-50 p-3"><div className="text-[10px] uppercase text-slate-400">{k.replace(/_/g, " ")}</div><div className="mono text-sm font-semibold">{money(detail.wallet[k])}</div></div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {detail.user.status !== "verified" && <Button size="sm" onClick={() => action(detail.user.id, "verify")} className="bg-emerald-600 hover:bg-emerald-700">Verify</Button>}
              {detail.user.status !== "suspended" ? <Button size="sm" variant="outline" onClick={() => action(detail.user.id, "suspend")}>Suspend</Button> : <Button size="sm" variant="outline" onClick={() => action(detail.user.id, "unsuspend")}>Unsuspend</Button>}
              {detail.user.status !== "blocked" && <Button size="sm" variant="outline" className="text-red-600" onClick={() => action(detail.user.id, "block")}>Block</Button>}
            </div>
            <div className="rounded-lg border border-slate-200 p-4">
              <h4 className="mb-3 font-head text-sm font-semibold">Create financial adjustment</h4>
              <div className="grid gap-2 sm:grid-cols-3">
                <Input type="number" placeholder="Amount" value={adj.amount} onChange={(e) => setAdj({ ...adj, amount: e.target.value })} data-testid="adj-amount" />
                <Select value={adj.direction} onValueChange={(v) => setAdj({ ...adj, direction: v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="credit">Credit</SelectItem><SelectItem value="debit">Debit</SelectItem></SelectContent></Select>
                <Button onClick={doAdjust} className="bg-blue-600 hover:bg-blue-700" data-testid="adj-submit">Post to ledger</Button>
              </div>
              <Textarea className="mt-2" rows={2} placeholder="Reason (required, audited)" value={adj.reason} onChange={(e) => setAdj({ ...adj, reason: e.target.value })} data-testid="adj-reason" />
            </div>
          </>)}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Info({ k, v }) { return <div className="flex justify-between border-b border-slate-100 py-1"><span className="text-slate-500">{k}</span><span className="font-medium text-slate-900">{v}</span></div>; }
