import React, { useState } from "react";
import { toast } from "sonner";
import api, { formatApiError, LOGO_URL } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ShieldCheck, KeyRound, Copy } from "lucide-react";

export default function Admin2FAGate() {
  const { refresh, logout } = useAuth();
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState("");
  const [backup, setBackup] = useState(null);

  const begin = async () => {
    try { const { data } = await api.post("/auth/2fa/setup"); setSetup(data); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };
  const confirm = async () => {
    try { const { data } = await api.post("/auth/2fa/confirm", { code }); setBackup(data.backup_codes); toast.success("2FA enabled"); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };
  const finish = async () => { await refresh(); };

  const qr = setup ? `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(setup.otpauth_uri)}` : "";

  return (
    <div className="grid min-h-screen place-items-center bg-slate-50 p-6" data-testid="admin-2fa-gate">
      <div className="w-full max-w-md sys-card p-8">
        <div className="flex items-center gap-2"><img src={LOGO_URL} alt="" className="h-8 w-8 rounded" /><span className="font-head font-bold text-slate-900">Admin security</span></div>
        <div className="mt-5 flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <ShieldCheck size={18} className="mt-0.5" /> Two-factor authentication is mandatory for all admin accounts. Set it up now to access the console.
        </div>

        {!backup && !setup && <Button onClick={begin} className="mt-5 w-full bg-blue-600 hover:bg-blue-700" data-testid="gate-begin-2fa">Set up authenticator</Button>}

        {!backup && setup && (
          <div className="mt-5">
            <div className="mx-auto w-fit rounded-xl border border-slate-200 p-3"><img src={qr} alt="2FA QR" className="h-[200px] w-[200px]" /></div>
            <p className="mt-3 text-xs text-slate-500">Scan with Google Authenticator / Authy, or enter manually:</p>
            <code className="mt-1 block break-all rounded bg-slate-50 px-2 py-1 text-xs">{setup.secret}</code>
            <Label className="mt-4 block">Enter the 6-digit code</Label>
            <div className="mt-1.5 flex gap-2">
              <Input maxLength={6} inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} data-testid="gate-2fa-code" />
              <Button onClick={confirm} disabled={code.length !== 6} className="bg-blue-600 hover:bg-blue-700" data-testid="gate-2fa-confirm">Confirm</Button>
            </div>
          </div>
        )}

        {backup && (
          <div className="mt-5" data-testid="gate-backup-codes">
            <div className="flex items-center gap-2 font-head font-semibold text-slate-900"><KeyRound size={16} /> Save your backup codes</div>
            <p className="mt-1 text-xs text-slate-500">Each works once if you lose your authenticator. They won't be shown again.</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {backup.map((c) => <code key={c} className="rounded bg-slate-50 px-3 py-2 text-center text-sm font-semibold tracking-wider">{c}</code>)}
            </div>
            <Button variant="outline" className="mt-3 w-full" onClick={() => { navigator.clipboard.writeText(backup.join("\n")); toast.success("Copied"); }}><Copy size={15} className="mr-1.5" />Copy all</Button>
            <Button onClick={finish} className="mt-3 w-full bg-blue-600 hover:bg-blue-700" data-testid="gate-continue">I've saved them — continue to console</Button>
          </div>
        )}

        <button onClick={logout} className="mt-4 w-full text-xs text-slate-400">Log out</button>
      </div>
    </div>
  );
}
