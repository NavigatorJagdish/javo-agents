# Javo Agents

[![Open Javo Website](https://img.shields.io/badge/OPEN_JAVO_WEBSITE-00C8FF?style=for-the-badge&logo=googlechrome&logoColor=white)](https://navigatorjagdish.github.io/javo-agents/)

**[🌐 Open Javo Website](https://navigatorjagdish.github.io/javo-agents/)** · [🚀 GitHub Pages Setup](apps/website/GITHUB_PAGES.md) · [View Website Source](https://github.com/NavigatorJagdish/javo-agents/tree/main/apps/website) · [Website Documentation](https://github.com/NavigatorJagdish/javo-agents/tree/main/docs)

> **GitHub Pages deployment succeeded:** [Open Javo Website](https://navigatorjagdish.github.io/javo-agents/) · [Successful GitHub Actions run](https://github.com/NavigatorJagdish/javo-agents/actions/runs/43461141799). GitHub reports that the site was published; if the link temporarily does not load, retry after GitHub Pages propagation.

Local-first, privacy-preserving multi-agent automation platform for creators, social growth, and personal workflows.

## Architecture

- **Local Runtime (`services/local-runtime/`)**: Python FastAPI backend with SQLite async persistence, APScheduler job recovery, Privacy Firewall, multi-provider AI Router (Ollama / Gemini / OpenAI-compatible), and 29 specialized agents coordinated by `MasterAgent`.
- **Dashboard (`apps/dashboard/`)**: React + TypeScript + Tailwind CSS desktop dashboard with visual node-based workflow editor.
- **Desktop Shell (`apps/windows/`)**: Electron wrapper for Windows with system tray controls and emergency stop.
- **Mobile Companion (`apps/android/`)**: Android companion app with secure device pairing.

## Install the development preview

The [Windows source setup](https://navigatorjagdish.github.io/javo-agents/download/#windows-setup) builds the latest desktop preview from `rebuild/runtime-foundation`. The desktop app starts the runtime on the local computer. Use the [Android build and pairing guide](https://github.com/NavigatorJagdish/javo-agents/blob/rebuild/runtime-foundation/docs/ANDROID_WORKSPACE_TEST.md) for the USB test app.

## Cloud preview (Northflank)

The root `Dockerfile` packages the runtime and dashboard as one password-protected
service. See [Northflank deployment](docs/setup/NORTHFLANK_DEPLOY.md) for free-plan
checks, required secrets, persistent storage, and the application's current
execution limitations. Cloud hosting does not include a local AI model.

## Key Features

- **29 Specialist Agents + Master Orchestrator**: Content creation, scheduling, growth analysis, compliance, security guarding, memory, and device sync.
- **Privacy Firewall**: Automatic PII/secret classification and egress blocking before any request reaches cloud AI providers.
- **Zero-Cost Local AI First**: Seamless Ollama integration with automatic fallback and budget guardrails for cloud APIs.
- **Encrypted Backups & Credential Vault**: Fernet symmetric encryption for tokens and `.jbackup` archives.
- **Persistent Scheduler**: APScheduler with SQLite job store and missed-job reconciliation on restart.

## Running Tests

```bash
cd services/local-runtime
pytest ../../tests
```

## License

MIT License — see [LICENSE](LICENSE).
