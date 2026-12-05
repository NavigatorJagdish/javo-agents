"""Expiring, in-memory Android workspace access for the existing USB test channel."""

import secrets
from time import monotonic

MOBILE_ORIGIN = "http://127.0.0.1:8796"
CODE_SECONDS = 300
SESSION_SECONDS = 7200


class MobileAccess:
    def __init__(self):
        self.code: tuple[str, float] | None = None
        self.session: tuple[str, float] | None = None

    def create_code(self) -> str:
        # An owner can prepare a new code while a test device is still connected.
        code = secrets.token_urlsafe(12)
        self.code = (code, monotonic() + CODE_SECONDS)
        return code

    def exchange(self, code: str) -> str | None:
        if not self._valid(self.code, code):
            return None
        self.code = None
        token = secrets.token_urlsafe(32)
        self.session = (token, monotonic() + SESSION_SECONDS)
        return token

    def accepts(self, header: str | None) -> bool:
        scheme, _, token = (header or "").partition(" ")
        return scheme.lower() == "bearer" and self._valid(self.session, token)

    def revoke(self) -> None:
        self.code = self.session = None

    @staticmethod
    def _valid(entry: tuple[str, float] | None, candidate: str) -> bool:
        return bool(
            entry and monotonic() < entry[1] and len(candidate) == len(entry[0])
            and secrets.compare_digest(candidate.encode(), entry[0].encode())
        )


mobile_access = MobileAccess()
