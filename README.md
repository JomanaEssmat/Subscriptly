# Subscriptly

**Recurring revenue intelligence with explainable churn prediction.**

Subscriptly is a full-stack SaaS analytics workspace that turns raw subscription, usage and billing data into a ranked churn risk feed — and explains *why* each account is at risk using exact SHAP-style attributions. A live simulator lets reviewers advance billing cycles and replay Stripe webhooks, watching every view re-score in real time.

![Executive Overview](docs/screenshots/overview.png)

## Why it is different

| Capability | What it does |
| --- | --- |
| **Explainable Churn AI** | Ranks every active account by a calibrated 30-day churn index and surfaces the top 3 weighted drivers (login velocity, dunning, support load…) with signed SHAP contributions. |
| **Automated Retention Playbooks** | Suggests a playbook per risk driver and dispatches a 20% retention offer that recovers the open invoice, logs re-engagement and re-scores the account instantly. |
| **Interactive Revenue & Cohort Simulator** | `Advance billing cycle` generates a month of usage, invoices and churn; `Stripe webhook: payment failed` replays a dunning event on a high-value account. Every KPI, table and cohort cell recalculates. |

## Architecture

```mermaid
flowchart LR
  subgraph Client["Next.js 16 (App Router)"]
    UI["Overview · Churn Radar · Cohorts"]
    Q["TanStack Query"]
  end

  subgraph API["Next.js Route Handlers"]
    O["/api/overview"]
    C["/api/customers"]
    S["/api/simulate"]
    K["/api/cohorts"]
  end

  subgraph Domain["Domain layer (TypeScript)"]
    SIM["Billing simulator"]
    FEAT["Feature engineering"]
    ENG["Churn engine (exact SHAP)"]
  end

  subgraph Data["SQLite + Prisma"]
    DB[("Billing · usage · invoices<br/>predictions · metrics")]
  end

  subgraph ML["Offline ML pipeline (Python)"]
    PY["train_model.py<br/>LogReg + XGBoost benchmark"]
  end

  UI --> Q --> O & C & S & K
  S --> SIM --> FEAT --> ENG
  O & C & K --> DB
  SIM --> DB
  ENG --> DB
  PY -->|"churn-model.json"| ENG
  DB --> PY
```

**Why one deployable model?** The production scorer is a standardized logistic model. For an additive model the Shapley value of each feature is exactly `coefficient × z-score`, so the drawer can show real attributions — no approximation, no server-side Python at request time. The Python trainer benchmarks the same features against XGBoost and reports both AUCs.

## Tech stack

- **Frontend** — Next.js 16 (App Router), TypeScript, Tailwind CSS 4, shadcn/ui, Recharts, TanStack Query, Sonner, next-themes
- **Backend** — Next.js Route Handlers, Prisma ORM, SQLite (swap the datasource URL for PostgreSQL)
- **ML** — Python 3, scikit-learn, XGBoost, pandas; weights exported to JSON and served by a TypeScript inference engine
- **Design** — minimalist SaaS aesthetic: `#FAFAFA` canvas, `#4F46E5` indigo accent, 1px `#E5E7EB` borders, semantic emerald / amber / red risk states

## Data model

| Table | Purpose |
| --- | --- |
| `Organization` | Multi-tenant root (one demo org) |
| `Plan` | Starter / Growth / Pro / Enterprise, monthly & annual pricing |
| `Customer` | Account, company, signup and last-active timestamps |
| `Subscription` | Status (`active`, `past_due`, `canceled`), billing cycle, MRR, period end |
| `UsageLog` | Monthly login velocity, features used, support tickets, last active |
| `Invoice` | Paid / failed invoices with dunning attempt counts |
| `ChurnPrediction` | Risk score, level, top reasons and SHAP values (JSON) |
| `MonthlyMetric` | MRR, retained MRR, churn rate, revenue at risk per month |
| `AccountEvent` | Simulator / webhook event stream |
| `SimState` | Current billing month for the live demo |

## Machine learning

**Features (8):** tenure, 30-day logins, usage trend vs. prior month, days since last login, failed-invoice rate, consecutive failed payments, 90-day support tickets, annual contract flag.

**Labels:** for every customer-month still active at month end, `1` if the account churned in the following calendar month.

**Results (5-fold CV on 9,026 customer-months):**

| Model | ROC AUC |
| --- | --- |
| Logistic regression (deployed) | **0.860** |
| XGBoost benchmark | 0.828 |

Scores are calibrated to a 0–100 risk index (p10 → 5, p90 → 74) so a ~3% monthly base rate still produces an actionable high-risk segment. Thresholds: high ≥ 70, medium 35–70, healthy < 35.

**Parity guarantee:** `scripts/parity-check.ts` recomputes 40 sampled customer-months in TypeScript and compares them with the Python model. Current max score difference: `1.1e-16`.

## Getting started

```bash
bun install
cp .env.example .env          # DATABASE_URL=file:./db/custom.db
bun run db:push               # create the SQLite schema
bun run db:seed               # 2,000 customers, 12 months of history
bun run ml:train              # train + export src/lib/model/churn-model.json
bun run ml:score              # score every active account
bun run ml:parity             # verify TS == Python
bun run dev                   # http://localhost:3000
```

Or rebuild everything in one command:

```bash
bun run demo:reset
```

## Live simulator

- **Advance billing cycle** — ages every subscription one month, generates usage and invoices, applies churn pressure derived from each account's own risk score, adds ~180 new signups, then re-scores the whole book and appends a monthly metric.
- **Stripe webhook: payment failed** — picks the highest-MRR medium-risk account, fails its latest invoice, escalates dunning, marks it `past_due` and re-scores it. Revenue-at-risk updates immediately.

## Screenshots

| Churn Radar | Explainable AI drawer |
| --- | --- |
| ![Churn Radar](docs/screenshots/churn-radar.png) | ![AI drawer](docs/screenshots/ai-drawer.png) |

| Cohort matrix | Dark mode |
| --- | --- |
| ![Cohorts](docs/screenshots/cohorts.png) | ![Dark mode](docs/screenshots/dark-mode.png) |

## Limitations

- The dataset is synthetic and generated by `prisma/seed.ts`; the model learns the correlations that generator encodes. Swap in real billing exports before using it for decisions.
- SQLite keeps the demo self-contained. Point `DATABASE_URL` at PostgreSQL for production.
- The risk index is a calibrated ranking score, not a raw churn probability.
