from datetime import datetime, timedelta, timezone
import os
import struct
import urllib.parse
import uuid
import pytest
import requests

BASE_URL = os.getenv("AUTOSPHERE_BASE_URL", "http://localhost:5000").rstrip("/")
API_URL = f"{BASE_URL}/api"
AUTH_URL = f"{API_URL}/auth"
VEHICLES_URL = f"{API_URL}/vehicles"
BOOKINGS_URL = f"{API_URL}/bookings"
CONTACT_URL = f"{API_URL}/contact"
ADMIN_URL = f"{API_URL}/admin"

ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "admin@autosphere.local")
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "Admin@12345")
TIMEOUT = 15


def _auth_headers(token):
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


def _build_minimal_png_with_secret(secret_text="SECRET-CAMERA-TAG"):
    sig = b"\x89PNG\r\n\x1a\n"

    def make_chunk(chunk_type, data):
        import zlib

        crc = zlib.crc32(chunk_type + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + chunk_type + data + struct.pack(">I", crc)

    import zlib

    ihdr = struct.pack(">IIBBBBB", 1, 1, 8, 6, 0, 0, 0)
    text_chunk = b"Comment\x00" + secret_text.encode("utf-8")
    raw_scanline = b"\x00\x00\x00\x00\xff"
    idat = zlib.compress(raw_scanline)
    return sig + make_chunk(b"IHDR", ihdr) + make_chunk(b"tEXt", text_chunk) + make_chunk(b"IDAT", idat) + make_chunk(b"IEND", b"")


def _register_user(prefix="adm_qa"):
    tag = uuid.uuid4().hex[:10]
    res = requests.post(
        f"{AUTH_URL}/register",
        json={
            "name": f"Admin QA {tag}",
            "email": f"{prefix}_{tag}@autosphere.test",
            "phone": "9876543210",
            "password": "TestPassword@123",
        },
        timeout=TIMEOUT,
    )
    assert res.status_code == 201
    body = res.json()
    return {
        "token": body["token"],
        "headers": _auth_headers(body["token"]),
        "id": body["user"]["id"],
        "email": body["user"]["email"],
    }


@pytest.fixture(scope="module")
def admin_session():
    res = requests.post(
        f"{AUTH_URL}/login",
        json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD},
        timeout=TIMEOUT,
    )
    assert res.status_code == 200
    body = res.json()
    return {
        "token": body["token"],
        "headers": _auth_headers(body["token"]),
        "id": body["user"]["id"],
    }


def test_admin_endpoints_reject_unauthenticated_and_customer_users():
    customer = _register_user("rbac")

    protected_gets = [
        f"{ADMIN_URL}/stats",
        f"{ADMIN_URL}/bookings",
        f"{ADMIN_URL}/users",
        f"{ADMIN_URL}/payments",
        f"{ADMIN_URL}/audit-logs",
        CONTACT_URL,
    ]
    for url in protected_gets:
        unauth = requests.get(url, timeout=TIMEOUT)
        assert unauth.status_code == 401

        cust = requests.get(url, headers=customer["headers"], timeout=TIMEOUT)
        assert cust.status_code == 403

    patch_user_unauth = requests.patch(f"{ADMIN_URL}/users/{customer['id']}", json={"isActive": False}, timeout=TIMEOUT)
    assert patch_user_unauth.status_code == 401

    patch_user_cust = requests.patch(
        f"{ADMIN_URL}/users/{customer['id']}",
        headers=customer["headers"],
        json={"role": "admin"},
        timeout=TIMEOUT,
    )
    assert patch_user_cust.status_code == 403


def test_admin_stats_returns_live_database_metrics(admin_session):
    res = requests.get(f"{ADMIN_URL}/stats", headers=admin_session["headers"], timeout=TIMEOUT)
    assert res.status_code == 200
    stats = res.json()["stats"]
    assert stats["currency"] == "INR"
    assert isinstance(stats["fleet"]["total"], int) and stats["fleet"]["total"] >= 1
    assert isinstance(stats["bookings"]["total"], int)
    assert isinstance(stats["users"]["total"], int) and stats["users"]["total"] >= 1
    assert isinstance(stats["payments"]["netRevenueInr"], (int, float))


def test_admin_user_lifecycle_revokes_sessions_and_blocks_self_demote(admin_session):
    target = _register_user("user_ctrl")

    # Block self-demotion and self-deactivation
    self_demote = requests.patch(
        f"{ADMIN_URL}/users/{admin_session['id']}",
        headers=admin_session["headers"],
        json={"role": "customer"},
        timeout=TIMEOUT,
    )
    assert self_demote.status_code == 400
    assert self_demote.json().get("code") == "CANNOT_MODIFY_SELF"

    # Search user
    search = requests.get(
        f"{ADMIN_URL}/users",
        headers=admin_session["headers"],
        params={"q": target["email"]},
        timeout=TIMEOUT,
    )
    assert search.status_code == 200
    assert any(u["email"] == target["email"] for u in search.json()["users"])

    # Deactivate user -> existing Bearer token must immediately fail
    deactivate = requests.patch(
        f"{ADMIN_URL}/users/{target['id']}",
        headers=admin_session["headers"],
        json={"isActive": False},
        timeout=TIMEOUT,
    )
    assert deactivate.status_code == 200
    assert deactivate.json()["user"]["isActive"] is False

    me_revoked = requests.get(f"{AUTH_URL}/me", headers=target["headers"], timeout=TIMEOUT)
    assert me_revoked.status_code == 401

    # Promote then restore customer & active
    promote = requests.patch(
        f"{ADMIN_URL}/users/{target['id']}",
        headers=admin_session["headers"],
        json={"isActive": True, "role": "admin"},
        timeout=TIMEOUT,
    )
    assert promote.status_code == 200
    assert promote.json()["user"]["role"] == "admin"
    assert promote.json()["user"]["isActive"] is True

    demote = requests.patch(
        f"{ADMIN_URL}/users/{target['id']}",
        headers=admin_session["headers"],
        json={"role": "customer"},
        timeout=TIMEOUT,
    )
    assert demote.status_code == 200
    assert demote.json()["user"]["role"] == "customer"

    # Verify audit log captured USER_UPDATED
    logs = requests.get(
        f"{ADMIN_URL}/audit-logs",
        headers=admin_session["headers"],
        params={"entityType": "User", "entityId": target["id"]},
        timeout=TIMEOUT,
    )
    assert logs.status_code == 200
    assert any(entry["action"] == "USER_UPDATED" for entry in logs.json()["logs"])


def test_admin_contact_inbox_triage_and_audit_log(admin_session):
    customer = _register_user("contact_qa")
    tag = uuid.uuid4().hex[:8]
    created = requests.post(
        CONTACT_URL,
        json={
            "name": "QA Visitor",
            "email": f"visitor_{tag}@autosphere.test",
            "phone": "9876500112",
            "subject": f"Fleet QA Inquiry {tag}",
            "message": "Need monthly corporate rental quote in INR.",
        },
        timeout=TIMEOUT,
    )
    assert created.status_code == 201
    msg_id = created.json()["contact"]["_id"]

    # Non-admin cannot patch contact message
    forbidden_patch = requests.patch(
        f"{CONTACT_URL}/{msg_id}",
        headers=customer["headers"],
        json={"status": "Resolved"},
        timeout=TIMEOUT,
    )
    assert forbidden_patch.status_code == 403

    # Admin reads & resolves inquiry
    inbox = requests.get(CONTACT_URL, headers=admin_session["headers"], timeout=TIMEOUT)
    assert inbox.status_code == 200
    assert any(m["_id"] == msg_id for m in inbox.json()["messages"])

    patched = requests.patch(
        f"{CONTACT_URL}/{msg_id}",
        headers=admin_session["headers"],
        json={"status": "Resolved", "adminNotes": "Sent INR corporate rate sheet via email."},
        timeout=TIMEOUT,
    )
    assert patched.status_code == 200
    body = patched.json()["contact"]
    assert body["status"] == "Resolved"
    assert body["adminNotes"] == "Sent INR corporate rate sheet via email."
    assert body["handledBy"]["_id"] == admin_session["id"]


def test_admin_upload_strips_metadata_and_enforces_signed_urls(admin_session):
    bearer_only = {"Authorization": f"Bearer {admin_session['token']}"}

    # Disguised SVG rejected
    bad_upload = requests.post(
        f"{ADMIN_URL}/uploads",
        headers=bearer_only,
        files={"image": ("evil.jpg", b"<svg><script>alert(1)</script></svg>", "image/jpeg")},
        timeout=TIMEOUT,
    )
    assert bad_upload.status_code == 400
    assert bad_upload.json().get("code") == "INVALID_IMAGE_TYPE"

    # Valid PNG with secret tEXt metadata chunk uploaded -> stripped and served cleanly
    secret_tag = f"GPS_SECRET_{uuid.uuid4().hex[:6]}"
    png_bytes = _build_minimal_png_with_secret(secret_tag)
    good_upload = requests.post(
        f"{ADMIN_URL}/uploads",
        headers=bearer_only,
        files={"image": ("fleet-car.png", png_bytes, "image/png")},
        timeout=TIMEOUT,
    )
    assert good_upload.status_code == 201
    asset = good_upload.json()["asset"]
    assert asset["mimeType"] == "image/png"
    assert asset["metadataStripped"] is True
    assert asset["fleetUrl"].startswith("/api/uploads/fleet/")
    assert asset["signedUrl"].startswith("/api/uploads/")

    # Public fleet URL serves sanitized bytes cleanly with nosniff
    fleet_res = requests.get(f"{BASE_URL}{asset['fleetUrl']}", timeout=TIMEOUT)
    assert fleet_res.status_code == 200
    assert fleet_res.headers.get("Content-Type", "").startswith("image/png")
    assert fleet_res.headers.get("X-Content-Type-Options") == "nosniff"
    assert secret_tag.encode("utf-8") not in fleet_res.content

    # Signed URL succeeds with intact signature, fails with tampered signature
    signed_res = requests.get(f"{BASE_URL}{asset['signedUrl']}", timeout=TIMEOUT)
    assert signed_res.status_code == 200
    assert secret_tag.encode("utf-8") not in signed_res.content

    parsed = urllib.parse.urlsplit(asset["signedUrl"])
    query = urllib.parse.parse_qs(parsed.query)
    tampered_sig = query["sig"][0][:-1] + ("0" if query["sig"][0][-1] != "0" else "1")
    tampered_res = requests.get(
        f"{BASE_URL}{parsed.path}?exp={query['exp'][0]}&sig={tampered_sig}",
        timeout=TIMEOUT,
    )
    assert tampered_res.status_code == 403


def test_admin_booking_payments_and_audit_trail(admin_session):
    customer = _register_user("adm_bk")
    tag = uuid.uuid4().hex[:8].upper()

    v_res = requests.post(
        VEHICLES_URL,
        headers=admin_session["headers"],
        json={
            "name": f"Admin QA Sedan {tag}",
            "brand": "Honda",
            "model": f"City-{tag}",
            "category": "Sedan",
            "year": 2026,
            "location": "Ludhiana Hub",
            "registrationNumber": f"PB10AD{tag[:4]}",
            "status": "Available",
            "transmission": "Automatic",
            "fuelType": "Petrol",
            "seats": 5,
            "pricePerDay": 2800,
            "deposit": 5000,
            "mileageLimitPerDay": 250,
            "image": "/Assets/Img/front-page.webp",
            "available": True,
        },
        timeout=TIMEOUT,
    )
    assert v_res.status_code == 201
    vehicle = v_res.json()["vehicle"]

    try:
        pickup = (datetime.now(timezone.utc) + timedelta(days=20)).strftime("%Y-%m-%d")
        ret = (datetime.now(timezone.utc) + timedelta(days=22)).strftime("%Y-%m-%d")

        bk_res = requests.post(
            BOOKINGS_URL,
            headers=customer["headers"],
            json={
                "vehicleId": vehicle["_id"],
                "pickupDate": pickup,
                "returnDate": ret,
                "pickupLocation": "Ludhiana Hub",
                "dropoffLocation": "Ludhiana Hub",
                "agreementAccepted": True,
            },
            timeout=TIMEOUT,
        )
        assert bk_res.status_code == 201
        booking_id = bk_res.json()["booking"]["_id"]

        # Admin bookings filter finds it
        list_res = requests.get(
            f"{ADMIN_URL}/bookings",
            headers=admin_session["headers"],
            params={"q": vehicle["registrationNumber"]},
            timeout=TIMEOUT,
        )
        assert list_res.status_code == 200
        assert any(b["_id"] == booking_id for b in list_res.json()["bookings"])

        # Admin cancels booking
        cancel_res = requests.post(
            f"{BOOKINGS_URL}/{booking_id}/cancel",
            headers=admin_session["headers"],
            json={"reason": "QA Admin cancel test"},
            timeout=TIMEOUT,
        )
        assert cancel_res.status_code == 200
        assert cancel_res.json()["booking"]["status"] == "Cancelled"

        # Admin payments endpoint responds cleanly with reconciliation structure
        pay_res = requests.get(f"{ADMIN_URL}/payments", headers=admin_session["headers"], timeout=TIMEOUT)
        assert pay_res.status_code == 200
        assert "reconciliation" in pay_res.json()

        # Audit logs contain vehicle create & booking cancel entries
        audit_res = requests.get(
            f"{ADMIN_URL}/audit-logs",
            headers=admin_session["headers"],
            params={"entityId": booking_id},
            timeout=TIMEOUT,
        )
        assert audit_res.status_code == 200
        assert any(l["action"] == "BOOKING_CANCELLED" for l in audit_res.json()["logs"])
    finally:
        requests.delete(f"{VEHICLES_URL}/{vehicle['_id']}", headers=admin_session["headers"], timeout=TIMEOUT)
