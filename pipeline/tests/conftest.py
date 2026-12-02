from __future__ import annotations

import sys
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

FIXTURES = Path(__file__).resolve().parent / "fixtures"


@pytest.fixture
def fixtures_dir() -> Path:
    return FIXTURES


@pytest.fixture(autouse=True)
def no_network(monkeypatch):
    """Tests must replay fixtures; any real HTTP call fails loudly."""
    import requests

    def boom(*args, **kwargs):
        raise AssertionError("network access in a test; use a cassette or fake")

    monkeypatch.setattr(requests.Session, "request", boom)
