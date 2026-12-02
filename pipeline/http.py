"""A small, polite HTTP client shared by the adapters.

- One descriptive User-Agent that names the project, not a person.
- A minimum gap between requests to the same host.
- Retries with backoff on 429 and 5xx, honouring Retry-After.

Adapters take an object with this interface (``get_json``/``post_json``) so the
tests can pass a fake that serves recorded fixtures instead of the network.
"""
from __future__ import annotations

import time
from typing import Any, Dict, Mapping, Optional
from urllib.parse import urlparse

import requests

USER_AGENT = (
    "OnTheDotContentPipeline/0.1 "
    "(daily trivia game; builds top-100 lists from public counts; +https://playonthedot.com)"
)


class HttpError(RuntimeError):
    def __init__(self, url: str, status: int, body: str):
        super().__init__(f"HTTP {status} from {url}: {body[:300]}")
        self.url = url
        self.status = status
        self.body = body


class PoliteHttp:
    def __init__(
        self,
        min_interval: float = 0.5,
        per_host_interval: Optional[Mapping[str, float]] = None,
        max_retries: int = 4,
        timeout: float = 20.0,
        session: Optional[requests.Session] = None,
        sleep=time.sleep,
        clock=time.monotonic,
    ):
        self.min_interval = min_interval
        self.per_host_interval = dict(per_host_interval or {})
        self.max_retries = max_retries
        self.timeout = timeout
        self.session = session or requests.Session()
        self.session.headers["User-Agent"] = USER_AGENT
        self.session.headers["Accept"] = "application/json"
        self._sleep = sleep
        self._clock = clock
        self._last: Dict[str, float] = {}

    def _wait_turn(self, host: str) -> None:
        gap = self.per_host_interval.get(host, self.min_interval)
        last = self._last.get(host)
        if last is not None:
            delay = gap - (self._clock() - last)
            if delay > 0:
                self._sleep(delay)
        self._last[host] = self._clock()

    def request_json(
        self,
        method: str,
        url: str,
        params: Any = None,
        data: Any = None,
        headers: Optional[Mapping[str, str]] = None,
    ) -> Any:
        host = urlparse(url).netloc
        attempt = 0
        while True:
            self._wait_turn(host)
            resp = self.session.request(
                method, url, params=params, data=data, headers=dict(headers or {}), timeout=self.timeout
            )
            if resp.status_code == 429 or resp.status_code >= 500:
                attempt += 1
                if attempt > self.max_retries:
                    raise HttpError(url, resp.status_code, resp.text)
                retry_after = resp.headers.get("Retry-After")
                try:
                    delay = float(retry_after) if retry_after else 2.0 ** attempt
                except ValueError:
                    delay = 2.0 ** attempt
                self._sleep(min(delay, 120.0))
                continue
            if resp.status_code >= 400:
                raise HttpError(url, resp.status_code, resp.text)
            return resp.json()

    def get_json(self, url: str, params: Any = None, headers: Optional[Mapping[str, str]] = None) -> Any:
        return self.request_json("GET", url, params=params, headers=headers)

    def post_json(self, url: str, data: Any = None, headers: Optional[Mapping[str, str]] = None) -> Any:
        return self.request_json("POST", url, data=data, headers=headers)
