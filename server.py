"""Serve the Damash sensor dashboard and accept ESP32 sensor readings."""

from contextlib import closing
from datetime import datetime, timezone
from hmac import compare_digest
from html import escape
from os import environ
import sqlite3

from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field
import uvicorn

app = FastAPI(title="Inolex Damash Sensor Dashboard")


class SensorData(BaseModel):
    device_id: str = Field(min_length=1, max_length=96)
    temperature: float = Field(allow_inf_nan=False)
    humidity: float = Field(ge=0, le=100)
    soil_moisture: int = Field(ge=0, le=100)


def connect():
    connection = sqlite3.connect(environ.get("DAMASH_DB_PATH") or "damash_data.db")
    connection.row_factory = sqlite3.Row
    connection.execute("""
        CREATE TABLE IF NOT EXISTS sensor_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT, timestamp TEXT NOT NULL,
            device_id TEXT NOT NULL, temperature REAL NOT NULL, humidity REAL NOT NULL,
            soil_moisture INTEGER NOT NULL, alert_status TEXT NOT NULL
        )
    """)
    return connection


def analyze_data(temperature, humidity, soil_moisture):
    """Apply the existing temperature, humidity, and moisture thresholds."""
    alerts = []
    if temperature > 45:
        alerts.append("Critical: high temperature")
    elif temperature > 35:
        alerts.append("Warning: temperature rising")
    if humidity > 80:
        alerts.append("Warning: high humidity")
    if soil_moisture < 20:
        alerts.append("Critical: low soil moisture")
    return " | ".join(alerts) or "Normal"


@app.post("/api/sensors")
def receive_data(data: SensorData, x_sensor_token: str | None = Header(default=None)):
    token = environ.get("DAMASH_SENSOR_TOKEN")
    if token and not compare_digest((x_sensor_token or "").encode(), token.encode()):
        raise HTTPException(status_code=401, detail="Invalid sensor token")
    status = analyze_data(data.temperature, data.humidity, data.soil_moisture)
    timestamp = datetime.now(timezone.utc).isoformat(timespec="seconds")
    with closing(connect()) as connection, connection:
        connection.execute(
            """INSERT INTO sensor_logs
               (timestamp, device_id, temperature, humidity, soil_moisture, alert_status)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (timestamp, data.device_id, data.temperature, data.humidity, data.soil_moisture, status),
        )
    return {"status": "success", "analysis": status}


@app.get("/", response_class=HTMLResponse)
def dashboard():
    with closing(connect()) as connection:
        rows = connection.execute("""
            SELECT timestamp, device_id, temperature, humidity, soil_moisture, alert_status
            FROM sensor_logs ORDER BY id DESC LIMIT 20
        """).fetchall()
    table = "".join("<tr>" + "".join(f"<td>{escape(str(value))}</td>" for value in row) + "</tr>" for row in rows)
    return f"""<!doctype html>
    <html lang="en">
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <meta http-equiv="refresh" content="3">
      <title>Inolex Damash Sensor Dashboard</title>
      <style>
        body {{ margin: 2rem auto; max-width: 65rem; padding: 0 1rem; color: #142d36; font: 1rem/1.5 system-ui; }}
        .readings {{ overflow-x: auto; }}
        table {{ border-collapse: collapse; width: 100%; }}
        th, td {{ text-align: left; padding: .65rem; border-bottom: 1px solid #cddbd9; }}
      </style>
    </head>
    <body>
      <h1>Inolex Damash Sensor Dashboard</h1>
      <p>Latest 20 readings. Refreshes every three seconds.</p>
      <div class="readings">
        <table><thead><tr>
          <th scope="col">Time (UTC)</th><th scope="col">Device</th>
          <th scope="col">Temperature (°C)</th><th scope="col">Humidity (%)</th>
          <th scope="col">Soil moisture (%)</th><th scope="col">Alert</th>
        </tr></thead><tbody>{table}</tbody></table>
      </div>
    </body>
    </html>"""


if __name__ == "__main__":
    host = environ.get("DAMASH_HOST") or "127.0.0.1"
    if host not in {"127.0.0.1", "::1", "localhost"} and not environ.get("DAMASH_SENSOR_TOKEN"):
        raise SystemExit("Set DAMASH_SENSOR_TOKEN before listening on a non-loopback address.")
    uvicorn.run(app, host=host, port=int(environ.get("DAMASH_PORT") or "8000"))
