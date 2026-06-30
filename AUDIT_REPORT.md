# Phase 1: Full Platform Audit Report
**Project:** Omniv2 -> Production-Grade AI Platform
**Role:** Acting CTO / Principal Architect / Security Lead
**Date:** 2026-06-30

## Executive Summary
An exhaustive audit of the Omniv2 repository has revealed critical architectural, security, and structural deficiencies that prevent the platform from operating at a production grade. The most severe issues involve broken file structures preventing builds, monolith anti-patterns in both the frontend and backend, and critical Remote Code Execution (RCE) vulnerabilities. 

To compete with Replit, Bolt, and V0, the platform must undergo a structural refactor, severe security hardening, and modular decomposition before new features are introduced.

---

## 1. Architecture & Source Code

### Issue 1.1: Broken Project Structure & Build Pipeline
* **Severity:** Critical
* **Root Cause:** Client entry points (`main.tsx`, `types.ts`) are placed in the repository root. Core UI files (`App.tsx`, `lib/utils.ts`, `lib/firebase.ts`) were incorrectly placed in `src/server/`. `index.html` expects `/src/main.tsx`. The TypeScript compiler is failing with `TS2307` (Cannot find module) across 15+ import boundaries.
* **Recommendation:** Enforce strict separation of concerns. Create `src/client/` and `src/server/` boundaries. Move React logic back to the client directory. Update Vite and TS configs to match.
* **Estimated Effort:** 1-2 hours (High priority)

### Issue 1.2: Monolithic Backend (`server.ts`)
* **Severity:** High
* **Root Cause:** `server.ts` is nearly 800 lines long. It handles static file serving, AI orchestration, terminal emulation, deployment requests, and file system operations within a single file. Violates Single Responsibility Principle.
* **Recommendation:** Decompose into distinct Express routers (`/api/files`, `/api/terminal`, `/api/ai`), middleware layers (error handling, auth), and dedicated services (`TerminalService`, `WorkspaceService`).
* **Estimated Effort:** 3-4 hours

### Issue 1.3: Bloated Client State Management
* **Severity:** High
* **Root Cause:** Based on import graphs, `App.tsx` acts as a God Object, handling everything from Firebase authentication and Firestore syncing to terminal UI and markdown rendering. 
* **Recommendation:** Abstract state into context providers (e.g., `WorkspaceContext`, `TerminalContext`) or use a global state manager (Zustand). Move data fetching into custom hooks (`useWorkspace`, `useAIStream`).
* **Estimated Effort:** 4-5 hours

---

## 2. Security

### Issue 2.1: Arbitrary Remote Code Execution (RCE) Vulnerability
* **Severity:** Critical
* **Root Cause:** `POST /api/terminal/run` and `POST /api/install-package` accept unsanitized raw strings (e.g., `{ command: string }`) and pass them directly to `child_process.exec()`. A malicious user can pass `rm -rf /` or open a reverse shell.
* **Recommendation:** If arbitrary commands are required (a la Replit), the execution layer MUST be sandboxed (using constrained pty/tty environments, dropping privileges, or utilizing isolated containers/VMs). For now, implement strict command allow-listing, bash sanitization, and execution timeout constraints.
* **Estimated Effort:** 5-7 hours

### Issue 2.2: Hardcoded Secrets & Missing Validation
* **Severity:** High
* **Root Cause:** `process.env.GEMINI_API_KEY || "dummy-key"` fallback mechanisms expose the system to unexpected failures in production. Firebase configuration errors are swallowed or ignored.
* **Recommendation:** Implement a strict environment variable validation layer at startup using `Zod`. Fail the server boot immediately if required credentials are not present.
* **Estimated Effort:** 1 hour

---

## 3. DevOps, Build System & Tests

### Issue 3.1: Absence of CI/CD & Automated Testing
* **Severity:** High
* **Root Cause:** No `.github/workflows` exist. No testing framework is installed. A platform of this complexity cannot be safely iterated upon without regression testing for the AI output parsers and file system operators.
* **Recommendation:** Install `Vitest` and add unit tests for file path sanitization, AI chunk parsing, and orchestrator state logic. Add a basic GitHub Action for Linting and Type Checking.
* **Estimated Effort:** 3-4 hours

### Issue 3.2: Inefficient Production Bundling
* **Severity:** Medium
* **Root Cause:** `esbuild` is used to compile `server.ts` into a CommonJS bundle, but the current structure lacks proper tree-shaking for backend dependencies, which can bloat cold start times in serverless/container environments.
* **Recommendation:** Abstract the server bundle configuration into a dedicated script and ensure `external` packages are correctly marked for Node environments.
* **Estimated Effort:** 1 hour

---

## Next Steps (Proposed Roadmap)

**Phase 2: Structural Foundation & Fixes**
1. Re-architect directory structure (`src/client`, `src/server`, `src/shared`).
2. Fix broken Vite/TypeScript builds and path aliases.
3. Establish proper environment validation (`Zod`).

**Phase 3: Backend Decomposition & Security Hardening**
1. Split `server.ts` into routes and controllers.
2. Secure the `exec` endpoints against RCE.
3. Implement standard error handling middleware.

**Phase 4: Client Refactoring**
1. Decompose `App.tsx`.
2. Implement robust state management.
3. Improve terminal and editor UI responsiveness.

**Phase 5: Production Readiness**
1. Add Vitest suite.
2. Finalize AI Multi-Agent logic.
3. Performance optimization and deploy.
