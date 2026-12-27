#!/bin/bash
cd "$(dirname "$0")"
if ! command -v node >/dev/null; then echo "Node.js is not installed. Get it from nodejs.org, then open this again."; read -n 1 -s -r -p "Press any key to close."; exit 1; fi
node server.js
