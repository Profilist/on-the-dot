"""Record and replay HTTP calls as JSON "cassettes".

``python -m pipeline build <slug> --record file.json`` saves every response the
build received; ``--replay file.json`` rebuilds from it with no network. The
tests replay cassettes recorded from the real APIs (tests/fixtures/).
Request headers are never stored, so tokens cannot leak into a cassette.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, Mapping, Optional
from urllib.parse import urlencode

from .http import HttpError


def request_key(method: str, url: str, params: Any = None) -> str:
    if params:
        items = list(params.items()) if isinstance(params, Mapping) else list(params)
        url = f"{url}?{urlencode(sorted((str(k), str(v)) for k, v in items))}"
    return f"{method} {url}"


class RecordingHttp:
    def __init__(self, inner, path: Path):
        self.inner = inner
        self.path = Path(path)
        self.tape: Dict[str, Any] = {}

    def _record(self, key: str, call):
        try:
            result = call()
        except HttpError as exc:
            self.tape[key] = {"status": exc.status, "body": exc.body[:500]}
            raise
        self.tape[key] = {"status": 200, "json": result}
        return result

    def get_json(self, url: str, params: Any = None, headers: Optional[Mapping[str, str]] = None) -> Any:
        return self._record(request_key("GET", url, params), lambda: self.inner.get_json(url, params=params, headers=headers))

    def post_json(self, url: str, data: Any = None, headers: Optional[Mapping[str, str]] = None) -> Any:
        # POST bodies may hold secrets (token exchange): key by URL only, store no body.
        return self._record(request_key("POST", url), lambda: self.inner.post_json(url, data=data, headers=headers))

    def save(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.path.open("w", encoding="utf-8") as fh:
            json.dump(self.tape, fh, ensure_ascii=False, indent=1, sort_keys=True)
            fh.write("\n")


class ReplayHttp:
    def __init__(self, tape: Dict[str, Any]):
        self.tape = tape
        self.calls: list = []

    @classmethod
    def load(cls, path: Path) -> "ReplayHttp":
        with Path(path).open(encoding="utf-8") as fh:
            return cls(json.load(fh))

    def _play(self, key: str, headers: Optional[Mapping[str, str]] = None) -> Any:
        self.calls.append((key, dict(headers or {})))
        if key not in self.tape:
            raise HttpError(key, 404, "not in cassette")
        entry = self.tape[key]
        if entry.get("status", 200) >= 400:
            raise HttpError(key, entry["status"], entry.get("body", ""))
        return entry["json"]

    def get_json(self, url: str, params: Any = None, headers: Optional[Mapping[str, str]] = None) -> Any:
        return self._play(request_key("GET", url, params), headers)

    def post_json(self, url: str, data: Any = None, headers: Optional[Mapping[str, str]] = None) -> Any:
        return self._play(request_key("POST", url), headers)
