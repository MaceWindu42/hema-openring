// What the server last said, and what the screen should show because of it.
// Shared by the board's program and the PC preview (host/), so both draw
// the same thing. No Arduino calls in here.
//
// The message format is in docs/setup/status-screen.md ("The messages").
#pragma once

#include <stddef.h>
#include <stdint.h>

namespace openring {

// The message version this program reads. A server may add fields without
// changing it; the number only goes up when an existing field changes its
// meaning, and a screen that sees a higher number asks to be updated.
constexpr int PROTOCOL_VERSION = 1;
// The longest line read; anything longer is thrown away whole.
constexpr size_t MAX_LINE = 600;
constexpr int MAX_ADDRESSES = 4;
// No message for this long: say so instead of showing an old "Ready".
constexpr uint32_t QUIET_MS = 120000;

enum class State : uint8_t { Ready, Starting, Problem, Off };

struct Status {
  State state = State::Starting;
  char reason[48] = "";
  char addresses[MAX_ADDRESSES][16] = {};
  int addressCount = 0;
  char name[32] = "openring.local";
  uint16_t port = 3400;
  char qr[96] = "";
  char version[24] = "";
  char time[6] = "";  // "HH:MM", the server's clock in the event's time zone
};

enum class ParseResult : uint8_t {
  Ok,
  NotJson,       // not a JSON object
  NoVersion,     // no "v", or not a number
  TooNew,        // "v" is higher than PROTOCOL_VERSION
  BadField,      // a field is missing or not what it should be
};

// Reads one line (without its newline) into "out". "out" is only changed
// when the answer is Ok.
ParseResult parseLine(const char* line, Status& out);

// A short word for a result, for the reply line ("ok", "not-json", ...).
const char* resultWord(ParseResult result);

// What the screen shows.
enum class Screen : uint8_t {
  Waiting,    // just switched on, nothing heard yet
  NoWordYet,  // switched on a while ago, still nothing heard
  Live,       // the server's last message, recent
  NoWord,     // the last message is old: the server or the cable is gone
  Off,        // the server said it was switching off
  TooNew,     // the server speaks a newer version: update this program
};

// heard: a good message has arrived since this program started.
// sinceLastMs: since that message (or since the start, when none).
// tooNew: the last line was a newer version this program cannot read.
Screen chooseScreen(bool heard, uint32_t sinceLastMs, State lastState, bool tooNew);

}  // namespace openring
