import os
import uuid
import pytest
import requests

BASE_URL = os.getenv("AUTOSPHERE_BASE_URL", "http://localhost:5000").rstrip("/")
API_URL = f"{BASE_URL}/api"
AUTH_URL = f"{API_URL}/auth"
VEHICLES_URL = f"{API_URL}/vehicles"
CONTACT_URL = f"{API_URL}/contact"

ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "admin@autosphere.local")
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "Admin@12345")
TIMEOUT = 10

CSRF_HEADERS = {
    "X-Requested-With": "XMLHttpRequest",
    "Origin": "http://localhost:5173",
}


def _new_user_payload(prefix="auth_qa"):
    tag = uuid.uuid4().hex[:10]
    return {
        "name": f"Auth QA {tag}",
        "email": f"{prefix}_{tag}@autosphere.test",
        "phone": "+91 98765-43210",
        "password": "TestPassword@123",
    }


def _register(payload=None):
    data = payload or _new_user_payload()
    return requests.post(f"{AUTH_URL}/register", json=data, timeout=TIMEOUT), data


def test_register_creates_customer_normalizes_fields_and_sets_refresh_cookie():
    raw_tag = uuid.uuid4().hex[:10]
    payload = {
        "name": "  Phase One Rider  ",
        "email": f"  Phase1_{raw_tag}@AutoSphere.Test ",
        "phone": "+91 98765-43210",
        "password": "StrongPassword@123",
    }
    res, _ = _register(payload)
    assert res.status_code == 201, f"Expected 201 on register, got {res.status_code}: {res.text}"

    body = res.json()
    assert body.get("success") is True
    assert isinstance(body.get("token"), str) and len(body["token"].split(".")) == 3

    user = body.get("user")
    assert isinstance(user, dict)
    assert user["email"] == f"phase1_{raw_tag}@autosphere.test"
    assert user["phone"] == "+919876543210"
    assert user["role"] == "customer"
    assert user["emailVerified"] is False
    assert "password" not in user
    assert "passwordResetTokenHash" not in user
    assert "emailVerificationTokenHash" not in user

    set_cookie = res.headers.get("Set-Cookie", "")
    assert "autosphere_refresh=" in set_cookie
    assert "HttpOnly" in set_cookie


def test_register_rejects_restricted_role_or_flags():
    payload = _new_user_payload("restricted")
    payload["role"] = "admin"
    res = requests.post(f"{AUTH_URL}/register", json=payload, timeout=TIMEOUT)
    assert res.status_code == 400, f"Mass-assignment role must be rejected: {res.status_code} {res.text}"


def test_register_rejects_weak_and_common_passwords():
    for bad_pw in ("short1", "password123", "12345678"):
        payload = _new_user_payload("weakpw")
        payload["password"] = bad_pw
        res = requests.post(f"{AUTH_URL}/register", json=payload, timeout=TIMEOUT)
        assert res.status_code == 400, f"Weak password '{bad_pw}' must return 400, got {res.status_code}"


def test_register_duplicate_email_case_insensitive_returns_409():
    res1, data = _register()
    assert res1.status_code == 201

    dup_payload = {
        **data,
        "email": f"  {data['email'].upper()} ",
    }
    res2 = requests.post(f"{AUTH_URL}/register", json=dup_payload, timeout=TIMEOUT)
    assert res2.status_code == 409


def test_login_normalizes_email_and_hydrates_me():
    reg_res, data = _register()
    assert reg_res.status_code == 201

    session = requests.Session()
    login_res = session.post(
        f"{AUTH_URL}/login",
        json={
            "email": f"  {data['email'].upper()} ",
            "password": data["password"],
        },
        timeout=TIMEOUT,
    )
    assert login_res.status_code == 200, f"Login failed: {login_res.status_code} {login_res.text}"
    body = login_res.json()
    token = body.get("token")
    assert token
    assert "autosphere_refresh" in session.cookies.get_dict()

    me_res = requests.get(
        f"{AUTH_URL}/me",
        headers={"Authorization": f"Bearer {token}"},
        timeout=TIMEOUT,
    )
    assert me_res.status_code == 200
    me_user = me_res.json().get("user")
    assert me_user["email"] == data["email"].lower()
    assert me_user["role"] == "customer"


def test_login_lockout_after_5_failed_attempts_returns_429_and_retry_after():
    reg_res, data = _register(_new_user_payload("lockout"))
    assert reg_res.status_code == 201

    for attempt in range(5):
        fail_res = requests.post(
            f"{AUTH_URL}/login",
            json={"email": data["email"], "password": "WrongPassword!999"},
            timeout=TIMEOUT,
        )
        assert fail_res.status_code == 401, f"Attempt {attempt + 1} expected 401, got {fail_res.status_code}"

    blocked = requests.post(
        f"{AUTH_URL}/login",
        json={"email": data["email"], "password": data["password"]},
        timeout=TIMEOUT,
    )
    assert blocked.status_code == 429, f"Expected 429 lockout after 5 failures, got {blocked.status_code}"
    assert int(blocked.headers.get("Retry-After", "0")) > 0


def test_successful_login_resets_failed_login_counter():
    reg_res, data = _register(_new_user_payload("reset_counter"))
    assert reg_res.status_code == 201

    for _ in range(4):
        res = requests.post(
            f"{AUTH_URL}/login",
            json={"email": data["email"], "password": "WrongPassword!999"},
            timeout=TIMEOUT,
        )
        assert res.status_code == 401

    ok_res = requests.post(
        f"{AUTH_URL}/login",
        json={"email": data["email"], "password": data["password"]},
        timeout=TIMEOUT,
    )
    assert ok_res.status_code == 200

    # Counter was reset, so 4 new failures must return 401 (not immediate 429).
    for _ in range(4):
        res = requests.post(
            f"{AUTH_URL}/login",
            json={"email": data["email"], "password": "WrongPassword!999"},
            timeout=TIMEOUT,
        )
        assert res.status_code == 401


def test_refresh_cookie_flow_and_csrf_protection():
    session = requests.Session()
    payload = _new_user_payload("refresh")
    reg_res = session.post(f"{AUTH_URL}/register", json=payload, timeout=TIMEOUT)
    assert reg_res.status_code == 201

    # Missing CSRF header must be blocked.
    no_csrf = session.post(f"{AUTH_URL}/refresh", timeout=TIMEOUT)
    assert no_csrf.status_code == 403

    # Disallowed Origin must be blocked.
    bad_origin = session.post(
        f"{AUTH_URL}/refresh",
        headers={"X-Requested-With": "XMLHttpRequest", "Origin": "https://evil.example"},
        timeout=TIMEOUT,
    )
    assert bad_origin.status_code == 403

    # Valid cookie + CSRF header issues a fresh access token.
    ok_refresh = session.post(f"{AUTH_URL}/refresh", headers=CSRF_HEADERS, timeout=TIMEOUT)
    assert ok_refresh.status_code == 200, f"Refresh failed: {ok_refresh.status_code} {ok_refresh.text}"
    refreshed_token = ok_refresh.json().get("token")
    assert refreshed_token

    me_res = requests.get(
        f"{AUTH_URL}/me",
        headers={"Authorization": f"Bearer {refreshed_token}"},
        timeout=TIMEOUT,
    )
    assert me_res.status_code == 200


def test_logout_revokes_access_token_and_refresh_cookie_via_token_version():
    session = requests.Session()
    payload = _new_user_payload("logout_rev")
    reg_res = session.post(f"{AUTH_URL}/register", json=payload, timeout=TIMEOUT)
    assert reg_res.status_code == 201
    token_before = reg_res.json()["token"]

    logout_res = session.post(
        f"{AUTH_URL}/logout",
        headers={**CSRF_HEADERS, "Authorization": f"Bearer {token_before}"},
        timeout=TIMEOUT,
    )
    assert logout_res.status_code == 200

    # Old Bearer JWT must be rejected immediately because tokenVersion incremented.
    me_after = requests.get(
        f"{AUTH_URL}/me",
        headers={"Authorization": f"Bearer {token_before}"},
        timeout=TIMEOUT,
    )
    assert me_after.status_code == 401

    # Refresh without valid cookie must fail.
    refresh_after = session.post(f"{AUTH_URL}/refresh", headers=CSRF_HEADERS, timeout=TIMEOUT)
    assert refresh_after.status_code == 401


def test_role_rejection_between_customer_and_admin():
    reg_res, _ = _register(_new_user_payload("rolecheck"))
    assert reg_res.status_code == 201
    customer_headers = {"Authorization": f"Bearer {reg_res.json()['token']}"}

    assert requests.get(CONTACT_URL, headers=customer_headers, timeout=TIMEOUT).status_code == 403
    assert (
        requests.post(
            VEHICLES_URL,
            headers=customer_headers,
            json={"name": "Blocked Car"},
            timeout=TIMEOUT,
        ).status_code
        == 403
    )

    admin_res = requests.post(
        f"{AUTH_URL}/login",
        json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD},
        timeout=TIMEOUT,
    )
    assert admin_res.status_code == 200, f"Admin login failed: {admin_res.status_code} {admin_res.text}"
    admin_headers = {"Authorization": f"Bearer {admin_res.json()['token']}"}
    assert requests.get(CONTACT_URL, headers=admin_headers, timeout=TIMEOUT).status_code == 200


def test_forgot_password_no_enumeration_and_invalid_token_checks():
    reg_res, data = _register(_new_user_payload("pwreset_http"))
    assert reg_res.status_code == 201

    existing_res = requests.post(
        f"{AUTH_URL}/forgot-password",
        json={"email": data["email"]},
        timeout=TIMEOUT,
    )
    unknown_res = requests.post(
        f"{AUTH_URL}/forgot-password",
        json={"email": f"nobody_{uuid.uuid4().hex[:8]}@autosphere.test"},
        timeout=TIMEOUT,
    )
    assert existing_res.status_code == 200
    assert unknown_res.status_code == 200
    assert existing_res.json().get("message") == unknown_res.json().get("message")

    bad_email_res = requests.post(
        f"{AUTH_URL}/forgot-password",
        json={"email": "not-an-email"},
        timeout=TIMEOUT,
    )
    assert bad_email_res.status_code == 400

    bad_reset = requests.post(
        f"{AUTH_URL}/reset-password",
        json={"token": "invalid-reset-token", "password": "NewStrongPassword@123"},
        timeout=TIMEOUT,
    )
    assert bad_reset.status_code == 400

    bad_verify = requests.post(
        f"{AUTH_URL}/verify-email",
        json={"token": "invalid-verify-token"},
        timeout=TIMEOUT,
    )
    assert bad_verify.status_code == 400

    assert requests.post(f"{AUTH_URL}/resend-verification", timeout=TIMEOUT).status_code == 401
    resend_res = requests.post(
        f"{AUTH_URL}/resend-verification",
        headers={"Authorization": f"Bearer {reg_res.json()['token']}"},
        timeout=TIMEOUT,
    )
    assert resend_res.status_code == 200
