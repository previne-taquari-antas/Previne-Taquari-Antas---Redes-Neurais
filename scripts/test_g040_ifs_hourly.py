import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from g040_ifs_hourly import IncompleteGridError, extract, fetch_complete_batch, fetch_complete_grid

BASE = datetime(2026, 12, 6, 14, tzinfo=timezone.utc)
POINTS = [{"cell_id": f"C{i}"} for i in range(2)]
TIMES = [(BASE + timedelta(hours=i)).isoformat() for i in range(3)]


def payload(times=TIMES, rain=(0, 1, 2)):
    return {"hourly": {"time": times, "precipitation": rain}}


class RainfallTests(unittest.TestCase):
    def test_expected_hours_not_just_row_count(self):
        with self.assertRaisesRegex(ValueError, "15:00:00Z"):
            extract(POINTS[0], payload([TIMES[0], TIMES[2], (BASE + timedelta(hours=3)).isoformat()]), [BASE + timedelta(hours=i) for i in range(3)])

    def test_duplicate_rejected(self):
        with self.assertRaisesRegex(ValueError, "duplicate"):
            extract(POINTS[0], payload([TIMES[0], TIMES[1], TIMES[1]]), [BASE + timedelta(hours=i) for i in range(3)])

    def test_retry_keeps_order_and_replaces_whole_series(self):
        with patch("g040_ifs_hourly.request_points") as pull:
            pull.side_effect = [[payload(rain=(8, None, 9)), payload()], [payload(rain=(4, 0, 6))]]
            out = fetch_complete_batch(POINTS, BASE, 3, "test")
        self.assertEqual(pull.call_args.args[0], POINTS[:1])
        self.assertEqual([p["precip_mm"] for p in out], [[4, 0, 6], [0, 1, 2]])

    def test_persistent_invalid_data_never_becomes_zero(self):
        with patch("g040_ifs_hourly.request_points", return_value=[payload(rain=(1, -1, None))]):
            with self.assertRaisesRegex(RuntimeError, r"C0: 2 missing"):
                fetch_complete_batch(POINTS[:1], BASE, 3, "test")


    def test_grid_fallback_redownloads_all_cells_from_one_run(self):
        def get(batch, start, horizon, agent, run):
            if run is None and batch[0] == POINTS[1]:
                raise IncompleteGridError("bad second cell", batch)
            return [{"cell_id": p["cell_id"], "run": run} for p in batch]

        with patch("g040_ifs_hourly.fetch_complete_batch", side_effect=get), patch("g040_ifs_hourly.time.sleep"):
            data, run = fetch_complete_grid(POINTS, BASE, 3, 1, "test")
        self.assertEqual(run, "2026-12-06T06:00:00Z")
        self.assertEqual([p["run"] for p in data], ["2026-12-06T06:00"] * 2)


if __name__ == "__main__":
    unittest.main()
