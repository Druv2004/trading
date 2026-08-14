import React, { useState } from "react";
import { Outlet, NavLink, useNavigate, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import api from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { Logo } from "@/components/common";
import {
  LayoutDashboard, Briefcase, Wallet, ArrowDownToLine, ArrowUpFromLine, Receipt,
  Users, Award, Bell, LifeBuoy, User, ShieldCheck, LogOut, Menu, X
} from "lucide-react";

const NAV = [
  ["", "Dashboard", LayoutDashboard],
  ["investments", "My Investments", Briefcase],
  ["deposit", "Deposit", ArrowDownToLine],
  ["withdraw", "Withdraw", ArrowUpFromLine],
  ["transactions", "Transactions", Receipt],
  ["team", "My Team", Users],
  ["rank", "Rank & Rewards", Award],
  ["notifications", "Notifications", Bell],
  ["support", "Support", LifeBuoy],
  ["profile", "Profile", User],
  ["verification", "Verification", ShieldCheck],
];

export default function UserLayout() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const { data: notifs = [] } = useQuery({ queryKey: ["notifs"], queryFn: async () => (await api.get("/notifications")).data });
  const unread = notifs.filter((n) => !n.read).length;

  const doLogout = async () => { await logout(); nav("/login"); };

  const SidebarInner = (
    <div className="flex h-full flex-col">
      <div className="px-5 py-5"><Link to="/dashboard"><Logo size={30} textClass="text-white" /></Link></div>
      <nav className="sys-scroll flex-1 space-y-1 overflow-y-auto px-3 pb-4">
        {NAV.map(([path, label, Icon]) => (
          <NavLink key={path} to={path === "" ? "/dashboard" : `/dashboard/${path}`} end={path === ""}
            onClick={() => setOpen(false)} data-testid={`nav-${path || "overview"}`}
            className={({ isActive }) => `group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${isActive ? "bg-blue-600 text-white" : "text-slate-300 hover:bg-white/5 hover:text-white"}`}>
            <Icon size={18} /> <span>{label}</span>
            {path === "notifications" && unread > 0 && <span className="ml-auto rounded-full bg-gold px-1.5 text-[10px] font-semibold text-white">{unread}</span>}
          </NavLink>
        ))}
      </nav>
      <button onClick={doLogout} data-testid="nav-logout" className="mx-3 mb-4 flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-300 hover:bg-red-500/10 hover:text-red-300">
        <LogOut size={18} /> Logout
      </button>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 sys-gradient-navy lg:block">{SidebarInner}</aside>
      {open && <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setOpen(false)} />}
      <aside className={`fixed inset-y-0 left-0 z-50 w-64 sys-gradient-navy transition-transform lg:hidden ${open ? "translate-x-0" : "-translate-x-full"}`}>{SidebarInner}</aside>

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200 bg-white/80 px-4 py-3 backdrop-blur-md sm:px-6">
          <button className="lg:hidden" onClick={() => setOpen(true)} data-testid="mobile-menu-btn"><Menu size={22} /></button>
          <div className="hidden text-sm text-slate-500 lg:block">Welcome back, <span className="font-semibold text-slate-900">{user?.name}</span></div>
          <div className="flex items-center gap-3">
            <Link to="/dashboard/notifications" className="relative"><Bell size={20} className="text-slate-500" />{unread > 0 && <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-red-500" />}</Link>
            <div className="grid h-9 w-9 place-items-center rounded-full bg-blue-600 font-head text-sm font-semibold text-white">{user?.name?.[0]?.toUpperCase()}</div>
          </div>
        </header>
        <main className="p-4 sm:p-6 lg:p-8">
          {user?.status === "unverified" && (
            <Link to="/dashboard/verification" className="mb-5 block rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800" data-testid="verify-banner">
              Your account is not fully verified. Verify your email & phone to unlock all features.
            </Link>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  );
}
