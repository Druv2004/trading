import React, { useState } from "react";
import { toast } from "sonner";
import api, { formatApiError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { PageHeader } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Mail, Phone, CheckCircle2 } from "lucide-react";
import KycSection from "@/pages/user/KycSection";

export default function Verification() {
  const { user, refresh } = useAuth();
  const [codes, setCodes] = useState({ email: "", phone: "" });
  const [demo, setDemo] = useState(null);

  const resend = async () => {
    try { const { data } = await api.post("/auth/resend-otp"); setDemo(data.demo_otp || {}); toast.success(data.message || "Codes sent"); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };
  const verify = async (channel) => {
    try { const { data } = await api.post("/auth/verify-otp", { channel, code: codes[channel] }); await refresh(); toast.success(`${channel} verified`); }
    catch (e) { toast.error(formatApiError(e.response?.data?.detail)); }
  };

  const Card = ({ channel, Icon, verified, value }) => (
    <div className="sys-card p-6" data-testid={`verify-${channel}`}>
      <div className="flex items-center justify-between">
        <span className="grid h-11 w-11 place-items-center rounded-xl bg-blue-50 text-blue-600"><Icon size={20} /></span>
        {verified ? <span className="flex items-center gap-1 text-sm font-medium text-emerald-600"><CheckCircle2 size={16} /> Verified</span> : <span className="text-sm text-amber-600">Pending</span>}
      </div>
      <h3 className="mt-3 font-head font-semibold capitalize text-slate-900">{channel} verification</h3>
      <p className="text-sm text-slate-500">{value}</p>
      {!verified && (
        <div className="mt-4 flex gap-2">
          <Input maxLength={6} placeholder="6-digit code" value={codes[channel]} onChange={(e) => setCodes({ ...codes, [channel]: e.target.value })} data-testid={`verify-${channel}-input`} />
          <Button onClick={() => verify(channel)} className="bg-blue-600 hover:bg-blue-700" data-testid={`verify-${channel}-btn`}>Verify</Button>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-6" data-testid="user-verification">
      <PageHeader title="Verification" subtitle="Verify your email and phone to fully activate your account"
        action={<Button variant="outline" onClick={resend} data-testid="resend-otp">Send / resend codes</Button>} />
      {demo && (demo.email || demo.phone) && <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800" data-testid="demo-otp-box">Demo mode — {demo.email && <>Email OTP: <b className="mono">{demo.email}</b> </>}{demo.phone && <>· Phone OTP: <b className="mono">{demo.phone}</b></>}</div>}
      {demo && !demo.email && !demo.phone && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">Verification codes have been sent to your email and phone.</div>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Card channel="email" Icon={Mail} verified={user?.email_verified} value={user?.email} />
        <Card channel="phone" Icon={Phone} verified={user?.phone_verified} value={user?.phone} />
      </div>
      <KycSection />
    </div>
  );
}
