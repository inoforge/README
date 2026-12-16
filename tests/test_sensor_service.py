import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from httpx import ASGITransport, AsyncClient
from server import app


class SensorServiceTests(unittest.IsolatedAsyncioTestCase):
    async def test_token_validation_storage_and_escaping(self):
        with tempfile.TemporaryDirectory() as directory, patch.dict(
            os.environ,
            {"DAMASH_DB_PATH": str(Path(directory) / "test.db"), "DAMASH_SENSOR_TOKEN": "test-only"},
        ):
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
                payload = {"device_id": "<lab-device>", "temperature": 46, "humidity": 81, "soil_moisture": 12}
                self.assertEqual((await client.post("/api/sensors", json=payload)).status_code, 401)
                headers = {"X-Sensor-Token": "test-only"}
                self.assertEqual((await client.post("/api/sensors", json=dict(payload, humidity=150), headers=headers)).status_code, 422)
                accepted = await client.post("/api/sensors", json=payload, headers=headers)
                self.assertEqual(accepted.status_code, 200)
                self.assertIn("low soil moisture", accepted.json()["analysis"])
                self.assertIn("&lt;lab-device&gt;", (await client.get("/")).text)
                self.assertNotIn("<lab-device>", (await client.get("/")).text)
