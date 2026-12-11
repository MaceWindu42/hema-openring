// Draws each screen. See layout.h. Plain words, 24-hour times, and only
// printable ASCII (the fonts have nothing else).
#include "layout.h"

#include <Fonts/FreeSans9pt7b.h>
#include <Fonts/FreeSansBold12pt7b.h>
#include <Fonts/FreeSansBold18pt7b.h>
#include <Fonts/FreeSansBold24pt7b.h>
#include <Fonts/FreeSansBold9pt7b.h>
#include <stdio.h>
#include <string.h>

#include "qrcode.h"

namespace openring {

namespace {

const GFXfont* const SMALL = &FreeSans9pt7b;
const GFXfont* const SMALL_BOLD = &FreeSansBold9pt7b;
const GFXfont* const MEDIUM = &FreeSansBold12pt7b;
// The address, largest first: the first that fits is used.
const GFXfont* const ADDRESS_FONTS[] = {&FreeSansBold24pt7b, &FreeSansBold18pt7b, &FreeSansBold12pt7b, &FreeSansBold9pt7b};

constexpr int16_t MARGIN = 4;
// The built-in 6 x 8 font's baseline for the bottom line.
constexpr int16_t FOOTER_Y = SCREEN_H - 9;

int16_t textWidth(Adafruit_GFX& g, const GFXfont* font, const char* text) {
  int16_t x1, y1;
  uint16_t w, h;
  g.setFont(font);
  g.setTextSize(1);
  // Without this, a long text is measured as if wrapped onto two lines.
  g.setTextWrap(false);
  g.getTextBounds(text, 0, 0, &x1, &y1, &w, &h);
  return static_cast<int16_t>(w + (x1 > 0 ? x1 : 0));
}

// How far a font's capital letters and digits rise above the baseline.
int16_t capHeight(Adafruit_GFX& g, const GFXfont* font) {
  int16_t x1, y1;
  uint16_t w, h;
  g.setFont(font);
  g.getTextBounds("0H", 0, 0, &x1, &y1, &w, &h);
  return static_cast<int16_t>(-y1);
}

void drawText(Adafruit_GFX& g, const GFXfont* font, int16_t x, int16_t baseline, const char* text, uint16_t color = INK) {
  g.setFont(font);
  g.setTextSize(1);
  g.setTextColor(color);
  g.setTextWrap(false);
  g.setCursor(x, baseline);
  for (const char* at = text; *at; ++at) g.write(static_cast<uint8_t>(*at));
}

// Draws "text" in lines no wider than "width", breaking between words, at
// most "maxLines" lines. Answers the baseline after the last line drawn.
int16_t drawWrapped(Adafruit_GFX& g, const GFXfont* font, int16_t x, int16_t baseline, int16_t width, int16_t lineStep,
                    const char* text, int maxLines, uint16_t color = INK) {
  char line[80];
  const char* at = text;
  for (int drawn = 0; *at && drawn < maxLines; ++drawn) {
    while (*at == ' ') ++at;
    size_t fit = 0;  // characters of "at" that fit on this line
    size_t length = strlen(at);
    for (size_t end = 1; end <= length && end < sizeof line; ++end) {
      if (end < length && at[end] != ' ') continue;
      memcpy(line, at, end);
      line[end] = '\0';
      if (textWidth(g, font, line) > width) break;
      fit = end;
    }
    if (fit == 0) fit = length < sizeof line - 1 ? length : sizeof line - 1;  // one long word: cut it
    memcpy(line, at, fit);
    line[fit] = '\0';
    drawText(g, font, x, baseline, line, color);
    baseline += lineStep;
    at += fit;
  }
  return baseline;
}

// Byte-mode capacity of QR versions 1 to 6 at the low error correction
// level, from the QR code standard.
const uint16_t QR_CAPACITY[] = {17, 32, 53, 78, 106, 134};

// Draws a QR code for "text" in a square of "box" pixels at x, y, with a
// white border of two modules. Answers the width used, or 0 when it does
// not fit.
int16_t drawQr(Adafruit_GFX& g, const char* text, int16_t x, int16_t y, int16_t box) {
  size_t length = strlen(text);
  uint8_t version = 0;
  for (uint8_t v = 1; v <= sizeof QR_CAPACITY / sizeof QR_CAPACITY[0]; ++v) {
    if (length <= QR_CAPACITY[v - 1]) {
      version = v;
      break;
    }
  }
  if (version == 0) return 0;
  static uint8_t modules[256];
  if (qrcode_getBufferSize(version) > sizeof modules) return 0;
  QRCode qr;
  if (qrcode_initText(&qr, modules, version, ECC_LOW, text) != 0) return 0;
  int16_t scale = box / (qr.size + 4);
  if (scale < 2) return 0;
  int16_t used = scale * (qr.size + 4);
  g.fillRect(x, y, used, used, PAPER);
  for (uint8_t row = 0; row < qr.size; ++row) {
    for (uint8_t col = 0; col < qr.size; ++col) {
      if (qrcode_getModule(&qr, col, row)) g.fillRect(x + scale * (col + 2), y + scale * (row + 2), scale, scale, INK);
    }
  }
  return used;
}

// The main address, as large as fits across the screen. Answers the lowest
// pixel row it uses.
int16_t drawAddress(Adafruit_GFX& g, const char* address, int16_t top) {
  for (const GFXfont* font : ADDRESS_FONTS) {
    if (textWidth(g, font, address) > SCREEN_W - 2 * MARGIN) continue;
    int16_t baseline = top + capHeight(g, font);
    drawText(g, font, MARGIN, baseline, address);
    return baseline;
  }
  return top;
}

void drawFooter(Adafruit_GFX& g, const char* text) {
  g.setFont(nullptr);
  g.setTextSize(1);
  g.setTextColor(INK);
  g.setCursor(MARGIN, FOOTER_Y);
  for (const char* at = text; *at; ++at) g.write(static_cast<uint8_t>(*at));
}

// "OpenRing 0.2.1   updated 14:05", leaving out what is not known.
void versionAndTime(char* out, size_t size, const Status& status, const char* timeWord) {
  char version[40] = "";
  if (status.version[0]) snprintf(version, sizeof version, "OpenRing %s", status.version);
  char when[24] = "";
  if (status.time[0] && timeWord) snprintf(when, sizeof when, "%s %s", timeWord, status.time);
  snprintf(out, size, "%s%s%s", version, version[0] && when[0] ? "   " : "", when);
}

// "Also 10.0.0.5, 172.16.4.2" for the addresses after the first.
void otherAddresses(char* out, size_t size, const Status& status) {
  out[0] = '\0';
  if (status.addressCount < 2) return;
  snprintf(out, size, "Also %s", status.addresses[1]);
  for (int i = 2; i < status.addressCount; ++i) {
    size_t used = strlen(out);
    snprintf(out + used, size - used, ", %s", status.addresses[i]);
  }
}

// What the number is for, under the state on the live screen ("No server"
// is what a ring station that cannot find it says on its screen). A ring
// station looks for the server's name by itself, so a station that cannot
// find the server needs the number.
const char* const USE_IT = "No server? Type the number.";

// The server's name and its main number, one under the other, both as
// large as lets each fit across the screen (at most the second largest
// address font, so there is room below). Answers the lowest pixel row used.
int16_t drawNameAndNumber(Adafruit_GFX& g, const char* name, const char* number, int16_t top) {
  const size_t fonts = sizeof ADDRESS_FONTS / sizeof ADDRESS_FONTS[0];
  for (size_t i = 1; i < fonts; ++i) {
    const GFXfont* font = ADDRESS_FONTS[i];
    if (textWidth(g, font, name) > SCREEN_W - 2 * MARGIN || textWidth(g, font, number) > SCREEN_W - 2 * MARGIN) continue;
    int16_t cap = capHeight(g, font);
    int16_t baseline = top + cap;
    drawText(g, font, MARGIN, baseline, name);
    baseline += cap + 6;  // room for the "p" and "g" of the name
    drawText(g, font, MARGIN, baseline, number);
    return baseline;
  }
  return drawAddress(g, number, top);
}

void drawLive(Adafruit_GFX& g, const Status& status) {
  int16_t below;
  if (status.addressCount > 0 && status.name[0]) {
    below = drawNameAndNumber(g, status.name, status.addresses[0], MARGIN) - 2;
  } else if (status.addressCount > 0) {
    below = drawAddress(g, status.addresses[0], MARGIN);
  } else {
    below = MARGIN + capHeight(g, MEDIUM);
    drawText(g, MEDIUM, MARGIN, below, "No network address yet");
    below += 5;  // room for the "y" below the line
  }
  below += 5;

  // The QR code in the lower right corner, for a phone or tablet. The
  // bottom line is short enough to stay left of it. Its box is never so
  // wide that the line saying what the number is for has to wrap, nor so
  // narrow that a phone cannot read the code (then the line wraps instead).
  const int16_t smallestQrBox = 58;  // a version 2 code, 2 pixels a module
  int16_t qrBox = SCREEN_H - below;
  if (status.addressCount > 0) {
    int16_t room = SCREEN_W - 2 * MARGIN - textWidth(g, SMALL, USE_IT);
    if (room < smallestQrBox) room = smallestQrBox;
    if (room < qrBox) qrBox = room;
  }
  int16_t qrWidth = status.qr[0] ? drawQr(g, status.qr, SCREEN_W - qrBox, below, qrBox) : 0;
  // The words stop short of the QR code's box, which starts qrBox from the
  // right edge (the code itself may use less of it, and has a white border
  // of its own, so no margin is needed before it).
  int16_t column = qrWidth > 0 ? SCREEN_W - qrBox - MARGIN : SCREEN_W - 2 * MARGIN;
  const int16_t step = 16;
  const int16_t lastBaseline = FOOTER_Y - 4;

  // The state: a word in bold, white on black for a problem. Large when
  // only the number is at the top; with the name above it, small, to leave
  // room for the lines below.
  const GFXfont* stateFont = status.addressCount > 0 && status.name[0] ? SMALL_BOLD : MEDIUM;
  int16_t cap = capHeight(g, stateFont);
  int16_t baseline = below + cap + 2;
  const char* word = stateWord(status.state);
  if (status.state == State::Problem) {
    g.fillRect(0, baseline - cap - 3, textWidth(g, stateFont, word) + 2 * MARGIN + 2, cap + 6, INK);
    drawText(g, stateFont, MARGIN + 1, baseline, word, PAPER);
  } else {
    drawText(g, stateFont, MARGIN, baseline, word);
  }
  baseline += step + (stateFont == MEDIUM ? 1 : 0);

  // Small lines under it, for someone who has never seen OpenRing, most
  // important first: why it is not ready (Ready needs no reason: the word
  // says it), what the number is for, the other addresses, and what the QR
  // code is for. The name is at the top, above the number.
  char also[64];
  otherAddresses(also, sizeof also, status);
  // With no address, nothing can reach the server, whatever its state.
  const char* reason = status.addressCount == 0 ? "Plug in the network cable." : status.state == State::Ready ? "" : status.reason;
  const char* useIt = status.addressCount > 0 ? USE_IT : "";
  const char* phone = qrWidth > 0 ? "Phone? Scan the code." : "";
  int rows = baseline > lastBaseline ? 0 : (lastBaseline - baseline) / step + 1;
  // What each line wants, in order; a line is left out when there is no
  // room for all of it.
  struct Part {
    const char* text;
    int rows;
  };
  Part parts[] = {{reason, 2}, {useIt, 2}, {also, 1}, {phone, 1}};
  for (Part& part : parts) {
    if (!part.text[0] || rows <= 0) continue;
    // A line that fits on one row takes one. The reason may be cut to the
    // rows left; the rest are left out whole rather than cut.
    int want = textWidth(g, SMALL, part.text) <= column ? 1 : part.rows;
    if (part.text == reason && want > rows) want = rows;
    if (want > rows) continue;
    baseline = drawWrapped(g, SMALL, MARGIN, baseline, column, step, part.text, want);
    rows -= want;
  }

  char line[96];
  versionAndTime(line, sizeof line, status, "updated");
  drawFooter(g, line);
}

void drawNoWord(Adafruit_GFX& g, const Status& status) {
  int16_t below = MARGIN;
  if (status.addressCount > 0) below = drawAddress(g, status.addresses[0], MARGIN);
  below += 6;
  // A black band: this needs a second look. No QR code: the address may be
  // old.
  g.fillRect(0, below, SCREEN_W, FOOTER_Y - 4 - below, INK);
  const int16_t width = SCREEN_W - 2 * MARGIN;
  const int16_t step = 17;
  int16_t baseline = below + 4 + capHeight(g, SMALL_BOLD);
  drawText(g, SMALL_BOLD, MARGIN, baseline, "No word from the server", PAPER);
  baseline += step;
  char line[160];
  snprintf(line, sizeof line, "%s%s%sIs the server on, and this screen's cable in it? The address above may be old.",
           status.time[0] ? "since " : "", status.time, status.time[0] ? ". " : "");
  int rows = (FOOTER_Y - 6 - baseline) / step + 1;
  if (rows > 0) drawWrapped(g, SMALL, MARGIN, baseline, width, step, line, rows, PAPER);
  if (status.version[0]) {
    snprintf(line, sizeof line, "OpenRing %s", status.version);
    drawFooter(g, line);
  }
}

void drawOff(Adafruit_GFX& g, const Status& status) {
  int16_t baseline = MARGIN + capHeight(g, MEDIUM) + 2;
  drawText(g, MEDIUM, MARGIN, baseline, "OpenRing server is off");
  char line[96];
  baseline += 22;
  if (status.time[0]) {
    snprintf(line, sizeof line, "Switched off at %s", status.time);
    drawText(g, SMALL, MARGIN, baseline, line);
    baseline += 18;
  }
  if (status.addressCount > 0) {
    snprintf(line, sizeof line, "Last address %s", status.addresses[0]);
    drawText(g, SMALL, MARGIN, baseline, line);
    baseline += 18;
  }
  drawWrapped(g, SMALL, MARGIN, baseline, SCREEN_W - 2 * MARGIN, 16, "Switch the server on to use this screen.", 2);
  if (status.version[0]) {
    snprintf(line, sizeof line, "OpenRing %s", status.version);
    drawFooter(g, line);
  }
}

// A heading and a few lines of plain words, for the screens with no
// address to show.
void drawMessage(Adafruit_GFX& g, const char* heading, const char* body, const char* footer) {
  int16_t baseline = MARGIN + capHeight(g, MEDIUM) + 2;
  baseline = drawWrapped(g, MEDIUM, MARGIN, baseline, SCREEN_W - 2 * MARGIN, 24, heading, 2);
  drawWrapped(g, SMALL, MARGIN, baseline + 2, SCREEN_W - 2 * MARGIN, 17, body, 3);
  if (footer && footer[0]) drawFooter(g, footer);
}

}  // namespace

const char* stateWord(State state) {
  switch (state) {
    case State::Ready: return "Ready";
    case State::Starting: return "Starting";
    case State::Problem: return "Problem";
    case State::Off: return "Off";
  }
  return "";
}

void drawScreen(Adafruit_GFX& g, Screen screen, const Status& status, const char* firmware) {
  g.fillScreen(PAPER);
  char footer[48] = "";
  if (firmware && firmware[0]) snprintf(footer, sizeof footer, "Screen program %s", firmware);
  switch (screen) {
    case Screen::Live:
      drawLive(g, status);
      break;
    case Screen::NoWord:
      drawNoWord(g, status);
      break;
    case Screen::Off:
      drawOff(g, status);
      break;
    case Screen::Waiting:
      drawMessage(g, "Waiting for the server", "The address shows here once the OpenRing server has started.", footer);
      break;
    case Screen::NoWordYet:
      drawMessage(g, "No word from the server",
                  "Nothing yet. Is the server on, with this screen's cable in it? Is OpenRing up to date?", footer);
      break;
    case Screen::TooNew:
      drawMessage(g, "Update this screen's program",
                  "The server is newer than this screen's program. See \"Status screen\" in the setup guide.", footer);
      break;
  }
}

}  // namespace openring
