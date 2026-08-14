import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import api, { formatApiError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { Logo, DISCLAIMER } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";

const GOOGLE_AUTH = "https://auth.emergentagent.com/";

export default function Login() {
  const nav = useNavigate();
  const { loginWith } = useAuth();
  const [form, setForm] = useState({ identifier: "", password: "" });
  const [loading, setLoading] = useState(false);
  const [challenge, setChallenge] = useState(null);
  const [code, setCode] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { data } = await api.post("/auth/login", form);
      if (data.requires_2fa) {
        setChallenge(data.challenge_token);
        toast.info("Enter your authenticator code to continue");
      } else {
        loginWith(data.token, data.user);
        toast.success("Welcome back!");
        nav(data.user.role !== "user" ? "/admin" : "/dashboard");
      }
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail));
    } finally { setLoading(false); }
  };

  const verify2fa = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { data } = await api.post("/auth/login/2fa", { challenge_token: challenge, code });
      loginWith(data.token, data.user);
      toast.success("Welcome back!");
      nav(data.user.role !== "user" ? "/admin" : "/dashboard");
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail));
    } finally { setLoading(false); }
  };

  const google = () => {
    const redirect = `${window.location.origin}/auth/google/callback`;
    window.location.href = `${GOOGLE_AUTH}?redirect=${encodeURIComponent(redirect)}`;
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden sys-gradient-navy lg:flex lg:flex-col lg:justify-between lg:p-12">
        <Logo textClass="text-white" />
        <div>
          <h2 className="font-head text-3xl font-bold text-white">Welcome back to your dashboard.</h2>
          <p className="mt-3 max-w-sm text-slate-300">Track investments, returns, team growth and withdrawals — all in one transparent place.</p>
        </div>
        <p className="text-xs text-slate-400">{DISCLAIMER}</p>
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          <div className="mb-8 lg:hidden"><Logo textClass="text-slate-900" /></div>
          <h1 className="font-head text-2xl font-bold text-slate-900">{challenge ? "Two-factor verification" : "Sign in"}</h1>
          <p className="mt-1 text-sm text-slate-500">{challenge ? "Enter the 6-digit code from your authenticator app." : "Use your email or phone number."}</p>
          {challenge ? (
            <form onSubmit={verify2fa} className="mt-6 space-y-4">
              <div>
                <Label>Authenticator code</Label>
                <Input data-testid="login-2fa-code" className="mt-1.5 tracking-widest" maxLength={6} inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="123456" required />
              </div>
              <Button data-testid="login-2fa-submit" type="submit" disabled={loading || code.length !== 6} className="w-full bg-blue-600 hover:bg-blue-700">{loading ? "Verifying..." : "Verify & sign in"}</Button>
              <button type="button" onClick={() => { setChallenge(null); setCode(""); }} className="w-full text-xs text-slate-400">Back to login</button>
            </form>
          ) : (
          <form onSubmit={submit} className="mt-6 space-y-4">
            <div>
              <Label>Email or phone</Label>
              <Input data-testid="login-identifier" className="mt-1.5" value={form.identifier} onChange={(e) => setForm({ ...form, identifier: e.target.value })} placeholder="you@example.com" required />
            </div>
            <div>
              <Label>Password</Label>
              <Input data-testid="login-password" type="password" className="mt-1.5" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
            </div>
            <div className="flex items-center justify-between text-sm">
              <label className="flex items-center gap-2 text-slate-600"><Checkbox /> Remember me</label>
              <span className="text-blue-600">Forgot password?</span>
            </div>
            <Button data-testid="login-submit" type="submit" disabled={loading} className="w-full bg-blue-600 hover:bg-blue-700">{loading ? "Signing in..." : "Sign in"}</Button>
          </form>
          )}
          {!challenge && <>
          <div className="my-5 flex items-center gap-3 text-xs text-slate-400"><span className="h-px flex-1 bg-slate-200" />OR<span className="h-px flex-1 bg-slate-200" /></div>
          <Button variant="outline" className="w-full" onClick={google} data-testid="login-google">Continue with Google</Button>
          <p className="mt-6 text-center text-sm text-slate-500">No account? <Link to="/register" className="font-medium text-blue-600">Create one</Link></p>
          <div className="mt-6 rounded-lg bg-slate-50 p-3 text-xs text-slate-500">
            Demo user: <b>john@stableyourshield.com</b> / <b>Demo@12345</b><br />Admin: <b>admin@stableyourshield.com</b> / <b>Admin@12345</b>
          </div>
          </>}
        </div>
      </div>
    </div>
  );
}
