#!/usr/bin/env python3
"""
Subscriptly — churn model trainer.

Reads the synthetic dataset from SQLite, rebuilds the exact feature vector used
by the TypeScript inference engine (`src/lib/features.ts`), trains a calibrated
logistic model (the deployable, fully-explainable model) and benchmarks it
against XGBoost. Exports weights to `src/lib/model/churn-model.json`.

Run: python3 scripts/train_model.py
"""
from __future__ import annotations

import json
import math
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score, accuracy_score
from sklearn.model_selection import StratifiedKFold, cross_val_predict
from xgboost import XGBClassifier

ROOT = Path(__file__).resolve().parent.parent
DB_PATH = ROOT / "db" / "custom.db"
OUT_PATH = ROOT / "src" / "lib" / "model" / "churn-model.json"

FEATURES = [
    "tenureMonths",
    "logins30d",
    "usageTrend",
    "daysSinceLastLogin",
    "failedPaymentRate",
    "consecutiveFailed",
    "supportTickets90d",
    "isAnnual",
]

DAY_MS = 86_400_000


# ---------------------------------------------------------------------------
# Date helpers (UTC, mirroring src/lib/features.ts)
# ---------------------------------------------------------------------------
def ms_to_dt(value: int | float) -> datetime:
    return datetime.fromtimestamp(value / 1000.0, tz=timezone.utc)


def month_key(d: datetime) -> str:
    return f"{d.year}-{d.month:02d}"


def parse_month(key: str) -> datetime:
    y, m = key.split("-")
    return datetime(int(y), int(m), 1, tzinfo=timezone.utc)


def add_months(d: datetime, n: int) -> datetime:
    total = (d.year * 12 + d.month - 1) + n
    return datetime(total // 12, total % 12 + 1, 1, tzinfo=timezone.utc)


def end_of_month(key: str) -> datetime:
    start = parse_month(key)
    nxt = add_months(start, 1)
    return datetime(nxt.year, nxt.month, 1, tzinfo=timezone.utc) - pd.Timedelta(
        milliseconds=1
    )


def months_between(a: datetime, b: datetime) -> int:
    return (b.year - a.year) * 12 + (b.month - a.month)


def clamp(v: float, lo: float, hi: float) -> float:
    return min(hi, max(lo, v))


# ---------------------------------------------------------------------------
# Load + feature engineering
# ---------------------------------------------------------------------------
def load_rows() -> pd.DataFrame:
    con = sqlite3.connect(DB_PATH)
    customers = pd.read_sql_query("SELECT * FROM Customer", con)
    subs = pd.read_sql_query("SELECT * FROM Subscription", con)
    plans = pd.read_sql_query("SELECT * FROM Plan", con)
    usage = pd.read_sql_query("SELECT * FROM UsageLog", con)
    invoices = pd.read_sql_query("SELECT * FROM Invoice", con)
    con.close()

    plan_by_id = {row["id"]: row for _, row in plans.iterrows()}
    sub_by_customer = {row["customerId"]: row for _, row in subs.iterrows()}

    usage_by_customer: dict[str, list[dict]] = {}
    for _, row in usage.iterrows():
        usage_by_customer.setdefault(row["customerId"], []).append(
            {
                "periodStart": ms_to_dt(row["periodStart"]),
                "loginCount30d": int(row["loginCount30d"]),
                "supportTicketsCount": int(row["supportTicketsCount"]),
                "lastActiveAt": ms_to_dt(row["lastActiveAt"]),
            }
        )
    for rows in usage_by_customer.values():
        rows.sort(key=lambda r: r["periodStart"])

    invoices_by_customer: dict[str, list[dict]] = {}
    for _, row in invoices.iterrows():
        sub_id = row["subscriptionId"]
        customer_id = sub_id[len("sub_"):] if sub_id.startswith("sub_") else None
        if customer_id:
            invoices_by_customer.setdefault(customer_id, []).append(
                {"billedAt": ms_to_dt(row["billedAt"]), "status": row["status"]}
            )

    records = []
    for _, cust in customers.iterrows():
        sub = sub_by_customer[cust["id"]]
        plan = plan_by_id[cust["planId"]]
        signup = ms_to_dt(cust["signupDate"])
        canceled_at = ms_to_dt(sub["canceledAt"]) if pd.notna(sub["canceledAt"]) else None
        rows = usage_by_customer.get(cust["id"], [])
        invs = invoices_by_customer.get(cust["id"], [])

        for row in rows:
            period_key = month_key(row["periodStart"])
            period_start = parse_month(period_key)
            period_end = end_of_month(period_key)

            # Exclude customer-months that were already churned at prediction time.
            if canceled_at is not None and canceled_at <= period_end:
                continue

            by_month = {month_key(r["periodStart"]): r for r in rows}
            current = by_month.get(period_key)
            previous = by_month.get(month_key(add_months(period_start, -1)))

            logins = current["loginCount30d"] if current else 0
            prev_logins = previous["loginCount30d"] if previous else 0
            usage_trend = (
                clamp((logins - prev_logins) / prev_logins, -1, 1) if prev_logins > 0 else 0.0
            )

            last_active = current["lastActiveAt"] if current else signup
            days_since_login = clamp(
                math.floor((period_end - last_active).total_seconds() * 1000 // DAY_MS), 0, 90
            )

            window_start = add_months(period_start, -5)
            window = [i for i in invs if window_start <= i["billedAt"] <= period_end]
            failed = sum(1 for i in window if i["status"] == "failed")
            failed_rate = failed / len(window) if window else 0.0

            consecutive = 0
            for inv in sorted(invs, key=lambda i: i["billedAt"], reverse=True):
                if inv["status"] == "failed":
                    consecutive += 1
                else:
                    break

            support_start = add_months(period_start, -2)
            support_90d = sum(
                r["supportTicketsCount"]
                for r in rows
                if support_start <= r["periodStart"] <= period_start
            )

            label = 0
            if canceled_at is not None:
                next_key = month_key(add_months(period_start, 1))
                if month_key(canceled_at) == next_key:
                    label = 1

            records.append(
                {
                    "customerId": cust["id"],
                    "period": period_key,
                    "tenureMonths": max(0, months_between(signup, period_start)),
                    "logins30d": logins,
                    "usageTrend": usage_trend,
                    "daysSinceLastLogin": days_since_login,
                    "failedPaymentRate": failed_rate,
                    "consecutiveFailed": consecutive,
                    "supportTickets90d": support_90d,
                    "isAnnual": 1 if sub["billingCycle"] == "annual" else 0,
                    "label": label,
                }
            )

    return pd.DataFrame(records)


def main() -> None:
    df = load_rows()
    X = df[FEATURES].to_numpy(dtype=float)
    y = df["label"].to_numpy(dtype=int)

    print(f"Samples: {len(df):,} | positives: {int(y.sum()):,} ({y.mean() * 100:.2f}%)")

    means = X.mean(axis=0)
    stds = X.std(axis=0)
    stds[stds == 0] = 1.0
    Xz = (X - means) / stds

    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)

    logistic = LogisticRegression(
        class_weight="balanced", C=0.8, max_iter=3000, solver="lbfgs", random_state=42
    )
    probs = cross_val_predict(logistic, Xz, y, cv=cv, method="predict_proba")[:, 1]
    lr_auc = roc_auc_score(y, probs)
    lr_acc = accuracy_score(y, (probs >= 0.5).astype(int))

    pos, neg = int(y.sum()), int((1 - y).sum())
    xgb = XGBClassifier(
        n_estimators=320,
        max_depth=4,
        learning_rate=0.05,
        subsample=0.85,
        colsample_bytree=0.85,
        min_child_weight=3,
        scale_pos_weight=neg / max(pos, 1),
        eval_metric="logloss",
        random_state=42,
        n_jobs=2,
    )
    xgb_probs = cross_val_predict(xgb, Xz, y, cv=cv, method="predict_proba")[:, 1]
    xgb_auc = roc_auc_score(y, xgb_probs)

    logistic.fit(Xz, y)
    train_probs = logistic.predict_proba(Xz)[:, 1]

    # Calibrate to a 0-100 risk index: p10 -> 6, p90 -> 80.
    p10, p90 = float(np.quantile(train_probs, 0.10)), float(np.quantile(train_probs, 0.90))
    lo, hi = 0.05, 0.74
    a = (math.log(hi / (1 - hi)) - math.log(lo / (1 - lo))) / (
        math.log(p90 / (1 - p90)) - math.log(p10 / (1 - p10))
    )
    b = math.log(lo / (1 - lo)) - a * math.log(p10 / (1 - p10))

    def calibrate(p: np.ndarray) -> np.ndarray:
        eps = 1e-9
        p = np.clip(p, eps, 1 - eps)
        logit = np.log(p / (1 - p))
        return 1 / (1 + np.exp(-(a * logit + b)))

    scores = calibrate(train_probs)
    print(f"Logistic AUC: {lr_auc:.4f} | accuracy: {lr_acc:.4f}")
    print(f"XGBoost AUC:  {xgb_auc:.4f}")
    print("Score deciles:", [f"{q:.2f}" for q in np.quantile(scores, np.linspace(0.1, 0.9, 9))])
    print(
        f"High risk (>0.70): {(scores > 0.70).mean() * 100:.1f}% | "
        f"medium (0.35-0.70): {((scores >= 0.35) & (scores <= 0.70)).mean() * 100:.1f}%"
    )

    coefs = logistic.coef_[0]
    importance = sorted(zip(FEATURES, coefs * stds), key=lambda kv: abs(kv[1]), reverse=True)
    print("Standardized drivers:", [(f, round(v, 3)) for f, v in importance[:5]])

    model = {
        "version": "1.0.0",
        "trainedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "trainingWindow": {"from": str(df["period"].min()), "to": str(df["period"].max())},
        "features": FEATURES,
        "means": [float(v) for v in means],
        "stds": [float(v) for v in stds],
        "coefficients": [float(v) for v in coefs],
        "intercept": float(logistic.intercept_[0]),
        "calibration": {"a": float(a), "b": float(b), "p10": p10, "p90": p90},
        "metrics": {
            "samples": int(len(df)),
            "positives": int(y.sum()),
            "positiveRate": round(float(y.mean()), 4),
            "logisticAuc": round(float(lr_auc), 4),
            "logisticAccuracy": round(float(lr_acc), 4),
            "xgboostAuc": round(float(xgb_auc), 4),
        },
        "importance": [{"feature": f, "weight": round(float(v), 4)} for f, v in importance],
        "thresholds": {"high": 0.70, "medium": 0.35},
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(model, indent=2))
    print(f"Wrote {OUT_PATH.relative_to(ROOT)}")

    # Parity fixture: exact feature vectors + scores for 40 sampled customer-months.
    sample = df.sample(n=min(40, len(df)), random_state=7)
    fixture = []
    for _, row in sample.iterrows():
        z = [(float(row[k]) - float(means[i])) / float(stds[i]) for i, k in enumerate(FEATURES)]
        logit = float(logistic.intercept_[0]) + sum(float(coefs[i]) * z[i] for i in range(len(FEATURES)))
        score = 1 / (1 + math.exp(-(a * logit + b)))
        fixture.append(
            {
                "customerId": row["customerId"],
                "period": row["period"],
                "features": {k: float(row[k]) for k in FEATURES},
                "score": score,
            }
        )
    (ROOT / "scripts" / "parity_expected.json").write_text(json.dumps(fixture, indent=2))
    print(f"Wrote scripts/parity_expected.json ({len(fixture)} rows)")


if __name__ == "__main__":
    main()
