// The PC preview: draws each screen in examples.txt with the board's own
// drawing code (lib/screen) and saves it as a PBM picture, which png.py
// turns into a PNG. Built and run by build.sh.
//
//   render EXAMPLES OUT_DIR
#include <stdio.h>
#include <string.h>

#include <string>

#include "layout.h"
#include "status.h"

using namespace openring;

static bool screenNamed(const char* word, Screen& screen) {
  struct Named { const char* word; Screen screen; };
  const Named names[] = {{"live", Screen::Live},       {"no-word", Screen::NoWord},
                         {"off", Screen::Off},         {"waiting", Screen::Waiting},
                         {"no-word-yet", Screen::NoWordYet}, {"too-new", Screen::TooNew}};
  for (const Named& one : names) {
    if (strcmp(one.word, word) == 0) {
      screen = one.screen;
      return true;
    }
  }
  return false;
}

static bool savePbm(GFXcanvas1& canvas, const std::string& path) {
  FILE* file = fopen(path.c_str(), "wb");
  if (!file) return false;
  fprintf(file, "P4\n%d %d\n", SCREEN_W, SCREEN_H);
  // GFXcanvas1 keeps rows of whole bytes, most significant bit first, with
  // 1 for ink: the same as PBM.
  fwrite(canvas.getBuffer(), 1, static_cast<size_t>((SCREEN_W + 7) / 8) * SCREEN_H, file);
  return fclose(file) == 0;
}

int main(int argc, char** argv) {
  if (argc != 3) {
    fprintf(stderr, "usage: render EXAMPLES OUT_DIR\n");
    return 2;
  }
  FILE* examples = fopen(argv[1], "r");
  if (!examples) {
    fprintf(stderr, "cannot read %s\n", argv[1]);
    return 1;
  }
  GFXcanvas1 canvas(SCREEN_W, SCREEN_H);
  char row[1024];
  int status = 0, drawn = 0;
  while (fgets(row, sizeof row, examples)) {
    if (row[0] == '#' || row[0] == '\n') continue;
    row[strcspn(row, "\r\n")] = '\0';
    char* name = strtok(row, "\t");
    char* screenWord = strtok(nullptr, "\t");
    char* message = strtok(nullptr, "\t");
    Screen screen;
    if (!name || !screenWord || !message || !screenNamed(screenWord, screen)) {
      fprintf(stderr, "a line in %s cannot be read\n", argv[1]);
      status = 1;
      continue;
    }
    Status last;
    if (strcmp(message, "-") != 0) {
      ParseResult result = parseLine(message, last);
      if (result != ParseResult::Ok) {
        fprintf(stderr, "%s: the message was refused (%s)\n", name, resultWord(result));
        status = 1;
        continue;
      }
    }
    drawScreen(canvas, screen, last, "0.2.1");
    std::string path = std::string(argv[2]) + "/" + name + ".pbm";
    if (!savePbm(canvas, path)) {
      fprintf(stderr, "cannot write %s\n", path.c_str());
      status = 1;
      continue;
    }
    ++drawn;
  }
  fclose(examples);
  printf("Drew %d screens in %s\n", drawn, argv[2]);
  return status;
}
