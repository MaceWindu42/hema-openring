"""Signs in to the virtual PC over SSH with a password and answers prompts.

Usage: python3 ssh-drive.py PORT USER COMMAND [PROMPT ANSWER]...

Runs "ssh -p PORT USER@127.0.0.1 COMMAND" in a pseudo-terminal, answering
each prompt (a regular expression, matched case-insensitively against what
the server prints) with its answer, in any order and as often as it
appears. Prints everything the server sent and exits with ssh's exit code.
Used by vm-test.sh, which has no other way to type into the virtual PC.
"""
import os
import pty
import re
import select
import sys
import time

port, user, command = sys.argv[1:4]
pairs = sys.argv[4:]
answers = [(re.compile(pairs[i], re.I), pairs[i + 1]) for i in range(0, len(pairs), 2)]

pid, fd = pty.fork()
if pid == 0:
    os.execvp("ssh", [
        "ssh", "-tt", "-p", port,
        "-o", "StrictHostKeyChecking=no", "-o", "UserKnownHostsFile=/dev/null",
        "-o", "PubkeyAuthentication=no", "-o", "PreferredAuthentications=keyboard-interactive,password",
        "-o", "LogLevel=ERROR",
        f"{user}@127.0.0.1", command,
    ])

pending = ""
deadline = time.time() + 600
while time.time() < deadline:
    ready, _, _ = select.select([fd], [], [], 0.5)
    if ready:
        try:
            data = os.read(fd, 4096).decode(errors="replace")
        except OSError:
            break
        if not data:
            break
        sys.stdout.write(data)
        sys.stdout.flush()
        pending += data
        continue
    # Quiet for half a second: if the last line is a prompt, answer it.
    last = pending.replace("\r", "").split("\n")[-1]
    if not last.strip():
        continue
    for pattern, answer in answers:
        if pattern.search(last):
            os.write(fd, (answer + "\n").encode())
            pending = ""
            break

_, status = os.waitpid(pid, 0)
sys.exit(os.waitstatus_to_exitcode(status))
