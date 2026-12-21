from datetime import datetime, timedelta, timezone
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

ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "admin@autosphere.local")
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "Admin@12345")
TIMEOUT = 15


def _auth_headers(token):
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


def _register_user(prefix="pay_qa"):
    tag = uuid.uuid4().hex[:10]
    res = requests.post(
        f"{AUTH_URL}/register",
        json={
            "name": f"Payment QA {tag}",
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
    }


@pytest.fixture(scope="module")
def admin_headers():
    res = requests.post(
        f"{AUTH_URL}/login",
        json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD},
        timeout=TIMEOUT,
    )
    assert res.status_code == 200
    return _auth_headers(res.json()["token"])


@pytest.fixture(scope="module")
def pay_vehicle(admin_headers):
    tag = uuid.uuid4().hex[:8].upper()
    res = requests.post(
        VEHICLES_URL,
        headers=admin_headers,
        json={
            "name": f"QA Payment Car {tag}",
            "brand": "Toyota",
            "model": f"Camry-{tag}",
            "category": "Sedan",
            "year": 2026,
            "location": "Ludhiana Hub",
            "registrationNumber": f"PB10PY{tag[:4]}",
            "status": "Available",
            "transmission": "Automatic",
            "fuelType": "Hybrid",
            "seats": 5,
            "pricePerDay": 4000,
            "deposit": 5000,
            "mileageLimitPerDay": 250,
            "image": "https://images.unsplash.com/photo-1621007947382-bb3c3994e3fb?auto=format&fit=crop&w=1200&q=80",
            "available": True,
        },
        timeout=TIMEOUT,
    )
    assert res.status_code == 201
    vehicle = res.json()["vehicle"]
    yield vehicle
    requests.delete(f"{VEHICLES_URL}/{vehicle['_id']}", headers=admin_headers, timeout=TIMEOUT)


@pytest.fixture(scope="module")
def customer_a():
    return _register_user("pay_a")


@pytest.fixture(scope="module")
def customer_b():
    return _register_user("pay_b")


def _utc_date_str(days_from_now):
    return (datetime.now(timezone.utc) + timedelta(days=days_from_now)).strftime("%Y-%m-%d")


def test_simulated_charge_endpoint_removed():
    res = requests.post(f"{PAYMENTS_URL}/charge", json={"bookingId": "000000000000000000000000"}, timeout=TIMEOUT)
    assert res.status_code == 404, f"Simulated /charge endpoint must be removed, got {res.status_code}"


def test_payment_routes_require_authentication():
    assert requests.post(f"{PAYMENTS_URL}/order", json={}, timeout=TIMEOUT).status_code == 401
    assert requests.post(f"{PAYMENTS_URL}/verify", json={}, timeout=TIMEOUT).status_code == 401
    assert requests.get(f"{PAYMENTS_URL}/me", timeout=TIMEOUT).status_code == 401
    assert requests.get(f"{PAYMENTS_URL}/000000000000000000000000/invoice", timeout=TIMEOUT).status_code == 401
    assert (
        requests.post(
            f"{PAYMENTS_URL}/000000000000000000000000/refund",
            json={"reason": "Unauthorized attempt"},
            timeout=TIMEOUT,
        ).status_code
        == 401
    )


def test_customer_cannot_refund_payment_returns_403(customer_a):
    res = requests.post(
        f"{PAYMENTS_URL}/000000000000000000000000/refund",
        headers=customer_a["headers"],
        json={"reason": "Customer attempting admin refund"},
        timeout=TIMEOUT,
    )
    assert res.status_code == 403


def test_amount_and_status_tampering_rejected_and_idor_blocked(customer_a, customer_b, pay_vehicle):
    booking_res = requests.post(
        BOOKINGS_URL,
        headers=customer_a["headers"],
        json={
            "vehicleId": pay_vehicle["_id"],
            "pickupDate": _utc_date_str(90),
            "returnDate": _utc_date_str(92),
            "pickupLocation": "Ludhiana Hub",
        },
        timeout=TIMEOUT,
    )
    assert booking_res.status_code == 201
    booking_id = booking_res.json()["booking"]["_id"]

    try:
        # Amount / status tampering on /order must return 400
        for bad_payload in (
            {"bookingId": booking_id, "amount": 1},
            {"bookingId": booking_id, "amountPaise": 100},
            {"bookingId": booking_id, "paymentStatus": "Paid"},
            {"bookingId": booking_id, "currency": "USD"},
        ):
            tampered = requests.post(
                f"{PAYMENTS_URL}/order",
                headers=customer_a["headers"],
                json=bad_payload,
                timeout=TIMEOUT,
            )
            assert tampered.status_code == 400, f"Expected 400 for {bad_payload}, got {tampered.status_code}: {tampered.text}"

        # Status tampering on /verify must return 400
        tampered_verify = requests.post(
            f"{PAYMENTS_URL}/verify",
            headers=customer_a["headers"],
            json={
                "bookingId": booking_id,
                "paymentStatus": "Paid",
                "razorpay_order_id": "order_fake",
                "razorpay_payment_id": "pay_fake",
                "razorpay_signature": "bad_sig",
            },
            timeout=TIMEOUT,
        )
        assert tampered_verify.status_code == 400

        # Another customer cannot create an order for customer_a's booking
        idor_res = requests.post(
            f"{PAYMENTS_URL}/order",
            headers=customer_b["headers"],
            json={"bookingId": booking_id},
            timeout=TIMEOUT,
        )
        assert idor_res.status_code == 403

        # /me returns valid JSON for authenticated user
        me_res = requests.get(f"{PAYMENTS_URL}/me", headers=customer_a["headers"], timeout=TIMEOUT)
        assert me_res.status_code == 200
        assert isinstance(me_res.json().get("payments"), list)
    finally:
        requests.post(f"{BOOKINGS_URL}/{booking_id}/cancel", headers=customer_a["headers"], timeout=TIMEOUT)


def test_webhook_rejects_unverified_or_unconfigured_requests():
    res = requests.post(
        f"{PAYMENTS_URL}/webhook",
        data='{"event":"payment.captured"}',
        headers={"Content-Type": "application/json", "X-Razorpay-Signature": "invalid"},
        timeout=TIMEOUT,
    )
    assert res.status_code in (400, 401, 503)
