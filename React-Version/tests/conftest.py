import os

import pytest

DEFAULT_BASE_URL = "http://localhost:5000"


def pytest_addoption(parser):
    parser.addoption(
        "--base-url",
        action="store",
        default=os.getenv("AUTOSPHERE_BASE_URL", DEFAULT_BASE_URL),
        help="Base URL of the running AutoSphere API (default: %(default)s)",
    )


def pytest_configure(config):
    # Test modules build their URLs at import time from this variable, so set it
    # before collection. This keeps `--base-url` and AUTOSPHERE_BASE_URL in sync.
    os.environ["AUTOSPHERE_BASE_URL"] = config.getoption("--base-url").rstrip("/")


@pytest.fixture(scope="session")
def base_url(request):
    return request.config.getoption("--base-url").rstrip("/")


@pytest.fixture(scope="session")
def api_url(base_url):
    return f"{base_url}/api"


@pytest.fixture(scope="session")
def auth_url(api_url):
    return f"{api_url}/auth"


@pytest.fixture(scope="session")
def vehicles_url(api_url):
    return f"{api_url}/vehicles"


@pytest.fixture(scope="session")
def bookings_url(api_url):
    return f"{api_url}/bookings"
