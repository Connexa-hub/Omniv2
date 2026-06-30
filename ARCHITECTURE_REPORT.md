# Phase 4: Architectural Blueprint Report
**Project:** OmniCore -> Production-Grade Autonomous Engineering Platform
**Role:** Principal Software Architect
**Date:** 2026-06-30

## 1. Executive Architecture Summary

OmniCore is structured as an advanced, high-performance, full-stack AI platform designed to rival Replit, Lovable, and V0. The system leverages a decoupled three-tier architectural layout:

1. **Aesthetic UI Layer (Client-Side React SPA):** A responsive, beautiful dashboard integrating a file tree explorer, Monaco-based/custom text editor, interactive real-time terminal stream, live application preview panel, and a multi-agent status log monitor.
2. **Cognitive Orchestration Layer (Express API & Orchestrator):** A Node server hosting the core cognitive pipeline. This layer routes user intents, maintains the codebase dependency graph (`SourceGraph`), and streams AI reasoning.
3. **Execution Sandbox & AI Mesh Layer (WorkspaceGuard & ProviderRouter):** A secure execution frame that prevents path traversal, filters RCE command injection, and blends multiple AI providers (Gemini, Anthropic, Groq) dynamically with self-correcting logic.

---

## 2. Structural Topology

```mermaid
graph TD
    User([User Browser]) <--> |WebSocket / REST| Express[Express Server: 3000]
    
    subgraph Frontend [React SPA Client]
        UI[IDE UI Core] <--> State[Workspace/Chat State]
        UI --> Editor[File Editor Panel]
        UI --> Preview[Live Iframe Preview]
        UI --> Terminal[Interactive PTY Terminal]
        UI --> AgentLog[Multi-Agent Step Log]
    end
    
    subgraph Backend [Express Node Server]
        Express <--> CoreRouter[API Router]
        CoreRouter <--> |Orchestrator Mode| AgentEngine[Multi-Agent Orchestrator]
        CoreRouter <--> |File Operations| Guard[WorkspaceGuard File System]
        CoreRouter <--> |Execution Operations| CMD[ContainerManager Command Sandbox]
        
        AgentEngine <--> Brain[OmniBrain Central Cognitive Engine]
        Brain <--> Source[SourceGraph Codebase Analyzer]
        Brain <--> Providers[AI Provider Router]
    end
    
    subgraph External_APIs [AI Mesh Network]
        Providers <--> |Vertex/Gemini API| Gemini[Gemini 1.5/2.0 Models]
        Providers <--> |Claude API| Anthropic[Claude 3.5 Sonnet]
        Providers <--> |Groq/Llama API| Groq[Groq LLaMA Inference]
    end
    
    Express <--> |Sync| Firestore[(Firebase Firestore DB)]
    Express <--> |OAuth| Auth[Firebase Authentication]
```

---

## 3. Core Architectural Subsystems

### 3.1. The Cognitive Engine (`src/server/brain.ts`)
The cognitive processor (**OmniBrain**) acts as the sovereign decision-maker of the application. 
- **Context Injection:** When an interaction begins, it parses the entire workspace using the `SourceGraph` analyzer, injecting file hierarchies and code dependencies directly into the LLM system prompts.
- **Provider Router (`src/server/providers/`):** Blends top-tier LLMs into a unified "AI Mesh". If a provider fails or experiences rate-limiting, the router automatically fails over to the next healthiest model.
- **XML Tag Streaming:** Emits responses using distinct structural tags (`<thought>`, `<step>`, `<file path="...">`, `<command>`, `<suggestion>`) which are parsed token-by-token at runtime, enabling instant file updates and background command execution.

### 3.2. Multi-Agent Orchestrator (`src/server/orchestrator.ts`)
When the user switches to the `agent` (Builder) mode, the system launches an autonomous workflow:
1. **The Planner (`omni-planner`):** Translates the user's requirements (e.g., "Build an Uber clone") into a structured plan and database schema.
2. **The Coder (`omni-coder`):** Iteratively generates the code structure file-by-file inside the sandbox.
3. **The Reviewer (`omni-reviewer`):** Runs static checks, syntax validation, and verification loops. If errors are caught, it automatically triggers a self-correction prompt back to the Coder.

### 3.3. Secure Execution Sandbox (`src/server/lib/`)
To protect against system-compromise or user-initiated self-destruction:
- **`WorkspaceGuard`:** Normalizes all file paths and enforces path isolation. Any attempt to write or read files outside the designated project directory (e.g., `../etc/passwd`) immediately throws a `Security Violation`.
- **`ContainerManager`:** Validates and sanitizes terminal inputs against blacklisted commands (such as `rm -rf /`, raw background socket binds, or privilege escalation tools), permitting safe package installations and build scripts.
- **`RuntimeManager`:** Automatically identifies the framework of the workspace (React, Node, Python, HTML/CSS) and starts appropriate server configurations seamlessly.

---

## 4. Production Design Paradigms

### 4.1. Theme-Aware Bottom Drawer Panels
To replace visual clutter and intrusive standard modals, OmniCore employs **Sliding Bottom Sheets**:
- Designed to slide in fluidly from the bottom of the viewport using `motion/react` spring transitions.
- Fully responsive, adjusting width and spacing elegantly from desktop displays to mobile screens.
- Completely integrated with Tailwind’s dark mode (`dark:bg-[#0F0F0F]`), featuring a touch-accessible pill handle, cohesive margins, and high-contrast styling.

### 4.2. Local Persistence & Firestore
User chats, project states, and custom provider API keys are bound to Firebase. Workspace code structures are saved securely to the platform’s localized storage, which are then packaged and synced automatically.
