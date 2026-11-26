$ErrorActionPreference = 'Stop'

$RepoUrl = if ($env:FINDER_EXPLORER_REPO) { $env:FINDER_EXPLORER_REPO } else { 'https://github.com/briansvibe/finder-explorer.git' }
$PluginRoot = Join-Path $HOME '.gemini\config\plugins'
$PluginDir = Join-Path $PluginRoot 'finder-explorer'

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Error '未检测到 Node.js（需要 v18+），请先安装 Node.js 后重试。'
  exit 1
}

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  Write-Error '未检测到 Git，请先安装 Git 后重试。'
  exit 1
}

New-Item -ItemType Directory -Path $PluginRoot -Force | Out-Null

if (Test-Path (Join-Path $PluginDir '.git')) {
  Write-Host "正在更新已有插件：$PluginDir"
  git -C $PluginDir pull --ff-only
} else {
  Write-Host "正在安装 finder-explorer 到：$PluginDir"
  git clone $RepoUrl $PluginDir
}

$mcpConfig = @'
{
  "mcpServers": {
    "finder": {
      "command": "node",
      "args": [
        "${PLUGIN_ROOT}/server/index.mjs",
        "--data_dir=${PLUGIN_DATA}"
      ]
    }
  }
}
'@

Set-Content -Path (Join-Path $PluginDir 'mcp_config.json') -Value $mcpConfig -Encoding UTF8
Write-Host "安装完成！Antigravity 会自动发现并加载 finder-explorer 插件。"
