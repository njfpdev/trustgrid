"""
Trains the revenue-risk classifier: a synthetic 600-record site-month
dataset, GaussianNB vs SVC(rbf) comparison, saves the better model + scaler.

Reproducible via a fixed seed. Distribution parameters are exactly as
specified in the build prompt.
"""
import os
import sys
import numpy as np
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
from sklearn.naive_bayes import GaussianNB
from sklearn.svm import SVC
from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score
import joblib

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))
from app.config import MODELS_DIR

SEED = 42
N = 600


def generate_dataset(n=N, seed=SEED):
    rng = np.random.default_rng(seed)

    collection_efficiency = np.clip(rng.normal(0.82, 0.14, n), 0.2, 1.0)
    activation_delay_days = rng.exponential(1.2, n)
    payment_failure_rate = rng.beta(2, 12, n)
    agent_reversal_rate = rng.beta(1.5, 15, n)
    tamper_events = rng.poisson(0.3, n)
    days_since_last_payment = rng.exponential(6, n)

    # Weighted-sum ground-truth risk rule (higher = riskier), plus noise.
    raw_risk = (
        -2.5 * collection_efficiency
        + 0.35 * activation_delay_days
        + 4.0 * payment_failure_rate
        + 3.5 * agent_reversal_rate
        + 0.6 * tamper_events
        + 0.08 * days_since_last_payment
    )
    noise = rng.normal(0, 0.5, n)
    risk_score = raw_risk + noise
    threshold = np.percentile(risk_score, 72)
    label = (risk_score >= threshold).astype(int)  # 1 = high risk

    df = pd.DataFrame({
        "collection_efficiency": collection_efficiency,
        "activation_delay_days": activation_delay_days,
        "payment_failure_rate": payment_failure_rate,
        "agent_reversal_rate": agent_reversal_rate,
        "tamper_events": tamper_events,
        "days_since_last_payment": days_since_last_payment,
        "high_risk": label,
    })
    return df


FEATURES = [
    "collection_efficiency",
    "activation_delay_days",
    "payment_failure_rate",
    "agent_reversal_rate",
    "tamper_events",
    "days_since_last_payment",
]


def train():
    df = generate_dataset()
    X = df[FEATURES].values
    y = df["high_risk"].values

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.25, stratify=y, random_state=SEED
    )

    scaler = StandardScaler()
    X_train_s = scaler.fit_transform(X_train)
    X_test_s = scaler.transform(X_test)

    nb = GaussianNB()
    nb.fit(X_train_s, y_train)
    nb_pred = nb.predict(X_test_s)

    svm = SVC(kernel="rbf", C=1.0, gamma="scale", probability=True, random_state=SEED)
    svm.fit(X_train_s, y_train)
    svm_pred = svm.predict(X_test_s)

    def metrics(y_true, y_pred):
        return {
            "accuracy": accuracy_score(y_true, y_pred),
            "precision": precision_score(y_true, y_pred, zero_division=0),
            "recall": recall_score(y_true, y_pred, zero_division=0),
            "f1": f1_score(y_true, y_pred, zero_division=0),
        }

    nb_metrics = metrics(y_test, nb_pred)
    svm_metrics = metrics(y_test, svm_pred)

    print("\n=== Revenue-Risk Model Comparison (test set) ===")
    print(f"{'Model':<12}{'Accuracy':>10}{'Precision':>11}{'Recall':>9}{'F1':>8}")
    print(f"{'GaussianNB':<12}{nb_metrics['accuracy']:>10.3f}{nb_metrics['precision']:>11.3f}"
          f"{nb_metrics['recall']:>9.3f}{nb_metrics['f1']:>8.3f}")
    print(f"{'SVM (rbf)':<12}{svm_metrics['accuracy']:>10.3f}{svm_metrics['precision']:>11.3f}"
          f"{svm_metrics['recall']:>9.3f}{svm_metrics['f1']:>8.3f}")

    best_name, best_model, best_metrics = (
        ("svm", svm, svm_metrics) if svm_metrics["accuracy"] >= nb_metrics["accuracy"]
        else ("gaussian_nb", nb, nb_metrics)
    )
    print(f"\nSaving best-performing model: {best_name} "
          f"(accuracy={best_metrics['accuracy']:.3f}, f1={best_metrics['f1']:.3f})")

    os.makedirs(MODELS_DIR, exist_ok=True)
    joblib.dump(best_model, os.path.join(MODELS_DIR, "revenue_risk_model.joblib"))
    joblib.dump(scaler, os.path.join(MODELS_DIR, "revenue_risk_scaler.joblib"))
    joblib.dump({"model_name": best_name, "features": FEATURES, "metrics": best_metrics},
                os.path.join(MODELS_DIR, "revenue_risk_meta.joblib"))

    return {"nb": nb_metrics, "svm": svm_metrics, "chosen": best_name}


if __name__ == "__main__":
    train()
