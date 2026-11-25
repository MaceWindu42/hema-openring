#!/bin/sh
# Runs inside the test's virtual PC, as root, from the update test's second
# USB stick (see test_update in vm-test.sh). Puts the server into the state
# named and prints what its screen then says, between "== NAME" and
# "== end" lines, for vm-test.sh to check.
#
#   vm-screen-check.sh running    as it is
#   vm-screen-check.sh starting   OpenRing's container stopped for a moment
#   vm-screen-check.sh stopping   a damaged app image (no "node" user) that
#                                 keeps stopping, for 20 seconds
#   vm-screen-check.sh storage    which storage Docker uses
#   vm-screen-check.sh breakdocker  Docker's build cache records damaged,
#                                 then Docker started again
#   vm-screen-check.sh wipe       Docker's data folder deleted, the app's
#                                 file put in /opt/openring/images, then off
#   vm-screen-check.sh setup      a first start on which Docker has lost the
#                                 app image: openring-setup loads it again
#                                 from /opt/openring/images (the safety net)
#   vm-screen-check.sh failed     openring-setup fails (a broken file)
#   vm-screen-check.sh diskerror  the kernel logs an I/O error on the stick
#   vm-screen-check.sh readonly   the system is made read-only, last of all
set -u
here=$(cd "$(dirname "$0")" && pwd)
env_image() { sed -n 's/^OPENRING_IMAGE=//p' /opt/openring/.env; }

# Prints the screen's text without the line that clears the screen.
show() {
  /usr/local/sbin/openring-console
  echo "== $1"
  sed 1d /etc/issue
  echo "== end"
}

case $1 in
  running) show running ;;

  starting)
    docker stop openring >/dev/null
    show starting
    docker start openring >/dev/null
    ;;

  stopping)
    # A damaged copy of the app, as on the first real stick: the image
    # without its "node" user. The check must refuse it, and the screen
    # must say it keeps stopping instead of "starting" for ever.
    image=$(env_image)
    docker rm -f openring-broken-test >/dev/null 2>&1
    docker run --name openring-broken-test --entrypoint /bin/sh "$image" -c "sed -i '/^node:/d' /etc/passwd"
    # The app's own start command, not the sed above.
    docker commit --change 'ENTRYPOINT ["docker-entrypoint.sh"]' --change 'CMD ["node", "server.js"]' \
      openring-broken-test openring-server:broken-test >/dev/null
    docker rm openring-broken-test >/dev/null
    echo "== check"
    # shellcheck source=/dev/null
    if (. /usr/local/lib/openring/common.sh && openring_check_image openring-server:broken-test); then
      echo "accepted"
    else
      echo "refused"
    fi
    echo "== end"
    sed -i "s|^OPENRING_IMAGE=.*|OPENRING_IMAGE=openring-server:broken-test|" /opt/openring/.env
    docker compose --project-directory /opt/openring up -d >/dev/null 2>&1
    sleep 20
    show stopping
    echo "== logs"
    docker logs --tail 2 openring 2>&1
    echo "== end"
    sed -i "s|^OPENRING_IMAGE=.*|OPENRING_IMAGE=$image|" /opt/openring/.env
    docker compose --project-directory /opt/openring up -d >/dev/null 2>&1
    docker rmi openring-server:broken-test >/dev/null
    ;;

  storage)
    echo "== storage"
    docker info --format '{{.Driver}} {{.DriverStatus}}'
    echo "== end"
    ;;

  breakdocker)
    # Damage Docker's build cache records, as a power cut can, and start
    # Docker again: it must fail, and openring-docker-repair must clear
    # them and start it.
    systemctl stop docker.socket docker.service
    for db in /var/lib/docker/buildkit/*.db; do
      dd if=/dev/urandom of="$db" bs=4096 count=2 conv=notrunc 2>/dev/null
    done
    systemctl start --no-block docker.service
    ;;

  wipe)
    # As if Docker's data folder had been lost, with the app's file in
    # /opt/openring/images: the next start must load it again. Then off.
    cp "$here"/openring-server-*-amd64.tar.gz /opt/openring/images/
    systemctl stop openring.service docker.service docker.socket
    rm -rf /var/lib/docker
    rm -f /var/lib/openring/setup-done /var/lib/openring/image-checked
    sync
    systemctl poweroff
    ;;

  setup)
    image=$(env_image)
    base=openring-server:$(cat /opt/openring/VERSION)
    cp "$here"/openring-server-*-amd64.tar.gz /opt/openring/images/
    systemctl stop openring.service
    docker rm -f openring >/dev/null
    # Every name of the image, so loading it really writes it all again.
    docker rmi -f "$(docker image inspect --format '{{.Id}}' "$image")" >/dev/null
    rm -f /var/lib/openring/setup-done
    systemctl restart --no-block openring-setup.service
    seen=0
    for _ in $(seq 1 1200); do
      if grep -q Loading /run/openring/setup-step 2>/dev/null; then
        show setup
        seen=1
        break
      fi
      sleep 0.1
    done
    [ "$seen" = 1 ] || echo "The setup screen was not seen"
    # Waits for openring-setup to finish first.
    systemctl start openring.service
    echo "== setup journal"
    journalctl -u openring-setup.service -b -o cat --no-pager | tail -n 5
    echo "== end"
    # The image this file holds is the update; the one the stick came with
    # had the same contents under the stick's own version.
    docker image inspect "$base" >/dev/null 2>&1 || docker tag "$image" "$base"
    rm -f /opt/openring/images/openring-server-*-amd64.tar.gz
    show after-setup
    ;;

  failed)
    # -f: the running container was made from this name. The image itself
    # stays, under the update test name.
    docker rmi -f "$(env_image)"
    echo "not an app image" | gzip > /opt/openring/images/openring-server-broken-amd64.tar.gz
    systemctl restart openring-setup.service 2>/dev/null
    show failed
    echo "== failed details"
    docker images
    systemctl is-failed openring-setup.service
    journalctl -u openring-setup.service -b -o cat --no-pager | tail -n 8
    echo "== end"
    ;;

  diskerror)
    disk=$(lsblk -n -o PKNAME "$(findmnt -n -o SOURCE /)" | head -n 1)
    echo "<3>I/O error, dev $disk, sector 2048 op 0x1:(WRITE) flags 0x0 phys_seg 1 prio class 2" > /dev/kmsg
    show diskerror
    ;;

  readonly)
    # The emergency read-only switch, as the kernel does after disk errors.
    echo 1 > /proc/sys/kernel/sysrq
    echo u > /proc/sysrq-trigger
    sleep 2
    /usr/local/sbin/openring-console
    echo "== readonly"
    cat /run/openring/console-shown
    echo "== end"
    ;;
esac
