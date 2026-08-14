from dotenv import load_dotenv
from pathlib import Path
ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

import os
import jwt
import bcrypt
import random
import string
import secrets
import logging
import asyncio
import csv
import io
import requests
import httpx
from decimal import Decimal
from datetime import datetime, timezone, timedelta
from typing import List, Optional, Annotated, Any
from fastapi import FastAPI, APIRouter, Request, HTTPException, Depends, UploadFile, File, Form, Header, Query
from fastapi.responses import StreamingResponse, Response
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, EmailStr, BeforeValidator, ConfigDict
from bson import ObjectId

# ----------------------------------------------------------------------------
# Setup
# ----------------------------------------------------------------------------
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

JWT_SECRET = os.environ['JWT_SECRET']
JWT_ALGORITHM = "HS256"

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger("sys")

app = FastAPI(title="StableYourShield API")
api = APIRouter(prefix="/api")

PyObjectId = Annotated[str, BeforeValidator(str)]


# ----------------------------------------------------------------------------
# Object storage (KYC documents)
# ----------------------------------------------------------------------------
STORAGE_BASE = (os.environ.get("INTEGRATION_PROXY_URL") or "").strip() or "https://integrations.emergentagent.com"
STORAGE_URL = STORAGE_BASE.rstrip("/") + "/objstore/api/v1/storage"
EMERGENT_KEY = os.environ.get("EMERGENT_LLM_KEY")
APP_NAME = "stableyourshield"
storage_key = None


def init_storage(force=False):
    global storage_key
    if storage_key and not force:
        return storage_key
    resp = requests.post(f"{STORAGE_URL}/init", json={"emergent_key": EMERGENT_KEY}, timeout=30)
    resp.raise_for_status()
    storage_key = resp.json()["storage_key"]
    return storage_key


def put_object(path, data, content_type):
    key = init_storage()
    resp = requests.put(f"{STORAGE_URL}/objects/{path}",
                        headers={"X-Storage-Key": key, "Content-Type": content_type},
                        data=data, timeout=120)
    if resp.status_code == 404:
        key = init_storage(force=True)
        resp = requests.put(f"{STORAGE_URL}/objects/{path}",
                            headers={"X-Storage-Key": key, "Content-Type": content_type},
                            data=data, timeout=120)
    resp.raise_for_status()
    return resp.json()


def get_object(path):
    key = init_storage()
    resp = requests.get(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": key}, timeout=60)
    if resp.status_code == 404:
        key = init_storage(force=True)
        resp = requests.get(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": key}, timeout=60)
    resp.raise_for_status()
    return resp.content, resp.headers.get("Content-Type", "application/octet-stream")


def now_utc():
    return datetime.now(timezone.utc)


def money(x) -> float:
    return round(float(x or 0), 2)


def oid(v):
    try:
        return ObjectId(v)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid id")


def clean(doc):
    """Convert a mongo doc to JSON-safe dict."""
    if doc is None:
        return None
    d = dict(doc)
    if "_id" in d:
        d["id"] = str(d.pop("_id"))
    for k, v in list(d.items()):
        if isinstance(v, ObjectId):
            d[k] = str(v)
        elif isinstance(v, datetime):
            d[k] = v.isoformat()
    d.pop("password_hash", None)
    d.pop("totp_secret", None)
    d.pop("totp_pending_secret", None)
    return d


# ----------------------------------------------------------------------------
# Auth helpers
# ----------------------------------------------------------------------------
def hash_password(p: str) -> str:
    return bcrypt.hashpw(p.encode(), bcrypt.gensalt()).decode()


def verify_password(p: str, h: str) -> bool:
    try:
        return bcrypt.checkpw(p.encode(), h.encode())
    except Exception:
        return False


def create_token(user_id: str, role: str) -> str:
    payload = {"sub": user_id, "role": role, "type": "access",
               "exp": now_utc() + timedelta(days=7)}
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def create_challenge_token(user_id: str) -> str:
    payload = {"sub": user_id, "type": "2fa_challenge",
               "exp": now_utc() + timedelta(minutes=5)}
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


import pyotp


async def get_current_user(request: Request) -> dict:
    token = request.cookies.get("access_token")
    if not token:
        auth = request.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            token = auth[7:]
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        user = await db.users.find_one({"_id": ObjectId(payload["sub"])})
        if not user:
            raise HTTPException(status_code=401, detail="User not found")
        return user
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Session expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid session")


async def require_active(request: Request) -> dict:
    user = await get_current_user(request)
    if user.get("status") == "blocked":
        raise HTTPException(status_code=403, detail="Account blocked")
    return user


async def require_admin(request: Request) -> dict:
    user = await get_current_user(request)
    if not is_admin_role(user.get("role")):
        raise HTTPException(status_code=403, detail="Admin access required")
    if not user.get("two_fa"):
        raise HTTPException(status_code=403, detail="ADMIN_2FA_REQUIRED")
    return user


def gen_ref_code():
    return "SYS" + ''.join(random.choices(string.ascii_uppercase + string.digits, k=6))


def gen_otp():
    return ''.join(random.choices(string.digits, k=6))


import hashlib


def gen_backup_codes(n=10):
    return [f"{secrets.token_hex(2)}-{secrets.token_hex(2)}".upper() for _ in range(n)]


def hash_code(code):
    return hashlib.sha256(code.strip().upper().encode()).hexdigest()


def is_admin_role(role):
    return role in ("admin", "super_admin", "finance_admin", "support_admin", "compliance_admin", "analyst")


# ----------------------------------------------------------------------------
# Ledger (the ONLY way balances change)
# ----------------------------------------------------------------------------
BUCKET_MAP = {
    "deposit": "total_invested",
    "return_credit": "total_returns",
    "direct_lead_bonus": "direct_bonus",
    "team_bonus": "team_income",
    "royalty": "royalty_income",
    "rank_reward": "rank_rewards",
    "withdrawal": "total_withdrawn",
    "admin_adjustment": None,
}
# entry types that increase available balance
CREDIT_TO_AVAILABLE = {"return_credit", "direct_lead_bonus", "team_bonus", "royalty", "rank_reward", "admin_credit"}


async def get_wallet(user_id):
    w = await db.wallets.find_one({"user_id": user_id})
    if not w:
        w = {"user_id": user_id, "available": 0.0, "reserved": 0.0, "total_invested": 0.0,
             "total_returns": 0.0, "direct_bonus": 0.0, "team_income": 0.0,
             "royalty_income": 0.0, "rank_rewards": 0.0, "total_withdrawn": 0.0}
        await db.wallets.insert_one(w)
    return w


async def post_ledger(user_id: str, entry_type: str, amount: float, reason: str,
                      created_by: str = "system", reference: str = None,
                      affect_available: bool = True, meta: dict = None):
    """Immutable ledger entry + atomic wallet update. Returns ledger doc."""
    amount = money(amount)
    w = await get_wallet(user_id)
    prev = money(w.get("available"))
    inc = {}
    new_available = prev
    if entry_type == "withdrawal":
        # debit from reserved (already reserved at request time)
        new_available = prev
        inc["total_withdrawn"] = amount
    elif entry_type == "deposit":
        inc["total_invested"] = amount
        # deposits fund investments, not withdrawable directly
    elif entry_type in CREDIT_TO_AVAILABLE and affect_available:
        new_available = money(prev + amount)
        inc["available"] = amount
        bucket = BUCKET_MAP.get(entry_type)
        if bucket:
            inc[bucket] = amount
    elif entry_type == "admin_debit":
        new_available = money(prev - amount)
        inc["available"] = -amount
    if inc:
        await db.wallets.update_one({"user_id": user_id}, {"$inc": inc})
    doc = {
        "user_id": user_id, "type": entry_type, "amount": amount,
        "previous_balance": prev, "new_balance": new_available,
        "reference": reference, "created_by": created_by, "reason": reason,
        "meta": meta or {}, "created_at": now_utc(),
    }
    res = await db.ledger.insert_one(doc)
    doc["_id"] = res.inserted_id
    return doc


async def notify(user_id, title, message, ntype="info"):
    await db.notifications.insert_one({
        "user_id": user_id, "title": title, "message": message, "type": ntype,
        "read": False, "created_at": now_utc()})


# ----------------------------------------------------------------------------
# OTP delivery (Resend email + Twilio SMS) with demo fallback
# ----------------------------------------------------------------------------
def email_configured():
    return bool(os.environ.get("RESEND_API_KEY"))


def sms_configured():
    return all(os.environ.get(k) for k in ("TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_PHONE_NUMBER"))


async def send_email_otp(to_email, code):
    if not email_configured():
        return False
    try:
        import resend
        resend.api_key = os.environ["RESEND_API_KEY"]
        html = f"""
        <div style="font-family:Arial,sans-serif;max-width:480px;margin:auto">
          <h2 style="color:#2563EB">StableYourShield verification</h2>
          <p>Your email verification code is:</p>
          <p style="font-size:32px;font-weight:bold;letter-spacing:6px;color:#0B1120">{code}</p>
          <p style="color:#64748B;font-size:13px">This code expires in 10 minutes. If you did not request it, ignore this email.</p>
        </div>"""
        params = {"from": os.environ.get("SENDER_EMAIL", "onboarding@resend.dev"),
                  "to": [to_email], "subject": "Your StableYourShield verification code", "html": html}
        await asyncio.to_thread(resend.Emails.send, params)
        return True
    except Exception as e:
        logger.error(f"Resend email failed: {e}")
        return False


async def send_email(to_email, subject, html):
    if not email_configured() or not to_email:
        return False
    try:
        import resend
        resend.api_key = os.environ["RESEND_API_KEY"]
        params = {"from": os.environ.get("SENDER_EMAIL", "onboarding@resend.dev"),
                  "to": [to_email], "subject": subject, "html": html}
        await asyncio.to_thread(resend.Emails.send, params)
        return True
    except Exception as e:
        logger.error(f"Resend email failed: {e}")
        return False



async def send_sms_otp(to_phone, code):
    if not sms_configured():
        return False
    try:
        from twilio.rest import Client as TwilioClient
        tclient = TwilioClient(os.environ["TWILIO_ACCOUNT_SID"], os.environ["TWILIO_AUTH_TOKEN"])
        await asyncio.to_thread(
            lambda: tclient.messages.create(
                body=f"Your StableYourShield verification code is {code}. It expires in 10 minutes.",
                from_=os.environ["TWILIO_PHONE_NUMBER"], to=to_phone))
        return True
    except Exception as e:
        logger.error(f"Twilio SMS failed: {e}")
        return False


async def dispatch_otps(user, email_code, phone_code):
    """Send OTPs via real channels when configured. Codes are ONLY returned (demo mode)
    for a channel that is NOT configured. If a channel is configured but sending fails,
    the code is never leaked to the client."""
    demo = {}
    # email
    if user.get("email"):
        if email_configured():
            await send_email_otp(user["email"], email_code)  # live: never leak code
        else:
            demo["email"] = email_code
    # phone
    if user.get("phone"):
        if sms_configured():
            await send_sms_otp(user["phone"], phone_code)
        else:
            demo["phone"] = phone_code
    return demo


# ----------------------------------------------------------------------------
# On-chain deposit verification (TronGrid / Etherscan) with demo fallback
# ----------------------------------------------------------------------------
def chain_configured(network):
    n = (network or "").lower()
    if "tron" in n or "trc" in n:
        return bool(os.environ.get("TRONGRID_API_KEY"))
    if "eth" in n or "erc" in n:
        return bool(os.environ.get("ETHERSCAN_API_KEY"))
    return False


async def verify_tron_tx(tx_hash, destination, expected_amount, token="USDT"):
    key = os.environ["TRONGRID_API_KEY"]
    base = "https://api.trongrid.io"
    contract = os.environ.get("TRON_USDT_CONTRACT", "").lower()
    headers = {"TRON-PRO-API-KEY": key}
    min_conf = int(os.environ.get("MIN_CONFIRMATIONS", "12"))
    async with httpx.AsyncClient(timeout=15) as c:
        er = await c.get(f"{base}/v1/transactions/{tx_hash}/events", params={"only_confirmed": "true"}, headers=headers)
        events = er.json().get("data", [])
        matched = None
        for e in events:
            r = e.get("result", {})
            if (e.get("event_name") == "Transfer" and e.get("contract_address", "").lower() == contract):
                matched = (e, r)
                break
        if not matched:
            return {"valid": False, "status": "under_review", "reason": "No matching TRC20 transfer found"}
        e, r = matched
        amount = Decimal(int(r.get("value", 0))) / Decimal(10 ** 6)
        block = int(e.get("block_number", 0))
        br = await c.post(f"{base}/walletsolidity/getnowblock", json={}, headers=headers)
        latest = int(br.json()["block_header"]["raw_data"]["number"])
        conf = max(0, latest - block + 1)
        ok = amount >= Decimal(str(expected_amount)) and conf >= min_conf
        return {"valid": ok, "status": "confirmed" if ok else "confirming",
                "received_amount": float(amount), "block_number": block, "confirmations": conf,
                "sender_address": str(r.get("from", ""))}


async def verify_eth_tx(tx_hash, destination, expected_amount, token="USDT"):
    key = os.environ["ETHERSCAN_API_KEY"]
    contract = (os.environ.get(f"ETH_{token}_CONTRACT", "")).lower()
    base = "https://api.etherscan.io/v2/api"
    common = {"chainid": os.environ.get("ETHERSCAN_CHAIN_ID", "1"), "apikey": key}
    min_conf = int(os.environ.get("MIN_CONFIRMATIONS", "12"))
    async with httpx.AsyncClient(timeout=15) as c:
        p = {**common, "module": "account", "action": "tokentx", "address": destination,
             "contractaddress": contract, "page": 1, "offset": 100, "sort": "desc"}
        rows = (await c.get(base, params=p)).json().get("result", [])
        row = next((x for x in rows if x.get("hash", "").lower() == tx_hash.lower()), None)
        if not row:
            return {"valid": False, "status": "under_review", "reason": "Transfer not found on Etherscan"}
        dec = int(row.get("tokenDecimal", 6))
        amount = Decimal(row["value"]) / Decimal(10 ** dec)
        conf = int(row.get("confirmations", 0))
        ok = amount >= Decimal(str(expected_amount)) and conf >= min_conf
        return {"valid": ok, "status": "confirmed" if ok else "confirming",
                "received_amount": float(amount), "block_number": int(row.get("blockNumber", 0)),
                "confirmations": conf, "sender_address": row.get("from", "")}


async def verify_deposit_chain(dep):
    """Returns dict with valid/status. Uses real chain APIs when configured, else demo auto-confirm."""
    network = dep.get("network", "")
    if not chain_configured(network):
        return {"valid": True, "status": "confirmed", "received_amount": dep["amount"],
                "block_number": None, "confirmations": 20, "sender_address": "", "demo": True}
    try:
        if "tron" in network.lower() or "trc" in network.lower():
            return await verify_tron_tx(dep["tx_hash"], dep["destination_address"], dep["amount"], dep.get("currency", "USDT"))
        return await verify_eth_tx(dep["tx_hash"], dep["destination_address"], dep["amount"], dep.get("currency", "USDT"))
    except Exception as e:
        logger.error(f"Chain verify error: {e}")
        return {"valid": False, "status": "under_review", "reason": "Verification service error"}



async def audit(admin, action, target="", old=None, new=None, ip=""):
    await db.audit_logs.insert_one({
        "admin_id": str(admin["_id"]), "admin_name": admin.get("name"),
        "action": action, "target": target, "old_value": old, "new_value": new,
        "ip": ip, "created_at": now_utc()})


# ----------------------------------------------------------------------------
# Referral / team helpers
# ----------------------------------------------------------------------------
async def get_downline_ids(user_id, max_level=15):
    """BFS through referral tree. Returns list of (user_id, level)."""
    result = []
    current = [str(user_id)]
    level = 1
    while current and level <= max_level:
        members = await db.users.find({"sponsor_id": {"$in": current}}).to_list(5000)
        if not members:
            break
        ids = [str(m["_id"]) for m in members]
        for i in ids:
            result.append((i, level))
        current = ids
        level += 1
    return result


async def team_size(user_id):
    return len(await get_downline_ids(user_id))


# ----------------------------------------------------------------------------
# Models
# ----------------------------------------------------------------------------
class RegisterIn(BaseModel):
    name: str
    email: EmailStr
    phone: str
    password: str
    confirm_password: str
    referral_code: Optional[str] = None
    accept_terms: bool = False


class LoginIn(BaseModel):
    identifier: str  # email or phone
    password: str


class OtpVerifyIn(BaseModel):
    channel: str  # email | phone
    code: str


class PackageIn(BaseModel):
    name: str
    min_amount: float
    max_amount: float
    duration_days: int
    return_rate: float
    description: str = ""
    terms: str = ""
    status: str = "active"


class DepositIn(BaseModel):
    package_id: str
    amount: float
    currency: str = "USDT"
    network: str = "TRON (TRC20)"


class TxSubmitIn(BaseModel):
    tx_hash: str


class WithdrawIn(BaseModel):
    amount: float
    currency: str = "USDT"
    network: str = "TRON (TRC20)"
    wallet_address: str
    wallet_confirm: str


class ReturnApplyIn(BaseModel):
    rate: float
    package_id: Optional[str] = None  # None = global (all active)
    date: Optional[str] = None
    note: str = ""


class TicketIn(BaseModel):
    category: str
    subject: str
    message: str


class TicketReplyIn(BaseModel):
    message: str


class AdjustmentIn(BaseModel):
    user_id: str
    amount: float
    direction: str  # credit | debit
    reason: str
    reference: str = ""


class SettingsIn(BaseModel):
    data: dict


# ----------------------------------------------------------------------------
# AUTH ROUTES
# ----------------------------------------------------------------------------
@api.post("/auth/register")
async def register(body: RegisterIn):
    if body.password != body.confirm_password:
        raise HTTPException(400, "Passwords do not match")
    if len(body.password) < 6:
        raise HTTPException(400, "Password must be at least 6 characters")
    if not body.accept_terms:
        raise HTTPException(400, "You must accept the Terms & Conditions")
    email = body.email.lower().strip()
    phone = body.phone.strip()
    if await db.users.find_one({"email": email}):
        raise HTTPException(400, "This email is already registered.")
    if await db.users.find_one({"phone": phone}):
        raise HTTPException(400, "This phone number is already associated with an account.")
    sponsor_id = None
    if body.referral_code:
        sp = await db.users.find_one({"referral_code": body.referral_code.strip().upper()})
        if sp:
            sponsor_id = str(sp["_id"])
    doc = {
        "name": body.name.strip(), "email": email, "phone": phone,
        "password_hash": hash_password(body.password), "role": "user",
        "referral_code": gen_ref_code(), "sponsor_id": sponsor_id,
        "email_verified": False, "phone_verified": False,
        "status": "unverified", "kyc_status": "not_submitted",
        "wallet_address": "", "avatar": "", "two_fa": False,
        "created_at": now_utc(), "last_login": None,
    }
    res = await db.users.insert_one(doc)
    uid = str(res.inserted_id)
    await get_wallet(uid)
    # generate OTPs and dispatch via real channels when configured
    email_otp, phone_otp = gen_otp(), gen_otp()
    await db.otps.insert_one({"user_id": uid, "email_code": email_otp, "phone_code": phone_otp,
                              "expires_at": now_utc() + timedelta(minutes=10)})
    await notify(uid, "Welcome to StableYourShield", "Please verify your email and phone to activate your account.", "info")
    user = await db.users.find_one({"_id": res.inserted_id})
    demo = await dispatch_otps(user, email_otp, phone_otp)
    token = create_token(uid, "user")
    return {"token": token, "user": clean(user), "demo_otp": demo}


@api.post("/auth/login")
async def login(body: LoginIn, request: Request):
    ident = body.identifier.lower().strip()
    ip = request.client.host if request.client else "?"
    key = f"{ip}:{ident}"
    att = await db.login_attempts.find_one({"identifier": key})
    if att and att.get("count", 0) >= 5 and att.get("until") and att["until"] > now_utc():
        raise HTTPException(429, "Too many attempts. Try again in a few minutes.")
    user = await db.users.find_one({"$or": [{"email": ident}, {"phone": body.identifier.strip()}]})
    if not user or not verify_password(body.password, user["password_hash"]):
        await db.login_attempts.update_one({"identifier": key},
            {"$inc": {"count": 1}, "$set": {"until": now_utc() + timedelta(minutes=15)}}, upsert=True)
        raise HTTPException(401, "Invalid credentials")
    if user.get("status") == "blocked":
        raise HTTPException(403, "Your account has been blocked. Contact support.")
    await db.login_attempts.delete_one({"identifier": key})
    if user.get("two_fa"):
        return {"requires_2fa": True, "challenge_token": create_challenge_token(str(user["_id"]))}
    return await _finalize_login(user, request, ip)


async def _finalize_login(user, request, ip):
    uid = str(user["_id"])
    device = request.headers.get("User-Agent", "Unknown")[:120]
    # new-device / new-location detection BEFORE recording this session
    seen = await db.sessions.find_one({"user_id": uid, "$or": [{"ip": ip}, {"device": device}]})
    is_new = seen is None
    await db.users.update_one({"_id": user["_id"]}, {"$set": {"last_login": now_utc()}})
    await db.sessions.insert_one({"user_id": uid, "ip": ip, "device": device, "created_at": now_utc()})
    if is_new:
        await send_login_alert(user, ip, device)
    token = create_token(uid, user["role"])
    return {"token": token, "user": clean(user)}


async def send_login_alert(user, ip, device):
    when = now_utc().strftime("%Y-%m-%d %H:%M UTC")
    await notify(str(user["_id"]), "New sign-in detected",
                 f"A new device or location signed in to your account on {when} (IP {ip}). If this wasn't you, secure your account and contact support.", "warning")
    html = f"""
    <div style="font-family:Arial,sans-serif;max-width:480px;margin:auto">
      <h2 style="color:#2563EB">New sign-in to StableYourShield</h2>
      <p>Hi {user.get('name','')},</p>
      <p>We detected a sign-in from a new device or location:</p>
      <ul style="color:#334155;font-size:14px">
        <li><b>Time:</b> {when}</li>
        <li><b>IP address:</b> {ip}</li>
        <li><b>Device:</b> {device}</li>
      </ul>
      <p style="color:#64748B;font-size:13px">If this was you, no action is needed. If not, change your password and enable two-factor authentication immediately.</p>
    </div>"""
    await send_email(user.get("email"), "New sign-in to your StableYourShield account", html)


class TotpIn(BaseModel):
    code: str


@api.post("/auth/login/2fa")
async def login_2fa(request: Request):
    body = await request.json()
    challenge = body.get("challenge_token", "")
    code = str(body.get("code", "")).strip()
    try:
        payload = jwt.decode(challenge, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        if payload.get("type") != "2fa_challenge":
            raise HTTPException(401, "Invalid 2FA challenge")
    except jwt.InvalidTokenError:
        raise HTTPException(401, "2FA challenge expired. Please log in again.")
    user = await db.users.find_one({"_id": ObjectId(payload["sub"]), "two_fa": True})
    if not user:
        raise HTTPException(401, "Invalid 2FA challenge")
    ok = pyotp.TOTP(user["totp_secret"]).verify(code, valid_window=1)
    used_backup = False
    if not ok:
        # try backup codes (one-time)
        target = hash_code(code)
        codes = user.get("backup_codes", [])
        for bc in codes:
            if bc.get("hash") == target and not bc.get("used"):
                ok = True
                used_backup = True
                break
        if used_backup:
            await db.users.update_one(
                {"_id": user["_id"], "backup_codes.hash": target},
                {"$set": {"backup_codes.$.used": True}})
    if not ok:
        raise HTTPException(401, "Invalid authenticator or backup code")
    ip = request.client.host if request.client else "?"
    result = await _finalize_login(user, request, ip)
    if used_backup:
        remaining = len([c for c in (await db.users.find_one({"_id": user["_id"]})).get("backup_codes", []) if not c.get("used")])
        await notify(str(user["_id"]), "Backup code used",
                     f"A one-time backup code was used to sign in. {remaining} codes remain.", "warning")
        result["backup_used"] = True
        result["backup_remaining"] = remaining
    return result


@api.post("/auth/2fa/setup")
async def totp_setup(user=Depends(get_current_user)):
    if user.get("two_fa"):
        raise HTTPException(409, "Two-factor authentication is already enabled")
    secret = pyotp.random_base32()
    uri = pyotp.TOTP(secret).provisioning_uri(name=user["email"], issuer_name="StableYourShield")
    await db.users.update_one({"_id": user["_id"]}, {"$set": {"totp_pending_secret": secret}})
    return {"otpauth_uri": uri, "secret": secret}


@api.post("/auth/2fa/confirm")
async def totp_confirm(body: TotpIn, user=Depends(get_current_user)):
    secret = user.get("totp_pending_secret")
    if not secret or not pyotp.TOTP(secret).verify(str(body.code).strip(), valid_window=1):
        raise HTTPException(400, "Invalid authenticator code")
    codes = gen_backup_codes(10)
    await db.users.update_one({"_id": user["_id"]},
        {"$set": {"two_fa": True, "totp_secret": secret,
                  "backup_codes": [{"hash": hash_code(c), "used": False} for c in codes]},
         "$unset": {"totp_pending_secret": ""}})
    await notify(str(user["_id"]), "Two-factor enabled",
                 "Authenticator 2FA is now protecting your account. Save your backup codes safely.", "success")
    u = clean(await db.users.find_one({"_id": user["_id"]}))
    return {"user": u, "backup_codes": codes}


@api.post("/auth/2fa/backup-codes/regenerate")
async def regenerate_backup_codes(body: TotpIn, user=Depends(get_current_user)):
    if not user.get("two_fa") or not pyotp.TOTP(user.get("totp_secret", "")).verify(str(body.code).strip(), valid_window=1):
        raise HTTPException(400, "Invalid authenticator code")
    codes = gen_backup_codes(10)
    await db.users.update_one({"_id": user["_id"]},
        {"$set": {"backup_codes": [{"hash": hash_code(c), "used": False} for c in codes]}})
    return {"backup_codes": codes}


@api.post("/auth/2fa/disable")
async def totp_disable(body: TotpIn, user=Depends(get_current_user)):
    if is_admin_role(user.get("role")):
        raise HTTPException(403, "Admins are required to keep two-factor authentication enabled.")
    if not user.get("two_fa") or not pyotp.TOTP(user.get("totp_secret", "")).verify(str(body.code).strip(), valid_window=1):
        raise HTTPException(400, "Invalid authenticator code")
    await db.users.update_one({"_id": user["_id"]},
        {"$set": {"two_fa": False}, "$unset": {"totp_secret": "", "totp_pending_secret": "", "backup_codes": ""}})
    await notify(str(user["_id"]), "Two-factor disabled", "Authenticator 2FA has been turned off.", "warning")
    return clean(await db.users.find_one({"_id": user["_id"]}))


@api.post("/auth/google")
async def google_auth(request: Request):
    body = await request.json()
    session_id = body.get("session_id")
    if not session_id:
        raise HTTPException(400, "Missing session id")
    try:
        r = requests.get("https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data",
                         headers={"X-Session-ID": session_id}, timeout=10)
        r.raise_for_status()
        data = r.json()
    except Exception:
        raise HTTPException(401, "Google authentication failed")
    email = data.get("email", "").lower()
    user = await db.users.find_one({"email": email})
    if not user:
        doc = {"name": data.get("name", "User"), "email": email, "phone": "",
               "password_hash": "", "role": "user", "referral_code": gen_ref_code(),
               "sponsor_id": None, "email_verified": True, "phone_verified": False,
               "status": "verified", "kyc_status": "not_submitted", "wallet_address": "",
               "avatar": data.get("picture", ""), "two_fa": False,
               "created_at": now_utc(), "last_login": now_utc()}
        res = await db.users.insert_one(doc)
        await get_wallet(str(res.inserted_id))
        user = await db.users.find_one({"_id": res.inserted_id})
    token = create_token(str(user["_id"]), user["role"])
    return {"token": token, "user": clean(user)}


@api.get("/auth/me")
async def me(user=Depends(get_current_user)):
    return clean(user)


@api.post("/auth/logout")
async def logout(user=Depends(get_current_user)):
    await db.sessions.delete_many({"user_id": str(user["_id"])})
    return {"ok": True}


@api.post("/auth/verify-otp")
async def verify_otp(body: OtpVerifyIn, user=Depends(get_current_user)):
    uid = str(user["_id"])
    rec = await db.otps.find_one({"user_id": uid})
    if not rec:
        raise HTTPException(400, "No pending verification. Request a new code.")
    field = "email_code" if body.channel == "email" else "phone_code"
    exp = rec.get("expires_at")
    if exp and (exp.replace(tzinfo=timezone.utc) if exp.tzinfo is None else exp) < now_utc():
        raise HTTPException(400, "OTP expired. Request a new code.")
    if body.code != rec.get(field):
        raise HTTPException(400, "Invalid OTP code")
    vfield = "email_verified" if body.channel == "email" else "phone_verified"
    await db.users.update_one({"_id": user["_id"]}, {"$set": {vfield: True}})
    u = await db.users.find_one({"_id": user["_id"]})
    if u.get("email_verified") and u.get("phone_verified"):
        await db.users.update_one({"_id": user["_id"]}, {"$set": {"status": "verified"}})
    await notify(uid, f"{body.channel.title()} verified", f"Your {body.channel} has been verified.", "success")
    u = await db.users.find_one({"_id": user["_id"]})
    return clean(u)


@api.post("/auth/resend-otp")
async def resend_otp(user=Depends(get_current_user)):
    uid = str(user["_id"])
    existing = await db.otps.find_one({"user_id": uid})
    if existing and existing.get("last_sent"):
        last = existing["last_sent"]
        if last.tzinfo is None:
            last = last.replace(tzinfo=timezone.utc)
        elapsed = (now_utc() - last).total_seconds()
        if elapsed < 60:
            raise HTTPException(429, f"Please wait {int(60 - elapsed)}s before requesting a new code.")
    email_otp, phone_otp = gen_otp(), gen_otp()
    await db.otps.update_one({"user_id": uid},
        {"$set": {"email_code": email_otp, "phone_code": phone_otp,
                  "expires_at": now_utc() + timedelta(minutes=10), "last_sent": now_utc()}}, upsert=True)
    demo = await dispatch_otps(user, email_otp, phone_otp)
    live = (not demo.get("email")) or (not demo.get("phone"))
    msg = "Verification codes sent." if live else "OTP sent (demo mode shows codes on screen)."
    return {"demo_otp": demo, "message": msg,
            "channels": {"email_live": email_configured(), "sms_live": sms_configured()}}


# ----------------------------------------------------------------------------
# SETTINGS
# ----------------------------------------------------------------------------
async def get_settings():
    s = await db.settings.find_one({"_id": "config"})
    return s or {}


@api.get("/settings/public")
async def public_settings():
    s = await get_settings()
    return {"general": s.get("general", {}), "commission": s.get("commission", {}),
            "royalty": s.get("royalty", []), "ranks": s.get("ranks", []),
            "crypto": s.get("crypto", {}), "withdrawal": s.get("withdrawal", {}),
            "disclaimer": s.get("disclaimer", "")}


@api.get("/admin/settings")
async def admin_get_settings(admin=Depends(require_admin)):
    s = await get_settings()
    s.pop("_id", None)
    return s


@api.put("/admin/settings")
async def admin_update_settings(body: SettingsIn, request: Request, admin=Depends(require_admin)):
    old = await get_settings()
    await db.settings.update_one({"_id": "config"}, {"$set": body.data}, upsert=True)
    await audit(admin, "update_settings", "settings", old={k: old.get(k) for k in body.data},
                new=body.data, ip=request.client.host if request.client else "")
    return await admin_get_settings(admin)


# ----------------------------------------------------------------------------
# PACKAGES
# ----------------------------------------------------------------------------
@api.get("/packages")
async def list_packages():
    pkgs = await db.packages.find({"status": {"$ne": "deleted"}}).sort("min_amount", 1).to_list(100)
    return [clean(p) for p in pkgs]


@api.post("/admin/packages")
async def create_package(body: PackageIn, request: Request, admin=Depends(require_admin)):
    doc = body.model_dump()
    doc["created_at"] = now_utc()
    res = await db.packages.insert_one(doc)
    await audit(admin, "create_package", body.name, new=doc, ip=request.client.host if request.client else "")
    return clean(await db.packages.find_one({"_id": res.inserted_id}))


@api.put("/admin/packages/{pid}")
async def update_package(pid: str, body: PackageIn, request: Request, admin=Depends(require_admin)):
    old = await db.packages.find_one({"_id": oid(pid)})
    await db.packages.update_one({"_id": oid(pid)}, {"$set": body.model_dump()})
    await audit(admin, "update_package", body.name, old=clean(old), new=body.model_dump(),
                ip=request.client.host if request.client else "")
    return clean(await db.packages.find_one({"_id": oid(pid)}))


@api.delete("/admin/packages/{pid}")
async def delete_package(pid: str, request: Request, admin=Depends(require_admin)):
    await db.packages.update_one({"_id": oid(pid)}, {"$set": {"status": "deleted"}})
    await audit(admin, "delete_package", pid, ip=request.client.host if request.client else "")
    return {"ok": True}


# ----------------------------------------------------------------------------
# DEPOSITS
# ----------------------------------------------------------------------------
@api.post("/deposits")
async def create_deposit(body: DepositIn, user=Depends(require_active)):
    pkg = await db.packages.find_one({"_id": oid(body.package_id)})
    if not pkg or pkg.get("status") != "active":
        raise HTTPException(400, "Package unavailable")
    if body.amount < pkg["min_amount"] or body.amount > pkg["max_amount"]:
        raise HTTPException(400, f"Amount must be between ${pkg['min_amount']} and ${pkg['max_amount']}")
    s = await get_settings()
    crypto = s.get("crypto", {})
    doc = {
        "user_id": str(user["_id"]), "package_id": body.package_id, "package_name": pkg["name"],
        "amount": money(body.amount), "received_amount": 0.0, "currency": body.currency,
        "network": body.network, "destination_address": crypto.get("deposit_wallet", ""),
        "sender_address": "", "tx_hash": "", "block_number": None, "confirmations": 0,
        "status": "awaiting_payment", "created_at": now_utc(),
    }
    res = await db.deposits.insert_one(doc)
    await notify(str(user["_id"]), "Deposit created",
                 f"Send {body.amount} {body.currency} on {body.network} to complete your deposit.", "info")
    d = await db.deposits.find_one({"_id": res.inserted_id})
    return {"deposit": clean(d), "deposit_wallet": crypto.get("deposit_wallet", ""),
            "confirmations_required": crypto.get("confirmations_required", 12)}


@api.post("/deposits/{did}/submit-tx")
async def submit_tx(did: str, body: TxSubmitIn, user=Depends(require_active)):
    dep = await db.deposits.find_one({"_id": oid(did), "user_id": str(user["_id"])})
    if not dep:
        raise HTTPException(404, "Deposit not found")
    if await db.deposits.find_one({"tx_hash": body.tx_hash.strip(), "_id": {"$ne": oid(did)}}):
        raise HTTPException(400, "This transaction hash has already been used.")
    await db.deposits.update_one({"_id": oid(did)},
        {"$set": {"tx_hash": body.tx_hash.strip(), "status": "pending", "confirmations": 1}})
    await notify(str(user["_id"]), "Payment submitted",
                 "Your transaction is under review and awaiting blockchain confirmations.", "info")
    return clean(await db.deposits.find_one({"_id": oid(did)}))


@api.get("/deposits")
async def my_deposits(user=Depends(get_current_user)):
    deps = await db.deposits.find({"user_id": str(user["_id"])}).sort("created_at", -1).to_list(200)
    return [clean(d) for d in deps]


async def confirm_deposit_internal(dep, admin_name="system"):
    """Confirm a deposit: activate investment, credit ledger, pay direct bonus. Idempotent."""
    if dep.get("status") == "confirmed":
        return
    uid = dep["user_id"]
    await db.deposits.update_one({"_id": dep["_id"]},
        {"$set": {"status": "confirmed", "received_amount": dep["amount"],
                  "confirmations": 20, "confirmed_at": now_utc()}})
    # create investment
    inv = {
        "user_id": uid, "package_id": dep["package_id"], "package_name": dep["package_name"],
        "principal": dep["amount"], "current_value": dep["amount"], "total_returns": 0.0,
        "status": "active", "deposit_id": str(dep["_id"]),
        "activation_date": now_utc(), "created_at": now_utc(),
    }
    ires = await db.investments.insert_one(inv)
    await post_ledger(uid, "deposit", dep["amount"], f"Investment in {dep['package_name']}",
                      created_by=admin_name, reference=str(dep["_id"]))
    await notify(uid, "Investment activated",
                 f"Your ${dep['amount']} investment in {dep['package_name']} is now active.", "success")
    # Direct Lead Bonus
    u = await db.users.find_one({"_id": ObjectId(uid)})
    if u and u.get("sponsor_id"):
        s = await get_settings()
        dlb = float(s.get("commission", {}).get("direct_lead_bonus", 20))
        if s.get("commission", {}).get("dlb_enabled", True):
            bonus = money(dep["amount"] * dlb / 100)
            await post_ledger(u["sponsor_id"], "direct_lead_bonus", bonus,
                              f"Direct Lead Bonus {dlb}% from {u.get('name')}'s ${dep['amount']} investment",
                              reference=str(ires.inserted_id))
            await notify(u["sponsor_id"], "Direct Lead Bonus credited",
                         f"You earned ${bonus} ({dlb}%) from a direct referral's investment.", "success")


@api.post("/deposits/{did}/verify")
async def verify_deposit_onchain(did: str, user=Depends(require_active)):
    """On-chain verification via TronGrid/Etherscan when configured; demo auto-confirm otherwise."""
    dep = await db.deposits.find_one({"_id": oid(did), "user_id": str(user["_id"])})
    if not dep:
        raise HTTPException(404, "Deposit not found")
    if not dep.get("tx_hash"):
        raise HTTPException(400, "Submit a transaction hash first")
    if dep.get("status") == "confirmed":
        return clean(dep)
    result = await verify_deposit_chain(dep)
    # persist chain metadata
    await db.deposits.update_one({"_id": oid(did)}, {"$set": {
        "confirmations": result.get("confirmations", dep.get("confirmations", 0)),
        "block_number": result.get("block_number"),
        "sender_address": result.get("sender_address", ""),
        "received_amount": result.get("received_amount", 0.0),
    }})
    if result.get("valid"):
        dep = await db.deposits.find_one({"_id": oid(did)})
        await confirm_deposit_internal(dep)
    else:
        await db.deposits.update_one({"_id": oid(did)}, {"$set": {"status": result.get("status", "confirming")}})
        await notify(str(user["_id"]), "Payment detected",
                     result.get("reason", "Awaiting blockchain confirmations."), "info")
    return clean(await db.deposits.find_one({"_id": oid(did)}))


# ----------------------------------------------------------------------------
# INVESTMENTS
# ----------------------------------------------------------------------------
@api.get("/investments")
async def my_investments(user=Depends(get_current_user)):
    invs = await db.investments.find({"user_id": str(user["_id"])}).sort("created_at", -1).to_list(200)
    return [clean(i) for i in invs]


# ----------------------------------------------------------------------------
# DASHBOARD
# ----------------------------------------------------------------------------
async def compute_rank(user_id):
    s = await get_settings()
    ranks = sorted(s.get("ranks", []), key=lambda r: r["requirement"])
    directs = await db.users.count_documents({"sponsor_id": str(user_id)})
    total_team = await team_size(user_id)
    current = None
    nxt = None
    for r in ranks:
        met = (total_team >= r["requirement"]) if r.get("basis", "team") == "team" else (directs >= r["requirement"])
        if met:
            current = r
        elif nxt is None:
            nxt = r
    return {"current": current, "next": nxt, "directs": directs, "total_team": total_team}


@api.get("/dashboard")
async def dashboard(user=Depends(get_current_user)):
    uid = str(user["_id"])
    w = await get_wallet(uid)
    invs = await db.investments.find({"user_id": uid, "status": "active"}).to_list(500)
    active_inv = money(sum(i["principal"] for i in invs))
    total_inv = w.get("total_invested", 0)
    pending_wd = await db.withdrawals.find({"user_id": uid, "status": {"$in": ["pending", "under_review", "approved", "processing"]}}).to_list(100)
    pending_amt = money(sum(x["amount"] for x in pending_wd))
    rank = await compute_rank(uid)
    return {
        "total_investment": money(total_inv),
        "active_investment": active_inv,
        "available_balance": money(w.get("available")),
        "reserved_balance": money(w.get("reserved")),
        "total_returns": money(w.get("total_returns")),
        "direct_bonus": money(w.get("direct_bonus")),
        "team_income": money(w.get("team_income")),
        "royalty_income": money(w.get("royalty_income")),
        "rank_rewards": money(w.get("rank_rewards")),
        "total_withdrawn": money(w.get("total_withdrawn")),
        "pending_withdrawal": pending_amt,
        "total_team": rank["total_team"],
        "direct_referrals": rank["directs"],
        "rank": rank["current"],
        "next_rank": rank["next"],
    }


@api.get("/dashboard/earnings-series")
async def earnings_series(user=Depends(get_current_user)):
    uid = str(user["_id"])
    entries = await db.ledger.find({"user_id": uid}).sort("created_at", 1).to_list(1000)
    by_day = {}
    for e in entries:
        if e["type"] in ("return_credit", "direct_lead_bonus", "team_bonus", "royalty", "rank_reward"):
            day = e["created_at"].strftime("%Y-%m-%d") if isinstance(e["created_at"], datetime) else str(e["created_at"])[:10]
            by_day[day] = by_day.get(day, 0) + e["amount"]
    series = [{"date": k, "earnings": money(v)} for k, v in sorted(by_day.items())]
    return series


# ----------------------------------------------------------------------------
# TRANSACTIONS / LEDGER
# ----------------------------------------------------------------------------
@api.get("/transactions")
async def transactions(user=Depends(get_current_user), type: Optional[str] = None):
    q = {"user_id": str(user["_id"])}
    if type:
        q["type"] = type
    txs = await db.ledger.find(q).sort("created_at", -1).to_list(500)
    return [clean(t) for t in txs]


# ----------------------------------------------------------------------------
# TEAM / REFERRAL
# ----------------------------------------------------------------------------
@api.get("/team")
async def team(user=Depends(get_current_user)):
    uid = str(user["_id"])
    downline = await get_downline_ids(uid)
    ids = [d[0] for d in downline]
    members = await db.users.find({"_id": {"$in": [ObjectId(i) for i in ids]}}).to_list(5000) if ids else []
    active = 0
    total_invest = 0.0
    level_map = {d[0]: d[1] for d in downline}
    out = []
    for m in members:
        w = await db.wallets.find_one({"user_id": str(m["_id"])}) or {}
        inv = w.get("total_invested", 0)
        total_invest += inv
        is_active = inv > 0
        if is_active:
            active += 1
        out.append({"id": str(m["_id"]), "name": m["name"], "level": level_map.get(str(m["_id"]), 1),
                    "invested": money(inv), "active": is_active,
                    "joined": m["created_at"].isoformat() if isinstance(m.get("created_at"), datetime) else None,
                    "sponsor_id": m.get("sponsor_id")})
    w = await get_wallet(uid)
    return {
        "direct_referrals": await db.users.count_documents({"sponsor_id": uid}),
        "total_team": len(members), "active_members": active,
        "inactive_members": len(members) - active, "total_team_investment": money(total_invest),
        "referral_earnings": money(w.get("direct_bonus", 0) + w.get("team_income", 0)),
        "referral_code": user.get("referral_code"), "members": out,
    }


# ----------------------------------------------------------------------------
# RANK & REWARDS + ROYALTY
# ----------------------------------------------------------------------------
@api.get("/rank")
async def rank_info(user=Depends(get_current_user)):
    s = await get_settings()
    rank = await compute_rank(str(user["_id"]))
    return {"ranks": sorted(s.get("ranks", []), key=lambda r: r["requirement"]),
            "royalty": sorted(s.get("royalty", []), key=lambda r: r["team_size"]),
            **rank}


# ----------------------------------------------------------------------------
# WITHDRAWALS
# ----------------------------------------------------------------------------
@api.get("/withdrawals")
async def my_withdrawals(user=Depends(get_current_user)):
    ws = await db.withdrawals.find({"user_id": str(user["_id"])}).sort("created_at", -1).to_list(200)
    return [clean(w) for w in ws]


@api.get("/withdrawals/rules")
async def withdrawal_rules():
    s = await get_settings()
    return s.get("withdrawal", {})


@api.post("/withdrawals")
async def create_withdrawal(body: WithdrawIn, user=Depends(require_active)):
    if body.wallet_address.strip() != body.wallet_confirm.strip():
        raise HTTPException(400, "Wallet addresses do not match")
    s = await get_settings()
    wc = s.get("withdrawal", {})
    if body.amount < wc.get("min_amount", 10):
        raise HTTPException(400, f"Minimum withdrawal is ${wc.get('min_amount', 10)}")
    if wc.get("max_amount") and body.amount > wc["max_amount"]:
        raise HTTPException(400, f"Maximum withdrawal is ${wc['max_amount']}")
    # withdrawal window check
    days = wc.get("allowed_days", [0, 1, 2, 3, 4])
    now = now_utc()
    if now.weekday() not in days:
        raise HTTPException(400, "Withdrawals are closed today. Check the allowed schedule.")
    # payout wallet cooling-off period after a wallet change
    cooldown_h = wc.get("wallet_cooldown_hours", 24)
    changed = user.get("wallet_changed_at")
    if cooldown_h and changed:
        if changed.tzinfo is None:
            changed = changed.replace(tzinfo=timezone.utc)
        hrs = (now - changed).total_seconds() / 3600
        if hrs < cooldown_h:
            remaining = int(cooldown_h - hrs) + 1
            raise HTTPException(400, f"Payout wallet was changed recently. Withdrawals are locked for {remaining} more hour(s) for your security.")
    # atomic balance reserve
    fee = money(body.amount * wc.get("fee_percent", 0) / 100)
    total_debit = money(body.amount)
    w = await get_wallet(str(user["_id"]))
    if w.get("available", 0) < total_debit:
        raise HTTPException(400, "Insufficient available balance")
    upd = await db.wallets.update_one(
        {"user_id": str(user["_id"]), "available": {"$gte": total_debit}},
        {"$inc": {"available": -total_debit, "reserved": total_debit}})
    if upd.modified_count == 0:
        raise HTTPException(409, "Balance changed, please retry")
    doc = {
        "user_id": str(user["_id"]), "amount": money(body.amount), "fee": fee,
        "net_amount": money(body.amount - fee), "currency": body.currency,
        "network": body.network, "wallet_address": body.wallet_address.strip(),
        "status": "pending", "tx_hash": "", "created_at": now_utc(), "processed_at": None,
        "user_name": user.get("name"),
    }
    res = await db.withdrawals.insert_one(doc)
    await notify(str(user["_id"]), "Withdrawal requested",
                 f"Your withdrawal of ${body.amount} is pending admin approval.", "info")
    return clean(await db.withdrawals.find_one({"_id": res.inserted_id}))


@api.post("/withdrawals/{wid}/cancel")
async def cancel_withdrawal(wid: str, user=Depends(require_active)):
    wd = await db.withdrawals.find_one({"_id": oid(wid), "user_id": str(user["_id"])})
    if not wd or wd["status"] != "pending":
        raise HTTPException(400, "Only pending withdrawals can be cancelled")
    await db.wallets.update_one({"user_id": str(user["_id"])},
        {"$inc": {"available": wd["amount"], "reserved": -wd["amount"]}})
    await db.withdrawals.update_one({"_id": oid(wid)}, {"$set": {"status": "cancelled"}})
    return {"ok": True}


# ----------------------------------------------------------------------------
# NOTIFICATIONS
# ----------------------------------------------------------------------------
@api.get("/notifications")
async def notifications(user=Depends(get_current_user)):
    ns = await db.notifications.find({"user_id": str(user["_id"])}).sort("created_at", -1).to_list(100)
    return [clean(n) for n in ns]


@api.post("/notifications/read-all")
async def read_all(user=Depends(get_current_user)):
    await db.notifications.update_many({"user_id": str(user["_id"])}, {"$set": {"read": True}})
    return {"ok": True}


# ----------------------------------------------------------------------------
# PROFILE
# ----------------------------------------------------------------------------
@api.put("/profile")
async def update_profile(request: Request, user=Depends(get_current_user)):
    body = await request.json()
    allowed = {k: body[k] for k in ("name", "wallet_address", "avatar") if k in body}
    # Track payout wallet changes for the withdrawal cooling-off window
    if "wallet_address" in allowed:
        new_wallet = (allowed["wallet_address"] or "").strip()
        if new_wallet != (user.get("wallet_address") or "").strip():
            allowed["wallet_changed_at"] = now_utc()
            await notify(str(user["_id"]), "Payout wallet changed",
                         "For your security, withdrawals are paused for a short cooling-off period after a wallet change.", "warning")
    if allowed:
        await db.users.update_one({"_id": user["_id"]}, {"$set": allowed})
    return clean(await db.users.find_one({"_id": user["_id"]}))


@api.get("/sessions")
async def sessions(user=Depends(get_current_user)):
    ss = await db.sessions.find({"user_id": str(user["_id"])}).sort("created_at", -1).to_list(50)
    return [clean(s) for s in ss]


# ----------------------------------------------------------------------------
# SUPPORT
# ----------------------------------------------------------------------------
@api.get("/tickets")
async def my_tickets(user=Depends(get_current_user)):
    ts = await db.tickets.find({"user_id": str(user["_id"])}).sort("created_at", -1).to_list(100)
    return [clean(t) for t in ts]


@api.post("/tickets")
async def create_ticket(body: TicketIn, user=Depends(get_current_user)):
    doc = {"user_id": str(user["_id"]), "user_name": user.get("name"), "category": body.category,
           "subject": body.subject, "status": "open", "created_at": now_utc(),
           "messages": [{"from": "user", "message": body.message, "at": now_utc().isoformat()}]}
    res = await db.tickets.insert_one(doc)
    return clean(await db.tickets.find_one({"_id": res.inserted_id}))


@api.post("/tickets/{tid}/reply")
async def reply_ticket(tid: str, body: TicketReplyIn, user=Depends(get_current_user)):
    is_admin = user.get("role") != "user"
    await db.tickets.update_one({"_id": oid(tid)},
        {"$push": {"messages": {"from": "admin" if is_admin else "user",
                                "message": body.message, "at": now_utc().isoformat()}},
         "$set": {"status": "answered" if is_admin else "open"}})
    return clean(await db.tickets.find_one({"_id": oid(tid)}))


# ============================================================================
# ADMIN ROUTES
# ============================================================================
@api.get("/admin/overview")
async def admin_overview(admin=Depends(require_admin)):
    total_users = await db.users.count_documents({"role": "user"})
    verified = await db.users.count_documents({"role": "user", "status": "verified"})
    suspended = await db.users.count_documents({"status": "suspended"})
    deposits = await db.deposits.find({"status": "confirmed"}).to_list(10000)
    total_dep = money(sum(d["amount"] for d in deposits))
    today = now_utc().strftime("%Y-%m-%d")
    month = now_utc().strftime("%Y-%m")
    dep_today = money(sum(d["amount"] for d in deposits if str(d.get("confirmed_at", ""))[:10] == today))
    dep_month = money(sum(d["amount"] for d in deposits if str(d.get("confirmed_at", ""))[:7] == month))
    invs = await db.investments.find({"status": "active"}).to_list(10000)
    active_inv = money(sum(i["principal"] for i in invs))
    ledger = await db.ledger.find({}).to_list(50000)
    def sum_type(t): return money(sum(l["amount"] for l in ledger if l["type"] == t))
    wds = await db.withdrawals.find({}).to_list(10000)
    def wd_sum(st): return money(sum(w["amount"] for w in wds if w["status"] == st))
    return {
        "total_users": total_users, "verified_users": verified,
        "unverified_users": total_users - verified, "suspended_users": suspended,
        "total_deposits": total_dep, "deposits_today": dep_today, "deposits_month": dep_month,
        "active_investment": active_inv,
        "total_return_credits": sum_type("return_credit"),
        "total_referral_bonus": sum_type("direct_lead_bonus"),
        "total_team_bonus": sum_type("team_bonus"),
        "total_royalty": sum_type("royalty"), "total_rank_rewards": sum_type("rank_reward"),
        "total_withdrawals": wd_sum("completed"),
        "pending_withdrawals": len([w for w in wds if w["status"] == "pending"]),
        "pending_withdrawal_amount": wd_sum("pending"),
        "approved_withdrawals": len([w for w in wds if w["status"] in ("approved", "processing")]),
        "rejected_withdrawals": len([w for w in wds if w["status"] == "rejected"]),
    }


@api.get("/admin/analytics")
async def admin_analytics(admin=Depends(require_admin)):
    users = await db.users.find({"role": "user"}).to_list(10000)
    deps = await db.deposits.find({"status": "confirmed"}).to_list(10000)
    reg_by_day, dep_by_day = {}, {}
    for u in users:
        d = u["created_at"].strftime("%Y-%m-%d") if isinstance(u.get("created_at"), datetime) else "?"
        reg_by_day[d] = reg_by_day.get(d, 0) + 1
    for dp in deps:
        d = str(dp.get("confirmed_at", ""))[:10] or "?"
        dep_by_day[d] = dep_by_day.get(d, 0) + dp["amount"]
    pkgs = await db.investments.find({"status": "active"}).to_list(10000)
    pkg_dist = {}
    for p in pkgs:
        pkg_dist[p["package_name"]] = pkg_dist.get(p["package_name"], 0) + 1
    return {
        "registrations": [{"date": k, "count": v} for k, v in sorted(reg_by_day.items())],
        "deposits": [{"date": k, "amount": money(v)} for k, v in sorted(dep_by_day.items())],
        "package_distribution": [{"name": k, "value": v} for k, v in pkg_dist.items()],
    }


@api.get("/admin/users")
async def admin_users(admin=Depends(require_admin), q: Optional[str] = None):
    query = {"role": "user"}
    if q:
        query["$or"] = [{"name": {"$regex": q, "$options": "i"}},
                        {"email": {"$regex": q, "$options": "i"}},
                        {"phone": {"$regex": q, "$options": "i"}},
                        {"referral_code": {"$regex": q, "$options": "i"}}]
    users = await db.users.find(query).sort("created_at", -1).to_list(1000)
    out = []
    for u in users:
        w = await db.wallets.find_one({"user_id": str(u["_id"])}) or {}
        c = clean(u)
        c["total_invested"] = money(w.get("total_invested", 0))
        c["available"] = money(w.get("available", 0))
        c["directs"] = await db.users.count_documents({"sponsor_id": str(u["_id"])})
        out.append(c)
    return out


@api.get("/admin/users/{uid}")
async def admin_user_detail(uid: str, admin=Depends(require_admin)):
    u = await db.users.find_one({"_id": oid(uid)})
    if not u:
        raise HTTPException(404, "User not found")
    w = await get_wallet(uid)
    invs = await db.investments.find({"user_id": uid}).to_list(200)
    deps = await db.deposits.find({"user_id": uid}).sort("created_at", -1).to_list(200)
    wds = await db.withdrawals.find({"user_id": uid}).sort("created_at", -1).to_list(200)
    ledger = await db.ledger.find({"user_id": uid}).sort("created_at", -1).to_list(500)
    sponsor = None
    if u.get("sponsor_id"):
        sp = await db.users.find_one({"_id": ObjectId(u["sponsor_id"])})
        sponsor = sp.get("name") if sp else None
    return {"user": clean(u), "wallet": {k: money(w.get(k, 0)) for k in
            ("available", "reserved", "total_invested", "total_returns", "direct_bonus",
             "team_income", "royalty_income", "rank_rewards", "total_withdrawn")},
            "investments": [clean(i) for i in invs], "deposits": [clean(d) for d in deps],
            "withdrawals": [clean(x) for x in wds], "ledger": [clean(l) for l in ledger],
            "sponsor": sponsor, "directs": await db.users.count_documents({"sponsor_id": uid}),
            "total_team": await team_size(uid)}


@api.post("/admin/users/{uid}/action")
async def admin_user_action(uid: str, request: Request, admin=Depends(require_admin)):
    body = await request.json()
    action = body.get("action")
    u = await db.users.find_one({"_id": oid(uid)})
    if not u:
        raise HTTPException(404, "User not found")
    status_map = {"suspend": "suspended", "unsuspend": "verified", "block": "blocked",
                  "verify": "verified"}
    if action in status_map:
        old = u.get("status")
        upd = {"status": status_map[action]}
        if action == "verify":
            upd.update({"email_verified": True, "phone_verified": True})
        await db.users.update_one({"_id": oid(uid)}, {"$set": upd})
        await audit(admin, f"user_{action}", u.get("email"), old=old, new=status_map[action],
                    ip=request.client.host if request.client else "")
        await notify(uid, "Account update", f"Your account status changed to {status_map[action]}.", "info")
    return clean(await db.users.find_one({"_id": oid(uid)}))


@api.post("/admin/adjustment")
async def admin_adjustment(body: AdjustmentIn, request: Request, admin=Depends(require_admin)):
    if not body.reason:
        raise HTTPException(400, "Reason is required")
    etype = "admin_credit" if body.direction == "credit" else "admin_debit"
    await post_ledger(body.user_id, etype, body.amount,
                      f"Admin adjustment: {body.reason}", created_by=admin.get("name"),
                      reference=body.reference)
    await audit(admin, f"adjustment_{body.direction}", body.user_id, new={"amount": body.amount, "reason": body.reason},
                ip=request.client.host if request.client else "")
    await notify(body.user_id, "Balance adjustment",
                 f"An admin {body.direction}ed ${body.amount}. Reason: {body.reason}", "info")
    return {"ok": True}


@api.get("/admin/deposits")
async def admin_deposits(admin=Depends(require_admin), status: Optional[str] = None):
    q = {}
    if status:
        q["status"] = status
    deps = await db.deposits.find(q).sort("created_at", -1).to_list(1000)
    out = []
    for d in deps:
        c = clean(d)
        u = await db.users.find_one({"_id": ObjectId(d["user_id"])})
        c["user_name"] = u.get("name") if u else "?"
        c["user_email"] = u.get("email") if u else "?"
        out.append(c)
    return out


@api.post("/admin/deposits/{did}/approve")
async def admin_approve_deposit(did: str, request: Request, admin=Depends(require_admin)):
    dep = await db.deposits.find_one({"_id": oid(did)})
    if not dep:
        raise HTTPException(404, "Deposit not found")
    if dep["status"] == "confirmed":
        raise HTTPException(400, "Already confirmed")
    await confirm_deposit_internal(dep, admin_name=admin.get("name"))
    await audit(admin, "approve_deposit", did, new={"amount": dep["amount"]},
                ip=request.client.host if request.client else "")
    return clean(await db.deposits.find_one({"_id": oid(did)}))


@api.post("/admin/deposits/{did}/reject")
async def admin_reject_deposit(did: str, request: Request, admin=Depends(require_admin)):
    body = await request.json()
    await db.deposits.update_one({"_id": oid(did)},
        {"$set": {"status": "failed", "reject_reason": body.get("reason", "")}})
    await audit(admin, "reject_deposit", did, new=body.get("reason"),
                ip=request.client.host if request.client else "")
    return {"ok": True}


@api.get("/admin/withdrawals")
async def admin_withdrawals(admin=Depends(require_admin), status: Optional[str] = None):
    q = {}
    if status:
        q["status"] = status
    wds = await db.withdrawals.find(q).sort("created_at", -1).to_list(1000)
    out = []
    for wd in wds:
        c = clean(wd)
        w = await db.wallets.find_one({"user_id": wd["user_id"]}) or {}
        c["user_available"] = money(w.get("available", 0))
        out.append(c)
    return out


@api.post("/admin/withdrawals/{wid}/action")
async def admin_withdrawal_action(wid: str, request: Request, admin=Depends(require_admin)):
    body = await request.json()
    action = body.get("action")
    wd = await db.withdrawals.find_one({"_id": oid(wid)})
    if not wd:
        raise HTTPException(404, "Withdrawal not found")
    uid = wd["user_id"]
    if action == "approve":
        await db.withdrawals.update_one({"_id": oid(wid)}, {"$set": {"status": "approved"}})
    elif action == "process":
        await db.withdrawals.update_one({"_id": oid(wid)},
            {"$set": {"status": "processing", "tx_hash": body.get("tx_hash", "")}})
    elif action == "complete":
        # finalize: move from reserved to withdrawn
        await db.wallets.update_one({"user_id": uid}, {"$inc": {"reserved": -wd["amount"]}})
        await post_ledger(uid, "withdrawal", wd["amount"],
                          f"Withdrawal to {wd['wallet_address'][:12]}... on {wd['network']}",
                          created_by=admin.get("name"), reference=body.get("tx_hash", ""))
        await db.withdrawals.update_one({"_id": oid(wid)},
            {"$set": {"status": "completed", "tx_hash": body.get("tx_hash", wd.get("tx_hash", "")),
                      "processed_at": now_utc()}})
        await notify(uid, "Withdrawal completed", f"Your withdrawal of ${wd['amount']} has been sent.", "success")
    elif action in ("reject", "hold"):
        if action == "reject":
            # refund reserved back to available
            await db.wallets.update_one({"user_id": uid},
                {"$inc": {"available": wd["amount"], "reserved": -wd["amount"]}})
            await db.withdrawals.update_one({"_id": oid(wid)},
                {"$set": {"status": "rejected", "reject_reason": body.get("reason", "")}})
            await notify(uid, "Withdrawal rejected",
                         f"Your withdrawal was rejected. {body.get('reason', '')} Funds returned to balance.", "warning")
        else:
            await db.withdrawals.update_one({"_id": oid(wid)}, {"$set": {"status": "under_review"}})
    await audit(admin, f"withdrawal_{action}", wid, new={"amount": wd["amount"]},
                ip=request.client.host if request.client else "")
    return clean(await db.withdrawals.find_one({"_id": oid(wid)}))


@api.post("/admin/returns/preview")
async def preview_return(body: ReturnApplyIn, admin=Depends(require_admin)):
    q = {"status": "active"}
    if body.package_id:
        q["package_id"] = body.package_id
    invs = await db.investments.find(q).to_list(10000)
    total_principal = money(sum(i["principal"] for i in invs))
    total_credit = money(total_principal * body.rate / 100)
    return {"affected_users": len(set(i["user_id"] for i in invs)),
            "affected_investments": len(invs), "total_principal": total_principal,
            "total_credit": total_credit, "rate": body.rate}


@api.post("/admin/returns/apply")
async def apply_return(body: ReturnApplyIn, request: Request, admin=Depends(require_admin)):
    date = body.date or now_utc().strftime("%Y-%m-%d")
    # idempotency: one batch per date+package
    existing = await db.return_batches.find_one({"date": date, "package_id": body.package_id})
    if existing:
        raise HTTPException(400, "A return batch for this date and package already exists.")
    q = {"status": "active"}
    if body.package_id:
        q["package_id"] = body.package_id
    invs = await db.investments.find(q).to_list(10000)
    s = await get_settings()
    dti = float(s.get("commission", {}).get("direct_team_income", 10))
    dti_enabled = s.get("commission", {}).get("dti_enabled", True)
    total_credit = 0.0
    users_set = set()
    batch = {"rate": body.rate, "date": date, "package_id": body.package_id,
             "applied_by": admin.get("name"), "note": body.note, "created_at": now_utc(),
             "user_count": 0, "total_amount": 0.0}
    bres = await db.return_batches.insert_one(batch)
    for inv in invs:
        credit = money(inv["principal"] * body.rate / 100)
        if credit <= 0:
            continue
        await post_ledger(inv["user_id"], "return_credit", credit,
                          f"Return credit {body.rate}% on ${inv['principal']} ({inv['package_name']})",
                          created_by=admin.get("name"), reference=str(bres.inserted_id),
                          meta={"investment": inv["principal"], "rate": body.rate, "date": date})
        await db.investments.update_one({"_id": inv["_id"]},
            {"$inc": {"total_returns": credit, "current_value": credit}})
        total_credit += credit
        users_set.add(inv["user_id"])
        await notify(inv["user_id"], "Return credited",
                     f"${credit} credited ({body.rate}% on ${inv['principal']}).", "success")
        # Direct Team Income to sponsor
        u = await db.users.find_one({"_id": ObjectId(inv["user_id"])})
        if dti_enabled and u and u.get("sponsor_id"):
            tb = money(credit * dti / 100)
            if tb > 0:
                await post_ledger(u["sponsor_id"], "team_bonus", tb,
                                  f"Direct Team Income {dti}% on {u.get('name')}'s return",
                                  created_by=admin.get("name"), reference=str(bres.inserted_id))
    await db.return_batches.update_one({"_id": bres.inserted_id},
        {"$set": {"user_count": len(users_set), "total_amount": money(total_credit)}})
    await audit(admin, "apply_return_batch", date,
                new={"rate": body.rate, "users": len(users_set), "total": money(total_credit)},
                ip=request.client.host if request.client else "")
    return {"batch_id": str(bres.inserted_id), "users": len(users_set), "total": money(total_credit)}


@api.get("/admin/returns/history")
async def return_history(admin=Depends(require_admin)):
    bs = await db.return_batches.find({}).sort("created_at", -1).to_list(500)
    return [clean(b) for b in bs]


@api.get("/admin/ledger")
async def admin_ledger(admin=Depends(require_admin), type: Optional[str] = None):
    q = {}
    if type:
        q["type"] = type
    ls = await db.ledger.find(q).sort("created_at", -1).to_list(1000)
    out = []
    for l in ls:
        c = clean(l)
        u = await db.users.find_one({"_id": ObjectId(l["user_id"])})
        c["user_name"] = u.get("name") if u else "?"
        out.append(c)
    return out


@api.get("/admin/genealogy")
async def admin_genealogy(admin=Depends(require_admin), root: Optional[str] = None):
    if root:
        users = await db.users.find({"sponsor_id": root}).to_list(1000)
    else:
        users = await db.users.find({"role": "user", "sponsor_id": None}).to_list(1000)
    out = []
    for u in users:
        directs = await db.users.count_documents({"sponsor_id": str(u["_id"])})
        w = await db.wallets.find_one({"user_id": str(u["_id"])}) or {}
        out.append({"id": str(u["_id"]), "name": u["name"], "email": u["email"],
                    "referral_code": u.get("referral_code"), "directs": directs,
                    "invested": money(w.get("total_invested", 0))})
    return out


@api.get("/admin/tickets")
async def admin_tickets(admin=Depends(require_admin)):
    ts = await db.tickets.find({}).sort("created_at", -1).to_list(500)
    return [clean(t) for t in ts]


@api.get("/admin/audit-logs")
async def admin_audit_logs(admin=Depends(require_admin)):
    ls = await db.audit_logs.find({}).sort("created_at", -1).to_list(1000)
    return [clean(l) for l in ls]


# ----------------------------------------------------------------------------
# KYC / COMPLIANCE
# ----------------------------------------------------------------------------
import uuid as _uuid

MIME_TYPES = {"jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png", "webp": "image/webp", "pdf": "application/pdf"}


async def _upload_kyc_file(uid, file: UploadFile):
    ext = (file.filename or "file").split(".")[-1].lower() if file and "." in (file.filename or "") else "bin"
    if ext not in MIME_TYPES:
        raise HTTPException(400, "Only JPG, PNG, WEBP or PDF files are allowed")
    data = await file.read()
    if len(data) > 8 * 1024 * 1024:
        raise HTTPException(400, "File must be under 8 MB")
    path = f"{APP_NAME}/kyc/{uid}/{_uuid.uuid4()}.{ext}"
    res = put_object(path, data, MIME_TYPES.get(ext, "application/octet-stream"))
    return res["path"]


@api.get("/kyc")
async def my_kyc(user=Depends(get_current_user)):
    rec = await db.kyc.find_one({"user_id": str(user["_id"])}, sort=[("created_at", -1)])
    return clean(rec)


@api.post("/kyc")
async def submit_kyc(
    legal_name: str = Form(...), dob: str = Form(...), country: str = Form(...),
    address: str = Form(...), id_document: UploadFile = File(...), selfie: UploadFile = File(...),
    user=Depends(get_current_user)):
    uid = str(user["_id"])
    existing = await db.kyc.find_one({"user_id": uid, "status": {"$in": ["pending", "verified"]}})
    if existing:
        raise HTTPException(400, "You already have a KYC submission under review or verified.")
    id_path = await _upload_kyc_file(uid, id_document)
    selfie_path = await _upload_kyc_file(uid, selfie)
    doc = {"user_id": uid, "user_name": user.get("name"), "legal_name": legal_name, "dob": dob,
           "country": country, "address": address, "id_document_path": id_path,
           "selfie_path": selfie_path, "status": "pending", "reject_reason": "",
           "created_at": now_utc(), "reviewed_at": None}
    res = await db.kyc.insert_one(doc)
    await db.users.update_one({"_id": user["_id"]}, {"$set": {"kyc_status": "pending"}})
    await notify(uid, "KYC submitted", "Your identity documents are under review.", "info")
    return clean(await db.kyc.find_one({"_id": res.inserted_id}))


@api.get("/files/{path:path}")
async def download_file(path: str, authorization: str = Header(None), auth: str = Query(None)):
    token = None
    if authorization and authorization.startswith("Bearer "):
        token = authorization[7:]
    elif auth:
        token = auth
    if not token:
        raise HTTPException(401, "Not authenticated")
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except jwt.InvalidTokenError:
        raise HTTPException(401, "Invalid session")
    requester = await db.users.find_one({"_id": ObjectId(payload["sub"])})
    if not requester:
        raise HTTPException(401, "User not found")
    # Only the owner or an admin may view KYC files
    owner = path.split("/")[2] if len(path.split("/")) > 2 else None
    if not is_admin_role(requester.get("role")) and str(requester["_id"]) != owner:
        raise HTTPException(403, "Forbidden")
    data, ctype = get_object(path)
    return Response(content=data, media_type=ctype)


@api.get("/admin/kyc")
async def admin_kyc_list(admin=Depends(require_admin), status: Optional[str] = None):
    q = {}
    if status:
        q["status"] = status
    recs = await db.kyc.find(q).sort("created_at", -1).to_list(1000)
    return [clean(r) for r in recs]


@api.post("/admin/kyc/{kid}/action")
async def admin_kyc_action(kid: str, request: Request, admin=Depends(require_admin)):
    body = await request.json()
    action = body.get("action")
    rec = await db.kyc.find_one({"_id": oid(kid)})
    if not rec:
        raise HTTPException(404, "KYC record not found")
    new_status = "verified" if action == "approve" else "rejected"
    await db.kyc.update_one({"_id": oid(kid)},
        {"$set": {"status": new_status, "reject_reason": body.get("reason", ""), "reviewed_at": now_utc()}})
    await db.users.update_one({"_id": ObjectId(rec["user_id"])}, {"$set": {"kyc_status": new_status}})
    await audit(admin, f"kyc_{action}", rec["user_name"], new=new_status,
                ip=request.client.host if request.client else "")
    await notify(rec["user_id"], f"KYC {new_status}",
                 f"Your identity verification was {new_status}." + (f" {body.get('reason','')}" if new_status == "rejected" else ""),
                 "success" if new_status == "verified" else "warning")
    return clean(await db.kyc.find_one({"_id": oid(kid)}))


# ----------------------------------------------------------------------------
# REPORTS / EXPORT (CSV + PDF)
# ----------------------------------------------------------------------------
async def build_dataset(dataset):
    if dataset == "users":
        rows = await db.users.find({"role": "user"}).sort("created_at", -1).to_list(5000)
        cols = ["name", "email", "phone", "status", "referral_code", "created_at"]
        data = []
        for u in rows:
            w = await db.wallets.find_one({"user_id": str(u["_id"])}) or {}
            data.append([u.get("name"), u.get("email"), u.get("phone"), u.get("status"),
                         u.get("referral_code"), str(u.get("created_at"))[:19],
                         money(w.get("total_invested", 0)), money(w.get("available", 0))])
        return ["Name", "Email", "Phone", "Status", "Referral", "Joined", "Invested", "Available"], data
    if dataset == "deposits":
        rows = await db.deposits.find({}).sort("created_at", -1).to_list(5000)
        data = []
        for d in rows:
            u = await db.users.find_one({"_id": ObjectId(d["user_id"])})
            data.append([u.get("name") if u else "?", d.get("package_name"), money(d.get("amount")),
                         d.get("currency"), d.get("network"), d.get("tx_hash", "")[:20], d.get("status"),
                         str(d.get("created_at"))[:19]])
        return ["User", "Package", "Amount", "Currency", "Network", "Tx Hash", "Status", "Date"], data
    if dataset == "withdrawals":
        rows = await db.withdrawals.find({}).sort("created_at", -1).to_list(5000)
        data = [[w.get("user_name"), money(w.get("amount")), money(w.get("fee")), w.get("currency"),
                 w.get("network"), w.get("wallet_address", "")[:20], w.get("status"), str(w.get("created_at"))[:19]]
                for w in rows]
        return ["User", "Amount", "Fee", "Currency", "Network", "Wallet", "Status", "Date"], data
    if dataset == "ledger":
        rows = await db.ledger.find({}).sort("created_at", -1).to_list(10000)
        data = []
        for l in rows:
            u = await db.users.find_one({"_id": ObjectId(l["user_id"])})
            data.append([str(l.get("created_at"))[:19], u.get("name") if u else "?", l.get("type"),
                         money(l.get("amount")), money(l.get("new_balance")), l.get("created_by"), l.get("reason", "")[:40]])
        return ["Date", "User", "Type", "Amount", "Balance", "By", "Reason"], data
    raise HTTPException(400, "Unknown dataset")


@api.get("/admin/export/{dataset}")
async def export_data(dataset: str, format: str = "csv", admin=Depends(require_admin)):
    headers, rows = await build_dataset(dataset)
    fname = f"stableyourshield_{dataset}_{now_utc().strftime('%Y%m%d')}"
    if format == "csv":
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(headers)
        w.writerows(rows)
        buf.seek(0)
        return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv",
            headers={"Content-Disposition": f"attachment; filename={fname}.csv"})
    if format == "pdf":
        from reportlab.lib.pagesizes import A4, landscape
        from reportlab.lib import colors
        from reportlab.lib.units import mm
        from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer
        from reportlab.lib.styles import getSampleStyleSheet
        buf = io.BytesIO()
        doc = SimpleDocTemplate(buf, pagesize=landscape(A4), topMargin=15 * mm, bottomMargin=12 * mm)
        styles = getSampleStyleSheet()
        elems = [Paragraph(f"StableYourShield — {dataset.title()} Report", styles["Title"]),
                 Paragraph(f"Generated {now_utc().strftime('%Y-%m-%d %H:%M UTC')} · {len(rows)} records", styles["Normal"]),
                 Spacer(1, 8)]
        table_data = [headers] + [[str(c) for c in r] for r in rows[:500]]
        t = Table(table_data, repeatRows=1)
        t.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0B1120")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTSIZE", (0, 0), (-1, -1), 7),
            ("GRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#CBD5E1")),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F1F5F9")]),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ]))
        elems.append(t)
        doc.build(elems)
        buf.seek(0)
        return StreamingResponse(buf, media_type="application/pdf",
            headers={"Content-Disposition": f"attachment; filename={fname}.pdf"})
    raise HTTPException(400, "format must be csv or pdf")


@api.get("/")
async def root():
    return {"message": "StableYourShield API", "status": "ok"}


# ----------------------------------------------------------------------------
# SEED
# ----------------------------------------------------------------------------
DEFAULT_SETTINGS = {
    "_id": "config",
    "general": {"platform_name": "StableYourShield", "contact_email": "Stableyshield@gmail.com",
                "support_whatsapp": "+57 311 3330766", "currency": "USD", "timezone": "UTC"},
    "commission": {"direct_lead_bonus": 20, "dlb_enabled": True,
                   "direct_team_income": 10, "dti_enabled": True},
    "royalty": [
        {"team_size": 100, "percent": 1.0}, {"team_size": 200, "percent": 2.0},
        {"team_size": 500, "percent": 2.5}, {"team_size": 1000, "percent": 3.0},
        {"team_size": 5000, "percent": 5.0},
    ],
    "ranks": [
        {"level": 1, "name": "Bronze", "requirement": 5, "basis": "direct", "reward": 50},
        {"level": 2, "name": "Silver", "requirement": 25, "basis": "team", "reward": 250},
        {"level": 3, "name": "Gold", "requirement": 100, "basis": "team", "reward": 500},
        {"level": 4, "name": "Platinum", "requirement": 500, "basis": "team", "reward": 2500},
        {"level": 5, "name": "Emerald", "requirement": 2000, "basis": "team", "reward": 10000},
        {"level": 6, "name": "Topaz", "requirement": 5000, "basis": "team", "reward": 25000},
        {"level": 7, "name": "Diamond", "requirement": 10000, "basis": "team", "reward": 100000},
    ],
    "withdrawal": {"min_amount": 20, "max_amount": 50000, "fee_percent": 5,
                   "allowed_days": [0, 1, 2, 3, 4], "open_time": "09:00", "close_time": "12:00",
                   "daily_limit": 10000, "monthly_limit": 100000, "wallet_cooldown_hours": 24},
    "crypto": {"coins": ["USDT", "USDC"], "networks": ["TRON (TRC20)", "Ethereum (ERC20)", "BSC (BEP20)"],
               "deposit_wallet": "TXk9Yz3mNq7StableShieldWalletDemo8Bv2Lp", "confirmations_required": 12},
    "disclaimer": "Investment/trading returns are not guaranteed and may vary. Past performance does not guarantee future results.",
}

DEFAULT_PACKAGES = [
    {"name": "Starter", "min_amount": 200, "max_amount": 499, "duration_days": 180,
     "return_rate": 1.0, "description": "Entry-level performance package.", "terms": "Min $200. Returns are admin-declared and not guaranteed.", "status": "active"},
    {"name": "Growth", "min_amount": 500, "max_amount": 999, "duration_days": 180,
     "return_rate": 1.2, "description": "Balanced growth package.", "terms": "Returns vary daily per declared performance rate.", "status": "active"},
    {"name": "Premium", "min_amount": 1000, "max_amount": 4999, "duration_days": 365,
     "return_rate": 1.5, "description": "Premium tier with higher declared rate.", "terms": "Non-guaranteed performance rate.", "status": "active"},
    {"name": "Elite", "min_amount": 5000, "max_amount": 100000, "duration_days": 365,
     "return_rate": 1.8, "description": "Elite institutional-style package.", "terms": "Non-guaranteed performance rate.", "status": "active"},
]


@app.on_event("startup")
async def startup():
    try:
        init_storage()
        logger.info("Object storage initialized")
    except Exception as e:
        logger.error(f"Storage init failed: {e}")
    await db.users.create_index("email", unique=True)
    await db.users.create_index("phone")
    await db.users.create_index("referral_code")
    await db.users.create_index("sponsor_id")
    await db.deposits.create_index("tx_hash")
    await db.ledger.create_index("user_id")
    await db.wallets.create_index("user_id", unique=True)
    # settings
    if not await db.settings.find_one({"_id": "config"}):
        await db.settings.insert_one(DEFAULT_SETTINGS)
    # packages
    if await db.packages.count_documents({}) == 0:
        for p in DEFAULT_PACKAGES:
            p["created_at"] = now_utc()
            await db.packages.insert_one(p)
    # admin
    admin_email = os.environ["ADMIN_EMAIL"].lower()
    admin_pw = os.environ["ADMIN_PASSWORD"]
    existing = await db.users.find_one({"email": admin_email})
    if not existing:
        await db.users.insert_one({"name": "Super Admin", "email": admin_email,
            "phone": "+10000000000", "password_hash": hash_password(admin_pw),
            "role": "super_admin", "referral_code": "ADMIN0", "sponsor_id": None,
            "email_verified": True, "phone_verified": True, "status": "verified",
            "kyc_status": "verified", "wallet_address": "", "avatar": "", "two_fa": False,
            "created_at": now_utc(), "last_login": None})
    elif not verify_password(admin_pw, existing.get("password_hash", "")):
        await db.users.update_one({"email": admin_email}, {"$set": {"password_hash": hash_password(admin_pw)}})
    # demo user + team
    await seed_demo()
    logger.info("Startup seed complete")


async def seed_demo():
    demo_email = os.environ["DEMO_EMAIL"].lower()
    demo_pw = os.environ["DEMO_PASSWORD"]
    if await db.users.find_one({"email": demo_email}):
        return
    res = await db.users.insert_one({"name": "John Carter", "email": demo_email,
        "phone": "+15551234567", "password_hash": hash_password(demo_pw), "role": "user",
        "referral_code": "SYSJOHN1", "sponsor_id": None, "email_verified": True,
        "phone_verified": True, "status": "verified", "kyc_status": "verified",
        "wallet_address": "TJohnDemoWalletAddress12345", "avatar": "", "two_fa": False,
        "created_at": now_utc() - timedelta(days=45), "last_login": now_utc()})
    demo_id = str(res.inserted_id)
    await get_wallet(demo_id)
    # demo downline
    pkgs = await db.packages.find({}).to_list(10)
    names = ["Alice Morgan", "Bob Chen", "Carla Diaz", "David Kim", "Eva Rossi",
             "Frank Lee", "Grace Park", "Hugo Silva"]
    child_ids = []
    for i, nm in enumerate(names):
        sponsor = demo_id if i < 5 else child_ids[i % 3]
        r = await db.users.insert_one({"name": nm, "email": f"member{i}@sys-demo.com",
            "phone": f"+1555000{1000+i}", "password_hash": hash_password("Member@123"),
            "role": "user", "referral_code": gen_ref_code(), "sponsor_id": sponsor,
            "email_verified": True, "phone_verified": True, "status": "verified",
            "kyc_status": "not_submitted", "wallet_address": "", "avatar": "", "two_fa": False,
            "created_at": now_utc() - timedelta(days=40 - i * 3), "last_login": now_utc()})
        cid = str(r.inserted_id)
        child_ids.append(cid)
        await get_wallet(cid)
        pkg = pkgs[i % len(pkgs)]
        amt = pkg["min_amount"]
        dep = {"user_id": cid, "package_id": str(pkg["_id"]), "package_name": pkg["name"],
               "amount": amt, "received_amount": amt, "currency": "USDT", "network": "TRON (TRC20)",
               "destination_address": DEFAULT_SETTINGS["crypto"]["deposit_wallet"], "sender_address": "",
               "tx_hash": f"demoTx{i}{secrets.token_hex(6)}", "block_number": 1000 + i,
               "confirmations": 20, "status": "pending", "created_at": now_utc() - timedelta(days=35 - i * 2)}
        dr = await db.deposits.insert_one(dep)
        d = await db.deposits.find_one({"_id": dr.inserted_id})
        await confirm_deposit_internal(d)
    # demo's own investment
    pkg = pkgs[2]
    dep = {"user_id": demo_id, "package_id": str(pkg["_id"]), "package_name": pkg["name"],
           "amount": 2000, "received_amount": 2000, "currency": "USDT", "network": "TRON (TRC20)",
           "destination_address": DEFAULT_SETTINGS["crypto"]["deposit_wallet"], "sender_address": "",
           "tx_hash": f"demoTxJohn{secrets.token_hex(6)}", "block_number": 999, "confirmations": 20,
           "status": "pending", "created_at": now_utc() - timedelta(days=30)}
    dr = await db.deposits.insert_one(dep)
    await confirm_deposit_internal(await db.deposits.find_one({"_id": dr.inserted_id}))
    # apply a few return batches to build history
    for day_ago, rate in [(20, 1.2), (15, 1.5), (10, 0.8), (5, 1.3), (2, 1.0)]:
        date = (now_utc() - timedelta(days=day_ago)).strftime("%Y-%m-%d")
        invs = await db.investments.find({"status": "active"}).to_list(1000)
        batch = {"rate": rate, "date": date, "package_id": None, "applied_by": "system-seed",
                 "note": "seed", "created_at": now_utc() - timedelta(days=day_ago),
                 "user_count": 0, "total_amount": 0.0}
        bres = await db.return_batches.insert_one(batch)
        total = 0.0
        for inv in invs:
            credit = money(inv["principal"] * rate / 100)
            led = await post_ledger(inv["user_id"], "return_credit", credit,
                              f"Return credit {rate}% on ${inv['principal']}",
                              created_by="system-seed", reference=str(bres.inserted_id))
            # backdate ledger for chart
            await db.ledger.update_one({"_id": led["_id"]},
                {"$set": {"created_at": now_utc() - timedelta(days=day_ago)}})
            await db.investments.update_one({"_id": inv["_id"]},
                {"$inc": {"total_returns": credit, "current_value": credit}})
            total += credit
            u = await db.users.find_one({"_id": ObjectId(inv["user_id"])})
            if u and u.get("sponsor_id"):
                tb = money(credit * 10 / 100)
                await post_ledger(u["sponsor_id"], "team_bonus", tb, "Direct Team Income 10%",
                                  created_by="system-seed", reference=str(bres.inserted_id))
        await db.return_batches.update_one({"_id": bres.inserted_id},
            {"$set": {"user_count": len(invs), "total_amount": money(total)}})


app.include_router(api)
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("shutdown")
async def shutdown():
    client.close()
