"""Do not log authorization codes or random OAuth state from public callbacks."""

import logging


class PrivateOAuthLog(logging.Filter):
    def filter(self, record):
        if (
            isinstance(record.args, tuple)
            and len(record.args) >= 3
            and isinstance(record.args[2], str)
            and record.args[2].split("?", 1)[0] == "/oauth/return"
        ):
            values = list(record.args)
            values[2] = "/oauth/return?[redacted]"
            record.args = tuple(values)
        return True


logging.getLogger("uvicorn.access").addFilter(PrivateOAuthLog())
