"""
Trains the k-means agent-behaviour segmentation model: 40 synthetic agents
drawn from three latent archetypes (reliable / rural_high_volume /
inconsistent) in roughly a 50/30/20 split, across four behavioural features.
"""
import os
import sys
import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import silhouette_score
import joblib

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))
from app.config import MODELS_DIR

SEED = 42
N_AGENTS = 40

FEATURES = ["txn_per_week", "avg_delay_hours", "reversal_rate", "avg_topup_ngn"]

ARCHETYPES = {
    "reliable": {
        "share": 0.5,
        "txn_per_week": (28, 5),
        "avg_delay_hours": (1.5, 0.6),
        "reversal_rate": (0.02, 0.01),
        "avg_topup_ngn": (3200, 500),
    },
    "rural_high_volume": {
        "share": 0.3,
        "txn_per_week": (45, 8),
        "avg_delay_hours": (4.0, 1.2),
        "reversal_rate": (0.05, 0.02),
        "avg_topup_ngn": (1800, 400),
    },
    "inconsistent": {
        "share": 0.2,
        "txn_per_week": (12, 6),
        "avg_delay_hours": (18.0, 6.0),
        "reversal_rate": (0.18, 0.06),
        "avg_topup_ngn": (2200, 900),
    },
}


def generate_dataset(n=N_AGENTS, seed=SEED):
    rng = np.random.default_rng(seed)
    counts = {
        "reliable": round(n * ARCHETYPES["reliable"]["share"]),
        "rural_high_volume": round(n * ARCHETYPES["rural_high_volume"]["share"]),
    }
    counts["inconsistent"] = n - counts["reliable"] - counts["rural_high_volume"]

    rows = []
    for archetype, count in counts.items():
        params = ARCHETYPES[archetype]
        for _ in range(count):
            row = {}
            for feat in FEATURES:
                mean, sd = params[feat]
                row[feat] = max(0, rng.normal(mean, sd))
            row["archetype"] = archetype
            rows.append(row)

    df = pd.DataFrame(rows).sample(frac=1, random_state=seed).reset_index(drop=True)
    return df


def train():
    df = generate_dataset()
    X = df[FEATURES].values

    scaler = StandardScaler()
    X_s = scaler.fit_transform(X)

    kmeans = KMeans(n_clusters=3, random_state=SEED, n_init=10)
    labels = kmeans.fit_predict(X_s)

    score = silhouette_score(X_s, labels)

    print("\n=== Agent Segmentation (k-means, k=3) ===")
    print(f"Silhouette score: {score:.3f}")
    print("\nCluster sizes:", pd.Series(labels).value_counts().sort_index().to_dict())
    print("\nArchetype vs assigned cluster crosstab:")
    print(pd.crosstab(df["archetype"], labels))

    os.makedirs(MODELS_DIR, exist_ok=True)
    joblib.dump(kmeans, os.path.join(MODELS_DIR, "agent_segments_model.joblib"))
    joblib.dump(scaler, os.path.join(MODELS_DIR, "agent_segments_scaler.joblib"))
    joblib.dump({"features": FEATURES, "silhouette_score": score},
                os.path.join(MODELS_DIR, "agent_segments_meta.joblib"))

    return {"silhouette_score": score}


if __name__ == "__main__":
    train()
