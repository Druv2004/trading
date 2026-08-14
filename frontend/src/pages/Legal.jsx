import React from "react";
import { Link, useParams } from "react-router-dom";
import { Logo, DISCLAIMER } from "@/components/common";
import { ArrowLeft } from "lucide-react";

const PAGES = {
  terms: { title: "Terms & Conditions", body: "By using StableYourShield you agree to these terms. Investment/trading returns are admin-declared performance rates and are not guaranteed. You are responsible for the security of your account credentials and payout wallet. The platform may update packages, rates and rules at any time. These terms are a placeholder and must be reviewed by qualified legal counsel for your jurisdiction before production use." },
  privacy: { title: "Privacy Policy", body: "We collect the information you provide (name, email, phone, KYC documents) and technical data (IP, device, sessions) to operate the platform, verify identity, prevent fraud and comply with applicable law. KYC documents are stored securely and access is restricted. We never sell your personal data. This is a placeholder policy pending legal review." },
  risk: { title: "Risk Disclosure", body: "All investment and trading activity carries risk, including loss of principal. Returns shown on this platform are admin-configured performance rates and are NOT guaranteed. Past performance does not guarantee future results. Only invest funds you can afford to lose. Cryptocurrency values are volatile and transactions are irreversible." },
  refund: { title: "Refund Policy", body: "Deposits are converted into active investments and are subject to package terms and duration. Withdrawal of available balances follows the configured schedule and review process. Blockchain transactions are final and cannot be reversed once confirmed. This placeholder must be adapted to your jurisdiction." },
  aml: { title: "AML Policy", body: "StableYourShield is committed to preventing money laundering and terrorist financing. We apply identity verification (KYC), monitor transactions, and may request source-of-funds information. Suspicious activity may be reported to relevant authorities. AML/CTF requirements vary by jurisdiction and must be configured with professional guidance." },
  kyc: { title: "KYC Policy", body: "Users may be required to submit government identity documents and a selfie for verification depending on jurisdiction and activity level. Verification status can be Not Submitted, Pending, Verified or Rejected. Certain features may be limited until verification is complete." },
  cookie: { title: "Cookie Policy", body: "We use essential cookies/local storage to keep you signed in and remember preferences. We do not use tracking cookies for advertising. You can clear this data from your browser at any time." },
};

export default function Legal() {
  const { page } = useParams();
  const p = PAGES[page] || PAGES.terms;
  return (
    <div className="min-h-screen bg-white">
      <header className="border-b border-slate-200">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4 sm:px-6">
          <Link to="/"><Logo textClass="text-slate-900" /></Link>
          <Link to="/" className="flex items-center gap-1.5 text-sm text-blue-600"><ArrowLeft size={15} /> Home</Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <h1 className="font-head text-3xl font-bold text-slate-900">{p.title}</h1>
        <p className="mt-2 text-xs text-slate-400">Last updated {new Date().toLocaleDateString()}</p>
        <p className="mt-6 leading-relaxed text-slate-600">{p.body}</p>
        <div className="mt-8 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{DISCLAIMER}</div>
        <div className="mt-8 flex flex-wrap gap-3 text-sm">
          {Object.keys(PAGES).map((k) => <Link key={k} to={`/legal/${k}`} className={`rounded-full px-3 py-1 ${k === page ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600"}`}>{PAGES[k].title}</Link>)}
        </div>
      </main>
    </div>
  );
}
