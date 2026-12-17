"""
Statistical Anomaly Detection Module for Smart Server Monitoring.

Uses rolling baseline mean and standard deviation (Z-score) on historical
Prometheus time-series metrics. Anomalies are strictly advisory warnings
and are kept separate from confirmed threshold-based failure alerts.
"""

from dataclasses import dataclass
from typing import List, Optional
import math


@dataclass
class AnomalyResult:
    is_anomaly: bool
    metric: str
    observed_value: float
    baseline_mean: float
    baseline_std: float
    z_score: float
    severity: str
    summary: str


def detect_rolling_zscore_anomaly(
    metric: str,
    series: List[float],
    z_threshold: float = 2.5,
    min_samples: int = 10,
    min_std_floor: float = 1.5,
    unit: str = "%",
) -> Optional[AnomalyResult]:
    """
    Evaluate whether the latest observation in `series` deviates significantly
    from the preceding rolling window baseline.

    Args:
        metric: Metric identifier ('cpu', 'memory', 'network_rx', 'network_tx').
        series: Chronologically ordered numeric samples (oldest -> newest).
        z_threshold: Minimum Z-score magnitude to flag an anomaly.
        min_samples: Minimum total samples required before evaluating anomalies.
        min_std_floor: Floor for standard deviation to avoid false positives on flat series.
        unit: Display unit for human-readable summary.

    Returns:
        AnomalyResult when enough samples exist, or None if insufficient history.
    """
    clean = [float(v) for v in series if v is not None and math.isfinite(float(v))]
    if len(clean) < min_samples:
        return None

    baseline = clean[:-1]
    observed = clean[-1]

    mean = sum(baseline) / len(baseline)
    variance = sum((x - mean) ** 2 for x in baseline) / max(1, len(baseline) - 1)
    raw_std = math.sqrt(variance)
    effective_std = max(raw_std, min_std_floor)

    z_score = (observed - mean) / effective_std
    # Focus on positive resource spikes or extreme drops
    is_anomaly = z_score >= z_threshold

    severity = "WARNING" if z_score >= z_threshold else "INFO"
    summary = (
        f"Unusual {metric} spike detected: observed {observed:.2f}{unit} vs "
        f"rolling baseline {mean:.2f}±{raw_std:.2f}{unit} (z={z_score:.2f})"
        if is_anomaly
        else f"{metric} within normal baseline ({observed:.2f}{unit}, z={z_score:.2f})"
    )

    return AnomalyResult(
        is_anomaly=is_anomaly,
        metric=metric,
        observed_value=round(observed, 2),
        baseline_mean=round(mean, 2),
        baseline_std=round(raw_std, 2),
        z_score=round(z_score, 2),
        severity=severity,
        summary=summary,
    )
