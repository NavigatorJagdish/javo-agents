"""Keep temporary authorization values out of access records."""
import logging

import pytest

from app.core.private_access_log import PrivateAccessLog


@pytest.mark.parametrize(("target", "expected"), [
    ("/api/devices/pair/012345/confirm", "/api/devices/pair/[redacted]/confirm"),
    ("/oauth/return?code=temporary&state=random", "/oauth/return?[redacted]"),
    ("/api/devices/", "/api/devices/"),
])
def test_access_log_path_redaction(target, expected):
    record = logging.LogRecord("uvicorn.access", logging.INFO, "", 0,
                               "%s %s %s %s %s", ("client", "POST", target, "1.1", 200), None)
    assert PrivateAccessLog().filter(record)
    assert record.args[2] == expected
