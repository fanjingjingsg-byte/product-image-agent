#!/bin/zsh
cd "${0:A:h}" || exit 1
if curl -fsS --max-time 2 http://127.0.0.1:4317/ 2>/dev/null | /usr/bin/grep -q 'Still Studio'; then
  open 'http://127.0.0.1:4317/'
  exit 0
fi
(
  for attempt in {1..40}; do
    if curl -fsS --max-time 1 http://127.0.0.1:4317/ 2>/dev/null | /usr/bin/grep -q 'Still Studio'; then
      open 'http://127.0.0.1:4317/'
      break
    fi
    sleep 0.25
  done
) &
if command -v node >/dev/null; then
  exec node server.mjs
else
  exec '/Applications/ChatGPT.app/Contents/Resources/node' server.mjs
fi
