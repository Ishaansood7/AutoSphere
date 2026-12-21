import base64
import hashlib
import hmac
import json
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
CONTACT_URL = f"{API_URL}/contact"

# Must match the admin created by `npm run seed` (Backend/scripts/bootstrap.js).
ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "admin@autosphere.local")
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "Admin@12345")
CONFIGURED_VEHICLE_ID = os.getenv("VEHICLE_ID", "")
TIMEOUT = 10


def _extract_list(payload, keys=("vehicles", "bookings", "data", "items", "results")):
    if isinstance(payload, list):
        return payload
    if isinstance(payload, dict):
        for key in keys:
            if isinstance(payload.get(key), list):
                return payload[key]
    return []


def _extract_item(payload, keys=("vehicle", "booking", "user", "data", "item")):
    if isinstance(payload, dict):
        for key in keys:
            if isinstance(payload.get(key), dict):
                return payload[key]
    return payload


def _extract_token(payload):
    if not isinstance(payload, dict):
        return None
    if isinstance(payload.get("token"), str):
        return payload["token"]
    if isinstance(payload.get("data"), dict) and isinstance(payload["data"].get("token"), str):
        return payload["data"]["token"]
    return None


def _extract_id(obj):
    if not isinstance(obj, dict):
        return None
    for key in ("_id", "id", "vehicleId", "bookingId", "userId"):
        if obj.get(key):
            return str(obj[key])
    return None


def _auth_headers(token: str) -> dict:
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


def _token_signed_with_wrong_secret(user_id: str, secret: bytes = b"not-the-real-jwt-secret") -> str:
    """Build a well-formed HS256 JWT that the server must reject."""

    def b64(raw: bytes) -> str:
        return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()

    header = b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    payload = b64(
        json.dumps({"id": user_id, "role": "admin", "exp": int(time.time()) + 3600}).encode()
    )
    signing_input = f"{header}.{payload}".encode()
    signature = b64(hmac.new(secret, signing_input, hashlib.sha256).digest())
    return f"{header}.{payload}.{signature}"


def _supports_post_vehicles() -> bool:
    probe = requests.post(VEHICLES_URL, json={}, timeout=TIMEOUT)
    return probe.status_code not in (404, 405)


@pytest.fixture(scope="module")
def customer_session():
    suffix = uuid.uuid4().hex[:8]
    payload = {
        "name": f"QA Rider {suffix}",
        "email": f"qa_rider_{suffix}@autosphere.test",
        "phone": "9876543210",
        "password": "TestPassword@123",
    }
    res = requests.post(f"{AUTH_URL}/register", json=payload, timeout=TIMEOUT)
    assert res.status_code in (200, 201), f"Customer registration failed: {res.status_code} {res.text}"

    body = res.json()
    token = _extract_token(body)
    user = _extract_item(body, keys=("user", "data"))
    user_id = _extract_id(user)
    assert token, "Expected JWT token on registration"
    assert user_id, "Expected user ID on registration"

    return {
        "token": token,
        "headers": _auth_headers(token),
        "user_id": user_id,
        "email": payload["email"],
        "password": payload["password"],
        "role": user.get("role", "customer") if isinstance(user, dict) else "customer",
    }


@pytest.fixture(scope="module")
def admin_session():
    res = requests.post(
        f"{AUTH_URL}/login",
        json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD},
        timeout=TIMEOUT,
    )
    if res.status_code != 200:
        pytest.skip(
            f"Admin login unavailable ({res.status_code}); set ADMIN_EMAIL and ADMIN_PASSWORD to run admin tests."
        )

    body = res.json()
    token = _extract_token(body)
    assert token, "Expected JWT token on admin login"
    return {
        "token": token,
        "headers": _auth_headers(token),
    }


@pytest.fixture(scope="module")
def catalog():
    """Vehicles seeded by `npm run seed`. The suite needs a non-empty catalog."""
    res = requests.get(VEHICLES_URL, timeout=TIMEOUT)
    assert res.status_code == 200, f"GET /api/vehicles failed: {res.status_code} {res.text}"
    items = _extract_list(res.json(), keys=("vehicles", "data", "items", "results"))
    assert items, "Vehicle catalog is empty. Run `npm run seed` in Backend/ before the test suite."
    return items


@pytest.fixture(scope="module")
def sample_vehicle_id(catalog):
    if CONFIGURED_VEHICLE_ID:
        return CONFIGURED_VEHICLE_ID

    vid = _extract_id(catalog[0])
    assert vid, f"Vehicle record missing ID: {catalog[0]}"
    return vid


# ---------------------------------------------------------------------------
# 1. Health, Root, CORS & Content-Type Checks
# ---------------------------------------------------------------------------

def test_server_is_reachable():
    res = requests.get(BASE_URL, timeout=TIMEOUT)
    assert res.status_code == 200, f"Unexpected root status: {res.status_code}: {res.text}"
    body = res.json()
    assert body.get("success") is True, f"Health check did not report success: {body}"


def test_vehicles_cors_preflight_options():
    res = requests.options(
        VEHICLES_URL,
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
        },
        timeout=TIMEOUT,
    )
    assert res.status_code in (200, 204), f"Unexpected OPTIONS status: {res.status_code}"


def test_vehicles_json_content_type():
    res = requests.get(VEHICLES_URL, timeout=TIMEOUT)
    assert res.status_code == 200
    content_type = res.headers.get("Content-Type", "").lower()
    assert "application/json" in content_type, f"Expected JSON Content-Type, got: {content_type}"


# ---------------------------------------------------------------------------
# 2. JWT Authentication & /auth/me Tests
# ---------------------------------------------------------------------------

def test_login_with_valid_credentials_returns_jwt(customer_session):
    res = requests.post(
        f"{AUTH_URL}/login",
        json={
            "email": customer_session["email"],
            "password": customer_session["password"],
        },
        timeout=TIMEOUT,
    )
    assert res.status_code == 200, f"Login failed: {res.text}"
    token = _extract_token(res.json())
    assert isinstance(token, str) and len(token.split(".")) == 3, "Expected valid JWT format"


def test_login_with_invalid_password_returns_401(customer_session):
    res = requests.post(
        f"{AUTH_URL}/login",
        json={
            "email": customer_session["email"],
            "password": "WrongPassword!999",
        },
        timeout=TIMEOUT,
    )
    assert res.status_code == 401


def test_auth_me_requires_valid_token(customer_session):
    assert requests.get(f"{AUTH_URL}/me", timeout=TIMEOUT).status_code == 401
    assert (
        requests.get(
            f"{AUTH_URL}/me",
            headers=_auth_headers("invalid.jwt.token"),
            timeout=TIMEOUT,
        ).status_code
        == 401
    )
    ok_res = requests.get(
        f"{AUTH_URL}/me",
        headers=customer_session["headers"],
        timeout=TIMEOUT,
    )
    assert ok_res.status_code == 200


def test_auth_me_rejects_token_signed_with_other_secret(customer_session):
    forged = _token_signed_with_wrong_secret(customer_session["user_id"])
    res = requests.get(f"{AUTH_URL}/me", headers=_auth_headers(forged), timeout=TIMEOUT)
    assert res.status_code == 401, f"A token with a bad signature was accepted: {res.status_code} {res.text}"


def test_login_with_unknown_email_returns_401():
    res = requests.post(
        f"{AUTH_URL}/login",
        json={"email": f"nobody_{uuid.uuid4().hex[:8]}@autosphere.test", "password": "TestPassword@123"},
        timeout=TIMEOUT,
    )
    assert res.status_code == 401, f"Unknown email must not log in: {res.status_code} {res.text}"


def test_login_without_password_returns_400(customer_session):
    res = requests.post(
        f"{AUTH_URL}/login",
        json={"email": customer_session["email"]},
        timeout=TIMEOUT,
    )
    assert res.status_code == 400, f"Missing password must be a bad request: {res.status_code} {res.text}"


def test_register_duplicate_email_returns_409(customer_session):
    res = requests.post(
        f"{AUTH_URL}/register",
        json={
            "name": "Duplicate Rider",
            "email": customer_session["email"],
            "phone": "9876543212",
            "password": "TestPassword@123",
        },
        timeout=TIMEOUT,
    )
    assert res.status_code == 409, f"Duplicate email must be rejected: {res.status_code} {res.text}"


def test_register_without_phone_returns_400():
    suffix = uuid.uuid4().hex[:8]
    res = requests.post(
        f"{AUTH_URL}/register",
        json={"name": "No Phone", "email": f"nophone_{suffix}@autosphere.test", "password": "TestPassword@123"},
        timeout=TIMEOUT,
    )
    assert res.status_code == 400, f"Missing phone must be a bad request: {res.status_code} {res.text}"


def test_register_response_never_contains_password():
    suffix = uuid.uuid4().hex[:8]
    res = requests.post(
        f"{AUTH_URL}/register",
        json={
            "name": f"Fresh Rider {suffix}",
            "email": f"fresh_{suffix}@autosphere.test",
            "phone": "9876543213",
            "password": "TestPassword@123",
        },
        timeout=TIMEOUT,
    )
    assert res.status_code in (200, 201), f"Registration failed: {res.status_code} {res.text}"
    user = _extract_item(res.json(), keys=("user", "data"))
    assert isinstance(user, dict), f"Expected a user object: {res.text}"
    assert "password" not in user, f"Registration response leaked a password field: {user}"
    assert "$2a$" not in res.text and "$2b$" not in res.text, "Registration response leaked a password hash"


# ---------------------------------------------------------------------------
# 3. 401 / 403 RBAC Enforcement Tests
# ---------------------------------------------------------------------------

def test_protected_routes_reject_unauthenticated_requests_with_401(customer_session):
    assert requests.get(f"{BOOKINGS_URL}/me", timeout=TIMEOUT).status_code == 401
    assert requests.post(BOOKINGS_URL, json={}, timeout=TIMEOUT).status_code == 401
    assert (
        requests.post(
            VEHICLES_URL,
            json={"name": "Unauth Car", "pricePerDay": 1500},
            timeout=TIMEOUT,
        ).status_code
        == 401
    )


def test_customer_cannot_create_vehicle_returns_403(customer_session):
    res = requests.post(
        VEHICLES_URL,
        headers=customer_session["headers"],
        json={
            "name": "Customer Attempt Car",
            "brand": "Toyota",
            "model": "Glanza",
            "category": "Hatchback",
            "pricePerDay": 1400,
            "location": "Ludhiana",
        },
        timeout=TIMEOUT,
    )
    assert res.status_code == 403


def test_customer_cannot_view_another_users_bookings_returns_403(customer_session, sample_vehicle_id):
    suffix = uuid.uuid4().hex[:8]
    other_res = requests.post(
        f"{AUTH_URL}/register",
        json={
            "name": f"Other Rider {suffix}",
            "email": f"other_{suffix}@autosphere.test",
            "phone": "9876543211",
            "password": "TestPassword@123",
        },
        timeout=TIMEOUT,
    )
    assert other_res.status_code in (200, 201)
    other_token = _extract_token(other_res.json())
    assert other_token

    now = int(time.time())
    other_booking_res = requests.post(
        BOOKINGS_URL,
        headers=_auth_headers(other_token),
        json={
            "vehicleId": sample_vehicle_id,
            "pickupDate": (now + 200 * 86400) * 1000,
            "returnDate": (now + 202 * 86400) * 1000,
            "pickupLocation": "Ludhiana Hub",
        },
        timeout=TIMEOUT,
    )
    assert other_booking_res.status_code == 201
    other_booking_id = _extract_id(_extract_item(other_booking_res.json(), keys=("booking", "data")))
    assert other_booking_id

    try:
        res = requests.get(
            f"{BOOKINGS_URL}/{other_booking_id}",
            headers=customer_session["headers"],
            timeout=TIMEOUT,
        )
        assert res.status_code == 403
    finally:
        requests.post(
            f"{BOOKINGS_URL}/{other_booking_id}/cancel",
            headers=_auth_headers(other_token),
            timeout=TIMEOUT,
        )


def test_contact_messages_require_admin(customer_session):
    assert requests.get(CONTACT_URL, timeout=TIMEOUT).status_code == 401, (
        "Guest must not read contact messages"
    )

    res = requests.get(CONTACT_URL, headers=customer_session["headers"], timeout=TIMEOUT)
    assert res.status_code == 403, f"Customer must not read contact messages: {res.status_code} {res.text}"


def test_admin_can_read_contact_messages(admin_session):
    res = requests.get(CONTACT_URL, headers=admin_session["headers"], timeout=TIMEOUT)
    assert res.status_code == 200, f"Admin contact read failed: {res.status_code} {res.text}"


# ---------------------------------------------------------------------------
# 4. Vehicle Read, Search, Query & Admin CRUD Tests
# ---------------------------------------------------------------------------

def test_get_all_vehicles_returns_200_and_list(catalog):
    res = requests.get(VEHICLES_URL, timeout=TIMEOUT)
    assert res.status_code == 200, f"Expected 200, got {res.status_code}: {res.text}"
    body = res.json()
    items = _extract_list(body)
    assert isinstance(items, list) and items, "Expected at least one seeded vehicle"
    assert body.get("count") == len(items), f"count does not match list length: {body.get('count')}"


def test_vehicle_catalog_is_public(catalog):
    """Browsing the catalog must work without a token."""
    res = requests.get(VEHICLES_URL, timeout=TIMEOUT)
    assert res.status_code == 200, f"Public catalog read failed: {res.status_code} {res.text}"


def test_vehicle_records_schema_and_types(catalog):
    for vehicle in catalog[:10]:
        assert isinstance(vehicle, dict)
        assert _extract_id(vehicle) is not None, f"Missing ID in record: {vehicle}"
        has_title = any(
            isinstance(vehicle.get(k), str) and vehicle.get(k).strip()
            for k in ("name", "title", "model", "make", "brand")
        )
        assert has_title, f"Vehicle missing descriptive string field: {vehicle}"


def test_get_single_vehicle_by_valid_id(sample_vehicle_id):
    single_res = requests.get(f"{VEHICLES_URL}/{sample_vehicle_id}", timeout=TIMEOUT)
    assert single_res.status_code == 200
    fetched = _extract_item(single_res.json(), keys=("vehicle", "data"))
    assert _extract_id(fetched) == sample_vehicle_id


def test_get_vehicle_with_nonexistent_object_id():
    res = requests.get(f"{VEHICLES_URL}/000000000000000000000000", timeout=TIMEOUT)
    assert res.status_code in (400, 404)


def test_get_vehicle_with_malformed_id():
    res = requests.get(f"{VEHICLES_URL}/not-a-valid-id-$$$", timeout=TIMEOUT)
    assert res.status_code in (400, 404)


@pytest.mark.parametrize(
    "params",
    [
        {"limit": 5},
        {"page": 1, "limit": 5},
        {"search": "AutoSphere"},
        {"brand": "Toyota"},
        {"sort": "price"},
    ],
)
def test_get_vehicles_with_query_params(params):
    res = requests.get(VEHICLES_URL, params=params, timeout=TIMEOUT)
    assert res.status_code in (200, 400)
    if res.status_code == 200:
        assert isinstance(_extract_list(res.json()), list)


def test_create_vehicle_empty_payload_rejected_for_admin(admin_session):
    if not _supports_post_vehicles():
        pytest.skip("POST /api/vehicles not implemented")

    res = requests.post(VEHICLES_URL, headers=admin_session["headers"], json={}, timeout=TIMEOUT)
    assert 400 <= res.status_code < 500


def test_create_vehicle_malformed_json_rejected(admin_session):
    if not _supports_post_vehicles():
        pytest.skip("POST /api/vehicles not implemented")

    headers = {**admin_session["headers"], "Content-Type": "application/json"}
    res = requests.post(VEHICLES_URL, headers=headers, data="{invalid-json", timeout=TIMEOUT)
    assert 400 <= res.status_code < 500


def test_vehicle_full_crud_lifecycle_with_cleanup(admin_session):
    if not _supports_post_vehicles():
        pytest.skip("POST /api/vehicles not implemented")

    tag = uuid.uuid4().hex[:8]
    payload = {
            "name": f"QA Test Car {tag}",
            "brand": "AutoSphereQA",
            "model": f"Series-{tag}",
            "category": "SUV",
            "year": 2026,
            "pricePerDay": 2500,
            "price": 30000,
            "seats": 5,
            "fuelType": "Petrol",
            "transmission": "Automatic",
            "image": "https://images.unsplash.com/photo-1549317661-bd32c8ce0db2?auto=format&fit=crop&w=1200&q=80",
            "available": True,
        }

    created_id = None
    try:
        create_res = requests.post(
            VEHICLES_URL, headers=admin_session["headers"], json=payload, timeout=TIMEOUT
        )
        assert create_res.status_code in (200, 201), (
            f"Create failed ({create_res.status_code}): {create_res.text}"
        )
        created_obj = _extract_item(create_res.json(), keys=("vehicle", "data"))
        created_id = _extract_id(created_obj)
        assert created_id, f"No ID returned on create: {create_res.json()}"

        assert requests.get(f"{VEHICLES_URL}/{created_id}", timeout=TIMEOUT).status_code == 200

        update_payload = {"pricePerDay": 2750, "price": 32500, "name": f"QA Updated Car {tag}"}
        upd_res = requests.patch(
            f"{VEHICLES_URL}/{created_id}",
            headers=admin_session["headers"],
            json=update_payload,
            timeout=TIMEOUT,
        )
        if upd_res.status_code in (404, 405):
            upd_res = requests.put(
                f"{VEHICLES_URL}/{created_id}",
                headers=admin_session["headers"],
                json={**payload, **update_payload},
                timeout=TIMEOUT,
            )
        assert upd_res.status_code in (200, 204), (
            f"Update failed ({upd_res.status_code}): {upd_res.text}"
        )

        del_res = requests.delete(
            f"{VEHICLES_URL}/{created_id}", headers=admin_session["headers"], timeout=TIMEOUT
        )
        assert del_res.status_code in (200, 204), (
            f"Delete failed ({del_res.status_code}): {del_res.text}"
        )

        after_del = requests.get(f"{VEHICLES_URL}/{created_id}", timeout=TIMEOUT)
        assert after_del.status_code in (400, 404)
        created_id = None
    finally:
        if created_id:
            requests.delete(
                f"{VEHICLES_URL}/{created_id}", headers=admin_session["headers"], timeout=TIMEOUT
            )


def test_delete_nonexistent_vehicle_returns_404_or_400(admin_session):
    res = requests.delete(
        f"{VEHICLES_URL}/000000000000000000000000",
        headers=admin_session["headers"],
        timeout=TIMEOUT,
    )
    if res.status_code == 405:
        pytest.skip("DELETE not enabled on /api/vehicles/:id")
    assert res.status_code in (400, 404)


def test_search_vehicles_by_filter():
    payload = {"category": "SUV", "fuelType": "Petrol"}
    res = requests.post(f"{VEHICLES_URL}/search", json=payload, timeout=TIMEOUT)
    assert res.status_code == 200, f"Search failed ({res.status_code}): {res.text}"
    body = res.json()
    assert isinstance(body, dict) and "vehicles" in body
    vehicles = _extract_list(body)
    assert vehicles, f"Seeded data must match {payload}, but the result was empty"
    for vehicle in vehicles:
        assert vehicle.get("category") == "SUV"
        assert vehicle.get("fuelType") == "Petrol"


@pytest.mark.parametrize(
    "payload,validator,description",
    [
        (
            {"category": "SUV"},
            lambda item: str(item.get("category", "")).lower() == "suv",
            "seeded SUV (Hyundai Creta N-Line)",
        ),
        (
            {"fuelType": "Electric"},
            lambda item: item.get("fuelType") == "Electric",
            "seeded electric car (Tata Nexon EV Max)",
        ),
        (
            {"maxPricePerDay": 4200},
            lambda item: isinstance(item.get("pricePerDay"), (int, float))
            and item.get("pricePerDay") <= 4200,
            "seeded cars at or below 4200 per day",
        ),
        (
            {"query": "Hybrid"},
            lambda item: any(
                "hybrid" in str(item.get(field, "")).lower()
                for field in ("name", "brand", "model", "category", "description")
            ),
            "seeded hybrid (Toyota Camry Hybrid)",
        ),
    ],
)
def test_search_vehicles_individual_filters(payload, validator, description):
    res = requests.post(f"{VEHICLES_URL}/search", json=payload, timeout=TIMEOUT)
    assert res.status_code == 200, f"Search failed for {payload} ({res.status_code}): {res.text}"

    body = res.json()
    assert isinstance(body, dict) and "vehicles" in body
    vehicles = _extract_list(body)
    assert vehicles, f"Search {payload} returned nothing; {description} must match"

    for vehicle in vehicles:
        assert validator(vehicle), f"Vehicle {vehicle.get('name')} failed check for {payload}: {vehicle}"


def test_search_vehicles_combined_filters():
    payload = {"category": "SUV", "maxPricePerDay": 4200}
    res = requests.post(f"{VEHICLES_URL}/search", json=payload, timeout=TIMEOUT)
    assert res.status_code == 200, f"Combined search failed ({res.status_code}): {res.text}"

    body = res.json()
    assert isinstance(body, dict) and "vehicles" in body
    vehicles = _extract_list(body)
    assert vehicles, f"Combined search {payload} returned nothing; the seeded SUV costs 3800 per day"

    for vehicle in vehicles:
        assert str(vehicle.get("category", "")).lower() == "suv"
        assert vehicle.get("pricePerDay", 999999) <= 4200


def test_search_vehicles_no_match_returns_empty_list():
    res = requests.post(
        f"{VEHICLES_URL}/search",
        json={"query": "NonExistentFluxCapacitorModel9999"},
        timeout=TIMEOUT,
    )
    assert res.status_code == 200
    body = res.json()
    assert isinstance(body, dict) and "vehicles" in body
    assert _extract_list(body) == []


# ---------------------------------------------------------------------------
# 5. Booking CRUD Lifecycle Tests
# ---------------------------------------------------------------------------

def test_booking_crud_lifecycle(customer_session, sample_vehicle_id):
    headers = customer_session["headers"]

    now = int(time.time())
    pickup_ts = (now + 120 * 86400) * 1000
    return_ts = (now + 122 * 86400) * 1000
    extended_ts = (now + 124 * 86400) * 1000

    # CREATE
    create_res = requests.post(
        BOOKINGS_URL,
        headers=headers,
        json={
            "vehicleId": sample_vehicle_id,
            "pickupDate": pickup_ts,
            "returnDate": return_ts,
            "pickupLocation": "Ludhiana Hub",
            "dropoffLocation": "Chandigarh Lounge",
        },
        timeout=TIMEOUT,
    )
    assert create_res.status_code == 201, f"Create booking failed: {create_res.text}"

    created_booking = _extract_item(create_res.json(), keys=("booking", "data"))
    booking_id = _extract_id(created_booking)
    assert booking_id, f"Missing booking ID in response: {create_res.json()}"
    assert created_booking.get("status") == "Pending"
    initial_total = created_booking.get("totalPrice", 0) if isinstance(created_booking, dict) else 0

    # READ (/me and /:id)
    list_res = requests.get(f"{BOOKINGS_URL}/me", headers=headers, timeout=TIMEOUT)
    assert list_res.status_code == 200
    bookings_list = _extract_list(list_res.json(), keys=("bookings", "data", "items"))
    assert any(_extract_id(b) == booking_id for b in bookings_list)

    detail_res = requests.get(f"{BOOKINGS_URL}/{booking_id}", headers=headers, timeout=TIMEOUT)
    assert detail_res.status_code == 200

    # UPDATE (Extend)
    extend_res = requests.post(
        f"{BOOKINGS_URL}/{booking_id}/extend",
        headers=headers,
        json={"newReturnDate": extended_ts},
        timeout=TIMEOUT,
    )
    assert extend_res.status_code == 200, f"Extend booking failed: {extend_res.text}"
    extended_booking = _extract_item(extend_res.json(), keys=("booking", "data"))
    if isinstance(extended_booking, dict) and "totalPrice" in extended_booking and initial_total:
        assert extended_booking["totalPrice"] > initial_total

    # UPDATE (Cancel)
    cancel_res = requests.post(
        f"{BOOKINGS_URL}/{booking_id}/cancel",
        headers=headers,
        timeout=TIMEOUT,
    )
    assert cancel_res.status_code == 200, f"Cancel booking failed: {cancel_res.text}"
    cancelled_booking = _extract_item(cancel_res.json(), keys=("booking", "data"))
    assert cancelled_booking["status"] == "Cancelled"