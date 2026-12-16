#include <ArduinoJson.h>
#include <DHT.h>
#include <HTTPClient.h>
#include <WiFi.h>
#include "secrets.h"

constexpr int dhtPin = 4;
constexpr int soilPin = 34;
constexpr int buzzerPin = 25;
constexpr int ledPin = 2;
constexpr unsigned long sampleInterval = 5000;
DHT dht(dhtPin, DHT22);
unsigned long lastSample = 0;

void setup() {
  Serial.begin(115200);
  dht.begin();
  pinMode(buzzerPin, OUTPUT);
  pinMode(ledPin, OUTPUT);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
}

void sendReading(float temperature, float humidity, int soilMoisture) {
  HTTPClient request;
  if (!request.begin(SENSOR_ENDPOINT)) {
    Serial.println("Sensor endpoint is invalid.");
    return;
  }
  request.setTimeout(5000);
  request.addHeader("Content-Type", "application/json");
  request.addHeader("X-Sensor-Token", SENSOR_TOKEN);

  JsonDocument reading;
  reading["device_id"] = DEVICE_ID;
  reading["temperature"] = temperature;
  reading["humidity"] = humidity;
  reading["soil_moisture"] = soilMoisture;
  String body;
  serializeJson(reading, body);

  const int status = request.POST(body);
  if (status < 200 || status >= 300) {
    Serial.printf("Sensor upload failed (status %d).\n", status);
  }
  request.end();
}

void loop() {
  const unsigned long now = millis();
  if (now - lastSample < sampleInterval) return;
  lastSample = now;

  const float temperature = dht.readTemperature();
  const float humidity = dht.readHumidity();
  if (isnan(temperature) || isnan(humidity)) {
    Serial.println("The temperature or humidity sensor did not return a reading.");
    return;
  }
  const int soilMoisture = map(analogRead(soilPin), 0, 4095, 0, 100);
  if (temperature > 50) {
    digitalWrite(buzzerPin, HIGH);
    delay(500);
    digitalWrite(buzzerPin, LOW);
  }
  const bool connected = WiFi.status() == WL_CONNECTED;
  digitalWrite(ledPin, connected ? HIGH : LOW);
  if (connected) sendReading(temperature, humidity, soilMoisture);
}
