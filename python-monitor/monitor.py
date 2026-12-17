"""
Automated Prometheus Monitoring & Statistical Anomaly Detection Service.

Periodically queries Prometheus historical metrics for all monitored servers,
runs rolling Z-score anomaly detection, and forwards detected anomalies to the
Node.js backend with cooldown deduplication.
"""

import os
import time
import threading
import logging
from typing import Dict, List, Tuple
import requests
from flask import Flask, jsonify, request

from anomaly_detection import detect_rolling_zscore_anomaly

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("python-monitor")

PROMETHEUS_URL = os.getenv("PROMETHEUS_URL", "http://localhost:9090").rstrip("/")
BACKEND_URL = os.getenv("BACKEND_URL", "http://localhost:5000").rstrip("/")
ALERT_WEBHOOK_SECRET = os.getenv("ALERT_WEBHOOK_SECRET", "change_webhook_secret_token")
POLL_INTERVAL_SECONDS = int(os.getenv("POLL_INTERVAL_SECONDS", "30"))
ANOMALY_Z_THRESHOLD = float(os.getenv("ANOMALY_Z_THRESHOLD", "2.5"))
COOLDOWN_SECONDS = int(os.getenv("ANOMALY_COOLDOWN_SECONDS", "300"))
PORT = int(os.getenv("PYTHON_MONITOR_PORT", "8001"))

app = Flask(__name__)

# Track last notification per (instance, metric) to avoid duplicate warnings
_last_sent: Dict[Tuple[str, str], float] = {}
_state = {
    "last_run": None,
    "prometheus_connected": False,
    "last_error": None,
    "anomalies_detected_total": 0,
}


PROMQL_PROBES = [
    (
        "cpu",
        '100 - (avg by(instance) (rate(node_cpu_seconds_total{mode="idle"}[2m])) * 100)',
        "%",
        2.0,
    ),
    (
        "cpu",
        '100 - (avg by(instance) (rate(windows_cpu_time_total{mode="idle"}[2m])) * 100)',
        "%",
        2.0,
    ),
    (
        "memory",
        "(1 - (node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes)) * 100",
        "%",
        1.5,
    ),
    (
        "memory",
        "(1 - ((windows_memory_available_bytes or windows_os_physical_memory_free_bytes) / windows_cs_physical_memory_bytes)) * 100",
        "%",
        1.5,
    ),
    (
        "network_rx",
        'sum by(instance) (rate(node_network_receive_bytes_total{device!="lo"}[2m]))',
        " B/s",
        10240.0,
    ),
    (
        "network_tx",
        'sum by(instance) (rate(node_network_transmit_bytes_total{device!="lo"}[2m]))',
        " B/s",
        10240.0,
    ),
]


def query_prometheus_range(promql: str, minutes: int = 30, step: str = "60s") -> List[dict]:
    end_ts = int(time.time())
    start_ts = end_ts - minutes * 60
    resp = requests.get(
        f"{PROMETHEUS_URL}/api/v1/query_range",
        params={"query": promql, "start": start_ts, "end": end_ts, "step": step},
        timeout=8,
    )
    resp.raise_for_status()
    payload = resp.json()
    if payload.get("status") != "success":
        raise RuntimeError(payload.get("error", "Prometheus query_range error"))
    return payload.get("data", {}).get("result", [])


def send_anomaly_to_backend(instance: str, result) -> None:
    key = (instance, result.metric)
    now = time.time()
    if key in _last_sent and (now - _last_sent[key]) < COOLDOWN_SECONDS:
        return

    resp = requests.post(
        f"{BACKEND_URL}/api/monitoring/anomalies/webhook",
        headers={"x-webhook-secret": ALERT_WEBHOOK_SECRET},
        json={
            "instance": instance,
            "metric": result.metric,
            "observedValue": result.observed_value,
            "baselineMean": result.baseline_mean,
            "baselineStd": result.baseline_std,
            "zScore": result.z_score,
            "severity": result.severity,
            "summary": result.summary,
        },
        timeout=6,
    )
    resp.raise_for_status()
    _last_sent[key] = now
    _state["anomalies_detected_total"] += 1
    logger.warning("Reported anomaly for %s [%s]: %s", instance, result.metric, result.summary)


def run_detection_cycle() -> None:
    try:
        health_resp = requests.get(f"{PROMETHEUS_URL}/-/healthy", timeout=5)
        _state["prometheus_connected"] = health_resp.status_code == 200
        _state["last_error"] = None
    except Exception as exc:
        _state["prometheus_connected"] = False
        _state["last_error"] = str(exc)
        _state["last_run"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        return

    for metric_name, promql, unit, min_std_floor in PROMQL_PROBES:
        try:
            series_list = query_prometheus_range(promql)
            for item in series_list:
                instance = item.get("metric", {}).get("instance")
                if not instance:
                    continue
                values = [float(pair[1]) for pair in item.get("values", [])]
                res = detect_rolling_zscore_anomaly(
                    metric=metric_name,
                    series=values,
                    z_threshold=ANOMALY_Z_THRESHOLD,
                    min_samples=10,
                    min_std_floor=min_std_floor,
                    unit=unit,
                )
                if res and res.is_anomaly:
                    send_anomaly_to_backend(instance, res)
        except Exception as exc:
            logger.debug("Probe %s failed: %s", metric_name, exc)

    _state["last_run"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def background_loop() -> None:
    logger.info("Starting anomaly detection loop (interval=%ss)", POLL_INTERVAL_SECONDS)
    while True:
        run_detection_cycle()
        time.sleep(POLL_INTERVAL_SECONDS)


@app.get("/health")
def health():
    return jsonify({"status": "ok", "service": "python-monitor", "state": _state})


@app.post("/analyze")
def analyze_series():
    body = request.get_json(silent=True) or {}
    metric = body.get("metric", "cpu")
    series = body.get("series", [])
    z_threshold = float(body.get("zThreshold", ANOMALY_Z_THRESHOLD))

    res = detect_rolling_zscore_anomaly(
        metric=metric,
        series=series,
        z_threshold=z_threshold,
        min_samples=int(body.get("minSamples", 10)),
    )
    if res is None:
        return jsonify({"analyzed": False, "reason": "Insufficient historical samples"}), 200

    return jsonify({"analyzed": True, "result": res.__dict__}), 200


if __name__ == "__main__":
    thread = threading.Thread(target=background_loop, daemon=True)
    thread.start()
    app.run(host="0.0.0.0", port=PORT)
