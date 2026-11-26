# 文件浏览器 (`finder-explorer`) — Windows & macOS 跨平台增强版

[![CI (Windows & macOS)](https://github.com/briansvibe/finder-explorer/actions/workflows/ci.yml/badge.svg)](https://github.com/briansvibe/finder-explorer/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

一个**零外部依赖**的 **Antigravity MCP App 插件**，同时支持 **Windows（资源管理器）**、**macOS（访达）** 与 **Linux**。让你可以在 Antigravity 的**聊天消息流**和**侧边栏**中直接双击任意文件，弹出系统文件管理器并高亮定位该文件，同时支持侧边栏代码/文件预览、系统默认程序打开与一键复制路径。

---

## 一、核心特性

- **消息流内嵌文件卡片（`show_files_inline`）**：Antigravity 生成文档、脚本、报告或 Artifact 产物后，自动在回复末尾渲染可交互文件卡片：
  - **双击 / 定位**：Windows 调用 `explorer.exe /select`，macOS 调用 `open -R`，高亮选中文件；
  - **预览**：调用 Antigravity 原生 `toggle-aux-pane` 在右侧栏直接查看源码或文件预览；
  - **打开**：用系统默认程序打开文件（Windows `Start-Process -FilePath` / macOS `open` / Linux `xdg-open`）；
  - **路径**：由后端 MCP 工具直接写入系统剪贴板（Windows `Set-Clipboard` / macOS `pbcopy`），彻底绕过 iframe 沙盒剪贴板权限拦截，完整支持中文路径。
- **侧边栏 / 全局文件浏览器（`open_finder_browser`）**：
  - 统一浏览当前工作区、本机磁盘盘符（Windows 自动探测 `C:`/`D:`/`E:`...）、收藏目录与 `~/.gemini/antigravity/brain` 隐藏产出目录；
  - 支持「目录浏览」与「最近产出」双标签切换、面包屑导航、关键字过滤、排序与偏好持久化；
  - **完整键盘快捷键**：`Ctrl/Cmd + L` 编辑路径、`↑/↓` 选行、`Enter` 进入或定位、`Backspace` 返回上级、`F5` 刷新；
  - 未开启“显示隐藏与系统文件”时，自动过滤 `.` 开头文件及 Windows 常见系统杂项（`desktop.ini`、`Thumbs.db`、`$RECYCLE.BIN`、`ntuser.dat*`、`~$*` 等）。
- **零侵入、随时可卸载**：无需安装任何 npm 依赖，不修改 Antigravity 本体或系统注册表；在插件管理页一键禁用或删除插件目录即可 100% 清除。

---

## 二、安装方式

### 前置要求
- **Node.js v18+**（[官网下载](https://nodejs.org/)）
- **Git**

### Windows（PowerShell 一键安装）

```powershell
git clone https://github.com/briansvibe/finder-explorer.git "$HOME\.gemini\config\plugins\finder-explorer"
```

或者运行仓库内的安装/更新脚本：

```powershell
irm https://raw.githubusercontent.com/briansvibe/finder-explorer/main/scripts/install.ps1 | iex
```

### macOS / Linux（终端一键安装）

推荐使用 `install.sh`，它会自动将 `mcp_config.json` 切换到 `bin/finder-server` 启动器（自动兼容 Homebrew / nvm / fnm / volta / mise / asdf 安装的 Node.js，避免 macOS 图形界面进程 PATH 缺失问题）：

```bash
curl -fsSL https://raw.githubusercontent.com/briansvibe/finder-explorer/main/scripts/install.sh | bash
```

也可以手动克隆后配置：

```bash
git clone https://github.com/briansvibe/finder-explorer.git ~/.gemini/config/plugins/finder-explorer
chmod +x ~/.gemini/config/plugins/finder-explorer/bin/finder-server
```

> 安装完成后，Antigravity 会自动发现并启用 `finder-explorer`（显示名：**文件浏览器**），无需重启主程序。

---

## 三、使用与卸载

### 常用方式
- **聊天卡片**：正常让 Antigravity 生成文档/脚本/产出，或在对话中说“帮我用卡片展示当前目录文件”；
- **侧边栏面板**：点击右侧辅助栏 `+` → **文件浏览器**（或左侧边栏 **文件浏览器**）。

### 停用 / 彻底卸载
- 在 Antigravity 的 **Plugins / Customizations** 页面中点击 **禁用**（热生效）或 **卸载**；
- 或直接删除插件目录：
  - Windows：`%USERPROFILE%\.gemini\config\plugins\finder-explorer`
  - macOS / Linux：`~/.gemini/config/plugins/finder-explorer`

---

## 四、工作原理与目录结构

```mermaid
flowchart LR
  Agent["Agent / 规则触发<br/>调用 show_files_inline"] -->|"stdio JSON-RPC"| Server["MCP Server<br/>(server/index.mjs)"]
  Server -->|"1. 返回 structuredContent"| Host["Antigravity 宿主"]
  Server -->|"2. resources/read<br/>ui://finder-explorer/inline.html"| Host
  Host -->|"渲染隔离 iframe"| Card["消息内嵌卡片<br/>(dist/inline.html)"]
  Card -->|"双击文件 / 路径 / 打开<br/>postMessage tools/call"| Host
  Host -->|"转发工具调用"| Server
  Server -->|"Win: explorer.exe /select<br/>Mac: open -R"| OS["系统文件管理器高亮选中"]
```

```text
finder-explorer/
├── plugin.json                         # 插件清单（名称、描述、图标、推荐提示词）
├── mcp_config.json                     # MCP 服务配置（默认 node 直启，macOS 可由 install.sh 切换）
├── bin/finder-server                   # macOS/Linux 启动脚本（自动探测 Homebrew/nvm/fnm/volta/mise）
├── scripts/
│   ├── install.ps1                     # Windows 一键安装/更新脚本
│   └── install.sh                      # macOS/Linux 一键安装/更新脚本
├── server/index.mjs                    # 零依赖跨平台 Node.js MCP Server
├── dist/
│   ├── inline.html                     # 消息流内嵌文件卡片（单文件自包含）
│   └── app.html                        # 侧边栏/全局文件浏览器（单文件自包含）
├── rules/AGENTS.md                     # 插件内置全局规则：产出后自动展示卡片
├── test/mcp.test.mjs                   # 跨平台 MCP 端到端自动化测试
├── .github/workflows/ci.yml            # GitHub Actions Windows + macOS 双端 CI
└── assets/logo.svg                     # 插件图标
```

---

## 五、本地运行测试

```bash
node test/mcp.test.mjs
```

---

## 六、致谢与协议

- 本项目基于 [jinxingtaire/finder-explorer](https://github.com/jinxingtaire/finder-explorer) 进行 Windows / macOS 跨平台适配与功能增强（新增 Windows 完整支持、磁盘盘符快切、Antigravity 侧边栏预览、后端系统剪贴板复制、键盘快捷键导航与双端 CI 自动化测试）。
- 遵循 [MIT License](LICENSE) 开源。
