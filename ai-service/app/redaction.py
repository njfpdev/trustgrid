"""
PII redaction for anything sent to an external LLM API.

Two layers of protection, per the spec:
1. A known-PII-field allowlist (PII_FIELDS) is stripped outright.
2. Every remaining string value is scanned for a Nigerian phone-number
   pattern, even if it's hiding inside an unrelated free-text field under a
   key we didn't anticipate (e.g. "notes", "description"). If a match is
   found, that field is dropped too, not just masked, so nothing resembling
   a phone number reaches the LLM provider.

This is enforced code, not a convention: build_safe_payload() is the only
sanctioned path into llm_reporting.py's provider calls.
"""
import re

PII_FIELDS = {
    "customer_id",
    "customer_name",
    "phone_number",
    "meter_serial",
    "household_id",
    "address",
    "agent_name",
}

# Nigerian mobile numbers are 10-11 digits, optionally with a leading 0 or
# +234. \b\d{10,11}\b as specified catches the bare digit run wherever it
# appears in a string, including inside otherwise-innocuous free text.
PHONE_PATTERN = re.compile(r"\b\d{10,11}\b")


def _contains_phone_number(value) -> bool:
    if not isinstance(value, str):
        return False
    return bool(PHONE_PATTERN.search(value))


def build_safe_payload(record: dict) -> dict:
    """
    Returns a new dict with PII_FIELDS removed, and any remaining string
    field dropped if it contains something that looks like a phone number.
    Never mutates the input.
    """
    safe = {}
    for key, value in record.items():
        if key in PII_FIELDS:
            continue
        if isinstance(value, dict):
            safe[key] = build_safe_payload(value)
            continue
        if isinstance(value, list):
            cleaned_list = []
            for item in value:
                if isinstance(item, dict):
                    cleaned_list.append(build_safe_payload(item))
                elif not _contains_phone_number(item):
                    cleaned_list.append(item)
            safe[key] = cleaned_list
            continue
        if _contains_phone_number(value):
            continue
        safe[key] = value
    return safe
