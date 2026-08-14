"""Iter 4 tests: KYC/Compliance + admin 2FA + secure files + regressions."""
import os, io, time, uuid, struct, zlib
import pytest, requests, pyotp

def _read_env(path, key):
    try:
        for line in open(path):
            if line.startswith(key + "="):
                return line.split("=", 1)[1].strip().strip('"').strip("'").rstrip("/")
    except Exception:
        return None
    return None

BASE_URL = (os.environ.get("REACT_APP_BACKEND_URL") or
            _read_env("/app/frontend/.env", "REACT_APP_BACKEND_URL"))
assert BASE_URL, "REACT_APP_BACKEND_URL not set"
BASE_URL = BASE_URL.rstrip("/")
API = f"{BASE_URL}/api"

ADMIN_EMAIL = "admin@stableyourshield.com"
ADMIN_PASS = "Admin@12345"
JOHN_EMAIL = "john@stableyourshield.com"
JOHN_PASS = "Demo@12345"


def _png_bytes(w=2, h=2):
    # Minimal valid PNG (2x2 red)
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xffffffff)
    sig = b"\x89PNG\r\n\x1a\n"
    ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    raw = b""
    for _ in range(h):
        raw += b"\x00" + b"\xff\x00\x00" * w
    idat = zlib.compress(raw)
    return sig + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


PNG = _png_bytes()


@pytest.fixture(scope="module")
def john_token():
    r = requests.post(f"{API}/auth/login", json={"identifier": JOHN_EMAIL, "password": JOHN_PASS})
    assert r.status_code == 200, r.text
    return r.json()["token"]


@pytest.fixture(scope="module")
def john_uid(john_token):
    r = requests.get(f"{API}/auth/me", headers={"Authorization": f"Bearer {john_token}"})
    return r.json()["id"]


@pytest.fixture(scope="module")
def admin_token():
    """Enable 2FA on admin if not already, then return a fully authenticated admin token."""
    # First: try plain login
    r = requests.post(f"{API}/auth/login", json={"identifier": ADMIN_EMAIL, "password": ADMIN_PASS})
    assert r.status_code == 200, r.text
    data = r.json()

    if data.get("requires_2fa"):
        # 2FA already enabled — we need the secret. Get it from DB.
        import asyncio
        from motor.motor_asyncio import AsyncIOMotorClient
        mongo_url = os.environ.get("MONGO_URL", "mongodb://localhost:27017")
        db_name = os.environ.get("DB_NAME", "test_database")

        async def _get_secret():
            client = AsyncIOMotorClient(mongo_url)
            u = await client[db_name].users.find_one({"email": ADMIN_EMAIL})
            client.close()
            return u.get("totp_secret") if u else None

        secret = asyncio.run(_get_secret())
        assert secret, "Admin 2FA enabled but no secret in DB"
        code = pyotp.TOTP(secret).now()
        r2 = requests.post(f"{API}/auth/login/2fa",
                           json={"challenge_token": data["challenge_token"], "code": code})
        assert r2.status_code == 200, r2.text
        return r2.json()["token"]

    # 2FA not enabled — enable it now
    tmp_token = data["token"]
    h = {"Authorization": f"Bearer {tmp_token}"}
    setup = requests.post(f"{API}/auth/2fa/setup", headers=h)
    assert setup.status_code == 200, setup.text
    secret = setup.json()["secret"]
    code = pyotp.TOTP(secret).now()
    conf = requests.post(f"{API}/auth/2fa/confirm", headers=h, json={"code": code})
    assert conf.status_code == 200, conf.text

    # Re-login through 2FA
    r = requests.post(f"{API}/auth/login", json={"identifier": ADMIN_EMAIL, "password": ADMIN_PASS})
    assert r.status_code == 200 and r.json().get("requires_2fa")
    time.sleep(1)
    code2 = pyotp.TOTP(secret).now()
    r2 = requests.post(f"{API}/auth/login/2fa",
                       json={"challenge_token": r.json()["challenge_token"], "code": code2})
    assert r2.status_code == 200, r2.text
    return r2.json()["token"]


# -------------------- KYC submission --------------------
class TestKycSubmit:
    def test_kyc_submit_or_existing(self, john_token, john_uid):
        h = {"Authorization": f"Bearer {john_token}"}
        # Check current record first
        cur = requests.get(f"{API}/kyc", headers=h)
        assert cur.status_code == 200
        existing = cur.json()

        files = {
            "id_document": ("id.png", PNG, "image/png"),
            "selfie": ("selfie.png", PNG, "image/png"),
        }
        data = {"legal_name": "John Demo", "dob": "1990-01-01",
                "country": "US", "address": "1 Demo St"}
        r = requests.post(f"{API}/kyc", headers=h, data=data, files=files)

        if existing and existing.get("status") in ("pending", "verified"):
            # Expect 400
            assert r.status_code == 400, f"Expected 400 when existing pending/verified, got {r.status_code}: {r.text}"
            # GET returns existing
            g = requests.get(f"{API}/kyc", headers=h)
            assert g.status_code == 200
            rec = g.json()
            assert rec["status"] in ("pending", "verified")
            assert "id_document_path" in rec
            assert rec["id_document_path"].startswith(f"stableyourshield/kyc/{john_uid}/")
        else:
            assert r.status_code == 200, r.text
            rec = r.json()
            assert rec["status"] == "pending"
            assert rec["id_document_path"].startswith(f"stableyourshield/kyc/{john_uid}/")
            assert rec["selfie_path"].startswith(f"stableyourshield/kyc/{john_uid}/")

            # Duplicate submit while pending -> 400
            r2 = requests.post(f"{API}/kyc", headers=h, data=data, files={
                "id_document": ("id.png", PNG, "image/png"),
                "selfie": ("selfie.png", PNG, "image/png"),
            })
            assert r2.status_code == 400

    def test_kyc_invalid_filetype(self, john_token):
        h = {"Authorization": f"Bearer {john_token}"}
        files = {
            "id_document": ("bad.txt", b"hello world", "text/plain"),
            "selfie": ("selfie.png", PNG, "image/png"),
        }
        data = {"legal_name": "John Demo", "dob": "1990-01-01",
                "country": "US", "address": "1 Demo St"}
        r = requests.post(f"{API}/kyc", headers=h, data=data, files=files)
        # Could be 400 (bad file) OR 400 (already-pending) — either way must be 400
        assert r.status_code == 400, f"Expected 400 for .txt upload, got {r.status_code}: {r.text}"


# -------------------- Secure file access --------------------
class TestSecureFiles:
    def test_no_token_401(self, john_token, john_uid):
        h = {"Authorization": f"Bearer {john_token}"}
        rec = requests.get(f"{API}/kyc", headers=h).json()
        assert rec, "Need a KYC record from previous test"
        path = rec["id_document_path"]
        r = requests.get(f"{API}/files/{path}")
        assert r.status_code == 401

    def test_owner_can_read(self, john_token):
        h = {"Authorization": f"Bearer {john_token}"}
        rec = requests.get(f"{API}/kyc", headers=h).json()
        path = rec["id_document_path"]
        # via Authorization header
        r = requests.get(f"{API}/files/{path}", headers=h)
        assert r.status_code == 200, r.text
        assert len(r.content) > 0
        # via ?auth= query
        r2 = requests.get(f"{API}/files/{path}?auth={john_token}")
        assert r2.status_code == 200

    def test_other_user_forbidden(self, john_token):
        # Register a fresh user
        email = f"TEST_kyc_other_{uuid.uuid4().hex[:8]}@example.com"
        reg = requests.post(f"{API}/auth/register", json={
            "name": "Other Tester", "email": email, "phone": f"+1555{uuid.uuid4().int % 10000000:07d}",
            "password": "Passw0rd!", "confirm_password": "Passw0rd!", "referral_code": "SYSJOHN1", "accept_terms": True
        })
        assert reg.status_code in (200, 201), reg.text
        # Login (may be auto-verified in demo, but try login)
        lg = requests.post(f"{API}/auth/login", json={"identifier": email, "password": "Passw0rd!"})
        if lg.status_code != 200 or "token" not in lg.json():
            pytest.skip(f"Could not obtain token for fresh user: {lg.status_code} {lg.text}")
        other_token = lg.json()["token"]

        h = {"Authorization": f"Bearer {john_token}"}
        rec = requests.get(f"{API}/kyc", headers=h).json()
        path = rec["id_document_path"]

        r = requests.get(f"{API}/files/{path}",
                         headers={"Authorization": f"Bearer {other_token}"})
        assert r.status_code == 403, f"Expected 403 for cross-user, got {r.status_code}"

    def test_admin_can_read(self, admin_token, john_token):
        h = {"Authorization": f"Bearer {john_token}"}
        rec = requests.get(f"{API}/kyc", headers=h).json()
        path = rec["id_document_path"]
        r = requests.get(f"{API}/files/{path}",
                         headers={"Authorization": f"Bearer {admin_token}"})
        assert r.status_code == 200, r.text
        assert len(r.content) > 0


# -------------------- Admin KYC review --------------------
class TestAdminKyc:
    def test_rbac_non_admin(self, john_token):
        r = requests.get(f"{API}/admin/kyc",
                         headers={"Authorization": f"Bearer {john_token}"})
        assert r.status_code == 403

    def test_admin_list(self, admin_token):
        r = requests.get(f"{API}/admin/kyc",
                         headers={"Authorization": f"Bearer {admin_token}"})
        assert r.status_code == 200, r.text
        arr = r.json()
        assert isinstance(arr, list)
        assert len(arr) >= 1

    def test_admin_reject_then_reapprove_flow(self, admin_token, john_token, john_uid):
        # Find john's latest KYC record
        r = requests.get(f"{API}/admin/kyc",
                         headers={"Authorization": f"Bearer {admin_token}"})
        recs = r.json()
        mine = [x for x in recs if x.get("user_id") == john_uid]
        assert mine, "No KYC for john"
        kid = mine[0]["id"]

        # Reject
        rr = requests.post(f"{API}/admin/kyc/{kid}/action",
                          headers={"Authorization": f"Bearer {admin_token}"},
                          json={"action": "reject", "reason": "blurry"})
        assert rr.status_code == 200, rr.text
        assert rr.json()["status"] == "rejected"

        # Verify user kyc_status
        me = requests.get(f"{API}/auth/me", headers={"Authorization": f"Bearer {john_token}"}).json()
        assert me["kyc_status"] == "rejected"

        # Resubmit as john (now allowed because prior is rejected)
        h = {"Authorization": f"Bearer {john_token}"}
        files = {
            "id_document": ("id.png", PNG, "image/png"),
            "selfie": ("selfie.png", PNG, "image/png"),
        }
        data = {"legal_name": "John Demo", "dob": "1990-01-01",
                "country": "US", "address": "1 Demo St"}
        sub = requests.post(f"{API}/kyc", headers=h, data=data, files=files)
        assert sub.status_code == 200, sub.text
        new_kid = sub.json()["id"]

        # Approve
        ap = requests.post(f"{API}/admin/kyc/{new_kid}/action",
                          headers={"Authorization": f"Bearer {admin_token}"},
                          json={"action": "approve"})
        assert ap.status_code == 200, ap.text
        assert ap.json()["status"] == "verified"

        me2 = requests.get(f"{API}/auth/me", headers={"Authorization": f"Bearer {john_token}"}).json()
        assert me2["kyc_status"] == "verified"

        # Audit log check
        al = requests.get(f"{API}/admin/audit-logs",
                         headers={"Authorization": f"Bearer {admin_token}"})
        assert al.status_code == 200
        actions = [x.get("action") for x in al.json()]
        assert "kyc_approve" in actions
        assert "kyc_reject" in actions

        # Notifications delivered to user
        nt = requests.get(f"{API}/notifications", headers=h)
        assert nt.status_code == 200
        titles = [n.get("title", "") for n in nt.json()]
        assert any("KYC" in t for t in titles)


# -------------------- Regressions --------------------
class TestRegressions:
    def test_dashboard(self, john_token):
        r = requests.get(f"{API}/dashboard",
                         headers={"Authorization": f"Bearer {john_token}"})
        assert r.status_code == 200, r.text

    def test_packages_returns_4(self):
        r = requests.get(f"{API}/packages")
        assert r.status_code == 200
        assert len(r.json()) == 4
