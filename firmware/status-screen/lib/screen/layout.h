// Draws each screen onto a 296 x 128 one-bit canvas. The board copies the
// canvas to the e-paper; the PC preview (host/) saves it as a PNG.
#pragma once

#include <Adafruit_GFX.h>

#include "status.h"

namespace openring {

constexpr int16_t SCREEN_W = 296;
constexpr int16_t SCREEN_H = 128;
// On the canvas, a set bit is black ink.
constexpr uint16_t INK = 1;
constexpr uint16_t PAPER = 0;

// firmware: this program's own version, shown while it waits.
void drawScreen(Adafruit_GFX& g, Screen screen, const Status& status, const char* firmware);

// Fixed text for the screen's state, for tests: "Ready", "Starting",
// "Problem", "Off".
const char* stateWord(State state);

}  // namespace openring
