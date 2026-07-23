# TypeSafeAgentRpc

> **End-to-End Type Safety between .NET AI Agents and Next.js — without writing a single `JSON.parse` or `any` cast.**

[![License: MIT](https://img.shields.io/badge/License-MIT-violet.svg)](LICENSE)
[![.NET 8](https://img.shields.io/badge/.NET-8.0-512BD4?logo=dotnet)](https://dotnet.microsoft.com)
[![Next.js 14](https://img.shields.io/badge/Next.js-14-000?logo=next.js)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript)](https://www.typescriptlang.org)
[![SignalR](https://img.shields.io/badge/SignalR-WebSocket%20%7C%20SSE%20%7C%20LongPoll-red)](https://learn.microsoft.com/aspnet/core/signalr/introduction)

---

## The Problem

When a .NET AI Agent (using `Microsoft.Extensions.AI`) streams its reasoning to a Next.js frontend over WebSockets, you end up with this nightmare:

```typescript
// ❌ The old way — fragile, zero type safety
ws.onmessage = (e) => {
  const event = JSON.parse(e.data) as any; // 💀
  if (event.type === "tool_call") {
    const args = event.args as { name: string }; // fingers crossed 🤞
  }
};
```

If a C# engineer renames `name` to `username`, TypeScript never finds out — **until production**.

---

## The Solution

TypeSafeAgentRpc makes C# the **single source of truth**. A Roslyn Source Generator reads your `[AgentTool]` attributes at compile time and emits the TypeScript types automatically:

```csharp
// ✅ C# Backend — annotate once
[AgentService]
public class UserService
{
    [AgentTool("Retrieve full user details by ID.")]
    public Task<UserDto?> GetUser(int id, CancellationToken ct = default) { ... }

    [AgentTool("Deactivate a user account.", RequiredRole = "Admin")]
    public Task<DeactivationResultDto> DeactivateUser(int id, string reason, CancellationToken ct = default) { ... }
}
```

```typescript
// ✅ TypeScript Frontend — auto-generated, never touch manually
import { useAgent, parseToolResult } from "@typesafe-agent-rpc/react";

const { currentStreamText, activeToolCalls } = useAgent({ hubUrl: "..." });

// The compiler knows the exact shape of the result — no casting needed
const user = parseToolResult("GetUser", call.resultJson); // → UserDto | null
console.log(user.name);  // ✅ IntelliSense works
console.log(user.phone); // ❌ Compile error — caught before production
```

---

## Architecture

```
┌─────────────────────────────────────┐
│         C# Source of Truth          │
│  [AgentService] UserService.cs      │
│  [AgentTool] GetUser / DeactivateUser│
└──────────────┬──────────────────────┘
               │  Roslyn Source Generator
               │  (runs at dotnet build)
               ▼
┌─────────────────────────────────────┐
│       agent-types.ts  (AUTO)        │
│  UserDto • DeactivateUserArgs       │
│  AgentEvent discriminated union     │
│  ToolResultMap<K> inference         │
└──────────────┬──────────────────────┘
               │  SignalR WebSocket / SSE / Long-Poll
               │  IAsyncEnumerable<AgentEvent> stream
               ▼
┌─────────────────────────────────────┐
│   useAgent() React Hook             │
│  currentStreamText  (string)        │
│  activeToolCalls    (Map<…>)        │
│  sendMessage / stop / reset         │
└─────────────────────────────────────┘
```

### Key Design Decisions

| Decision | Rationale |
|---|---|
| **Discriminated union** for `AgentEvent` | TypeScript exhaustive narrowing — no runtime `instanceof` hacks |
| **`ToolResultMap<K>`** record | Compiler infers return type from tool name string — zero casting |
| **`[EnumeratorCancellation]`** CancellationToken | Browser `AbortController.abort()` → SignalR dispose → C# token fires → HTTP to OpenAI/Anthropic torn down. Zero wasted tokens. |
| **`accessTokenFactory`** (not static header) | WebSocket spec forbids custom headers; token refreshes on every reconnect |
| **String literal discriminants** not numeric enums | Human-readable in DevTools, survives JSON round-trips unchanged |
| **Pure event reducer** (`applyEvent`) | Business logic is unit-testable without a DOM or SignalR mock |

---

## Project Structure

```
typesafeagent/
├── SourceGenerator/
│   ├── TypeSafeAgentRpc.SourceGenerator.csproj ← Roslyn Incremental Generator project
│   └── TypeSafeAgentSourceGenerator.cs         ← Compile-time AST scanner & code generator
├── packages/
│   └── react/
│       ├── package.json                        ← @typesafe-agent-rpc/react package manifest
│       ├── tsconfig.json                       ← Package TypeScript configuration
│       └── src/index.ts                        ← Package entry point & exports
├── poc/
│   ├── backend/
│   │   ├── TypeSafeAgentRpc.csproj     ← ASP.NET Core .NET 8 Web SDK project (inc. MessagePack)
│   │   ├── Program.cs                  ← Web host, JWT SignalR query string auth, MessagePack & Playground
│   │   ├── Attributes/
│   │   │   ├── AgentServiceAttribute.cs← generator trigger
│   │   │   └── AgentToolAttribute.cs   ← method marker + RBAC RequiredRole
│   │   ├── Models/
│   │   │   └── AgentModels.cs          ← DTOs + AgentEvent union (inc. SecurityWarning)
│   │   ├── Services/
│   │   │   ├── UserService.cs          ← ★ C# tool definitions (Get, Deactivate, Create)
│   │   │   ├── ToolRegistryService.cs  ← Reflection engine & RBAC guardrail execution
│   │   │   ├── AgentSessionManager.cs  ← Stateful conversation memory store (threadId)
│   │   │   └── MeaiChatClientFactory.cs← Microsoft.Extensions.AI pipeline factory
│   │   └── Hubs/
│   │       └── AgentHub.cs             ← SignalR streaming hub & security interceptor
│   └── frontend/
│       ├── types/
│       │   └── agent-types.ts          ← ★ TypeScript mirror (inc. SecurityWarning)
│       ├── hooks/
│       │   └── useAgent.ts             ← ★ React hook with performance metrics & RBAC handler
│       └── components/
│           └── AgentDashboard.tsx      ← Enterprise dashboard & Agent Playground (Swagger for Agents)
├── AGENTS.md                                   ← Agent instructions & repository guidelines
├── Real-World Type-Safe Agent RPC Upgrade.md    ← Technical architecture specification report
└── README.md
```

---

## Quickstart (PoC)

### Backend

```bash
cd poc/backend
dotnet run
# Hub available at: http://localhost:5000/agent-hub
# Agent Playground (Swagger for Agents) at: http://localhost:5000/agent-playground
```

### Frontend

```bash
cd poc/frontend
npm install
npm run dev
# Open http://localhost:3000
```

Add to `.env.local`:
```
NEXT_PUBLIC_AGENT_HUB_URL=http://localhost:5000/agent-hub
```

---

## The `useAgent` Hook API

```typescript
const {
  // State
  currentStreamText,  // string       — accumulated streaming text
  activeToolCalls,    // Map<string, ActiveToolCall> (status: pending | completed | failed | security_blocked)
  isStreaming,        // boolean
  connectionStatus,   // "idle" | "connecting" | "connected" | "reconnecting" | "disconnected" | "error"
  lastEventKind,      // AgentEventKind | null
  totalTokens,        // number | null — from StreamCompleted event
  metrics,            // { ttfbMs, totalDurationMs, tokensPerSec } — performance stats
  rawEventLogs,       // AgentEvent[] — raw SignalR event payload log
  error,              // string | null

  // Actions
  sendMessage,        // (prompt: string, threadId?: string) => boolean
  stop,               // () => void — bidirectional cancellation
  reset,              // () => void — clear state + abort
} = useAgent({
  hubUrl: "http://localhost:5000/agent-hub",
  accessTokenFactory: () => getJwt(),  // for JWT auth & SignalR query string handshake
  onCompleted: (tokens, ms) => {},
  onError: (msg) => {},
  onSecurityWarning: (tool, role, reason) => {}, // called on RBAC guardrail interception
});
```

---

## Roadmap

- [x] **Step 1**: Roslyn Source Generator implementation (`SourceGenerator/TypeSafeAgentSourceGenerator.cs`)
- [x] **Step 2**: `Microsoft.Extensions.AI` + `AIFunctionFactory` pipeline integration (`MeaiChatClientFactory.cs`)
- [x] **Step 3**: Source Generator TypeScript mirror (`agent-types.ts`)
- [x] **Step 4**: MessagePack binary protocol serialization for SignalR (`Microsoft.AspNetCore.SignalR.Protocols.MessagePack`)
- [x] **Step 5**: Stateful session/thread memory management (`AgentSessionManager.cs`)
- [x] **Step 6**: RBAC tool-level enforcement middleware & pre-execution guardrails (`ToolRegistryService.cs`)
- [x] **Step 7**: React Hooks with full TypeScript strictness, metrics, & RBAC warning handling (`useAgent.ts`)
- [x] **Step 8**: Agent Playground UI (Swagger for Agents) & OpenAPI Schema Endpoint (`/agent-playground`)
- [x] **Step 9**: NPM package `@typesafe-agent-rpc/react` packaging (`packages/react/`)

---

## License

MIT — use freely, contributions welcome.
