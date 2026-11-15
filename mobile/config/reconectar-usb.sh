#!/bin/sh

if [ "$#" -ne 2 ]; then
  echo "Uso: sh config/reconectar-usb.sh SERIAL PUERTO" >&2
  exit 2
fi

serial=$1
puerto=$2
case "$puerto" in
  ''|*[!0-9]*) echo "Indica un puerto TCP válido." >&2; exit 2 ;;
esac
if ! [ "$puerto" -ge 1 ] || ! [ "$puerto" -le 65535 ]; then
  echo "Indica un puerto TCP entre 1 y 65535." >&2
  exit 2
fi

adb_bin=${ADB:-adb}
command -v "$adb_bin" >/dev/null || exit 1
echo "Esperando al teléfono por USB. Pulsa Ctrl+C para terminar."
while :; do
  "$adb_bin" -s "$serial" wait-for-usb-device || exit 1
  if "$adb_bin" -s "$serial" reverse "tcp:$puerto" "tcp:$puerto"; then
    echo "Túnel USB disponible en el puerto $puerto."
    "$adb_bin" -s "$serial" wait-for-usb-disconnect || exit 1
  else
    sleep 2
  fi
done
