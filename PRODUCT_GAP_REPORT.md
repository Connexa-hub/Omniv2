# Phase 2: Product Gap Report
**Project:** Omniv2 -> Production-Grade AI Platform
**Date:** 2026-06-30

## 1. What Exists
- **Multi-Provider AI Orchestration:** Support for Google (Gemini), Anthropic, OpenAI, Groq, Mistral, etc.
- **Project Structure:** Basic Vite + React frontend with an Express backend for orchestrating API requests.
- **Authentication & Database:** Firebase Auth and Firestore integration.
- **Terminal Emulator (UI):** Frontend component to display command execution logs.
- **Basic UI Components:** Tailwind based UI including file trees, modals, and chat interfaces.

## 2. What is Partially Implemented
- **Workspace/File Execution System:** Files can be saved and edited via `/api/files/write`, but it writes to the host filesystem directly, leading to race conditions and a lack of isolation.
- **Command Execution:** The `/api/terminal/run` endpoint exists but uses `child_process.exec()` without sandboxing, isolation, or a persistent pseudo-terminal (PTY).
- **Deployment Flow:** A deployment modal exists, but the backend implementation for actual external deployments (Vercel/Netlify) is incomplete.
- **Agent Mesh (Multi-Agent):** Basic routing exists but lacks comprehensive agent-to-agent delegation, self-correction, or deep research loops.

## 3. What is Missing
- **Containerized Sandboxing:** No isolated environments for user workspaces (e.g., Docker or Firecracker microVMs).
- **Persistent PTY:** No real-time interactive terminal (like node-pty) for running dev servers, REPLs, or package managers interactively.
- **LSP / Code Intelligence:** No language server integration (autocomplete, go-to-definition, real-time diagnostics) in the code editor.
- **Automated Testing & CI/CD:** Zero tests exist.
- **Preview / Dev Server Proxying:** No proper reverse proxy setup to expose user dev servers securely to the preview iframe.
- **Secret Management:** User API keys are stored in Firestore without proper encryption-at-rest strategies other than default DB encryption.
- **Real-time Collaboration:** No Operational Transformation (OT) or CRDTs for multiplayer editing.

## 4. What Blocks Production Readiness
- **Critical Security Flaws:** The ability for any user to execute arbitrary commands on the host machine via the backend `exec` endpoints.
- **Monolithic Architecture:** High coupling in `server.ts` and `App.tsx` makes the system fragile and hard to scale.
- **Lack of Test Coverage:** A single regression could break the entire file generation or parsing logic.
- **State Management:** Over-reliance on React `useState` and `useRef` for complex, asynchronous AI generation and file synchronization states.

## 5. What Blocks Replit-Level Functionality
- **Lack of Ephemeral VMs:** Replit spins up a dedicated container/VM per workspace. Omniv2 currently runs everything on the host Node server.
- **Interactive Terminal & File Watcher:** Users cannot interactively stop/start processes (`Ctrl+C`), answer prompts in the terminal, or see file changes sync in real-time.
- **In-Browser IDE Features:** Missing advanced editor features (LSP, debugging, extensions).
- **Universal Dev Server URL:** Replit provides unique URLs per workspace to preview apps. Omniv2 lacks a dynamic proxy router.
