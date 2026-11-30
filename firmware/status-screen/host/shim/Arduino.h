// Just enough of Arduino for Adafruit GFX to build on a PC, for the screen
// preview. Not used on the board.
#pragma once
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include <string>

#include "Print.h"

#define PROGMEM
#define pgm_read_byte(addr) (*(const uint8_t *)(addr))
#define pgm_read_word(addr) (*(const uint16_t *)(addr))
#define pgm_read_dword(addr) (*(const uint32_t *)(addr))
#ifndef radians
#define radians(degrees) ((degrees) * 0.017453292519943295)
#endif
typedef bool boolean;
typedef uint8_t byte;

class __FlashStringHelper;

class String {
 public:
  String(const char *text = "") : text_(text ? text : "") {}
  unsigned int length() const { return static_cast<unsigned int>(text_.size()); }
  const char *c_str() const { return text_.c_str(); }

 private:
  std::string text_;
};
