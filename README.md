# AllInOne Messenger

All your messaging apps in one place. WhatsApp, Google Chat, Slack, Telegram, Discord, Messenger, and more — with AI-powered features via Ollama.

## Features

- **Unified inbox** — Switch between WhatsApp, Slack, Telegram, Discord, Google Chat, and Messenger from a single sidebar
- **Native notifications** — Intercepted from each service, shown as macOS native notifications with unread badges
- **AI Assistant (Ollama)** — Summarize conversations, get smart reply suggestions, and search through chats using a local LLM
- **Custom services** — Add any web-based service by URL
- **System tray** — Runs in background with dock badge showing total unread count
- **Dark theme** — Clean, modern UI inspired by Arc browser

## Prerequisites

- [Node.js](https://nodejs.org/) 18+
- [Ollama](https://ollama.ai/) (for AI features) — install and run locally

### Install an Ollama model

```bash
ollama pull llama3.2
```

## Getting Started

```bash
# Install dependencies
npm install

# Run in development mode
npm run dev

# Build for production
npm run build

# Package as .dmg (macOS)
npm run package
```

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Cmd+1` through `Cmd+9` | Switch between services |
| `Cmd+Shift+A` | Toggle AI panel |
| `Cmd+,` | Open settings |

## Architecture

- **Electron** — Desktop shell with webview management
- **React + Tailwind CSS** — Sidebar, settings, and AI panel UI
- **WebViews** — Each messaging service runs in its own isolated webview with persistent sessions
- **Ollama** — Local LLM for summarization, smart replies, and search (no cloud API, fully private)

## Project Structure

```
src/
  main/           # Electron main process (window, tray, IPC, Ollama)
  preload/        # Bridge between main and renderer
  renderer/       # React app (sidebar, webviews, AI panel, settings)
```

## License

MIT
