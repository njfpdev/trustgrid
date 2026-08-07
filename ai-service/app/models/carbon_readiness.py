"""
Rule-based carbon-readiness completeness scorer.

Not a trained model - a field-presence check against the documentation a
mini-grid site needs before it can credibly support a carbon-credit claim
(basic registration data, certified metering, and the monitoring/baseline
paperwork a verifier would ask for). Score = percentage of required fields
present and non-empty; the missing-field list is returned alongside the
score so the output is explainable, per the non-functional requirement that
every AI output expose its reasoning, never a bare score.
"""

REQUIRED_FIELDS = [
    "site_id",
    "name",
    "capacity_kw",
    "commissioning_date",
    "location",
    "meters",                       # non-empty list
    "nemsa_certified_meter_present",  # derived: at least one certified meter
    "grid_displacement_estimate_kwh",
    "baseline_emission_factor_tco2_per_mwh",
    "monitoring_plan_documented",
    "verification_body",
]


def _is_present(value) -> bool:
    if value is None:
        return False
    if isinstance(value, str) and value.strip() == "":
        return False
    if isinstance(value, (list, dict)) and len(value) == 0:
        return False
    return True


def score_carbon_readiness(site_record: dict) -> dict:
    record = dict(site_record)  # don't mutate caller's dict

    meters = record.get("meters") or []
    record.setdefault(
        "nemsa_certified_meter_present",
        any(m.get("nemsa_certified") for m in meters) if meters else False,
    )

    present_fields = []
    missing_fields = []
    for field in REQUIRED_FIELDS:
        if _is_present(record.get(field)):
            present_fields.append(field)
        else:
            missing_fields.append(field)

    score = round(100 * len(present_fields) / len(REQUIRED_FIELDS), 1)

    return {
        "score": score,
        "present_fields": present_fields,
        "missing_fields": missing_fields,
        "total_required_fields": len(REQUIRED_FIELDS),
    }
