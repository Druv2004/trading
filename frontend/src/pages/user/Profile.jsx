import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import api, { shortDate, formatApiError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { PageHeader } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Monitor, MapPin } from "lucide-react";

export default function Profile() {
  const { user, refresh } = useAuth();
  const [f, setF] = useState({ name: user?.name || "", wallet_address: user?.wallet_address || "" });
  const { data: sessions = [] } = useQuery({ queryKey: ["sessions"], queryFn: async () => (await api.get("/sessions")).data });

  const save = async () => {
    try { await api.put("/profile", f); await refresh(); toast.success("Profile updated"); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };

  return (
    <div className="space-y-6" data-testid="user-profile">
      <PageHeader title="Profile & Security" subtitle="Manage your account details and sessions" />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="sys-card p-6">
          <h3 className="mb-4 font-head text-lg font-semibold text-slate-900">Account details</h3>
          <div className="space-y-4">
            <div><Label>Full name</Label><Input className="mt-1.5" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="profile-name" /></div>
            <div><Label>Email</Label><Input className="mt-1.5" value={user?.email} disabled /></div>
            <div><Label>Phone</Label><Input className="mt-1.5" value={user?.phone} disabled /></div>
            <div><Label>Payout wallet address</Label><Input className="mt-1.5 font-mono text-sm" value={f.wallet_address} onChange={(e) => setF({ ...f, wallet_address: e.target.value })} data-testid="profile-wallet" /></div>
            <div><Label>Referral code</Label><Input className="mt-1.5 font-mono" value={user?.referral_code} disabled /></div>
            <Button onClick={save} className="bg-blue-600 hover:bg-blue-700" data-testid="profile-save">Save changes</Button>
          </div>
        </div>
        <div className="sys-card p-6">
          <h3 className="mb-4 font-head text-lg font-semibold text-slate-900">Login activity</h3>
          <div className="space-y-2">
            {sessions.length === 0 && <p className="text-sm text-slate-400">No recent sessions.</p>}
            {sessions.map((s) => (
              <div key={s.id} className="flex items-center gap-3 rounded-lg border border-slate-100 px-4 py-3">
                <Monitor size={18} className="text-slate-400" />
                <div className="flex-1"><div className="text-sm text-slate-800 truncate max-w-xs">{s.device}</div><div className="flex items-center gap-1 text-xs text-slate-400"><MapPin size={11} /> {s.ip}</div></div>
                <span className="text-xs text-slate-400">{shortDate(s.created_at)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
