import os
from dotenv import load_dotenv

load_dotenv()

MODELS_DIR = os.environ.get("MODELS_DIR", os.path.join(os.path.dirname(__file__), "..", "models"))

LLM_PROVIDER = os.environ.get("LLM_PROVIDER", "anthropic")  # 'anthropic' or 'openai'
LLM_MODEL = os.environ.get("LLM_MODEL", "claude-sonnet-5")
ANTHROPIC_API_KEY = os.environ.get("ANTHROPIC_API_KEY")
OPENAI_API_KEY = os.environ.get("OPENAI_API_KEY")

DATABASE_URL = os.environ.get("DATABASE_URL")  # if unset, pending reviews fall back to a local JSONL queue
PENDING_REVIEW_QUEUE_PATH = os.environ.get(
    "PENDING_REVIEW_QUEUE_PATH",
    os.path.join(os.path.dirname(__file__), "..", "data", "pending_reviews.jsonl"),
)

ANOMALY_WINDOW_DAYS = int(os.environ.get("ANOMALY_WINDOW_DAYS", "14"))
ANOMALY_Z_THRESHOLD = float(os.environ.get("ANOMALY_Z_THRESHOLD", "3.0"))
FORECAST_MIN_HISTORY_DAYS = int(os.environ.get("FORECAST_MIN_HISTORY_DAYS", "21"))
