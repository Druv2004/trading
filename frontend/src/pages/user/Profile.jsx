import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import api, { shortDate, formatApiError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { PageHeader } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Monitor, MapPin, ShieldCheck, Shield, KeyRound, Copy } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export default function Profile() {
  const { user, refresh } = useAuth();
  const [f, setF] = useState({ name: user?.name || "", wallet_address: user?.wallet_address || "" });
  const { data: sessions = [] } = useQuery({ queryKey: ["sessions"], queryFn: async () => (await api.get("/sessions")).data });
  const [setup, setSetup] = useState(null); // {otpauth_uri}
  const [code, setCode] = useState("");
  const [backup, setBackup] = useState(null); // array of codes shown once

  const save = async () => {
    try { await api.put("/profile", f); await refresh(); toast.success("Profile updated"); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };
  const begin2fa = async () => {
    try { const { data } = await api.post("/auth/2fa/setup"); setSetup(data); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };
  const confirm2fa = async () => {
    try { const { data } = await api.post("/auth/2fa/confirm", { code }); await refresh(); setSetup(null); setCode(""); setBackup(data.backup_codes); toast.success("Two-factor authentication enabled"); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };
  const disable2fa = async () => {
    try { await api.post("/auth/2fa/disable", { code }); await refresh(); setCode(""); toast.success("Two-factor authentication disabled"); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };
  const qr = setup ? `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(setup.otpauth_uri)}` : "";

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
            <div><Label>Payout wallet address</Label><Input className="mt-1.5 font-mono text-sm" value={f.wallet_address} onChange={(e) => setF({ ...f, wallet_address: e.target.value })} data-testid="profile-wallet" /><p className="mt-1 text-xs text-amber-600">Changing your payout wallet triggers a 24-hour withdrawal cooling-off period for your security.</p></div>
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

      <div className="sys-card p-6" data-testid="twofa-section">
        <div className="flex items-center gap-3">
          <span className={`grid h-11 w-11 place-items-center rounded-xl ${user?.two_fa ? "bg-emerald-50 text-emerald-600" : "bg-slate-100 text-slate-500"}`}>{user?.two_fa ? <ShieldCheck size={20} /> : <Shield size={20} />}</span>
          <div>
            <h3 className="font-head text-lg font-semibold text-slate-900">Two-factor authentication (TOTP)</h3>
            <p className="text-sm text-slate-500">{user?.two_fa ? "Enabled — your account requires an authenticator code at login." : "Add an authenticator app (Google Authenticator / Authy) as a second login step."}</p>
          </div>
        </div>

        {!user?.two_fa && !setup && <Button onClick={begin2fa} className="mt-4 bg-blue-600 hover:bg-blue-700" data-testid="enable-2fa-btn">Enable 2FA</Button>}

        {!user?.two_fa && setup && (
          <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="rounded-xl border border-slate-200 p-3"><img src={qr} alt="2FA QR" className="h-[200px] w-[200px]" /></div>
            <div className="flex-1">
              <p className="text-sm text-slate-500">Scan the QR with your authenticator app, or enter this secret manually:</p>
              <code className="mt-1 block break-all rounded bg-slate-50 px-2 py-1 text-xs">{setup.secret}</code>
              <Label className="mt-3 block">Enter the 6-digit code</Label>
              <div className="mt-1.5 flex gap-2">
                <Input maxLength={6} inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} data-testid="confirm-2fa-code" />
                <Button onClick={confirm2fa} disabled={code.length !== 6} className="bg-blue-600 hover:bg-blue-700" data-testid="confirm-2fa-btn">Confirm</Button>
              </div>
            </div>
          </div>
        )}

        {user?.two_fa && (
          <div className="mt-4 flex items-end gap-2">
            <div><Label>Current authenticator code to disable</Label><Input className="mt-1.5 w-40" maxLength={6} inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} data-testid="disable-2fa-code" /></div>
            <Button variant="outline" className="text-red-600" onClick={disable2fa} disabled={code.length !== 6} data-testid="disable-2fa-btn">Disable 2FA</Button>
          </div>
        )}
      </div>

      <Dialog open={!!backup} onOpenChange={(v) => !v && setBackup(null)}>
        <DialogContent data-testid="backup-codes-modal">
          <DialogHeader><DialogTitle className="flex items-center gap-2"><KeyRound size={18} /> Save your backup codes</DialogTitle></DialogHeader>
          <p className="text-sm text-slate-500">Each code works once if you lose access to your authenticator. Store them somewhere safe — they won't be shown again.</p>
          <div className="grid grid-cols-2 gap-2">
            {(backup || []).map((c) => <code key={c} className="rounded bg-slate-50 px-3 py-2 text-center text-sm font-semibold tracking-wider">{c}</code>)}
          </div>
          <Button variant="outline" onClick={() => { navigator.clipboard.writeText((backup || []).join("\n")); toast.success("Backup codes copied"); }}><Copy size={15} className="mr-1.5" />Copy all</Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
