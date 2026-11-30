# AI 遥控台 (`mac-ai-remote`)

把一台闲置的 **iPhone**（或后续的 **ESP32** 硬件）变成专控 macOS 上多款 AI 软件的 **竖屏工业风遥控器 + 桌面控制台**。

Turn an idle **iPhone** (or **ESP32**) into a tactile vertical remote controller & macOS desktop console for your local AI apps — **zero App Store signing, zero token cost, 100% local LAN**.

---

## 核心特性 / Features

- **零安装全屏 PWA 遥控器**：iPhone Safari 扫码打开 →「添加到主屏幕」，无需 Apple Developer 账号与重签。
- **多 AI 频道一键切换**：开箱适配 **Antigravity**、**Hermes**、**Gemini（Chrome 指定 Profile）**、**ChatGPT / Codex**（支持实时检测并在 ChatGPT 与 Codex 模式间一键切换）。
- **精准侧边栏任务切换**：原生 Swift Accessibility 工具精准切换每个软件的上下对话任务，不误触全局快捷键。
- **中文输入法免疫 + 防卡壳自动排队**：
  - 使用物理键码（`key code 9`）与 UTF-8 剪贴板注入，彻底解决 macOS 简体中文拼音输入法吞快捷键和丢中文的问题；
  - 对 ChatGPT / Codex、Gemini、Hermes 自动检测是否正在生成回复，若正在回复则自动排队并在回复结束后续发，避免草稿卡在输入框。
- **截屏同步预览与手机端标注裁剪**：点击「截屏发AI」后实时同步到手机预览，支持双指随手缩放、红笔圈画标注、框选裁剪，再决定继续发送、仅粘贴或删除。
- **手机端「💬 看回复」抽屉**：随时在手机查看当前 AI 最近 5 条完整回复。
- **原生 macOS 桌面控制台（`AI 遥控台.app`）**：
  - 左侧四分区导航：**指令记录**（各软件独立保留最近 5 条消息与 AI 回复 + 软件筛选 + 多选批量/按时间删除 + 失败重试）、**设备配对**（二维码 + ESP32 HTTP API 示例）、**频道与宏键**（6 宏键可视化编辑实时同步 iPhone）、**系统与权限**（辅助功能检测 + `caffeinate` 防休眠开关）。
- **面向硬件扩展（ESP32 友好）**：全部能力通过标准局域网 `POST /api/cmd` 与 WebSocket 暴露，ESP32 连上同一 Wi-Fi 即可直接复用。

---

## 快速开始 / Quick Start

### 环境要求 / Requirements
- macOS 13+（带 Xcode Command Line Tools，提供 `swiftc`）
- Node.js 18+

### 1. 安装依赖 / Install
```bash
git clone https://github.com/ninozou/mac-ai-remote.git
cd mac-ai-remote
npm install
```

### 2. 编译原生 Swift 辅助工具并生成桌面 App / Build Native Helpers & Desktop App
```bash
npm run build:mac
```
这会在你的桌面生成带定制图标的 **`AI 遥控台.app`**，并编译 `bin/` 下的原生 Swift 工具。

或者直接命令行启动：
```bash
npm start
```

### 3. 授予 macOS 权限（首次运行）
前往 **「系统设置 → 隐私与安全性」**：
- **辅助功能**：勾选 `AI 遥控台`（或运行 `npm start` 的终端应用）
- **录屏与系统录音**（如需使用手机远程截屏预览）：勾选 `AI 遥控台`

### 4. 配置自定义（可选）
首次运行会自动从 `config.example.json` 复制生成 `config.json`，你可以随时修改：
- `port`：监听端口（默认 `3847`）
- `channels`：各 AI 频道的应用名、Chrome Profile 目录（如 `Default` / `Profile 1`）与快捷键
- `prompts`：6 个快捷宏键文案（也可直接在桌面端或手机端可视化编辑）

---

## ESP32 / 局域网 API 示例

```http
POST http://<Mac-LAN-IP>:3847/api/cmd
Content-Type: application/json

{"type": "switch_channel", "channelId": "chatgpt"}
{"type": "action", "action": "next_window"}
{"type": "scroll", "direction": "down"}
{"type": "send_text", "channelId": "antigravity", "text": "继续下一步", "autoSend": true}
```

---

## License

[MIT](./LICENSE)
