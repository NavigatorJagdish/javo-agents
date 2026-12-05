"""Reviewed standard text-only prices; no tools, caching writes or paid fallback.

Sources checked 2026-11-26: developers.openai.com/api/docs/pricing.md and
ai.google.dev/gemini-api/docs/pricing. Unknown/expired models fail closed.
"""

from datetime import date
from decimal import Decimal, ROUND_CEILING

RATES = {
    "openai": {
        "gpt-6.2-sol": (4, 20),
        "gpt-6.1-sol": (4, 20),
        "gpt-6.1-terra": (2, 7.5),
        "gpt-6-luna": (0.2, 0.75),
        "gpt-5.4-mini": (0.75, 4.5),
        "gpt-5.4-nano": (0.2, 1.25),
        "gpt-4.1-mini": (0.4, 1.6),
        "gpt-4o-mini": (0.15, 0.6),
    },
    "gemini": {
        "gemini-2.5-flash-lite": (0.1, 0.4),
        "gemini-3.1-flash-lite": (0.25, 1.5),
        "gemini-3.5-flash-lite": (0.30, 2.50),
    },
}
VALID_UNTIL = date(2026, 12, 26)


def cost(provider, model, input_tokens, output_tokens, *, test_estimate=False):
    if (not test_estimate and date.today() > VALID_UNTIL) or model not in RATES.get(provider, {}):
        raise ValueError(
            "This model needs a current reviewed price before cloud execution. Select a listed model."
        )
    rates = RATES[provider][model]
    return int(
        (
            Decimal(str(rates[0])) * input_tokens + Decimal(str(rates[1])) * output_tokens
        ).to_integral_value(rounding=ROUND_CEILING)
    )


def catalog():
    return {
        "checked_on": "2026-11-23",
        "valid_until": VALID_UNTIL.isoformat(),
        "models": {provider: list(models) for provider, models in RATES.items()},
        "message": "Conservative standard text prices. Provider billing is authoritative; free-tier discounts are not assumed.",
    }
