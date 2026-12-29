#!/bin/sh
# Builds the Docker image, starts it and checks what it serves. Part of `ci:extra`.
set -eu

docker build --tag blur-my-image:ci .
name="blur-smoke-$$"
docker run --detach --name "$name" --publish 127.0.0.1::3000 blur-my-image:ci
trap 'docker logs "$name"; docker rm --force "$name"' EXIT
url="http://$(docker port "$name" 3000/tcp)"

for _ in $(seq 1 30); do
  curl --silent --output /dev/null "$url/" && break
  sleep 1
done

page=$(curl --silent --output /dev/null --write-out '%{http_code}' "$url/")
proxy=$(curl --silent --output /dev/null --write-out '%{http_code}' \
  "$url/api/image?url=https%3A%2F%2Fexample.com%2Fimage.png")
echo "GET / -> $page (expected 200)"
echo "GET /api/image without same-origin header -> $proxy (expected 403)"
[ "$page" = 200 ] && [ "$proxy" = 403 ]
