#!/bin/sh
# Chromium on a dev machine. With CI set (pull requests and the release run), every browser,
# under xvfb because headless Firefox has no WebGL without a display.
if [ -n "${CI:-}" ]; then exec xvfb-run --auto-servernum playwright test "$@"; fi
exec playwright test --project=chromium "$@"
