#!/usr/bin/env bash
set -euo pipefail

REPO_URL="${FINDER_EXPLORER_REPO:-https://github.com/briansvibe/finder-explorer.git}"
PLUGIN_DIR="${HOME}/.gemini/config/plugins/finder-explorer"

mkdir -p "$(dirname "${PLUGIN_DIR}")"

if [[ -d "${PLUGIN_DIR}/.git" ]]; then
  echo "Updating existing finder-explorer plugin in ${PLUGIN_DIR}..."
  git -C "${PLUGIN_DIR}" pull --ff-only
else
  echo "Cloning finder-explorer into ${PLUGIN_DIR}..."
  git clone "${REPO_URL}" "${PLUGIN_DIR}"
fi

chmod +x "${PLUGIN_DIR}/bin/finder-server"

# Use bin/finder-server wrapper on macOS/Linux so Homebrew/nvm/volta/fnm Node paths work from GUI apps.
cat > "${PLUGIN_DIR}/mcp_config.json" <<'EOF'
{
  "mcpServers": {
    "finder": {
      "command": "bash",
      "args": [
        "${PLUGIN_ROOT}/bin/finder-server",
        "--data_dir=${PLUGIN_DATA}"
      ]
    }
  }
}
EOF

echo "Installed finder-explorer to ${PLUGIN_DIR}."
echo "Antigravity will automatically discover and enable the plugin."
