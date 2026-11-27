"""Redact authorization values from HTTP access paths."""

import logging


class PrivateAccessLog(logging.Filter):
    def filter(self, record):
        if not isinstance(record.args, tuple) or len(record.args) < 3:
            return True
        target = record.args[2]
        if not isinstance(target, str):
            return True
        path = target.split("?", 1)[0]
        redacted = None
        if path == "/oauth/return":
            redacted = "/oauth/return?[redacted]"
        elif path.startswith(("/api/devices/pair/", "/devices/pair/")) and path.endswith("/confirm"):
            redacted = path.split("/pair/", 1)[0] + "/pair/[redacted]/confirm"
        if redacted is not None:
            values = list(record.args)
            values[2] = redacted
            record.args = tuple(values)
        return True


logging.getLogger("uvicorn.access").addFilter(PrivateAccessLog())
