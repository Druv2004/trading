"""
Iteration 2: New endpoints
- OTP resend/verify with demo fallback (Resend/Twilio not configured)
- Deposit on-chain verify demo path (TronGrid/Etherscan not configured)
- Admin CSV/PDF exports + RBAC + validation
- Quick regression: /api/dashboard, /api/admin/overview
"""
import os
import uuid
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://crypto-invest-hub-53.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"

ADMIN_EMAIL = "admin@stableyourshield.com"
ADMIN_PW = "Admin@12345"
DEMO_EMAIL = "john@stableyourshield.com"
DEMO_PW = "Demo@12345"


def _login(identifier, password):
    r = requests.post(f"{API}/auth/login", json={"identifier": identifier, "password": password}, timeout=30)
    assert r.status_code == 200, f"login failed: {r.status_code} {r.text}"
    return r.json()["token"]


@pytest.fixture(scope="module")
def admin_h():
    return {"Authorization": f"Bearer {_login(ADMIN_EMAIL, ADMIN_PW)}"}


@pytest.fixture(scope="module")
def demo_h():
    return {"Authorization": f"Bearer {_login(DEMO_EMAIL, DEMO_PW)}"}


# ------------------ OTP resend + verify (demo fallback) ------------------
class TestOtpDemoFallback:
    def test_register_returns_demo_otp(self):
        u = uuid.uuid4().hex[:8]
        payload = {
            "name": f"TEST_{u}", "email": f"test_{u}@sys-test.com",
            "phone": f"+1888{u[:7]}", "password": "Passw0rd!",
            "confirm_password": "Passw0rd!", "accept_terms": True,
        }
        r = requests.post(f"{API}/auth/register", json=payload, timeout=30)
        assert r.status_code == 200, r.text
        data = r.json()
        assert "token" in data
        assert "demo_otp" in data
        assert data["demo_otp"].get("email") and data["demo_otp"].get("phone"), \
            f"expected demo codes since no keys configured: {data['demo_otp']}"

    def test_resend_otp_returns_demo_codes_and_verify_email(self, demo_h):
        r = requests.post(f"{API}/auth/resend-otp", headers=demo_h, timeout=30)
        assert r.status_code == 200, r.text
        body = r.json()
        assert "demo_otp" in body and "channels" in body
        # No keys configured -> both codes should be present in demo_otp
        assert body["channels"]["email_live"] is False
        assert body["channels"]["sms_live"] is False
        assert body["demo_otp"].get("email"), body
        assert body["demo_otp"].get("phone"), body

        email_code = body["demo_otp"]["email"]
        # verify email OTP
        rv = requests.post(f"{API}/auth/verify-otp",
                           headers=demo_h,
                           json={"channel": "email", "code": email_code}, timeout=30)
        assert rv.status_code == 200, rv.text
        u = rv.json()
        assert u.get("email_verified") is True


# ------------------ Deposit on-chain verify (demo auto-confirm) ------------------
class TestDepositVerifyDemo:
    def test_create_submit_and_verify_deposit_demo_path(self, demo_h):
        # pick a package
        pkgs = requests.get(f"{API}/packages", timeout=30).json()
        assert pkgs, "no packages"
        pkg = pkgs[0]

        # create deposit
        dep_res = requests.post(f"{API}/deposits", headers=demo_h, json={
            "package_id": pkg["id"], "amount": pkg["min_amount"],
            "currency": "USDT", "network": "TRON (TRC20)",
        }, timeout=30)
        assert dep_res.status_code == 200, dep_res.text
        dep = dep_res.json()["deposit"]
        did = dep["id"]

        # submit unique tx hash
        tx_hash = f"TEST_TX_{uuid.uuid4().hex}"
        st = requests.post(f"{API}/deposits/{did}/submit-tx", headers=demo_h,
                           json={"tx_hash": tx_hash}, timeout=30)
        assert st.status_code == 200, st.text

        # verify on-chain (demo path -> confirmed)
        vr = requests.post(f"{API}/deposits/{did}/verify", headers=demo_h, timeout=30)
        assert vr.status_code == 200, vr.text
        v = vr.json()
        assert v.get("status") == "confirmed", v

        # active investment now exists for this deposit
        invs = requests.get(f"{API}/investments", headers=demo_h, timeout=30).json()
        assert any(i.get("deposit_id") == did and i.get("status") == "active" for i in invs), \
            f"investment not activated: {invs}"

        # ledger credited with a deposit entry referencing this deposit id
        txns = requests.get(f"{API}/transactions", headers=demo_h, timeout=30).json()
        assert any((t.get("type") == "deposit" and t.get("reference") == did) for t in txns), \
            "deposit ledger entry missing"

    def test_duplicate_tx_hash_rejected(self, demo_h):
        pkgs = requests.get(f"{API}/packages", timeout=30).json()
        pkg = pkgs[0]

        # Two deposits and one tx hash
        d1 = requests.post(f"{API}/deposits", headers=demo_h, json={
            "package_id": pkg["id"], "amount": pkg["min_amount"],
            "currency": "USDT", "network": "TRON (TRC20)"}, timeout=30).json()["deposit"]
        d2 = requests.post(f"{API}/deposits", headers=demo_h, json={
            "package_id": pkg["id"], "amount": pkg["min_amount"],
            "currency": "USDT", "network": "TRON (TRC20)"}, timeout=30).json()["deposit"]

        tx = f"TEST_DUP_{uuid.uuid4().hex}"
        r1 = requests.post(f"{API}/deposits/{d1['id']}/submit-tx", headers=demo_h,
                           json={"tx_hash": tx}, timeout=30)
        assert r1.status_code == 200
        r2 = requests.post(f"{API}/deposits/{d2['id']}/submit-tx", headers=demo_h,
                           json={"tx_hash": tx}, timeout=30)
        assert r2.status_code == 400, r2.text


# ------------------ Admin exports ------------------
CSV_DATASETS = ["users", "deposits", "withdrawals", "ledger"]


class TestAdminExports:
    @pytest.mark.parametrize("ds", CSV_DATASETS)
    def test_csv_export(self, admin_h, ds):
        r = requests.get(f"{API}/admin/export/{ds}", params={"format": "csv"},
                         headers=admin_h, timeout=60)
        assert r.status_code == 200, r.text
        assert "text/csv" in r.headers.get("content-type", ""), r.headers
        first_line = r.text.splitlines()[0] if r.text else ""
        assert "," in first_line and first_line.split(",")[0], f"bad header: {first_line}"
        if ds == "users":
            assert first_line.lower().startswith("name,email"), first_line

    def test_pdf_export_ledger(self, admin_h):
        r = requests.get(f"{API}/admin/export/ledger", params={"format": "pdf"},
                         headers=admin_h, timeout=60)
        assert r.status_code == 200, r.text[:200]
        assert "application/pdf" in r.headers.get("content-type", ""), r.headers
        assert len(r.content) > 2048, f"pdf too small: {len(r.content)} bytes"
        assert r.content[:4] == b"%PDF", r.content[:8]

    def test_pdf_export_users(self, admin_h):
        r = requests.get(f"{API}/admin/export/users", params={"format": "pdf"},
                         headers=admin_h, timeout=60)
        assert r.status_code == 200
        assert "application/pdf" in r.headers.get("content-type", "")
        assert r.content[:4] == b"%PDF"

    def test_unknown_dataset_400(self, admin_h):
        r = requests.get(f"{API}/admin/export/foobar", params={"format": "csv"},
                         headers=admin_h, timeout=30)
        assert r.status_code == 400, r.text

    def test_bad_format_400(self, admin_h):
        r = requests.get(f"{API}/admin/export/users", params={"format": "xlsx"},
                         headers=admin_h, timeout=30)
        assert r.status_code == 400, r.text

    def test_rbac_non_admin_forbidden(self, demo_h):
        r = requests.get(f"{API}/admin/export/users", params={"format": "csv"},
                         headers=demo_h, timeout=30)
        assert r.status_code == 403, f"expected 403 got {r.status_code}: {r.text}"


# ------------------ Regression ------------------
class TestRegression:
    def test_dashboard_demo_user(self, demo_h):
        r = requests.get(f"{API}/dashboard", headers=demo_h, timeout=30)
        assert r.status_code == 200, r.text
        d = r.json()
        # basic keys exist
        for k in ("total_investment", "available_balance", "total_returns", "total_team"):
            assert k in d, f"missing {k} in {list(d.keys())}"

    def test_admin_overview(self, admin_h):
        r = requests.get(f"{API}/admin/overview", headers=admin_h, timeout=30)
        assert r.status_code == 200, r.text
        j = r.json()
        assert isinstance(j, dict) and len(j) > 0
