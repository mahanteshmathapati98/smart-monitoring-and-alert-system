import os
import sys
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../python-monitor")))

from anomaly_detection import detect_rolling_zscore_anomaly


class TestAnomalyDetection(unittest.TestCase):
    def test_insufficient_samples_returns_none(self):
        result = detect_rolling_zscore_anomaly("cpu", [10.0, 12.0, 11.0], min_samples=10)
        self.assertIsNone(result)

    def test_normal_baseline_not_flagged(self):
        series = [20.0, 21.5, 19.8, 22.0, 20.5, 21.0, 19.5, 20.8, 21.2, 20.1, 22.5]
        result = detect_rolling_zscore_anomaly("cpu", series, z_threshold=2.5)
        self.assertIsNotNone(result)
        self.assertFalse(result.is_anomaly)

    def test_cpu_spike_detected_as_anomaly(self):
        series = [18.0, 19.0, 17.5, 20.0, 18.5, 19.2, 18.8, 17.9, 19.4, 18.6, 89.5]
        result = detect_rolling_zscore_anomaly("cpu", series, z_threshold=2.5)
        self.assertIsNotNone(result)
        self.assertTrue(result.is_anomaly)
        self.assertEqual(result.severity, "WARNING")
        self.assertGreater(result.z_score, 2.5)

    def test_flat_baseline_uses_std_floor(self):
        series = [30.0] * 10 + [31.0]
        result = detect_rolling_zscore_anomaly(
            "memory", series, z_threshold=2.5, min_std_floor=1.5
        )
        self.assertIsNotNone(result)
        self.assertFalse(result.is_anomaly)


if __name__ == "__main__":
    unittest.main()
