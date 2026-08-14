import React, { useState, useEffect } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import api, { formatApiError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { Logo, DISCLAIMER } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";

export default function Register() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const { loginWith } = useAuth();
  const [form, setForm] = useState({ name: "", email: "", phone: "", password: "", confirm_password: "", referral_code: "", accept_terms: false });
  const [loading, setLoading] = useState(false);

  useEffect(() => { const r = params.get("ref"); if (r) setForm((f) => ({ ...f, referral_code: r })); }, [params]);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    if (!form.accept_terms) { toast.error("Please accept the Terms & Conditions"); return; }
    setLoading(true);
    try {
      const { data } = await api.post("/auth/register", form);
      loginWith(data.token, data.user);
      toast.success("Account created! Verify your email & phone to activate.");
      nav("/dashboard/verification");
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail));
    } finally { setLoading(false); }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden sys-gradient-navy lg:flex lg:flex-col lg:justify-between lg:p-12">
        <Logo textClass="text-white" />
        <div>
          <h2 className="font-head text-3xl font-bold text-white">Start building your portfolio.</h2>
          <ul className="mt-5 space-y-2 text-sm text-slate-300">
            <li>• Unique referral code on verification</li>
            <li>• Crypto deposits via Trust Wallet</li>
            <li>• Transparent, auditable returns</li>
          </ul>
        </div>
        <p className="text-xs text-slate-400">{DISCLAIMER}</p>
      </div>
      <div className="flex items-center justify-center overflow-y-auto p-6">
        <div className="w-full max-w-md">
          <div className="mb-6 lg:hidden"><Logo textClass="text-slate-900" /></div>
          <h1 className="font-head text-2xl font-bold text-slate-900">Create account</h1>
          <form onSubmit={submit} className="mt-6 space-y-3.5">
            <div><Label>Full name</Label><Input data-testid="reg-name" className="mt-1.5" value={form.name} onChange={set("name")} required /></div>
            <div><Label>Email address</Label><Input data-testid="reg-email" type="email" className="mt-1.5" value={form.email} onChange={set("email")} required /></div>
            <div><Label>Phone (with country code)</Label><Input data-testid="reg-phone" className="mt-1.5" value={form.phone} onChange={set("phone")} placeholder="+57 311 3330766" required /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Password</Label><Input data-testid="reg-password" type="password" className="mt-1.5" value={form.password} onChange={set("password")} required /></div>
              <div><Label>Confirm</Label><Input data-testid="reg-confirm" type="password" className="mt-1.5" value={form.confirm_password} onChange={set("confirm_password")} required /></div>
            </div>
            <div><Label>Referral code (optional)</Label><Input data-testid="reg-ref" className="mt-1.5" value={form.referral_code} onChange={set("referral_code")} /></div>
            <label className="flex items-start gap-2 text-sm text-slate-600">
              <Checkbox data-testid="reg-terms" checked={form.accept_terms} onCheckedChange={(v) => setForm({ ...form, accept_terms: !!v })} className="mt-0.5" />
              I accept the Terms & Conditions and Risk Disclosure.
            </label>
            <Button data-testid="reg-submit" type="submit" disabled={loading} className="w-full bg-blue-600 hover:bg-blue-700">{loading ? "Creating..." : "Create account"}</Button>
          </form>
          <p className="mt-5 text-center text-sm text-slate-500">Already registered? <Link to="/login" className="font-medium text-blue-600">Sign in</Link></p>
        </div>
      </div>
    </div>
  );
}
