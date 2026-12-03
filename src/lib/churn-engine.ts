/**
 * Churn inference engine.
 *
 * The deployed model is a standardized logistic regression whose per-feature
 * SHAP values are exact (for an additive model, Shapley = coefficient × z-score).
 * Scores are calibrated to a 0–100 risk index so the UI can express
 * "high risk" meaningfully against a ~3% monthly base rate.
 */
import model from './model/churn-model.json'
import {
  FEATURE_KEYS,
  describeFeature,
  type FeatureKey,
  type FeatureVector,
} from './features'

export type RiskLevel = 'high' | 'medium' | 'low'

export type Reason = {
  key: FeatureKey
  label: string
  text: string
  value: number
  contribution: number // SHAP value in calibrated log-odds
  impactPp: number // risk points attributable to this factor
  direction: 'risk' | 'protective'
}

export type Prediction = {
  riskScore: number
  riskLevel: RiskLevel
  reasons: Reason[]
  shap: Record<string, number>
}

export const RISK_META: Record<RiskLevel, { label: string; dot: string; text: string; bar: string }> = {
  high: { label: 'High risk', dot: 'bg-red-500', text: 'text-red-600', bar: 'bg-red-500' },
  medium: { label: 'Medium', dot: 'bg-amber-500', text: 'text-amber-600', bar: 'bg-amber-500' },
  low: { label: 'Healthy', dot: 'bg-emerald-500', text: 'text-emerald-600', bar: 'bg-emerald-500' },
}

const HIGH = model.thresholds.high
const MEDIUM = model.thresholds.medium

function sigmoid(x: number) {
  return 1 / (1 + Math.exp(-x))
}

export function riskLevelOf(score: number): RiskLevel {
  if (score >= HIGH) return 'high'
  if (score >= MEDIUM) return 'medium'
  return 'low'
}

export function predict(features: FeatureVector): Prediction {
  const a = model.calibration.a
  const b = model.calibration.b

  const z = FEATURE_KEYS.map((key, i) => (features[key] - model.means[i]) / model.stds[i])
  const rawContribs = z.map((value, i) => model.coefficients[i] * value)
  const rawLogit = model.intercept + rawContribs.reduce((sum, v) => sum + v, 0)

  const calibratedLogit = a * rawLogit + b
  const riskScore = sigmoid(calibratedLogit)

  const reasons: Reason[] = FEATURE_KEYS.map((key, i) => {
    const contribution = a * rawContribs[i]
    const impactPp = (riskScore - sigmoid(calibratedLogit - contribution)) * 100
    const { label, text } = describeFeature(key, features[key])
    return {
      key,
      label,
      text,
      value: features[key],
      contribution,
      impactPp,
      direction: contribution >= 0 ? ('risk' as const) : ('protective' as const),
    }
  }).sort((x, y) => Math.abs(y.contribution) - Math.abs(x.contribution))

  return {
    riskScore,
    riskLevel: riskLevelOf(riskScore),
    reasons,
    shap: Object.fromEntries(reasons.map((r) => [r.key, r.contribution])) as Record<string, number>,
  }
}

export const MODEL_INFO = {
  version: model.version,
  trainedAt: model.trainedAt,
  metrics: model.metrics,
  importance: model.importance,
  trainingWindow: model.trainingWindow,
}
