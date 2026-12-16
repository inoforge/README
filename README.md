# Inolex Damash Lab

Damash Lab pairs an ESP32 sensor dashboard with a standalone browser calculator. The dashboard brings temperature, humidity, and soil-moisture readings into one view and flags thresholds that need attention.

- **Sensor service:** receive validated readings through FastAPI, classify them with threshold rules, and store the latest results in SQLite.
- **ESP32 sketch:** read a DHT22 and analog soil sensor, sound a local high-temperature warning, and send readings to the configured service.
- **Calculator:** perform basic arithmetic, decimals, and sign changes in the browser.

## Project layout

| Path | Purpose |
| --- | --- |
| `server.py` | FastAPI service and SQLite dashboard |
| `firmware/damash_sensor/` | Arduino sketch and separate local device settings |
| `docs/` | Interactive project showcase and calculator |
| `tests/` | Sensor authentication, validation, persistence, and escaping checks |

## Run locally

Use Python 3.12 or newer. From the repository root:

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python server.py
```

Open `http://127.0.0.1:8000/`. The service defaults to loopback. For an ESP32 on your local network, set `DAMASH_HOST=0.0.0.0` and `DAMASH_SENSOR_TOKEN` in the server environment before starting it. Keep the service on a trusted network or behind TLS.

Install the ESP32 Arduino board package, ArduinoJson 7, and the DHT sensor library in Arduino IDE. Copy `firmware/damash_sensor/secrets.example.h` to `firmware/damash_sensor/secrets.h`. Enter your Wi-Fi settings, the server's reachable `/api/sensors` URL, and the same sensor token, then upload the sketch.

Run `python -m http.server 8000 --directory docs` separately to try the showcase and calculator. Run `python -m unittest discover -s tests` for service checks.

## GitHub Pages

[Project showcase](https://inoforge.github.io/README/) · [License](LICENSE)
