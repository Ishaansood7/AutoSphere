import base64
import os
import time
import uuid

import pytest
import requests

# Minimal valid 1x1 PNG (68 bytes)
TINY_PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
)

ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "admin@autosphere.local")
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "Admin@12345")


def _unique_email(prefix="p7user"):
    return f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"


def _login(api_url, email, password):
    resp = requests.post(
        f"{api_url}/auth/login",
        json={"email": email, "password": password},
        timeout=10,
    )
    assert resp.status_code == 200, resp.text
    return resp.json()["token"], resp.json()["user"]


def test_legal_config_endpoint(api_url):
    resp = requests.get(f"{api_url}/legal/config", timeout=10)
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["success"] is True
    assert data["policyVersion"]
    assert data["rules"]["currency"] == "INR"
    assert "legalName" in data["entity"]
    assert "grievanceOfficer" in data["entity"]


def test_register_rejects_explicit_false_consent(api_url):
    bad = requests.post(
        f"{api_url}/auth/register",
        json={
            "name": "Consent Reject Test",
            "email": _unique_email("badconsent"),
            "phone": "9876543210",
            "password": "Password123!",
            "termsAccepted": False,
            "privacyAccepted": True,
        },
        timeout=10,
    )
    assert bad.status_code == 400, bad.text


def test_kyc_vault_dpdp_export_agreement_and_erasure(api_url):
    email = _unique_email("dpdp")
    password = "Password123!"
    reg = requests.post(
        f"{api_url}/auth/register",
        json={
            "name": "DPDP Driver",
            "email": email,
            "phone": "9876501234",
            "password": password,
            "termsAccepted": True,
            "privacyAccepted": True,
        },
        timeout=10,
    )
    assert reg.status_code == 201, reg.text
    types = {c["consentType"] for c in reg.json()["user"].get("consents", [])}
    assert {"terms", "privacy"}.issubset(types)
    token = reg.json()["token"]
    headers = {"Authorization": f"Bearer {token}"}

    # 1. KYC upload (masked & encrypted, no encryptedPayload in response)
    kyc_resp = requests.post(
        f"{api_url}/kyc/documents",
        headers=headers,
        data={
            "documentType": "driving_license",
            "documentNumber": "PB10 20220094321",
            "issuingAuthority": "RTO Ludhiana",
            "expiryDate": "2030-12-31",
            "consentAccepted": "true",
        },
        files={"image": ("license.png", TINY_PNG, "image/png")},
        timeout=15,
    )
    assert kyc_resp.status_code == 201, kyc_resp.text
    kyc_doc = kyc_resp.json()["document"]
    assert kyc_doc["documentNumberMasked"].endswith("4321")
    assert "encryptedPayload" not in kyc_doc

    me_kyc = requests.get(f"{api_url}/kyc/me", headers=headers, timeout=10)
    assert me_kyc.status_code == 200
    assert len(me_kyc.json()["documents"]) == 1

    # Non-admin cannot access admin KYC routes
    forbidden = requests.get(f"{api_url}/admin/kyc", headers=headers, timeout=10)
    assert forbidden.status_code == 403

    # Admin views decrypted image and verifies KYC
    admin_token, _ = _login(api_url, ADMIN_EMAIL, ADMIN_PASSWORD)
    admin_headers = {"Authorization": f"Bearer {admin_token}"}
    img_resp = requests.get(
        f"{api_url}/admin/kyc/{kyc_doc['_id']}/document",
        headers=admin_headers,
        timeout=10,
    )
    assert img_resp.status_code == 200
    assert img_resp.headers["Content-Type"].startswith("image/")
    assert len(img_resp.content) > 0

    verify_resp = requests.patch(
        f"{api_url}/admin/kyc/{kyc_doc['_id']}",
        headers=admin_headers,
        json={"status": "Verified"},
        timeout=10,
    )
    assert verify_resp.status_code == 200, verify_resp.text
    assert verify_resp.json()["document"]["status"] == "Verified"

    # 2. Create a booking so we test agreement & 409 active-booking deletion guard
    vehicles = requests.get(f"{api_url}/vehicles", timeout=10).json().get("vehicles", [])
    assert len(vehicles) > 0
    vehicle_id = vehicles[0]["_id"]

    pickup_ts = int(time.time()) + 86400 * (120 + (uuid.uuid4().int % 90))
    return_ts = pickup_ts + 86400 * 2
    pickup_iso = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(pickup_ts))
    return_iso = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(return_ts))

    booking_resp = requests.post(
        f"{api_url}/bookings",
        headers=headers,
        json={
            "vehicleId": vehicle_id,
            "pickupDate": pickup_iso,
            "returnDate": return_iso,
            "pickupLocation": "Ludhiana Hub",
            "dropoffLocation": "Ludhiana Hub",
            "protectionPlan": "basic",
            "addons": [],
            "termsAccepted": True,
        },
        timeout=10,
    )
    assert booking_resp.status_code == 201, booking_resp.text
    booking_id = booking_resp.json()["booking"]["_id"]

    # Per-booking rental agreement JSON & HTML
    agr_json = requests.get(
        f"{api_url}/bookings/{booking_id}/agreement",
        headers=headers,
        timeout=10,
    )
    assert agr_json.status_code == 200, agr_json.text
    assert agr_json.json()["agreement"]["bookingId"] == booking_id

    agr_html = requests.get(
        f"{api_url}/bookings/{booking_id}/agreement?format=html",
        headers=headers,
        timeout=10,
    )
    assert agr_html.status_code == 200
    assert "text/html" in agr_html.headers["Content-Type"]
    assert booking_id in agr_html.text

    # 3. DPDP Export JSON
    export_resp = requests.get(f"{api_url}/auth/me/export", headers=headers, timeout=10)
    assert export_resp.status_code == 200, export_resp.text
    exported = export_resp.json()
    assert exported["account"]["email"] == email
    assert len(exported["bookings"]) == 1
    assert len(exported["kycDocuments"]) == 1

    # 4. Deletion blocked while Pending booking exists (409)
    blocked_del = requests.delete(
        f"{api_url}/auth/me",
        headers=headers,
        json={"password": password},
        timeout=10,
    )
    assert blocked_del.status_code == 409, blocked_del.text

    # Cancel booking -> wrong password 401 -> right password 200 -> token rejected 401
    cancel_resp = requests.patch(
        f"{api_url}/bookings/{booking_id}/cancel",
        headers=headers,
        json={"reason": "Testing DPDP erasure"},
        timeout=10,
    )
    assert cancel_resp.status_code == 200, cancel_resp.text

    wrong_pw = requests.delete(
        f"{api_url}/auth/me",
        headers=headers,
        json={"password": "WrongPassword1!"},
        timeout=10,
    )
    assert wrong_pw.status_code == 401

    ok_del = requests.delete(
        f"{api_url}/auth/me",
        headers=headers,
        json={"password": password},
        timeout=10,
    )
    assert ok_del.status_code == 200, ok_del.text

    after_del = requests.get(f"{api_url}/auth/me", headers=headers, timeout=10)
    assert after_del.status_code == 401
