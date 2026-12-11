#!/usr/bin/env bash
set -euo pipefail

echo "=== AI Job Hunter Agent - Phase 1 Environment Check ==="
echo "OS:      $(sw_vers -productName) $(sw_vers -productVersion)"
echo "Chip:    $(sysctl -n machdep.cpu.brand_string)"
RAM_BYTES=$(sysctl -n hw.memsize)
RAM_GB=$((RAM_BYTES / 1024 / 1024 / 1024))
echo "RAM:     ${RAM_GB} GB"

echo ""
echo "--- Toolchain ---"
printf "Node.js: "; node -v 2>/dev/null || echo "NOT INSTALLED (need 22 LTS)"
printf "npm:     "; npm -v 2>/dev/null || echo "NOT INSTALLED"
printf "Python3: "; python3 --version 2>/dev/null || echo "NOT INSTALLED"
printf "Py 3.12: "; python3.12 --version 2>/dev/null || echo "NOT INSTALLED (optional: brew install python@3.12)"
printf "Docker:  "; docker --version 2>/dev/null || echo "NOT INSTALLED"
if docker info >/dev/null 2>&1; then
  echo "Docker Daemon: RUNNING"
else
  echo "Docker Daemon: NOT RUNNING (start Docker Desktop)"
fi
printf "Ollama:  "; ollama --version 2>/dev/null || echo "NOT INSTALLED"
printf "Git:     "; git --version 2>/dev/null || echo "NOT INSTALLED"

echo ""
echo "--- Port Availability (3000, 5000, 8000, 5432, 6379, 11434) ---"
for port in 3000 5000 8000 5432 6379 11434; do
  proc=$( (lsof -nP -iTCP:"$port" -sTCP:LISTEN -F cn 2>/dev/null || true) | awk '/^c/{c=substr($0,2)} END{print c}')
  if [ -n "$proc" ]; then
    echo "Port $port: IN USE (by $proc)"
  else
    echo "Port $port: FREE"
  fi
done
