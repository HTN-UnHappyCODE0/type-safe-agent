# AGENTS.md — Repository Guidance for AI Agents & Developers

Welcome to **TypeSafeAgentRpc**! This document provides instructions for AI Coding Agents and Human Developers working on this codebase.

---

## 🚀 Project Overview

**TypeSafeAgentRpc** is an enterprise-grade End-to-End Type-Safe Agent RPC framework connecting **.NET 8 AI Agents** (`Microsoft.Extensions.AI`) with **Next.js 14 & React** over SignalR WebSockets/SSE with zero manual `JSON.parse` or `any` casting.

### Core Architecture Pillars

1. **Source of Truth in C#**: Tool interfaces, DTOs, and event hierarchies are declared in C# using attributes (`[AgentService]`, `[AgentTool]`).
2. **Roslyn Source Generator (`SourceGenerator/`)**: Scans C# AST at compile-time (`dotnet build`) to emit type-safe TypeScript declarations (`agent-types.ts`).
3. **Microsoft.Extensions.AI (MEAI) Integration**: Uses `IChatClient` and `MeaiChatClientFactory` for LLM pipeline orchestration and multi-turn session memory hydration (`AgentSessionManager`).
4. **Tool-Level RBAC & Security Guardrails**: `ToolRegistryService` pre-validates user role claims against `[AgentTool(RequiredRole = "...")]` *before* invoking C# logic, returning `SecurityWarning` events if unauthorized.
5. **Bidirectional Cancellation**: Browser `AbortController.abort()` disposes SignalR stream -> triggers `[EnumeratorCancellation] CancellationToken` -> tears down LLM HTTP connection instantly.
6. **Binary Serialization & DevTools**: MessagePack SignalR binary protocol support (`.AddMessagePackProtocol()`), performance metrics tracking (TTFB, tokens/sec), and Agent DevTools Playground (`/agent-playground`).

---

## 📂 Repository Structure

```
typesafeagent/
├── SourceGenerator/
│   ├── TypeSafeAgentRpc.SourceGenerator.csproj ← Roslyn Incremental Generator (netstandard2.0)
│   └── TypeSafeAgentSourceGenerator.cs         ← Incremental generator scanner
├── packages/
│   └── react/
│       ├── package.json                        ← @typesafe-agent-rpc/react package manifest
│       ├── tsconfig.json                       ← TypeScript config for react package
│       └── src/index.ts                        ← Public package exports
├── poc/
│   ├── backend/
│   │   ├── TypeSafeAgentRpc.csproj             ← ASP.NET Core .NET 8 Web SDK project (inc. MessagePack)
│   │   ├── Program.cs                          ← Web host, JWT query string auth & Playground mapping
│   │   ├── Attributes/
│   │   │   ├── AgentServiceAttribute.cs        ← Service marker attribute
│   │   │   └── AgentToolAttribute.cs           ← Tool method marker attribute (+ RBAC RequiredRole)
│   │   ├── Models/
│   │   │   └── AgentModels.cs                  ← DTO records & AgentEvent discriminated union
│   │   ├── Services/
│   │   │   ├── UserService.cs                  ← C# Tool implementations (GetUser, DeactivateUser, CreateUser)
│   │   │   ├── ToolRegistryService.cs          ← Reflection & RBAC guardrail engine
│   │   │   ├── AgentSessionManager.cs          ← Stateful conversation thread memory store
│   │   │   └── MeaiChatClientFactory.cs        ← MEAI pipeline factory & streaming manager
│   │   └── Hubs/
│   │       └── AgentHub.cs                     ← SignalR streaming hub & security interceptor
│   └── frontend/
│       ├── types/
│       │   └── agent-types.ts                  ← Auto-generated TypeScript mirror
│       ├── hooks/
│       │   └── useAgent.ts                     ← React hook with metrics & RBAC warning handler
│       └── components/
│           └── AgentDashboard.tsx              ← Dashboard & Agent Playground (Swagger for Agents)
├── AGENTS.md                                   ← Agent instructions & repository guidelines
├── Real-World Type-Safe Agent RPC Upgrade.md    ← Technical architecture specification report
└── README.md                                   ← Master documentation & quickstart guide
```

---

## 🛠️ Build & Verification Commands

### 1. Backend Build (.NET 8)
```bash
cd poc/backend
dotnet build
dotnet run
```
* API Host: `http://localhost:5000`
* SignalR Hub: `http://localhost:5000/agent-hub`
* Agent Playground: `http://localhost:5000/agent-playground`

### 2. Source Generator Build
```bash
cd SourceGenerator
dotnet build
```

### 3. Frontend Build & Type Check (Next.js 14)
```bash
cd poc/frontend
npm install
npm run dev
# Type check without emitting files:
npx tsc --noEmit
```

### 4. NPM Package Build (`@typesafe-agent-rpc/react`)
```bash
cd packages/react
npx -p typescript tsc
```

---

## 🔒 Security & Code Standards

- **Zero `any` in TypeScript**: Always use `parseToolResult<K>()` or narrow via `event.kind === "..."`.
- **Pre-execution RBAC**: Ensure any new tools requiring permissions set `[AgentTool(..., RequiredRole = "RoleName")]`.
- **Exception Sanitization**: Never leak raw C# exception stack traces over the SignalR event stream.
- **Input Limits**: Enforce prompt input sanitization (max 4000 chars) to prevent prompt injection.
