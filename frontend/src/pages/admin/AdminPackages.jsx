import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api, { money, formatApiError } from "@/lib/api";
import { PageHeader, StatusBadge } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Plus, Pencil } from "lucide-react";

const EMPTY = { name: "", min_amount: 200, max_amount: 1000, duration_days: 180, return_rate: 1.0, description: "", terms: "", status: "active" };

export default function AdminPackages() {
  const qc = useQueryClient();
  const { data: pkgs = [] } = useQuery({ queryKey: ["packages"], queryFn: async () => (await api.get("/packages")).data });
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [editId, setEditId] = useState(null);

  const save = async () => {
    try {
      const body = { ...form, min_amount: Number(form.min_amount), max_amount: Number(form.max_amount), duration_days: Number(form.duration_days), return_rate: Number(form.return_rate) };
      if (editId) await api.put(`/admin/packages/${editId}`, body); else await api.post("/admin/packages", body);
      toast.success("Package saved"); setOpen(false); setForm(EMPTY); setEditId(null); qc.invalidateQueries({ queryKey: ["packages"] });
    } catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };
  const del = async (id) => { if (!window.confirm("Delete this package?")) return; await api.delete(`/admin/packages/${id}`); qc.invalidateQueries({ queryKey: ["packages"] }); toast.success("Deleted"); };
  const edit = (p) => { setForm(p); setEditId(p.id); setOpen(true); };

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <div className="space-y-6" data-testid="admin-packages">
      <PageHeader title="Investment Packages" subtitle="Create and configure packages (nothing is hard-coded)"
        action={<Button className="bg-blue-600 hover:bg-blue-700" onClick={() => { setForm(EMPTY); setEditId(null); setOpen(true); }} data-testid="add-package-btn"><Plus size={16} className="mr-1.5" />New package</Button>} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {pkgs.map((p) => (
          <div key={p.id} className="sys-card p-6">
            <div className="flex items-center justify-between"><h3 className="font-head text-lg font-semibold text-slate-900">{p.name}</h3><StatusBadge status={p.status} /></div>
            <div className="mt-3 font-mono text-xl font-bold text-slate-900">{money(p.min_amount)} – {money(p.max_amount)}</div>
            <div className="mt-2 space-y-1 text-sm text-slate-500"><div>Rate: <span className="mono text-blue-600">{p.return_rate}%/day</span></div><div>Duration: {p.duration_days} days</div></div>
            <p className="mt-2 text-xs text-slate-400">{p.description}</p>
            <div className="mt-4 flex gap-2"><Button size="sm" variant="outline" onClick={() => edit(p)}><Pencil size={13} className="mr-1" />Edit</Button><Button size="sm" variant="outline" className="text-red-600" onClick={() => del(p.id)}>Delete</Button></div>
          </div>
        ))}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{editId ? "Edit" : "New"} package</DialogTitle></DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2"><Label>Name</Label><Input className="mt-1.5" value={form.name} onChange={set("name")} data-testid="pkg-name" /></div>
            <div><Label>Min amount</Label><Input type="number" className="mt-1.5" value={form.min_amount} onChange={set("min_amount")} /></div>
            <div><Label>Max amount</Label><Input type="number" className="mt-1.5" value={form.max_amount} onChange={set("max_amount")} /></div>
            <div><Label>Duration (days)</Label><Input type="number" className="mt-1.5" value={form.duration_days} onChange={set("duration_days")} /></div>
            <div><Label>Return rate (%)</Label><Input type="number" step="0.1" className="mt-1.5" value={form.return_rate} onChange={set("return_rate")} /></div>
            <div className="sm:col-span-2"><Label>Description</Label><Textarea className="mt-1.5" rows={2} value={form.description} onChange={set("description")} /></div>
            <div className="sm:col-span-2"><Label>Terms / risk disclaimer</Label><Textarea className="mt-1.5" rows={2} value={form.terms} onChange={set("terms")} /></div>
          </div>
          <Button onClick={save} className="w-full bg-blue-600 hover:bg-blue-700" data-testid="pkg-save">Save package</Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
