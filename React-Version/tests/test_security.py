import os
import uuid
import pytest
import requests

BASE_URL = os.getenv("AUTOSPHERE_BASE_URL", "http://localhost:5000").rstrip("/")
API_URL = f"{BASE_URL}/api"
AUTH_URL = f"{API_URL}/auth"
VEHICLES_URL = f"{API_URL}/vehicles"
BOOKINGS_URL = f"{API_URL}/bookings"
PAYMENTS_URL = f"{API_URL}/payments"
CONTACT_URL = f"{API_URL}/contact"
ADMIN_URL = f"{API_URL}/admin"
TIMEOUT = 15


def _register_user(prefix="sec_qa"):
    tag = uuid.uuid4().hex[:10]
    res = requests.post(
        f"{AUTH_URL}/register",
        json={
            "name": f"Security QA {tag}",
            "email": f"{prefix}_{tag}@autosphere.test",
            "phone": "9876543210",
            "password": "TestPassword@123",
        },
        timeout=TIMEOUT,
    )
    assert res.status_code == 201, res.text
    body = res.json()
    return {
        "id": body["user"]["id"],
        "token": body["token"],
        "headers": {"Authorization": f"Bearer {body['token']}", "Content-Type": "application/json"},
    }


def test_security_headers_and_health_contract():
    res = requests.get(f"{API_URL}/health", timeout=TIMEOUT)
    assert res.status_code == 200
    body = res.json()
    assert body["success"] is True
    assert body["status"] == "ok"
    assert body["database"] == "connected"
    assert "MONGO_URI" not in res.text

    assert res.headers.get("X-Content-Type-Options") == "nosniff"
    assert "X-Powered-By" not in res.headers
    assert res.headers.get("X-Request-Id")
    assert res.headers.get("Referrer-Policy") == "strict-origin-when-cross-origin"
    csp = res.headers.get("Content-Security-Policy", "")
    assert "default-src 'self'" in csp
    assert "unsafe-eval" not in csp

    catalog_res = requests.get(VEHICLES_URL, timeout=TIMEOUT)
    assert catalog_res.status_code == 200
    assert "RateLimit-Limit" in catalog_res.headers
    assert "RateLimit-Remaining" in catalog_res.headers
    assert "RateLimit-Reset" in catalog_res.headers


def test_cors_allowlist_permits_client_origin_and_blocks_untrusted_origin():
    allowed = requests.options(
        f"{API_URL}/vehicles",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
        },
        timeout=TIMEOUT,
    )
    assert allowed.headers.get("Access-Control-Allow-Origin") == "http://localhost:5173"
    assert allowed.headers.get("Access-Control-Allow-Credentials") == "true"

    evil = requests.get(
        f"{API_URL}/vehicles",
        headers={"Origin": "https://evil.attacker.example"},
        timeout=TIMEOUT,
    )
    assert evil.headers.get("Access-Control-Allow-Origin") is None


def test_nosql_injection_operators_and_unknown_routes_rejected():
    login_inj = requests.post(
        f"{AUTH_URL}/login",
        json={"email": {"$ne": ""}, "password": {"$gt": ""}},
        timeout=TIMEOUT,
    )
    assert login_inj.status_code == 400
    assert login_inj.json()["code"] == "NOSQL_OPERATOR_REJECTED"

    search_inj = requests.post(
        f"{VEHICLES_URL}/search",
        json={"$where": "1==1"},
        timeout=TIMEOUT,
    )
    assert search_inj.status_code == 400
    assert search_inj.json()["code"] == "NOSQL_OPERATOR_REJECTED"

    query_inj = requests.get(f"{VEHICLES_URL}?category[$ne]=SUV", timeout=TIMEOUT)
    assert query_inj.status_code == 400
    assert query_inj.json()["code"] == "NOSQL_OPERATOR_REJECTED"

    missing = requests.get(f"{API_URL}/nonexistent-route-probe?token=secret123", timeout=TIMEOUT)
    assert missing.status_code == 404
    missing_body = missing.json()
    assert missing_body["success"] is False
    assert missing_body["code"] == "ROUTE_NOT_FOUND"
    assert "secret123" not in missing.text


def test_zod_validation_rejects_tampered_fields_and_honeypot():
    # Contact honeypot triggered -> 400
    bot_contact = requests.post(
        CONTACT_URL,
        json={
            "name": "Spam Bot",
            "email": "bot@example.com",
            "message": "Buy SEO links now!",
            "website": "https://spam.example",
        },
        timeout=TIMEOUT,
    )
    assert bot_contact.status_code == 400

    # Unknown status injection on public contact rejected
    tampered_contact = requests.post(
        CONTACT_URL,
        json={
            "name": "Real Visitor",
            "email": "visitor_sec@autosphere.test",
            "message": "<script>alert('xss')</script>Legit inquiry body.",
            "status": "Resolved",
        },
        timeout=TIMEOUT,
    )
    assert tampered_contact.status_code == 400

    # Script tag stripped when legit contact message is accepted
    clean_contact = requests.post(
        CONTACT_URL,
        json={
            "name": "Safe Visitor",
            "email": "safe_visitor@autosphere.test",
            "message": "<script>alert(1)</script>Need sedan availability.",
        },
        timeout=TIMEOUT,
    )
    assert clean_contact.status_code == 201
    saved_msg = clean_contact.json()["contact"]["message"]
    assert "<script>" not in saved_msg

    # Invalid payment fields rejected cleanly via strict Zod schema
    user = _register_user("zod_sec")
    bad_order = requests.post(
        f"{PAYMENTS_URL}/order",
        headers=user["headers"],
        json={"bookingId": "000000000000000000000000", "unexpectedField": "evil"},
        timeout=TIMEOUT,
    )
    assert bad_order.status_code == 400
    assert bad_order.json()["code"] == "RESTRICTED_OR_UNKNOWN_FIELD"

    # Malformed ObjectId caught consistently at validation boundary
    bad_id = requests.get(f"{BOOKINGS_URL}/not-an-objectid", headers=user["headers"], timeout=TIMEOUT)
    assert bad_id.status_code == 400
    assert bad_id.json()["code"] == "VALIDATION_ERROR"


def test_upload_key_path_traversal_blocked():
    res = requests.get(f"{API_URL}/uploads/..%2F..%2F.env", timeout=TIMEOUT)
    assert res.status_code in (400, 404)

    fleet_res = requests.get(f"{API_URL}/uploads/fleet/not-a-uuid.jpg", timeout=TIMEOUT)
    assert fleet_res.status_code == 400
