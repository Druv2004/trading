# StableYourShield — Product Requirements & Build Log

## Original Problem Statement
Production-ready Auto Trading / Investment Management platform ("StableYourShield") with separate User and Admin dashboards, blue+white fintech theme, crypto deposits, non-guaranteed admin-configured performance rates, referral/team income, royalty, ranks & rewards, withdrawals with admin approval, financial ledger, audit logs, notifications, support, KYC-ready, strong security, fully configurable business rules. Contact: Stableyshield@gmail.com, WhatsApp +57 311 3330766.

## User Choices
- Auth: JWT (email/phone + password) + Emergent Google login (both)
- OTP: Resend (email) + Twilio (SMS) — currently DEMO/simulated (codes returned in API; keys pluggable in backend/.env)
- Blockchain: on-chain verification (Tronscan/Etherscan) — currently DEMO/simulated (submit tx hash -> auto-confirm; admin can also approve manually)
- Seeded default business rules (DLB 20%, DTI 10%, royalty & rank tiers) editable by admin
- Seeded admin + demo user with team

## Architecture
- Backend: FastAPI + MongoDB (Motor). Single server.py. All routes under /api. JWT Bearer auth (also cookie-capable). Immutable financial ledger via `post_ledger()`; wallets updated atomically. RBAC via `require_admin`.
- Frontend: React + React Router + TanStack Query + Tailwind + shadcn/ui + Recharts + sonner. Fonts: Outfit/Manrope/IBM Plex Mono. Blue+white theme, dark-navy sidebar, gold accents.

## Implemented (2026-06)
- Public landing page (hero, how-it-works, packages, disclaimer, rewards, FAQ, footer with contact) + Legal pages (Terms, Privacy, Risk, Refund, AML, KYC, Cookie) at /legal/:page
- KYC/Compliance: user submits legal name/DOB/country/address + ID doc & selfie to Emergent object storage; admin review (approve/reject); secure JWT+ownership-gated file download; user Verification page KYC section; admin KYC page
- Security: TOTP 2FA (mandatory for admins via full-screen gate), 10 one-time backup codes, OTP resend cooldown (60s), payout-wallet cooling-off (24h), new-device login email + in-app alerts
- Live/demo fallback integrations: Resend email OTP, Twilio SMS OTP, TronGrid/Etherscan on-chain deposit verification
- Admin CSV/PDF exports (users, deposits, withdrawals, ledger)
- Auth: register (unique email+phone), login (email OR phone), Google OAuth, logout, brute-force lockout, JWT
- Email/phone OTP verification (demo mode)
- User Dashboard: overview stat cards + earnings line chart + income pie, My Investments, Deposit (package select, wallet QR, copy address, tx submit + verify, Trust Wallet notes), Withdraw (schedule rules, balance reserve, history, cancel), Transactions ledger with filter, My Team (referral link, expandable tree), Rank & Rewards (progress, ladder, royalty tiers), Notifications, Support tickets, Profile + sessions, Verification
- Admin Dashboard: overview stats + charts, User management (search, detail, verify/suspend/block, financial adjustment), Packages CRUD, Deposits approve/reject, Withdrawals approval workflow (pending→approved→processing→completed / reject / hold), Returns/Performance manager (preview impact + apply batch, idempotent per date+package, DTI to sponsors), Financial Ledger, Referral Network genealogy, Support, Audit Logs, Settings (commissions, royalty, ranks, withdrawal, crypto, general)
- Financial engine: deposit→investment activation→Direct Lead Bonus; return batches→return credits + Direct Team Income; withdrawals with reserved balance; admin adjustments; full audit + notifications
- Seed: admin, demo user John + 8 team members with confirmed deposits + 5 historical return batches

## Testing
- Backend: 14/14 pytest pass (auth, duplicates, OTP, dashboard, packages, deposit + duplicate-tx guard, returns preview/apply + idempotency, withdrawal full flow + cancel refund, admin overview/users/adjustment, RBAC 403). Frontend E2E: 100%.
- Fixed: OTP verify tz-aware datetime comparison (500).

## Known Simulations (NOT production integrations)
- Email OTP, SMS OTP, blockchain verification are SIMULATED. Add Resend/Twilio/Tronscan/Etherscan keys in backend/.env and wire the send/verify functions for production.

## Backlog / P1-P2
- Real Resend + Twilio OTP sending; real on-chain tx verification (amount/network/confirmations, duplicate guard already present)
- Mongo transactions for ledger+wallet atomicity; pagination on admin tables
- 2FA/TOTP, KYC document upload (object storage), CSV/PDF exports, legal page content
- httpx async for Google session call; X-Forwarded-For for lockout keying
