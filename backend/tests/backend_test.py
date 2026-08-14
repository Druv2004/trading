"""
StableYourShield backend E2E tests
Covers: auth, OTP, dashboard, packages, deposits, returns engine,
withdrawals, admin overview/users/adjustments, RBAC.
"""
import os
import time
import uuid
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://crypto-invest-hub-53.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"

ADMIN_EMAIL = "admin@stableyourshield.com"
ADMIN_PW = "Admin@12345"
DEMO_EMAIL = "john@stableyourshield.com"
DEMO_PW = "Demo@12345"


# ---------------- shared session helpers ----------------
def _client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


def _login(identifier, password):
    r = requests.post(f"{API}/auth/login", json={"identifier": identifier, "password": password}, timeout=30)
    assert r.status_code == 200, f"login failed: {r.status_code} {r.text}"
    return r.json()["token"]


@pytest.fixture(scope="session")
def admin_token():
    return _login(ADMIN_EMAIL, ADMIN_PW)


@pytest.fixture(scope="session")
def demo_token():
    return _login(DEMO_EMAIL, DEMO_PW)


@pytest.fixture
def admin_h(admin_token):
    return {"Authorization": f"Bearer {admin_token}"}


@pytest.fixture
def demo_h(demo_token):
    return {"Authorization": f"Bearer {demo_token}"}


# ---------------- AUTH ----------------
class TestAuth:
    def test_register_new_user(self):
        u = uuid.uuid4().hex[:8]
        payload = {
            "name": f"TEST_{u}", "email": f"test_{u}@sys-test.com",
            "phone": f"+1999{u[:7]}", "password": "Passw0rd!",
            "confirm_password": "Passw0rd!", "accept_terms": True,
        }
        r = requests.post(f"{API}/auth/register", json=payload)
        assert r.status_code == 200, r.text
        data = r.json()
        assert data.get("token")
        assert data["user"]["email"] == payload["email"]
        assert "demo_otp" in data and "email" in data["demo_otp"]
        # duplicate email
        payload2 = dict(payload); payload2["phone"] = f"+1888{u[:7]}"
        r2 = requests.post(f"{API}/auth/register", json=payload2)
        assert r2.status_code == 400
        assert "already registered" in r2.text.lower()
        # duplicate phone
        payload3 = dict(payload); payload3["email"] = f"another_{u}@sys-test.com"
        r3 = requests.post(f"{API}/auth/register", json=payload3)
        assert r3.status_code == 400
        assert "phone" in r3.text.lower()

    def test_login_email_and_phone(self):
        # login by email
        r = requests.post(f"{API}/auth/login", json={"identifier": DEMO_EMAIL, "password": DEMO_PW})
        assert r.status_code == 200
        assert "token" in r.json()
        # login by phone (+15551234567)
        r2 = requests.post(f"{API}/auth/login", json={"identifier": "+15551234567", "password": DEMO_PW})
        assert r2.status_code == 200
        # invalid password
        r3 = requests.post(f"{API}/auth/login", json={"identifier": DEMO_EMAIL, "password": "wrong"})
        assert r3.status_code == 401

    def test_otp_verify(self):
        # register a fresh user, get demo otp, verify email
        u = uuid.uuid4().hex[:8]
        reg = requests.post(f"{API}/auth/register", json={
            "name": f"TEST_otp_{u}", "email": f"otp_{u}@sys-test.com",
            "phone": f"+1777{u[:7]}", "password": "Passw0rd!",
            "confirm_password": "Passw0rd!", "accept_terms": True}).json()
        tok = reg["token"]
        code = reg["demo_otp"]["email"]
        h = {"Authorization": f"Bearer {tok}"}
        # wrong code
        r_bad = requests.post(f"{API}/auth/verify-otp", json={"channel": "email", "code": "000000"}, headers=h)
        assert r_bad.status_code == 400
        # correct
        r_ok = requests.post(f"{API}/auth/verify-otp", json={"channel": "email", "code": code}, headers=h)
        assert r_ok.status_code == 200
        assert r_ok.json().get("email_verified") is True
        # resend
        r_res = requests.post(f"{API}/auth/resend-otp", headers=h)
        assert r_res.status_code == 200
        assert "demo_otp" in r_res.json()


# ---------------- DASHBOARD / PACKAGES ----------------
class TestDashboard:
    def test_dashboard_demo_user(self, demo_h):
        r = requests.get(f"{API}/dashboard", headers=demo_h)
        assert r.status_code == 200
        d = r.json()
        assert d["total_investment"] == 2000, f"expected 2000 got {d['total_investment']}"
        assert d["direct_bonus"] > 0
        assert d["total_team"] == 8
        assert d["rank"] and d["rank"]["name"] == "Bronze"

    def test_earnings_series(self, demo_h):
        r = requests.get(f"{API}/dashboard/earnings-series", headers=demo_h)
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_packages(self):
        r = requests.get(f"{API}/packages")
        assert r.status_code == 200
        pkgs = r.json()
        assert len(pkgs) == 4, f"expected 4 pkgs got {len(pkgs)}"
        names = {p["name"] for p in pkgs}
        assert {"Starter", "Growth", "Premium", "Elite"} <= names


# ---------------- DEPOSITS ----------------
class TestDeposits:
    def test_deposit_flow_and_duplicate_tx(self, demo_h):
        pkgs = requests.get(f"{API}/packages").json()
        starter = next(p for p in pkgs if p["name"] == "Starter")
        # create deposit 1
        d1 = requests.post(f"{API}/deposits", json={
            "package_id": starter["id"], "amount": starter["min_amount"]}, headers=demo_h)
        assert d1.status_code == 200, d1.text
        dep1 = d1.json()["deposit"]
        assert d1.json()["deposit_wallet"]
        # submit tx
        tx_hash = f"TEST_txhash_{uuid.uuid4().hex}"
        s1 = requests.post(f"{API}/deposits/{dep1['id']}/submit-tx",
                           json={"tx_hash": tx_hash}, headers=demo_h)
        assert s1.status_code == 200, s1.text
        # verify -> confirm
        v1 = requests.post(f"{API}/deposits/{dep1['id']}/verify", headers=demo_h)
        assert v1.status_code == 200
        assert v1.json()["status"] == "confirmed"
        # ledger should contain a deposit entry with this ref
        txs = requests.get(f"{API}/transactions", headers=demo_h).json()
        assert any(t["reference"] == dep1["id"] and t["type"] == "deposit" for t in txs)

        # create deposit 2, try duplicate tx
        d2 = requests.post(f"{API}/deposits", json={
            "package_id": starter["id"], "amount": starter["min_amount"]}, headers=demo_h)
        dep2 = d2.json()["deposit"]
        s2 = requests.post(f"{API}/deposits/{dep2['id']}/submit-tx",
                           json={"tx_hash": tx_hash}, headers=demo_h)
        assert s2.status_code == 400
        assert "already been used" in s2.text.lower()


# ---------------- RETURNS ENGINE ----------------
class TestReturns:
    def test_returns_preview_apply_idempotency(self, admin_h):
        # preview
        p = requests.post(f"{API}/admin/returns/preview", json={"rate": 1.0}, headers=admin_h)
        assert p.status_code == 200, p.text
        pv = p.json()
        assert pv["affected_users"] >= 1
        assert pv["total_credit"] >= 0
        # apply for a unique date to avoid clashing with seed
        date = f"2030-01-{int(time.time()) % 28 + 1:02d}"
        a = requests.post(f"{API}/admin/returns/apply",
                          json={"rate": 1.0, "date": date, "note": "TEST"}, headers=admin_h)
        assert a.status_code == 200, a.text
        # idempotency: second apply same date+package should fail
        a2 = requests.post(f"{API}/admin/returns/apply",
                           json={"rate": 1.0, "date": date, "note": "TEST"}, headers=admin_h)
        assert a2.status_code == 400
        assert "already exists" in a2.text.lower()


# ---------------- WITHDRAWALS ----------------
class TestWithdrawals:
    def test_withdrawal_flow(self, demo_h, admin_h):
        # available balance
        dash = requests.get(f"{API}/dashboard", headers=demo_h).json()
        avail = dash["available_balance"]
        assert avail > 20, f"demo user needs available > $20, got {avail}"
        amt = min(25.0, round(avail / 2, 2))
        # over-limit
        over = requests.post(f"{API}/withdrawals", json={
            "amount": avail + 1000, "wallet_address": "TDemoWithdrawAddr123",
            "wallet_confirm": "TDemoWithdrawAddr123"}, headers=demo_h)
        assert over.status_code == 400
        assert "insufficient" in over.text.lower()
        # request valid
        r = requests.post(f"{API}/withdrawals", json={
            "amount": amt, "wallet_address": "TDemoWithdrawAddr123",
            "wallet_confirm": "TDemoWithdrawAddr123"}, headers=demo_h)
        assert r.status_code == 200, r.text
        wid = r.json()["id"]
        # available decreased
        dash2 = requests.get(f"{API}/dashboard", headers=demo_h).json()
        assert dash2["available_balance"] == round(avail - amt, 2), \
            f"{dash2['available_balance']} vs {avail-amt}"
        # admin listing pending
        pend = requests.get(f"{API}/admin/withdrawals?status=pending", headers=admin_h).json()
        assert any(w["id"] == wid for w in pend)
        # approve → process → complete
        for act, extra in [("approve", {}), ("process", {"tx_hash": "TESTtx0xabc"}),
                           ("complete", {"tx_hash": "TESTtx0xabc"})]:
            body = {"action": act, **extra}
            resp = requests.post(f"{API}/admin/withdrawals/{wid}/action", json=body, headers=admin_h)
            assert resp.status_code == 200, f"{act}: {resp.text}"
        # verify ledger has withdrawal entry
        txs = requests.get(f"{API}/transactions?type=withdrawal", headers=demo_h).json()
        assert any(t.get("reference") == "TESTtx0xabc" or "withdrawal" == t["type"] for t in txs)

    def test_withdrawal_cancel_refunds(self, demo_h):
        dash = requests.get(f"{API}/dashboard", headers=demo_h).json()
        avail = dash["available_balance"]
        if avail < 25:
            pytest.skip("insufficient available to test cancel")
        amt = 22.0
        r = requests.post(f"{API}/withdrawals", json={
            "amount": amt, "wallet_address": "TCancelAddr",
            "wallet_confirm": "TCancelAddr"}, headers=demo_h)
        assert r.status_code == 200, r.text
        wid = r.json()["id"]
        after_req = requests.get(f"{API}/dashboard", headers=demo_h).json()["available_balance"]
        # cancel
        c = requests.post(f"{API}/withdrawals/{wid}/cancel", headers=demo_h)
        assert c.status_code == 200
        after_cancel = requests.get(f"{API}/dashboard", headers=demo_h).json()["available_balance"]
        assert round(after_cancel - after_req, 2) == amt


# ---------------- ADMIN ----------------
class TestAdmin:
    def test_overview(self, admin_h):
        r = requests.get(f"{API}/admin/overview", headers=admin_h)
        assert r.status_code == 200
        d = r.json()
        for k in ("total_users", "total_deposits", "pending_withdrawals"):
            assert k in d

    def test_users_search_and_detail(self, admin_h):
        r = requests.get(f"{API}/admin/users", headers=admin_h)
        assert r.status_code == 200
        users = r.json()
        assert len(users) >= 1
        rq = requests.get(f"{API}/admin/users?q=john", headers=admin_h)
        assert rq.status_code == 200
        results = rq.json()
        assert any("john" in (u.get("email") or "").lower() for u in results)
        john = next(u for u in results if u["email"] == DEMO_EMAIL)
        detail = requests.get(f"{API}/admin/users/{john['id']}", headers=admin_h)
        assert detail.status_code == 200
        assert detail.json()["user"]["email"] == DEMO_EMAIL

    def test_adjustment_requires_reason(self, admin_h):
        # find john
        users = requests.get(f"{API}/admin/users?q=john", headers=admin_h).json()
        john = next(u for u in users if u["email"] == DEMO_EMAIL)
        # missing reason
        bad = requests.post(f"{API}/admin/adjustment", json={
            "user_id": john["id"], "amount": 5, "direction": "credit", "reason": ""}, headers=admin_h)
        assert bad.status_code == 400
        # valid
        ok = requests.post(f"{API}/admin/adjustment", json={
            "user_id": john["id"], "amount": 5, "direction": "credit",
            "reason": "TEST admin credit"}, headers=admin_h)
        assert ok.status_code == 200


# ---------------- RBAC ----------------
class TestRBAC:
    def test_normal_user_cannot_access_admin(self, demo_h):
        for path in ("/admin/overview", "/admin/users", "/admin/withdrawals",
                     "/admin/returns/history", "/admin/ledger"):
            r = requests.get(f"{API}{path}", headers=demo_h)
            assert r.status_code == 403, f"{path} expected 403 got {r.status_code}"
