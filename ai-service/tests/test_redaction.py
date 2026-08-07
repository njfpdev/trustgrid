import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from app.redaction import build_safe_payload, PII_FIELDS


def test_strips_known_pii_fields():
    record = {
        "customer_id": "CUST-8842",
        "customer_name": "Amina Bello",
        "phone_number": "08012345678",
        "meter_serial": "MTR-771290",
        "household_id": "HH-0091",
        "address": "12 Zaria Road, Kaduna",
        "agent_name": "Chidi Okafor",
        "collection_efficiency": 0.81,
        "site_id": "SITE-04",
    }
    safe = build_safe_payload(record)
    for field in PII_FIELDS:
        assert field not in safe, f"{field} should have been stripped"
    assert safe["collection_efficiency"] == 0.81
    assert safe["site_id"] == "SITE-04"
    print("PASS: known PII fields stripped ->", safe)


def test_strips_phone_number_smuggled_in_free_text():
    record = {
        "site_id": "SITE-04",
        "risk_score": 0.73,
        # No key here is in PII_FIELDS, but the value contains a phone number.
        "notes": "Escalation contact reachable at 08123456789 after hours",
        "technician_comment": "Replaced meter, no anomalies found",
    }
    safe = build_safe_payload(record)
    assert "notes" not in safe, "field with a smuggled phone number must be dropped"
    assert safe["technician_comment"] == "Replaced meter, no anomalies found"
    assert safe["risk_score"] == 0.73
    print("PASS: smuggled phone number field dropped ->", safe)


if __name__ == "__main__":
    test_strips_known_pii_fields()
    test_strips_phone_number_smuggled_in_free_text()
    print("\nBoth redaction tests passed.")
