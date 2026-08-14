import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api, { money, shortDate, formatApiError } from "@/lib/api";
import { PageHeader, DisclaimerBar, Empty } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Percent, AlertTriangle } from "lucide-react";

export default function AdminReturns() {
  const qc = useQueryClient();
  const { data: pkgs = [] } = useQuery({ queryKey: ["packages"], queryFn: async () => (await api.get("/packages")).data });
  const { data: history = [] } = useQuery({ queryKey: ["return-history"], queryFn: async () => (await api.get("/admin/returns/history")).data });
  const [form, setForm] = useState({ rate: "1.2", package_id: "all", date: "", note: "" });
  const [preview, setPreview] = useState(null);

  const body = () => ({ rate: Number(form.rate), package_id: form.package_id === "all" ? null : form.package_id, date: form.date || null, note: form.note });

  const doPreview = async () => {
    try { const { data } = await api.post("/admin/returns/preview", body()); setPreview(data); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };
  const apply = async () => {
    try { const { data } = await api.post("/admin/returns/apply", body()); toast.success(`Applied to ${data.users} users, ${money(data.total)} credited`); setPreview(null); qc.invalidateQueries({ queryKey: ["return-history"] }); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };

  return (
    <div className="space-y-6" data-testid="admin-returns">
      <PageHeader title="Returns / Performance Management" subtitle="Declare admin-configured performance rates (not guaranteed)" />
      <DisclaimerBar />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="sys-card p-6">
          <h3 className="mb-4 flex items-center gap-2 font-head text-lg font-semibold text-slate-900"><Percent size={18} /> Apply return batch</h3>
          <div className="space-y-4">
            <div><Label>Performance rate (%)</Label><Input type="number" step="0.01" className="mt-1.5" value={form.rate} onChange={(e) => setForm({ ...form, rate: e.target.value })} data-testid="return-rate" /></div>
            <div><Label>Package scope</Label><Select value={form.package_id} onValueChange={(v) => setForm({ ...form, package_id: v })}><SelectTrigger className="mt-1.5" data-testid="return-package"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All active investments (global)</SelectItem>{pkgs.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent></Select></div>
            <div><Label>Date (optional)</Label><Input type="date" className="mt-1.5" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
            <div><Label>Notes</Label><Textarea className="mt-1.5" rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></div>
            <Button variant="outline" onClick={doPreview} className="w-full" data-testid="return-preview-btn">Preview impact</Button>
            {preview && (
              <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm" data-testid="return-preview">
                <p className="text-slate-700">Applying <b className="mono">{preview.rate}%</b> to <b>{preview.affected_investments}</b> investments ({preview.affected_users} users) with <b className="mono">{money(preview.total_principal)}</b> principal will create <b className="mono text-blue-700">{money(preview.total_credit)}</b> in ledger credits.</p>
                <Button onClick={apply} className="mt-3 w-full bg-blue-600 hover:bg-blue-700" data-testid="return-apply-btn">Confirm & apply</Button>
              </div>
            )}
          </div>
        </div>
        <div className="sys-card p-6">
          <h3 className="mb-4 font-head text-lg font-semibold text-slate-900">Return batch history</h3>
          {history.length === 0 ? <Empty>No batches yet.</Empty> : (
            <div className="space-y-2">
              {history.map((b) => (
                <div key={b.id} className="flex items-center justify-between rounded-lg border border-slate-100 px-4 py-2.5">
                  <div><div className="text-sm font-medium text-slate-900">{b.date} · <span className="mono text-blue-600">{b.rate}%</span></div><div className="text-xs text-slate-400">{b.user_count} users · by {b.applied_by}</div></div>
                  <span className="mono text-sm font-semibold text-emerald-600">{money(b.total_amount)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
