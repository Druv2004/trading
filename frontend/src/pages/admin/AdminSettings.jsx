import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api, { formatApiError } from "@/lib/api";
import { PageHeader } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Plus, Trash2 } from "lucide-react";

export default function AdminSettings() {
  const qc = useQueryClient();
  const { data: s } = useQuery({ queryKey: ["admin-settings"], queryFn: async () => (await api.get("/admin/settings")).data });
  const [local, setLocal] = useState(null);
  const cfg = local || s;

  const upd = (path, value) => {
    const next = JSON.parse(JSON.stringify(cfg));
    let o = next; const keys = path.split(".");
    for (let i = 0; i < keys.length - 1; i++) o = o[keys[i]];
    o[keys[keys.length - 1]] = value;
    setLocal(next);
  };
  const save = async (keys) => {
    try { const payload = {}; keys.forEach((k) => (payload[k] = cfg[k])); await api.put("/admin/settings", { data: payload }); toast.success("Settings saved"); qc.invalidateQueries({ queryKey: ["admin-settings"] }); setLocal(null); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };
  if (!cfg) return null;

  return (
    <div className="space-y-6" data-testid="admin-settings">
      <PageHeader title="Platform Settings" subtitle="Configure every business rule" />
      <Tabs defaultValue="commission">
        <TabsList className="flex-wrap"><TabsTrigger value="commission">Commissions</TabsTrigger><TabsTrigger value="royalty">Royalty</TabsTrigger><TabsTrigger value="ranks">Ranks</TabsTrigger><TabsTrigger value="withdrawal">Withdrawals</TabsTrigger><TabsTrigger value="crypto">Crypto</TabsTrigger><TabsTrigger value="general">General</TabsTrigger></TabsList>

        <TabsContent value="commission"><div className="sys-card space-y-4 p-6 max-w-lg">
          <div><Label>Direct Lead Bonus (%)</Label><Input type="number" className="mt-1.5" value={cfg.commission.direct_lead_bonus} onChange={(e) => upd("commission.direct_lead_bonus", Number(e.target.value))} data-testid="set-dlb" /></div>
          <div><Label>Direct Team Income (%)</Label><Input type="number" className="mt-1.5" value={cfg.commission.direct_team_income} onChange={(e) => upd("commission.direct_team_income", Number(e.target.value))} data-testid="set-dti" /></div>
          <Button onClick={() => save(["commission"])} className="bg-blue-600 hover:bg-blue-700" data-testid="save-commission">Save commissions</Button>
        </div></TabsContent>

        <TabsContent value="royalty"><div className="sys-card space-y-3 p-6 max-w-lg">
          {cfg.royalty.map((r, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input type="number" value={r.team_size} onChange={(e) => { const n = [...cfg.royalty]; n[i] = { ...r, team_size: Number(e.target.value) }; upd("royalty", n); }} placeholder="Team size" />
              <Input type="number" step="0.1" value={r.percent} onChange={(e) => { const n = [...cfg.royalty]; n[i] = { ...r, percent: Number(e.target.value) }; upd("royalty", n); }} placeholder="%" />
              <Button size="sm" variant="outline" className="text-red-600" onClick={() => upd("royalty", cfg.royalty.filter((_, j) => j !== i))}><Trash2 size={14} /></Button>
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={() => upd("royalty", [...cfg.royalty, { team_size: 0, percent: 0 }])}><Plus size={14} className="mr-1" />Add tier</Button>
          <Button onClick={() => save(["royalty"])} className="block bg-blue-600 hover:bg-blue-700">Save royalty tiers</Button>
        </div></TabsContent>

        <TabsContent value="ranks"><div className="sys-card space-y-3 p-6">
          {cfg.ranks.map((r, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <Input value={r.name} onChange={(e) => { const n = [...cfg.ranks]; n[i] = { ...r, name: e.target.value }; upd("ranks", n); }} placeholder="Name" />
              <Input type="number" value={r.requirement} onChange={(e) => { const n = [...cfg.ranks]; n[i] = { ...r, requirement: Number(e.target.value) }; upd("ranks", n); }} placeholder="Requirement" />
              <Input value={r.basis} onChange={(e) => { const n = [...cfg.ranks]; n[i] = { ...r, basis: e.target.value }; upd("ranks", n); }} placeholder="team/direct" />
              <Input type="number" value={r.reward} onChange={(e) => { const n = [...cfg.ranks]; n[i] = { ...r, reward: Number(e.target.value) }; upd("ranks", n); }} placeholder="Reward $" />
              <Button size="sm" variant="outline" className="text-red-600" onClick={() => upd("ranks", cfg.ranks.filter((_, j) => j !== i))}><Trash2 size={14} /></Button>
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={() => upd("ranks", [...cfg.ranks, { level: cfg.ranks.length + 1, name: "", requirement: 0, basis: "team", reward: 0 }])}><Plus size={14} className="mr-1" />Add rank</Button>
          <Button onClick={() => save(["ranks"])} className="block bg-blue-600 hover:bg-blue-700">Save ranks</Button>
        </div></TabsContent>

        <TabsContent value="withdrawal"><div className="sys-card grid gap-4 p-6 sm:grid-cols-2 max-w-2xl">
          <div><Label>Minimum ($)</Label><Input type="number" className="mt-1.5" value={cfg.withdrawal.min_amount} onChange={(e) => upd("withdrawal.min_amount", Number(e.target.value))} /></div>
          <div><Label>Maximum ($)</Label><Input type="number" className="mt-1.5" value={cfg.withdrawal.max_amount} onChange={(e) => upd("withdrawal.max_amount", Number(e.target.value))} /></div>
          <div><Label>Fee (%)</Label><Input type="number" className="mt-1.5" value={cfg.withdrawal.fee_percent} onChange={(e) => upd("withdrawal.fee_percent", Number(e.target.value))} /></div>
          <div><Label>Allowed days (0=Mon..6=Sun, comma)</Label><Input className="mt-1.5" value={(cfg.withdrawal.allowed_days || []).join(",")} onChange={(e) => upd("withdrawal.allowed_days", e.target.value.split(",").filter((x) => x !== "").map(Number))} /></div>
          <div><Label>Open time</Label><Input className="mt-1.5" value={cfg.withdrawal.open_time} onChange={(e) => upd("withdrawal.open_time", e.target.value)} /></div>
          <div><Label>Close time</Label><Input className="mt-1.5" value={cfg.withdrawal.close_time} onChange={(e) => upd("withdrawal.close_time", e.target.value)} /></div>
          <div><Label>Wallet-change cooldown (hours)</Label><Input type="number" className="mt-1.5" value={cfg.withdrawal.wallet_cooldown_hours ?? 24} onChange={(e) => upd("withdrawal.wallet_cooldown_hours", Number(e.target.value))} data-testid="set-wallet-cooldown" /></div>
          <Button onClick={() => save(["withdrawal"])} className="bg-blue-600 hover:bg-blue-700 sm:col-span-2">Save withdrawal rules</Button>
        </div></TabsContent>

        <TabsContent value="crypto"><div className="sys-card grid gap-4 p-6 max-w-lg">
          <div><Label>Deposit wallet address</Label><Input className="mt-1.5 font-mono text-sm" value={cfg.crypto.deposit_wallet} onChange={(e) => upd("crypto.deposit_wallet", e.target.value)} data-testid="set-wallet" /></div>
          <div><Label>Confirmations required</Label><Input type="number" className="mt-1.5" value={cfg.crypto.confirmations_required} onChange={(e) => upd("crypto.confirmations_required", Number(e.target.value))} /></div>
          <div><Label>Networks (comma)</Label><Input className="mt-1.5" value={(cfg.crypto.networks || []).join(", ")} onChange={(e) => upd("crypto.networks", e.target.value.split(",").map((x) => x.trim()))} /></div>
          <Button onClick={() => save(["crypto"])} className="bg-blue-600 hover:bg-blue-700">Save crypto settings</Button>
        </div></TabsContent>

        <TabsContent value="general"><div className="sys-card grid gap-4 p-6 max-w-lg">
          <div><Label>Platform name</Label><Input className="mt-1.5" value={cfg.general.platform_name} onChange={(e) => upd("general.platform_name", e.target.value)} /></div>
          <div><Label>Contact email</Label><Input className="mt-1.5" value={cfg.general.contact_email} onChange={(e) => upd("general.contact_email", e.target.value)} /></div>
          <div><Label>Support WhatsApp</Label><Input className="mt-1.5" value={cfg.general.support_whatsapp} onChange={(e) => upd("general.support_whatsapp", e.target.value)} /></div>
          <Button onClick={() => save(["general"])} className="bg-blue-600 hover:bg-blue-700">Save general settings</Button>
        </div></TabsContent>
      </Tabs>
    </div>
  );
}
