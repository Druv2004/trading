import React, { useState } from "react";
import { Outlet, NavLink, useNavigate, Link } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { Logo } from "@/components/common";
import Admin2FAGate from "@/pages/admin/Admin2FAGate";
import {
  LayoutDashboard, Users, Package, ArrowDownToLine, ArrowUpFromLine, Percent,
  BookText, Network, LifeBuoy, ScrollText, Settings, LogOut, Menu, FileCheck
} from "lucide-react";

const NAV = [
  ["", "Dashboard", LayoutDashboard],
  ["users", "Users", Users],
  ["packages", "Packages", Package],
  ["deposits", "Deposits", ArrowDownToLine],
  ["withdrawals", "Withdrawals", ArrowUpFromLine],
  ["returns", "Returns / Performance", Percent],
  ["ledger", "Ledger", BookText],
  ["genealogy", "Referral Network", Network],
  ["kyc", "KYC / Compliance", FileCheck],
  ["support", "Support", LifeBuoy],
  ["audit", "Audit Logs", ScrollText],
  ["settings", "Settings", Settings],
];

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const doLogout = async () => { await logout(); nav("/login"); };

  if (user && !user.two_fa) return <Admin2FAGate />;

  const Inner = (
    <div className="flex h-full flex-col">
      <div className="px-5 py-5"><Link to="/admin"><Logo size={28} textClass="text-white" admin /></Link></div>
      <nav className="sys-scroll flex-1 space-y-1 overflow-y-auto px-3 pb-4">
        {NAV.map(([path, label, Icon]) => (
          <NavLink key={path} to={path === "" ? "/admin" : `/admin/${path}`} end={path === ""} onClick={() => setOpen(false)} data-testid={`admin-nav-${path || "dashboard"}`}
            className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${isActive ? "bg-gold text-white" : "text-slate-300 hover:bg-white/5 hover:text-white"}`}>
            <Icon size={18} /> <span>{label}</span>
          </NavLink>
        ))}
      </nav>
      <button onClick={doLogout} data-testid="admin-logout" className="mx-3 mb-4 flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-300 hover:bg-red-500/10 hover:text-red-300"><LogOut size={18} /> Logout</button>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 sys-gradient-navy lg:block">{Inner}</aside>
      {open && <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setOpen(false)} />}
      <aside className={`fixed inset-y-0 left-0 z-50 w-64 sys-gradient-navy transition-transform lg:hidden ${open ? "translate-x-0" : "-translate-x-full"}`}>{Inner}</aside>
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200 bg-white/80 px-4 py-3 backdrop-blur-md sm:px-6">
          <button className="lg:hidden" onClick={() => setOpen(true)}><Menu size={22} /></button>
          <div className="hidden text-sm text-slate-500 lg:block">Admin Console · <span className="font-semibold text-slate-900">{user?.name}</span> <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-xs">{user?.role}</span></div>
          <div className="grid h-9 w-9 place-items-center rounded-full bg-gold font-head text-sm font-semibold text-white">{user?.name?.[0]}</div>
        </header>
        <main className="p-4 sm:p-6 lg:p-8"><Outlet /></main>
      </div>
    </div>
  );
}
