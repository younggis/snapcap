# SnapCap

### Windows 轻量截图与录屏工具 — 开源、免费、本地优先

[![Windows](https://img.shields.io/badge/Windows-10%201809%2B-0078D4?logo=windows&logoColor=white)](https://www.microsoft.com/windows)
[![v0.1.0](https://img.shields.io/badge/version-0.1.0-2F6BFF)](https://github.com/younggis/snapcap/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![Tauri 2](https://img.shields.io/badge/Tauri-2-FFC131?logo=tauri&logoColor=white)](https://tauri.app)
[![Rust](https://img.shields.io/badge/Rust-1.77%2B-orange?logo=rust&logoColor=white)](https://www.rust-lang.org)
[![Vue 3](https://img.shields.io/badge/Vue-3-4FC08D?logo=vue.js&logoColor=white)](https://vuejs.org)
[![Privacy](https://img.shields.io/badge/privacy-local%20only-blueviolet)](#隐私与安全)
[![FFmpeg](https://img.shields.io/badge/FFmpeg-not%20required-lightgrey)](#技术栈)

> **中文**：常驻托盘的轻量截图 / 录屏工具。全局热键完成「区域 / 窗口 / 全屏截图 → 标注 → 保存或复制」与「屏幕 / 窗口 / 区域录制 → H.264 MP4」。完全本地处理，零网络请求、零遥测，无需安装 FFmpeg。
>
> **English**: A lightweight, free and open-source screenshot & screen recorder for Windows. Capture region / window / full screen, annotate, and record to H.264 MP4 — all local, no telemetry, no FFmpeg required. Built with Tauri 2 (Rust) + Vue 3.

---

## 📸 界面预览

| | |
|---|---|
| **主界面 · 四磁贴 + 全局热键** | **标注编辑器 · 矩形 / 箭头 / 文字 / 马赛克 / 序号** |
| ![主界面](docs/screenshots/settings.png) | ![标注编辑器](docs/screenshots/editor.png) |
| **窗口识别 · 悬停高亮 + 单击选中** | **录制控制台 · 实时状态与暂停 / 停止** |
| ![窗口识别](docs/screenshots/window-picker.png) | ![录制控制台](docs/screenshots/recorder.png) |

---

## ✨ 为什么选择 SnapCap

| 特点 | 说明 |
|---|---|
| 🪶 **轻量** | 原生 Windows 应用，空闲内存约 30–45 MB；安装包约 2.2 MB，秒级启动。 |
| 🔒 **隐私优先** | 截图 / 录屏全程本地处理，默认**零网络请求、零遥测**，内容不上传。 |
| 🎬 **无需 FFmpeg** | 编码基于 Windows 自带 Media Foundation（H.264 / MP4），不捆绑第三方大体积运行时。 |
| ⌨️ **全局热键** | 不用切到窗口，`Alt+A/S/W/R/P/C` 随时截图、录制、标注、暂停。 |
| 🖥️ **多显示器友好** | 默认只抓当前屏（应用窗口所在显示器），可切换为「全部屏幕」抓整个虚拟桌面；窗口截图支持微信 / QQ 等 GPU 渲染窗口。 |
| 🎨 **原生设计** | Windows 11 Fluent 2 风格，跟随系统 / 浅色 / 深色主题，细节到位。 |
| 🆓 **开源免费** | MIT 协议，源码与验收脚本全部公开。 |

---

## 🚀 快速开始

### 下载安装（推荐）

从 [`releases/`](releases/) 目录获取最新构建产物：

- `SnapCap_0.1.0_x64-setup.exe` — NSIS 安装程序（x64，约 2.2 MB）
- `snapcap.exe` — 独立可执行文件（解压即用）

> 运行环境：**Windows 10 1809+** + **WebView2 Runtime**（多数 Win10/Win11 已内置）。

### 快捷键速查

| 功能 | 默认热键 |
|---|---|
| 区域截图 | `Alt + A` |
| 全屏截图（当前显示器） | `Alt + S` |
| 窗口截图 | `Alt + W` |
| 开始录制 | `Alt + R` |
| 暂停 / 继续 | `Alt + P` |
| 打开标注 | `Alt + C` |

所有热键均可在「偏好设置 → 热键」中自定义。

---

## 📖 功能

- **截图**：区域 / 窗口 / 全屏（当前屏或全部屏幕）抓取；透明选区覆盖层、窗口边界自动识别吸附；PNG（无损）/ JPEG（质量可调），输出到文件或剪贴板；Enter 确认即自动落盘并打开标注编辑器。
- **标注**：矩形、箭头、文字、马赛克（box blur）、序号步骤；编辑结果与实际保存的图片完全一致。
- **录屏**：屏幕 / 窗口 / 区域录制，H.264 MP4；可选光标与点击高亮、暂停续录；录制控制台实时显示帧率 / 时长 / 码率。
- **音频**：WASAPI 系统回环 + 麦克风，重采样 / 混音 / 限幅；设备缺失时自动降级为无声录制，不中断、不产坏文件。
- **托盘常驻**：托盘菜单快速触发各项功能，开机自启、关闭窗口隐藏到托盘。
- **设置**：截图、视频、音频、热键与输出路径集中配置，持久化到 `%APPDATA%\SnapCap\settings.json`。

---

## 🛠️ 技术栈

| 层 | 技术 |
|---|---|
| 表现层 | Vue 3 + Vite + TypeScript + Tauri 2 API |
| 控制层 | Tauri IPC（`invoke` / `emit`）、会话状态机、配置持久化 |
| 领域层 | 采集（GDI / DXGI / WGC）、音频（WASAPI / AAC）、编码（Media Foundation H.264 / MP4）、标注合成 |
| 平台层 | `windows-rs` → Win32 / WinRT：D3D11 · DXGI · WGC · WASAPI · Media Foundation |

> 编码能力全部基于 Windows 自带 Media Foundation，**不打包 ffmpeg**。WGC / DXGI 保留模块边界，当前截图与录制走真实可用的 GDI 采集路径。

---

## 💻 从源码开发

### 前置条件

- **Windows 10 1809（build 17763）+**
- **Node.js 20+**、**pnpm 9+**
- **Rust 1.77+**，MSVC 工具链（`x86_64-pc-windows-msvc`，安装 Visual Studio Build Tools 的 "Desktop development with C++"）
- **WebView2 Runtime**

```powershell
pnpm install
pnpm tauri dev      # 开发调试
pnpm tauri build    # 构建安装包（产物在 src-tauri/target/release/bundle/）
```

一键验收（含真实 UI 端到端测试）：

```powershell
powershell -ExecutionPolicy Bypass -File tests\acceptance\run_all.ps1
```

---

## 📚 文档

- [`docs/API.md`](docs/API.md) — IPC 协议（UI ↔ Rust 契约）
- [`docs/DESIGN.md`](docs/DESIGN.md) — 架构设计与验收方案
- [`tests/acceptance/README.md`](tests/acceptance/README.md) — 验收脚本说明
- [`releases/README.md`](releases/README.md) — 构建产物与版本记录

---

## 隐私与安全

- 默认**零网络请求、零遥测、零崩溃上报**。
- 截屏 / 录屏内容全部本地处理，**不上传**；采集需用户主动触发。
- 系统采集授权弹窗由 Windows 提供，程序不试图绕过。
- Tauri capabilities 最小化：仅允许写入用户选择目录、剪贴板写、对话框、自启、更新检查。
- 屏幕内容被视为**不可信数据**（本版本不做 OCR，不把捕获文字当指令执行）。

---

## 🤝 贡献 & Star

欢迎提交 Issue 和 Pull Request：功能建议、Bug 反馈、文档改进、测试用例都很有帮助。

如果 SnapCap 对你有用，请给仓库点个 **Star ⭐** —— 这是免费、最直接的鼓励，也能帮更多人发现它。

---

## 📄 License

[MIT](LICENSE) © 2026 younggis
