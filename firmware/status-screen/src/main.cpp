// HEMA OpenRing status screen: a 2.9 inch e-paper screen (296 x 128, black
// and white) on a Seeed Studio XIAO ESP32S3, plugged into the
// OpenRing server by USB. The server sends one JSON line now and then (see
// docs/setup/status-screen.md, "The messages"); this program draws it.
//
// E-paper keeps its picture with no power, so after two minutes with no
// message the screen says so, instead of showing an old "Ready".
#include <Arduino.h>
#include <GxEPD2_BW.h>
#include <SPI.h>

#include "layout.h"
#include "status.h"

#ifndef SCREEN_FW_VERSION
#define SCREEN_FW_VERSION "dev"
#endif

using namespace openring;

// The wiring (see docs/setup/status-screen.md): the pins of Seeed's "ePaper
// Driver Board for Seeed Studio XIAO", so the XIAO simply plugs into it.
// A Waveshare module is wired to the same pins. XIAO pin names after //.
constexpr int PIN_SCK = 7;    // D8, CLK
constexpr int PIN_MOSI = 9;   // D10, DIN
constexpr int PIN_CS = 2;     // D1, CS
constexpr int PIN_DC = 4;     // D3, DC
constexpr int PIN_RST = 1;    // D0, RST
constexpr int PIN_BUSY = 3;   // D2, BUSY

// A 2.9 inch, 296 x 128 black and white panel with an SSD1680 controller:
// Seeed's 2.9" Monochrome ePaper Display, or the Waveshare 2.9 inch e-Paper
// Module V2 (or V3, the same panel with its partial update table built in).
// Not yet tried on either: if Seeed's panel shows smudged partial updates,
// GxEPD2_290_GDEY029T94 is the driver to try next.
GxEPD2_BW<GxEPD2_290_T94_V2, GxEPD2_290_T94_V2::HEIGHT> display(GxEPD2_290_T94_V2(PIN_CS, PIN_DC, PIN_RST, PIN_BUSY));
GFXcanvas1 canvas(SCREEN_W, SCREEN_H);

// A full refresh (the screen flashes black and white for about two
// seconds) clears the faint ghosts that partial refreshes leave. Done for
// big changes, and after this many partial ones.
constexpr int PARTIALS_BEFORE_FULL = 10;

Status last;
bool heard = false;
bool tooNew = false;
uint32_t lastMessageAt = 0;

char line[MAX_LINE + 1];
size_t lineLength = 0;
bool lineTooLong = false;

uint32_t shownHash = 0;
bool shownAnything = false;
Screen shownScreen = Screen::Waiting;
char shownAddress[16] = "";
int partials = 0;

uint32_t hashCanvas() {
  // FNV-1a over the picture: has anything changed?
  const uint8_t* bytes = canvas.getBuffer();
  size_t size = static_cast<size_t>((SCREEN_W + 7) / 8) * SCREEN_H;
  uint32_t hash = 2166136261u;
  for (size_t i = 0; i < size; ++i) hash = (hash ^ bytes[i]) * 16777619u;
  return hash;
}

void reply(const char* result) {
  // The server does not need the answer; it helps a person with a serial
  // monitor. Never waits for the server to read it.
  Serial.printf("{\"v\":%d,\"screen\":\"openring-status\",\"fw\":\"%s\",\"result\":\"%s\"}\n", PROTOCOL_VERSION,
                SCREEN_FW_VERSION, result);
}

void handleLine() {
  line[lineLength] = '\0';
  if (lineLength == 0) return;
  Status next;
  ParseResult result = parseLine(line, next);
  if (result == ParseResult::Ok) {
    last = next;
    heard = true;
    tooNew = false;
    lastMessageAt = millis();
  } else if (result == ParseResult::TooNew) {
    tooNew = true;
  }
  reply(resultWord(result));
}

void readSerial() {
  while (Serial.available() > 0) {
    int c = Serial.read();
    if (c < 0) break;
    if (c == '\n' || c == '\r') {
      if (!lineTooLong) handleLine();
      lineLength = 0;
      lineTooLong = false;
    } else if (lineLength < MAX_LINE) {
      line[lineLength++] = static_cast<char>(c);
    } else {
      lineTooLong = true;  // thrown away whole at the end of the line
    }
  }
}

void showIfChanged() {
  Screen screen = chooseScreen(heard, millis() - lastMessageAt, last.state, tooNew);
  drawScreen(canvas, screen, last, SCREEN_FW_VERSION);
  uint32_t hash = hashCanvas();
  if (shownAnything && hash == shownHash) return;

  const char* address = last.addressCount > 0 ? last.addresses[0] : "";
  bool big = !shownAnything || screen != shownScreen || strcmp(address, shownAddress) != 0;
  bool full = big || partials >= PARTIALS_BEFORE_FULL;

  display.fillScreen(GxEPD_WHITE);
  display.drawBitmap(0, 0, canvas.getBuffer(), SCREEN_W, SCREEN_H, GxEPD_BLACK, GxEPD_WHITE);
  display.display(!full);  // true: partial refresh
  display.powerOff();
  partials = full ? 0 : partials + 1;

  shownHash = hash;
  shownAnything = true;
  shownScreen = screen;
  strncpy(shownAddress, address, sizeof shownAddress - 1);
  shownAddress[sizeof shownAddress - 1] = '\0';
}

void setup() {
  // Room for a few whole messages while a full refresh (about 2 seconds)
  // keeps the program from reading.
  Serial.setRxBufferSize(2048);
  Serial.begin(115200);
  // Never hold the program up when nobody reads what it writes.
  Serial.setTxTimeoutMs(0);
  SPI.begin(PIN_SCK, -1, PIN_MOSI, PIN_CS);
  display.epd2.selectSPI(SPI, SPISettings(4000000, MSBFIRST, SPI_MODE0));
  // 0: no GxEPD2 debug text on the serial port, which the server reads.
  display.init(0, true, 2, false);
  display.setRotation(1);  // landscape, 296 x 128
  reply("started");
}

void loop() {
  readSerial();
  static uint32_t lastLook = 0;
  if (!shownAnything || millis() - lastLook >= 1000) {
    lastLook = millis();
    showIfChanged();
  }
  delay(10);
}
