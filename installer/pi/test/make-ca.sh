#!/bin/sh
# Makes a throwaway certificate authority and a certificate from it for one
# address, like the server's own (Caddy's): for the secure address tests.
#
#   make-ca.sh FOLDER NAME ADDRESS
#
# Writes FOLDER/ca.pem, FOLDER/ca.key, FOLDER/leaf.pem and FOLDER/leaf.key.
# The certificate is for the number ADDRESS and for localhost.
set -eu
dir=$1
name=$2
address=$3
mkdir -p "$dir"
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 3650 \
  -keyout "$dir/ca.key" -out "$dir/ca.pem" -subj "/CN=$name" \
  -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign" 2>/dev/null
openssl req -new -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes \
  -keyout "$dir/leaf.key" -out "$dir/leaf.csr" -subj "/CN=$address" 2>/dev/null
printf 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=serverAuth\nsubjectAltName=IP:%s,DNS:localhost\n' "$address" > "$dir/leaf.ext"
openssl x509 -req -in "$dir/leaf.csr" -CA "$dir/ca.pem" -CAkey "$dir/ca.key" -CAcreateserial \
  -days 30 -extfile "$dir/leaf.ext" -out "$dir/leaf.pem" 2>/dev/null
rm -f "$dir/leaf.csr" "$dir/leaf.ext" "$dir/ca.srl"
