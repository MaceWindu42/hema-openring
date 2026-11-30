# The tools that build the status screen's program, and its PC preview.
# Used by build.sh. Python and PlatformIO are pinned; PlatformIO pins the
# board's compiler and libraries itself (platformio.ini).
FROM python:3.12-slim@sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016
RUN apt-get update \
  && apt-get install -y --no-install-recommends g++ \
  && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir platformio==6.1.19
# Downloads (the compiler, the libraries) and build files live in a Docker
# volume, never in the repository folder.
ENV PLATFORMIO_CORE_DIR=/cache/core \
    PLATFORMIO_WORKSPACE_DIR=/cache/workspace
