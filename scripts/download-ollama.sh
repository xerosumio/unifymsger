#!/bin/bash
# Download Ollama binaries for all platforms
# Usage: ./scripts/download-ollama.sh [version]
# Example: ./scripts/download-ollama.sh v0.16.1

set -euo pipefail

VERSION="${1:-v0.16.1}"
BASE_URL="https://github.com/ollama/ollama/releases/download/${VERSION}"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
BIN_DIR="${PROJECT_DIR}/bin"
TMP_DIR=$(mktemp -d)

trap "rm -rf ${TMP_DIR}" EXIT

echo "Downloading Ollama ${VERSION} binaries..."

# macOS (universal binary via .tgz)
echo "  -> macOS (universal)..."
curl -fSL "${BASE_URL}/ollama-darwin.tgz" -o "${TMP_DIR}/ollama-darwin.tgz"
tar -xzf "${TMP_DIR}/ollama-darwin.tgz" -C "${TMP_DIR}"
cp "${TMP_DIR}/ollama" "${BIN_DIR}/mac/ollama"
chmod +x "${BIN_DIR}/mac/ollama"
rm -f "${TMP_DIR}/ollama"

# Windows (x64 via .zip)
echo "  -> Windows (x64)..."
curl -fSL "${BASE_URL}/ollama-windows-amd64.zip" -o "${TMP_DIR}/ollama-windows.zip"
unzip -o -q "${TMP_DIR}/ollama-windows.zip" -d "${TMP_DIR}/win"
cp "${TMP_DIR}/win/ollama.exe" "${BIN_DIR}/win/ollama.exe"

# Linux (x64 via .tar.zst — requires zstd)
echo "  -> Linux (x64)..."
if command -v zstd &>/dev/null; then
  curl -fSL "${BASE_URL}/ollama-linux-amd64.tar.zst" -o "${TMP_DIR}/ollama-linux.tar.zst"
  zstd -d "${TMP_DIR}/ollama-linux.tar.zst" -o "${TMP_DIR}/ollama-linux.tar"
  tar -xf "${TMP_DIR}/ollama-linux.tar" -C "${TMP_DIR}"
  cp "${TMP_DIR}/ollama" "${BIN_DIR}/linux/ollama" 2>/dev/null || \
  cp "${TMP_DIR}/bin/ollama" "${BIN_DIR}/linux/ollama" 2>/dev/null || \
  echo "    WARNING: Could not find ollama binary in linux archive. Check archive contents."
  chmod +x "${BIN_DIR}/linux/ollama" 2>/dev/null || true
else
  echo "    SKIPPED: zstd not installed. Install with: brew install zstd"
fi

echo ""
echo "Done! Binaries saved to ${BIN_DIR}/"
echo ""
for f in "${BIN_DIR}/mac/ollama" "${BIN_DIR}/win/ollama.exe" "${BIN_DIR}/linux/ollama"; do
  if [ -f "$f" ]; then
    ls -lh "$f"
  fi
done
