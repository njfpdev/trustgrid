"""
LLM-assisted executive-brief and fraud-narrative generation.

Hard rules from the spec, both enforced here rather than left to convention:
1. build_safe_payload() runs on every payload before it leaves this process,
   no exceptions - there is no code path in this module that calls a
   provider without redacting first.
2. Both functions always return status='draft_pending_human_review'. Nothing
   in this file has a way to mark output as final; that transition only
   happens via the Node API's /api/reviews/:id/approve route, which is a
   distinct, logged, human action.

Provider is a config value (LLM_PROVIDER / LLM_MODEL env vars), not a
hardcoded dependency - swapping Anthropic for OpenAI (or vice versa) means
changing an env var, not this code.
"""
from app.redaction import build_safe_payload
from app.config import LLM_PROVIDER, LLM_MODEL, ANTHROPIC_API_KEY, OPENAI_API_KEY


def _call_anthropic(system_prompt: str, user_prompt: str) -> str:
    import anthropic
    if not ANTHROPIC_API_KEY:
        raise RuntimeError("ANTHROPIC_API_KEY is not set")
    client = anthropic.Anthropic(api_key=ANTHROPIC_API_KEY)
    resp = client.messages.create(
        model=LLM_MODEL,
        max_tokens=800,
        system=system_prompt,
        messages=[{"role": "user", "content": user_prompt}],
    )
    return "".join(block.text for block in resp.content if block.type == "text")


def _call_openai(system_prompt: str, user_prompt: str) -> str:
    import openai
    if not OPENAI_API_KEY:
        raise RuntimeError("OPENAI_API_KEY is not set")
    client = openai.OpenAI(api_key=OPENAI_API_KEY)
    resp = client.chat.completions.create(
        model=LLM_MODEL,
        max_tokens=800,
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
    )
    return resp.choices[0].message.content


def _call_llm(system_prompt: str, user_prompt: str) -> str:
    if LLM_PROVIDER == "openai":
        return _call_openai(system_prompt, user_prompt)
    return _call_anthropic(system_prompt, user_prompt)  # default provider


EXEC_BRIEF_SYSTEM_PROMPT = (
    "You are drafting an internal executive brief for a mini-grid operations "
    "team based in Nigeria. You are given aggregate, de-identified portfolio "
    "KPIs only - no customer, agent, or site-identifying details. Write a "
    "concise, factual 3-4 paragraph brief: overall portfolio health, notable "
    "risk or anomaly trends, and one or two concrete recommended actions. "
    "This is a DRAFT that a human operator will review before anyone sees it - "
    "do not claim certainty you don't have, and flag where more investigation "
    "is needed rather than speculating."
)

FRAUD_NARRATIVE_SYSTEM_PROMPT = (
    "You are drafting an internal fraud/risk narrative for an operations "
    "analyst reviewing a flagged site-month. You are given redacted, "
    "de-identified feature values and model outputs only. Explain the "
    "likely drivers behind the flag in plain language, referencing the "
    "specific feature values provided. This is a DRAFT for human review - "
    "state explicitly that this is not a confirmed finding, only a "
    "model-assisted hypothesis for a human investigator to verify."
)


def generate_executive_brief(portfolio_kpis: dict) -> dict:
    safe_kpis = build_safe_payload(portfolio_kpis)
    user_prompt = f"Portfolio KPIs (de-identified):\n{safe_kpis}"
    try:
        text = _call_llm(EXEC_BRIEF_SYSTEM_PROMPT, user_prompt)
        error = None
    except Exception as exc:
        text = None
        error = str(exc)
    return {
        "kind": "executive_brief",
        "status": "draft_pending_human_review",
        "provider": LLM_PROVIDER,
        "model": LLM_MODEL,
        "input_redacted": safe_kpis,
        "text": text,
        "error": error,
    }


def generate_fraud_narrative(flagged_site_month: dict) -> dict:
    safe_record = build_safe_payload(flagged_site_month)
    user_prompt = f"Flagged site-month (de-identified):\n{safe_record}"
    try:
        text = _call_llm(FRAUD_NARRATIVE_SYSTEM_PROMPT, user_prompt)
        error = None
    except Exception as exc:
        text = None
        error = str(exc)
    return {
        "kind": "fraud_narrative",
        "status": "draft_pending_human_review",
        "provider": LLM_PROVIDER,
        "model": LLM_MODEL,
        "input_redacted": safe_record,
        "text": text,
        "error": error,
    }
