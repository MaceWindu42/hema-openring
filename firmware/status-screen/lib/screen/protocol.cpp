// Reading one message line from the server. See status.h.
#include <ArduinoJson.h>
#include <stdio.h>
#include <string.h>

#include "status.h"

namespace openring {

namespace {

// Copies printable ASCII only (the screen's fonts have nothing else),
// cut to fit. Anything else becomes one "?" (a letter with an accent takes
// two or more bytes in UTF-8: the bytes after the first are left out).
void copyText(char* to, size_t size, const char* from) {
  size_t used = 0;
  for (const char* at = from ? from : ""; *at && used + 1 < size; ++at) {
    unsigned char c = static_cast<unsigned char>(*at);
    if (c >= 0x80 && c < 0xc0) continue;
    to[used++] = (c >= 0x20 && c < 0x7f) ? static_cast<char>(c) : '?';
  }
  to[used] = '\0';
}

// "192.168.10.112": four numbers from 0 to 255 with dots between.
bool isAddress(const char* text) {
  if (!text) return false;
  size_t length = strlen(text);
  if (length < 7 || length > 15) return false;
  int parts = 0, digits = 0, value = 0;
  for (const char* at = text;; ++at) {
    if (*at >= '0' && *at <= '9') {
      if (++digits > 3) return false;
      value = value * 10 + (*at - '0');
    } else if (*at == '.' || *at == '\0') {
      if (digits == 0 || value > 255) return false;
      ++parts;
      digits = 0;
      value = 0;
      if (*at == '\0') break;
    } else {
      return false;
    }
  }
  return parts == 4;
}

// "14:05" on the 24-hour clock.
bool isClock(const char* text) {
  if (!text || strlen(text) != 5 || text[2] != ':') return false;
  for (int i : {0, 1, 3, 4}) {
    if (text[i] < '0' || text[i] > '9') return false;
  }
  int hour = (text[0] - '0') * 10 + (text[1] - '0');
  int minute = (text[3] - '0') * 10 + (text[4] - '0');
  return hour < 24 && minute < 60;
}

// A host name such as "openring.local": letters, digits, dots and dashes.
bool isName(const char* text) {
  if (!text || !*text || strlen(text) > 31) return false;
  for (const char* at = text; *at; ++at) {
    char c = *at;
    bool fine = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '.' || c == '-';
    if (!fine) return false;
  }
  return true;
}

bool readState(const char* word, State& state) {
  if (!word) return false;
  if (strcmp(word, "ready") == 0) state = State::Ready;
  else if (strcmp(word, "starting") == 0) state = State::Starting;
  else if (strcmp(word, "problem") == 0) state = State::Problem;
  else if (strcmp(word, "off") == 0) state = State::Off;
  else return false;
  return true;
}

}  // namespace

ParseResult parseLine(const char* line, Status& out) {
  JsonDocument doc;
  if (deserializeJson(doc, line) != DeserializationError::Ok || !doc.is<JsonObject>()) return ParseResult::NotJson;
  if (!doc["v"].is<int>()) return ParseResult::NoVersion;
  int version = doc["v"].as<int>();
  if (version > PROTOCOL_VERSION) return ParseResult::TooNew;
  if (version < 1) return ParseResult::NoVersion;

  Status next;
  if (!readState(doc["state"].as<const char*>(), next.state)) return ParseResult::BadField;

  if (!doc["reason"].isNull()) {
    if (!doc["reason"].is<const char*>()) return ParseResult::BadField;
    copyText(next.reason, sizeof next.reason, doc["reason"].as<const char*>());
  }

  if (!doc["addr"].isNull()) {
    if (!doc["addr"].is<JsonArrayConst>()) return ParseResult::BadField;
    // Addresses that are not addresses are left out, not trusted.
    for (JsonVariantConst one : doc["addr"].as<JsonArrayConst>()) {
      const char* text = one.as<const char*>();
      if (!isAddress(text) || next.addressCount >= MAX_ADDRESSES) continue;
      copyText(next.addresses[next.addressCount++], sizeof next.addresses[0], text);
    }
  }

  if (!doc["name"].isNull()) {
    const char* name = doc["name"].as<const char*>();
    if (!isName(name)) return ParseResult::BadField;
    copyText(next.name, sizeof next.name, name);
  }

  if (!doc["port"].isNull()) {
    if (!doc["port"].is<int>()) return ParseResult::BadField;
    int port = doc["port"].as<int>();
    if (port < 1 || port > 65535) return ParseResult::BadField;
    next.port = static_cast<uint16_t>(port);
  }

  if (!doc["qr"].isNull()) {
    if (!doc["qr"].is<const char*>()) return ParseResult::BadField;
    const char* qr = doc["qr"].as<const char*>();
    if (strlen(qr) >= sizeof next.qr) return ParseResult::BadField;
    copyText(next.qr, sizeof next.qr, qr);
  } else if (next.addressCount > 0) {
    snprintf(next.qr, sizeof next.qr, "http://%s:%u/", next.addresses[0], static_cast<unsigned>(next.port));
  }

  if (!doc["version"].isNull()) {
    if (!doc["version"].is<const char*>()) return ParseResult::BadField;
    copyText(next.version, sizeof next.version, doc["version"].as<const char*>());
  }

  if (!doc["time"].isNull()) {
    const char* clock = doc["time"].as<const char*>();
    if (!isClock(clock)) return ParseResult::BadField;
    copyText(next.time, sizeof next.time, clock);
  }

  out = next;
  return ParseResult::Ok;
}

const char* resultWord(ParseResult result) {
  switch (result) {
    case ParseResult::Ok: return "ok";
    case ParseResult::NotJson: return "not-json";
    case ParseResult::NoVersion: return "no-version";
    case ParseResult::TooNew: return "too-new";
    case ParseResult::BadField: return "bad-field";
  }
  return "unknown";
}

Screen chooseScreen(bool heard, uint32_t sinceLastMs, State lastState, bool tooNew) {
  if (tooNew) return Screen::TooNew;
  if (!heard) return sinceLastMs < QUIET_MS ? Screen::Waiting : Screen::NoWordYet;
  // "Off" stays: the server said goodbye, so silence is expected.
  if (lastState == State::Off) return Screen::Off;
  return sinceLastMs < QUIET_MS ? Screen::Live : Screen::NoWord;
}

}  // namespace openring
