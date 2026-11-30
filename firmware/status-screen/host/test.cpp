// Tests for reading the server's messages and choosing the screen, built
// and run on a PC by build.sh with the board's own code (lib/screen).
#include <stdio.h>
#include <string.h>

#include "layout.h"
#include "status.h"

using namespace openring;

static int failures = 0;

#define CHECK(condition)                                               \
  do {                                                                 \
    if (!(condition)) {                                                \
      fprintf(stderr, "FAILED line %d: %s\n", __LINE__, #condition);   \
      ++failures;                                                      \
    }                                                                  \
  } while (0)

static const char* READY =
    "{\"v\":1,\"state\":\"ready\",\"reason\":\"OpenRing is running\",\"addr\":[\"192.168.10.112\",\"10.42.0.1\"],"
    "\"name\":\"openring.local\",\"port\":3400,\"qr\":\"http://192.168.10.112:3400/\",\"version\":\"0.2.1\",\"time\":\"14:05\"}";

static void readsAGoodMessage() {
  Status status;
  CHECK(parseLine(READY, status) == ParseResult::Ok);
  CHECK(status.state == State::Ready);
  CHECK(strcmp(status.reason, "OpenRing is running") == 0);
  CHECK(status.addressCount == 2);
  CHECK(strcmp(status.addresses[0], "192.168.10.112") == 0);
  CHECK(strcmp(status.addresses[1], "10.42.0.1") == 0);
  CHECK(strcmp(status.name, "openring.local") == 0);
  CHECK(status.port == 3400);
  CHECK(strcmp(status.qr, "http://192.168.10.112:3400/") == 0);
  CHECK(strcmp(status.version, "0.2.1") == 0);
  CHECK(strcmp(status.time, "14:05") == 0);
}

static void readsEveryState() {
  const char* words[] = {"ready", "starting", "problem", "off"};
  State states[] = {State::Ready, State::Starting, State::Problem, State::Off};
  for (int i = 0; i < 4; ++i) {
    char line[128];
    snprintf(line, sizeof line, "{\"v\":1,\"state\":\"%s\"}", words[i]);
    Status status;
    CHECK(parseLine(line, status) == ParseResult::Ok);
    CHECK(status.state == states[i]);
  }
  CHECK(strcmp(stateWord(State::Ready), "Ready") == 0);
  CHECK(strcmp(stateWord(State::Problem), "Problem") == 0);
}

static void refusesWhatItCannotUse() {
  Status status;
  strcpy(status.reason, "kept");
  CHECK(parseLine("not json", status) == ParseResult::NotJson);
  CHECK(parseLine("[1,2]", status) == ParseResult::NotJson);
  CHECK(parseLine("{\"state\":\"ready\"}", status) == ParseResult::NoVersion);
  CHECK(parseLine("{\"v\":\"1\",\"state\":\"ready\"}", status) == ParseResult::NoVersion);
  CHECK(parseLine("{\"v\":0,\"state\":\"ready\"}", status) == ParseResult::NoVersion);
  CHECK(parseLine("{\"v\":2,\"state\":\"ready\"}", status) == ParseResult::TooNew);
  CHECK(parseLine("{\"v\":1,\"state\":\"happy\"}", status) == ParseResult::BadField);
  CHECK(parseLine("{\"v\":1}", status) == ParseResult::BadField);
  CHECK(parseLine("{\"v\":1,\"state\":\"ready\",\"time\":\"2:05\"}", status) == ParseResult::BadField);
  CHECK(parseLine("{\"v\":1,\"state\":\"ready\",\"time\":\"24:00\"}", status) == ParseResult::BadField);
  CHECK(parseLine("{\"v\":1,\"state\":\"ready\",\"port\":0}", status) == ParseResult::BadField);
  CHECK(parseLine("{\"v\":1,\"state\":\"ready\",\"name\":\"bad name\"}", status) == ParseResult::BadField);
  CHECK(parseLine("{\"v\":1,\"state\":\"ready\",\"addr\":\"10.0.0.1\"}", status) == ParseResult::BadField);
  // Nothing refused changes what was there.
  CHECK(strcmp(status.reason, "kept") == 0);
}

static void leavesOutAddressesThatAreNotAddresses() {
  Status status;
  CHECK(parseLine("{\"v\":1,\"state\":\"ready\",\"addr\":[\"300.1.1.1\",\"10.0.0\",\"abc\",5,\"1.2.3.4.5\",\"10.0.0.7\"]}",
                  status) == ParseResult::Ok);
  CHECK(status.addressCount == 1);
  CHECK(strcmp(status.addresses[0], "10.0.0.7") == 0);
  // The QR code is made from the first address when the server sends none.
  CHECK(strcmp(status.qr, "http://10.0.0.7:3400/") == 0);
  CHECK(parseLine("{\"v\":1,\"state\":\"ready\",\"addr\":[\"1.1.1.1\",\"2.2.2.2\",\"3.3.3.3\",\"4.4.4.4\",\"5.5.5.5\"]}",
                  status) == ParseResult::Ok);
  CHECK(status.addressCount == MAX_ADDRESSES);
}

static void keepsTextShortAndPlain() {
  Status status;
  CHECK(parseLine("{\"v\":1,\"state\":\"problem\",\"reason\":\"a very long reason that goes on and on and on and on and on\"}",
                  status) == ParseResult::Ok);
  CHECK(strlen(status.reason) == sizeof status.reason - 1);
  CHECK(parseLine("{\"v\":1,\"state\":\"problem\",\"reason\":\"caf\\u00e9\\n\"}", status) == ParseResult::Ok);
  CHECK(strcmp(status.reason, "caf??") == 0);
}

static void acceptsFieldsItDoesNotKnow() {
  // A newer server may add fields without changing "v".
  Status status;
  CHECK(parseLine("{\"v\":1,\"state\":\"ready\",\"later\":{\"x\":1}}", status) == ParseResult::Ok);
}

static void choosesTheScreen() {
  CHECK(chooseScreen(false, 0, State::Starting, false) == Screen::Waiting);
  CHECK(chooseScreen(false, QUIET_MS, State::Starting, false) == Screen::NoWordYet);
  CHECK(chooseScreen(true, 1000, State::Ready, false) == Screen::Live);
  CHECK(chooseScreen(true, QUIET_MS - 1, State::Ready, false) == Screen::Live);
  // Two minutes of silence: never an old "Ready".
  CHECK(chooseScreen(true, QUIET_MS, State::Ready, false) == Screen::NoWord);
  CHECK(chooseScreen(true, QUIET_MS * 10, State::Problem, false) == Screen::NoWord);
  // The server said it was switching off: that stays.
  CHECK(chooseScreen(true, QUIET_MS * 10, State::Off, false) == Screen::Off);
  CHECK(chooseScreen(true, 1000, State::Ready, true) == Screen::TooNew);
}

static int inkIn(GFXcanvas1& canvas, int16_t x0, int16_t y0, int16_t x1, int16_t y1) {
  int ink = 0;
  for (int16_t y = y0; y < y1; ++y)
    for (int16_t x = x0; x < x1; ++x) ink += canvas.getPixel(x, y) ? 1 : 0;
  return ink;
}

static void drawsInsideTheScreen() {
  GFXcanvas1 canvas(SCREEN_W, SCREEN_H);
  Status status;
  CHECK(parseLine("{\"v\":1,\"state\":\"ready\",\"addr\":[\"255.255.255.255\",\"10.42.0.1\"],\"version\":\"10.20.30\","
                  "\"time\":\"23:59\"}", status) == ParseResult::Ok);
  for (Screen screen : {Screen::Live, Screen::NoWord, Screen::Off, Screen::Waiting, Screen::NoWordYet, Screen::TooNew}) {
    drawScreen(canvas, screen, status, "0.2.1");
    // Something is drawn, and the one-pixel edge stays clear except where
    // a black band runs to the edge on purpose (No word, Problem).
    CHECK(inkIn(canvas, 0, 0, SCREEN_W, SCREEN_H) > 200);
    CHECK(inkIn(canvas, 0, 0, SCREEN_W, 1) == 0);
    if (screen != Screen::NoWord) CHECK(inkIn(canvas, SCREEN_W - 1, 0, SCREEN_W, SCREEN_H) == 0);
  }
  // The live screen shows a QR code in its lower right corner.
  drawScreen(canvas, Screen::Live, status, "0.2.1");
  CHECK(inkIn(canvas, SCREEN_W - 80, SCREEN_H - 80, SCREEN_W, SCREEN_H) > 500);
}

int main() {
  readsAGoodMessage();
  readsEveryState();
  refusesWhatItCannotUse();
  leavesOutAddressesThatAreNotAddresses();
  keepsTextShortAndPlain();
  acceptsFieldsItDoesNotKnow();
  choosesTheScreen();
  drawsInsideTheScreen();
  if (failures) {
    fprintf(stderr, "%d check(s) failed\n", failures);
    return 1;
  }
  printf("Screen tests: all passed\n");
  return 0;
}
