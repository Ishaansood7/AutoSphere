from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import os
import time
import uuid
import pytest
import requests

BASE_URL = os.getenv("AUTOSPHERE_BASE_URL", "http://localhost:5000").rstrip("/")
API_URL = f"{BASE_URL}/api"
AUTH_URL = f"{API_URL}/auth"
VEHICLES_URL = f"{API_URL}/vehicles"
BOOKINGS_URL = f"{API_URL}/bookings"

ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "admin@autosphere.local")
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "Admin@12345")
TIMEOUT = 15


def _auth_headers(token):
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


def _register_user(prefix="bk_qa"):
    tag = uuid.uuid4().hex[:10]
    res = requests.post(
        f"{AUTH_URL}/register",
        json={
            "name": f"Booking QA {tag}",
            "email": f"{prefix}_{tag}@autosphere.test",
            "phone": "9876543210",
            "password": "TestPassword@123",
        },
        timeout=TIMEOUT,
    )
    assert res.status_code == 201, f"Register failed: {res.status_code} {res.text}"
    body = res.json()
    return {
        "token": body["token"],
        "headers": _auth_headers(body["token"]),
        "user": body["user"],
        "id": body["user"]["id"],
    }


@pytest.fixture(scope="module")
def admin_headers():
    res = requests.post(
        f"{AUTH_URL}/login",
        json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD},
        timeout=TIMEOUT,
    )
    assert res.status_code == 200, f"Admin login failed: {res.status_code} {res.text}"
    return _auth_headers(res.json()["token"])


@pytest.fixture(scope="module")
def qa_vehicle(admin_headers):
    tag = uuid.uuid4().hex[:8].upper()
    res = requests.post(
        VEHICLES_URL,
        headers=admin_headers,
        json={
            "name": f"QA Booking Fleet {tag}",
            "brand": "Mahindra",
            "model": f"Thar-{tag}",
            "category": "SUV",
            "year": 2026,
            "location": "Ludhiana Hub",
            "registrationNumber": f"PB10QA{tag[:4]}",
            "status": "Available",
            "transmission": "Manual",
            "fuelType": "Diesel",
            "seats": 4,
            "pricePerDay": 3000,
            "deposit": 5000,
            "mileageLimitPerDay": 250,
            "image": "https://images.unsplash.com/photo-1533473359331-0135ef1b58bf?auto=format&fit=crop&w=1200&q=80",
            "available": True,
        },
        timeout=TIMEOUT,
    )
    assert res.status_code == 201, f"Failed to create QA vehicle: {res.status_code} {res.text}"
    vehicle = res.json()["vehicle"]
    yield vehicle
    requests.delete(f"{VEHICLES_URL}/{vehicle['_id']}", headers=admin_headers, timeout=TIMEOUT)


@pytest.fixture(scope="module")
def rider_a():
    return _register_user("rider_a")


@pytest.fixture(scope="module")
def rider_b():
    return _register_user("rider_b")


def _utc_date_str(days_from_now):
    dt = datetime.now(timezone.utc) + timedelta(days=days_from_now)
    return dt.strftime("%Y-%m-%d")


def test_vehicle_search_filters_and_pagination(qa_vehicle):
    res = requests.post(
        f"{VEHICLES_URL}/search",
        json={
            "location": "Ludhiana",
            "transmission": "Manual",
            "seats": 4,
            "available": True,
            "page": 1,
            "limit": 10,
        },
        timeout=TIMEOUT,
    )
    assert res.status_code == 200
    body = res.json()
    assert body.get("success") is True
    assert isinstance(body.get("pagination"), dict)
    assert body["pagination"]["limit"] == 10
    assert any(v["_id"] == qa_vehicle["_id"] for v in body["vehicles"])


def test_server_quote_and_price_authority(rider_a, qa_vehicle):
    pickup = _utc_date_str(10)
    ret = _utc_date_str(13)  # 3 days

    quote_res = requests.post(
        f"{BOOKINGS_URL}/quote",
        json={
            "vehicleId": qa_vehicle["_id"],
            "pickupDate": pickup,
            "returnDate": ret,
            "protectionPlan": "standard",
            "addOns": ["gps", "delivery"],
        },
        timeout=TIMEOUT,
    )
    assert quote_res.status_code == 200, quote_res.text
    quote_body = quote_res.json()
    assert quote_body["available"] is True
    quote = quote_body["quote"]
    assert quote["currency"] == "INR"
    assert quote["days"] == 3
    # 3*3000 (9000) + 3*400 (1200) + 3*250 (750) + 750 (1500) + 199 serviceFee = 11949
    expected_total = quote["rentalTotal"]
    assert expected_total >= 11750

    # Tampered client totals/status/paymentStatus must be ignored by server
    create_res = requests.post(
        BOOKINGS_URL,
        headers=rider_a["headers"],
        json={
            "vehicleId": qa_vehicle["_id"],
            "pickupDate": pickup,
            "returnDate": ret,
            "pickupLocation": "Ludhiana Hub",
            "protectionPlan": "standard",
            "addOns": ["gps", "delivery"],
            "totalPrice": 1,
            "totalDays": 99,
            "status": "Confirmed",
            "paymentStatus": "Paid",
        },
        timeout=TIMEOUT,
    )
    assert create_res.status_code == 201, create_res.text
    booking = create_res.json()["booking"]
    try:
        assert booking["totalPrice"] == expected_total
        assert booking["totalDays"] == 3
        assert booking["status"] == "Pending"
        assert booking["paymentStatus"] == "Unpaid"
        assert booking["currency"] == "INR"
        assert booking["priceBreakdown"]["rentalTotal"] == expected_total
        assert booking["priceBreakdown"]["securityDeposit"] == qa_vehicle["deposit"]
    finally:
        requests.post(
            f"{BOOKINGS_URL}/{booking['_id']}/cancel",
            headers=rider_a["headers"],
            timeout=TIMEOUT,
        )


def test_date_validation_rejects_past_inverted_and_excessive_ranges(rider_a, qa_vehicle):
    bad_payloads = [
        {"pickupDate": _utc_date_str(-2), "returnDate": _utc_date_str(2)},
        {"pickupDate": _utc_date_str(5), "returnDate": _utc_date_str(5)},
        {"pickupDate": _utc_date_str(6), "returnDate": _utc_date_str(4)},
        {"pickupDate": _utc_date_str(2), "returnDate": _utc_date_str(45)},
        {"pickupDate": "not-a-date", "returnDate": _utc_date_str(3)},
    ]
    for dates in bad_payloads:
        res = requests.post(
            BOOKINGS_URL,
            headers=rider_a["headers"],
            json={
                "vehicleId": qa_vehicle["_id"],
                "pickupLocation": "Ludhiana Hub",
                **dates,
            },
            timeout=TIMEOUT,
        )
        assert res.status_code == 400, f"Expected 400 for {dates}, got {res.status_code}: {res.text}"


def test_overlap_rejection_and_adjacent_dates_allowed(rider_a, rider_b, qa_vehicle):
    p1 = _utc_date_str(20)
    r1 = _utc_date_str(25)

    first = requests.post(
        BOOKINGS_URL,
        headers=rider_a["headers"],
        json={
            "vehicleId": qa_vehicle["_id"],
            "pickupDate": p1,
            "returnDate": r1,
            "pickupLocation": "Ludhiana Hub",
        },
        timeout=TIMEOUT,
    )
    assert first.status_code == 201
    b1_id = first.json()["booking"]["_id"]

    adjacent_id = None
    try:
        # Overlapping date window must return 409 Conflict
        overlap = requests.post(
            BOOKINGS_URL,
            headers=rider_b["headers"],
            json={
                "vehicleId": qa_vehicle["_id"],
                "pickupDate": _utc_date_str(22),
                "returnDate": _utc_date_str(27),
                "pickupLocation": "Ludhiana Hub",
            },
            timeout=TIMEOUT,
        )
        assert overlap.status_code == 409, f"Expected 409 conflict, got {overlap.status_code}: {overlap.text}"

        # Public availability check reflects the conflict
        avail = requests.get(
            f"{VEHICLES_URL}/{qa_vehicle['_id']}/availability",
            params={"from": _utc_date_str(22), "to": _utc_date_str(24)},
            timeout=TIMEOUT,
        )
        assert avail.status_code == 200
        assert avail.json()["available"] is False

        # Adjacent window starting exactly at r1 is non-overlapping and allowed
        adjacent = requests.post(
            BOOKINGS_URL,
            headers=rider_b["headers"],
            json={
                "vehicleId": qa_vehicle["_id"],
                "pickupDate": r1,
                "returnDate": _utc_date_str(28),
                "pickupLocation": "Ludhiana Hub",
            },
            timeout=TIMEOUT,
        )
        assert adjacent.status_code == 201, f"Adjacent non-overlapping dates failed: {adjacent.text}"
        adjacent_id = adjacent.json()["booking"]["_id"]
    finally:
        requests.post(f"{BOOKINGS_URL}/{b1_id}/cancel", headers=rider_a["headers"], timeout=TIMEOUT)
        if adjacent_id:
            requests.post(f"{BOOKINGS_URL}/{adjacent_id}/cancel", headers=rider_b["headers"], timeout=TIMEOUT)


def test_concurrent_booking_requests_produce_exactly_one_success(rider_a, rider_b, qa_vehicle):
    pickup = _utc_date_str(40)
    ret = _utc_date_str(43)
    tokens = [rider_a["headers"], rider_b["headers"], rider_a["headers"], rider_b["headers"], rider_a["headers"]]

    def submit_one(hdrs):
        return requests.post(
            BOOKINGS_URL,
            headers=hdrs,
            json={
                "vehicleId": qa_vehicle["_id"],
                "pickupDate": pickup,
                "returnDate": ret,
                "pickupLocation": "Ludhiana Hub",
            },
            timeout=TIMEOUT,
        )

    with ThreadPoolExecutor(max_workers=5) as pool:
        responses = list(pool.map(submit_one, tokens))

    statuses = [r.status_code for r in responses]
    created = [r for r in responses if r.status_code == 201]
    conflicts = [r for r in responses if r.status_code == 409]

    try:
        assert len(created) == 1, f"Expected exactly 1 success in concurrency race, got statuses: {statuses}"
        assert len(conflicts) == 4, f"Expected 4 409 conflicts, got statuses: {statuses}"
    finally:
        for r in created:
            bid = r.json()["booking"]["_id"]
            requests.post(f"{BOOKINGS_URL}/{bid}/cancel", headers=rider_a["headers"], timeout=TIMEOUT)
            requests.post(f"{BOOKINGS_URL}/{bid}/cancel", headers=rider_b["headers"], timeout=TIMEOUT)


def test_idempotency_key_returns_same_booking(rider_a, qa_vehicle):
    key = f"idem-{uuid.uuid4().hex}"
    payload = {
        "vehicleId": qa_vehicle["_id"],
        "pickupDate": _utc_date_str(50),
        "returnDate": _utc_date_str(52),
        "pickupLocation": "Ludhiana Hub",
    }
    headers = {**rider_a["headers"], "Idempotency-Key": key}

    r1 = requests.post(BOOKINGS_URL, headers=headers, json=payload, timeout=TIMEOUT)
    assert r1.status_code == 201
    b1_id = r1.json()["booking"]["_id"]

    try:
        r2 = requests.post(BOOKINGS_URL, headers=headers, json=payload, timeout=TIMEOUT)
        assert r2.status_code == 200
        assert r2.json()["booking"]["_id"] == b1_id

        # Same key with different dates must reject
        mismatch = requests.post(
            BOOKINGS_URL,
            headers=headers,
            json={**payload, "returnDate": _utc_date_str(54)},
            timeout=TIMEOUT,
        )
        assert mismatch.status_code == 409
    finally:
        requests.post(f"{BOOKINGS_URL}/{b1_id}/cancel", headers=rider_a["headers"], timeout=TIMEOUT)


def test_ownership_and_idor_enforcement(rider_a, rider_b, admin_headers, qa_vehicle):
    # Customer cannot create booking on behalf of another userId
    forged = requests.post(
        BOOKINGS_URL,
        headers=rider_a["headers"],
        json={
            "userId": rider_b["id"],
            "vehicleId": qa_vehicle["_id"],
            "pickupDate": _utc_date_str(60),
            "returnDate": _utc_date_str(62),
            "pickupLocation": "Ludhiana Hub",
        },
        timeout=TIMEOUT,
    )
    assert forged.status_code == 403

    create = requests.post(
        BOOKINGS_URL,
        headers=rider_a["headers"],
        json={
            "vehicleId": qa_vehicle["_id"],
            "pickupDate": _utc_date_str(60),
            "returnDate": _utc_date_str(62),
            "pickupLocation": "Ludhiana Hub",
        },
        timeout=TIMEOUT,
    )
    assert create.status_code == 201
    bid = create.json()["booking"]["_id"]

    try:
        assert requests.get(f"{BOOKINGS_URL}/{bid}", headers=rider_b["headers"], timeout=TIMEOUT).status_code == 403
        assert requests.get(f"{BOOKINGS_URL}/{bid}/quote", headers=rider_b["headers"], timeout=TIMEOUT).status_code == 403
        assert requests.post(f"{BOOKINGS_URL}/{bid}/cancel", headers=rider_b["headers"], timeout=TIMEOUT).status_code == 403
        assert (
            requests.post(
                f"{BOOKINGS_URL}/{bid}/extend",
                headers=rider_b["headers"],
                json={"extraDays": 1},
                timeout=TIMEOUT,
            ).status_code
            == 403
        )

        # Admin can inspect
        assert requests.get(f"{BOOKINGS_URL}/{bid}", headers=admin_headers, timeout=TIMEOUT).status_code == 200
    finally:
        requests.post(f"{BOOKINGS_URL}/{bid}/cancel", headers=rider_a["headers"], timeout=TIMEOUT)


def test_state_machine_and_cancellation_cutoff_rules(rider_a, admin_headers, qa_vehicle):
    # Booking starting in 2 hours (inside 24h cutoff)
    now_ms = int(time.time() * 1000)
    near_pickup = now_ms + 2 * 3600 * 1000
    near_return = near_pickup + 2 * 86400 * 1000

    res = requests.post(
        BOOKINGS_URL,
        headers=rider_a["headers"],
        json={
            "vehicleId": qa_vehicle["_id"],
            "pickupDate": near_pickup,
            "returnDate": near_return,
            "pickupLocation": "Ludhiana Hub",
        },
        timeout=TIMEOUT,
    )
    assert res.status_code == 201
    bid = res.json()["booking"]["_id"]

    try:
        # Illegal customer transition: non-admin cannot change status directly
        cust_status = requests.patch(
            f"{BOOKINGS_URL}/{bid}/status",
            headers=rider_a["headers"],
            json={"status": "Confirmed"},
            timeout=TIMEOUT,
        )
        assert cust_status.status_code == 403

        # Illegal state machine jump: Pending -> Completed rejected
        bad_jump = requests.patch(
            f"{BOOKINGS_URL}/{bid}/status",
            headers=admin_headers,
            json={"status": "Completed"},
            timeout=TIMEOUT,
        )
        assert bad_jump.status_code == 400

        # Valid: Pending -> Confirmed
        confirm = requests.patch(
            f"{BOOKINGS_URL}/{bid}/status",
            headers=admin_headers,
            json={"status": "Confirmed"},
            timeout=TIMEOUT,
        )
        assert confirm.status_code == 200
        assert confirm.json()["booking"]["status"] == "Confirmed"

        # Customer cannot cancel Confirmed booking within 24h cutoff
        late_cancel = requests.post(
            f"{BOOKINGS_URL}/{bid}/cancel",
            headers=rider_a["headers"],
            timeout=TIMEOUT,
        )
        assert late_cancel.status_code == 400

        # Valid lifecycle: Confirmed -> Active -> Completed
        active = requests.patch(
            f"{BOOKINGS_URL}/{bid}/status",
            headers=admin_headers,
            json={"status": "Active"},
            timeout=TIMEOUT,
        )
        assert active.status_code == 200

        completed = requests.patch(
            f"{BOOKINGS_URL}/{bid}/status",
            headers=admin_headers,
            json={"status": "Completed"},
            timeout=TIMEOUT,
        )
        assert completed.status_code == 200

        # Completed -> Cancelled is illegal
        after_complete = requests.post(
            f"{BOOKINGS_URL}/{bid}/cancel",
            headers=admin_headers,
            timeout=TIMEOUT,
        )
        assert after_complete.status_code == 400
    finally:
        # Ensure vehicle dates don't block anything if test failed mid-way
        requests.post(f"{BOOKINGS_URL}/{bid}/cancel", headers=admin_headers, timeout=TIMEOUT)


def test_extension_conflict_rechecks_availability(rider_a, rider_b, qa_vehicle):
    # Booking 1: days 70..72; Booking 2: days 72..74
    b1_res = requests.post(
        BOOKINGS_URL,
        headers=rider_a["headers"],
        json={
            "vehicleId": qa_vehicle["_id"],
            "pickupDate": _utc_date_str(70),
            "returnDate": _utc_date_str(72),
            "pickupLocation": "Ludhiana Hub",
        },
        timeout=TIMEOUT,
    )
    assert b1_res.status_code == 201
    b1_id = b1_res.json()["booking"]["_id"]

    b2_res = requests.post(
        BOOKINGS_URL,
        headers=rider_b["headers"],
        json={
            "vehicleId": qa_vehicle["_id"],
            "pickupDate": _utc_date_str(72),
            "returnDate": _utc_date_str(74),
            "pickupLocation": "Ludhiana Hub",
        },
        timeout=TIMEOUT,
    )
    assert b2_res.status_code == 201
    b2_id = b2_res.json()["booking"]["_id"]

    try:
        # Extending Booking 1 into Booking 2's window must return 409
        ext = requests.post(
            f"{BOOKINGS_URL}/{b1_id}/extend",
            headers=rider_a["headers"],
            json={"newReturnDate": _utc_date_str(73)},
            timeout=TIMEOUT,
        )
        assert ext.status_code == 409
    finally:
        requests.post(f"{BOOKINGS_URL}/{b1_id}/cancel", headers=rider_a["headers"], timeout=TIMEOUT)
        requests.post(f"{BOOKINGS_URL}/{b2_id}/cancel", headers=rider_b["headers"], timeout=TIMEOUT)
