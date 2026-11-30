# PlatformIO extra script: after firmware.bin, makes merged.bin, the boot
# loader, partition table and program in one file to write at address 0.
# That one file is what the browser flasher and esptool are given.
import os
import subprocess

Import("env")  # noqa: F821 (PlatformIO provides it)


def merge(source, target, env):
    build = env.subst("$BUILD_DIR")
    command = [
        env.subst("$PYTHONEXE"), env.subst("$OBJCOPY"),
        "--chip", env.BoardConfig().get("build.mcu"),
        "merge_bin", "-o", os.path.join(build, "merged.bin"),
        "--flash_mode", env.subst("${__get_board_flash_mode(__env__)}"),
        "--flash_size", env.BoardConfig().get("upload.flash_size", "8MB"),
    ]
    for offset, image in env.get("FLASH_EXTRA_IMAGES", []):
        command += [offset, env.subst(image)]
    command += [env.subst("$ESP32_APP_OFFSET"), os.path.join(build, "firmware.bin")]
    print("Merging:", " ".join(command))
    subprocess.check_call(command)


env.AddPostAction("$BUILD_DIR/firmware.bin", merge)  # noqa: F821
