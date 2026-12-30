"""Talks to a running Paisa Trail server. Only Python's own library."""

import hashlib
import hmac
import json
import os
import time
import urllib.error
import urllib.request
from pathlib import Path

ENV_FILE = Path(__file__).resolve().parent.parent / ".env"
TIMEOUT_SECONDS = 10
WAITS = (0.5, 1, 2, 4)


class ApiError(Exception):
    """The server refused the request or didn't answer."""


def read_secret():
    """The environment wins over .env, as it does for the server."""
    secret = os.environ.get("WEBHOOK_SECRET", "").strip()
    if not secret and ENV_FILE.exists():
        for row in ENV_FILE.read_text(encoding="utf-8").splitlines():
            name, _, value = row.partition("=")
            if name.strip() == "WEBHOOK_SECRET":
                secret = value.strip().strip("\"'")
    if len(secret) < 32:
        raise ApiError("WEBHOOK_SECRET must be set in .env or the environment, with at least 32 characters")
    return secret


def post_signed(url, value, secret):
    body = json.dumps(value).encode()
    signature = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    return _call(urllib.request.Request(
        url, data=body, method="POST",
        headers={"Content-Type": "application/json", "X-Signature": f"sha256={signature}"},
    ))


def get(url):
    return _call(urllib.request.Request(url))


def _call(request):
    """Tries again after a 5xx or no answer. Safe for a POST too: the server ignores a line it already has."""
    for wait in (*WAITS, None):
        try:
            with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
                return json.load(response)
        except urllib.error.HTTPError as error:
            reason = f"the server answered {error.code}"
            if error.code < 500:
                raise ApiError(f"{reason}: {_message(error)}") from None
        except (OSError, json.JSONDecodeError):
            reason = "the server didn't answer"
        if wait is None:
            raise ApiError(reason)
        time.sleep(wait)


def _message(error):
    try:
        return json.load(error)["error"]["message"]
    except (ValueError, KeyError, TypeError):
        return "no reason given"
