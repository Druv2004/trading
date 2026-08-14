import React, { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import api, { formatApiError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

export default function GoogleCallback() {
  const nav = useNavigate();
  const { loginWith } = useAuth();
  useEffect(() => {
    const run = async () => {
      const hash = window.location.hash || "";
      const sid = new URLSearchParams(hash.replace("#", "")).get("session_id");
      if (!sid) { toast.error("Google sign-in failed"); nav("/login"); return; }
      try {
        const { data } = await api.post("/auth/google", { session_id: sid });
        loginWith(data.token, data.user);
        toast.success("Signed in with Google");
        nav(data.user.role !== "user" ? "/admin" : "/dashboard");
      } catch (err) {
        toast.error(formatApiError(err.response?.data?.detail));
        nav("/login");
      }
    };
    run();
  }, []);
  return <div className="grid min-h-screen place-items-center bg-slate-50"><div className="h-10 w-10 animate-spin rounded-full border-4 border-blue-200 border-t-blue-600" /></div>;
}
