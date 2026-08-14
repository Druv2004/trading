import React from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "sonner";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import Landing from "@/pages/Landing";
import Login from "@/pages/Login";
import Register from "@/pages/Register";
import GoogleCallback from "@/pages/GoogleCallback";
import Legal from "@/pages/Legal";
import UserLayout from "@/pages/user/UserLayout";
import Overview from "@/pages/user/Overview";
import Investments from "@/pages/user/Investments";
import Deposit from "@/pages/user/Deposit";
import Withdraw from "@/pages/user/Withdraw";
import Transactions from "@/pages/user/Transactions";
import Team from "@/pages/user/Team";
import RankRewards from "@/pages/user/RankRewards";
import Notifications from "@/pages/user/Notifications";
import Support from "@/pages/user/Support";
import Profile from "@/pages/user/Profile";
import Verification from "@/pages/user/Verification";
import AdminLayout from "@/pages/admin/AdminLayout";
import AdminDashboard from "@/pages/admin/AdminDashboard";
import AdminUsers from "@/pages/admin/AdminUsers";
import AdminPackages from "@/pages/admin/AdminPackages";
import AdminDeposits from "@/pages/admin/AdminDeposits";
import AdminWithdrawals from "@/pages/admin/AdminWithdrawals";
import AdminReturns from "@/pages/admin/AdminReturns";
import AdminLedger from "@/pages/admin/AdminLedger";
import AdminGenealogy from "@/pages/admin/AdminGenealogy";
import AdminSettings from "@/pages/admin/AdminSettings";
import AdminAudit from "@/pages/admin/AdminAudit";
import AdminSupport from "@/pages/admin/AdminSupport";
import AdminKyc from "@/pages/admin/AdminKyc";

function Loader() {
  return <div className="grid min-h-screen place-items-center bg-slate-50"><div className="h-10 w-10 animate-spin rounded-full border-4 border-blue-200 border-t-blue-600" /></div>;
}

function Protected({ children, admin }) {
  const { user, loading } = useAuth();
  if (loading) return <Loader />;
  if (!user) return <Navigate to="/login" replace />;
  const isAdmin = user.role && user.role !== "user";
  if (admin && !isAdmin) return <Navigate to="/dashboard" replace />;
  if (!admin && isAdmin) return <Navigate to="/admin" replace />;
  return children;
}

export default function AppRoot() {
  return (
    <AuthProvider>
      <Toaster richColors position="top-right" />
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/auth/google/callback" element={<GoogleCallback />} />
          <Route path="/legal/:page" element={<Legal />} />

          <Route path="/dashboard" element={<Protected><UserLayout /></Protected>}>
            <Route index element={<Overview />} />
            <Route path="investments" element={<Investments />} />
            <Route path="deposit" element={<Deposit />} />
            <Route path="withdraw" element={<Withdraw />} />
            <Route path="transactions" element={<Transactions />} />
            <Route path="team" element={<Team />} />
            <Route path="rank" element={<RankRewards />} />
            <Route path="notifications" element={<Notifications />} />
            <Route path="support" element={<Support />} />
            <Route path="profile" element={<Profile />} />
            <Route path="verification" element={<Verification />} />
          </Route>

          <Route path="/admin" element={<Protected admin><AdminLayout /></Protected>}>
            <Route index element={<AdminDashboard />} />
            <Route path="users" element={<AdminUsers />} />
            <Route path="packages" element={<AdminPackages />} />
            <Route path="deposits" element={<AdminDeposits />} />
            <Route path="withdrawals" element={<AdminWithdrawals />} />
            <Route path="returns" element={<AdminReturns />} />
            <Route path="ledger" element={<AdminLedger />} />
            <Route path="genealogy" element={<AdminGenealogy />} />
            <Route path="kyc" element={<AdminKyc />} />
            <Route path="support" element={<AdminSupport />} />
            <Route path="audit" element={<AdminAudit />} />
            <Route path="settings" element={<AdminSettings />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
