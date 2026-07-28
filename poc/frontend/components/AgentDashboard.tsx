"use client";

// ─── AgentDashboard.tsx ───────────────────────────────────────────────────
//
// Enterprise Dashboard & Agent DevTools Playground for TypeSafeAgentRpc
// Highlights:
//   • End-to-End Type Safety (zero `any` casting, parseToolResult helper)
//   • Tool-Level RBAC Guardrail Interception
//   • Live Performance Metrics (TTFB, Tokens/sec, Latency)
//   • Agent Playground (Swagger for Agents / Schema Inspector)
//   • Multi-Turn Conversation Thread Memory
//   • Raw SignalR Protocol Event Inspector

import React, { useState } from "react";
import { useAgent } from "../hooks/useAgent";
import type { ActiveToolCall } from "../types/agent-types";
import { parseToolResult } from "../types/agent-types";

function generateMockJwt(role: "User" | "Admin"): string {
  const header = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = btoa(
    JSON.stringify({
      sub: "user_demo_123",
      name: role === "Admin" ? "Bob Tran (Admin)" : "Alice Nguyen (User)",
      role: role,
      exp: Math.floor(Date.now() / 1000) + 3600,
    })
  );
  const signature = "demo_sig";
  return `${header}.${payload}.${signature}`;
}

interface ToolCallCardProps {
  call: ActiveToolCall;
}

const STATUS_COLORS: Record<ActiveToolCall["status"], string> = {
  pending:               "bg-amber-500/10 text-amber-300 border-amber-500/30",
  completed:             "bg-emerald-500/10 text-emerald-300 border-emerald-500/30",
  failed:                "bg-rose-500/10 text-rose-300 border-rose-500/30",
  security_blocked:      "bg-orange-500/20 text-orange-200 border-orange-500/40 shadow-lg shadow-orange-950/40",
  awaiting_confirmation: "bg-blue-500/20 text-blue-200 border-blue-500/40 shadow-lg shadow-blue-950/40",
};

function ToolCallCard({ call }: ToolCallCardProps) {
  const colorClass = STATUS_COLORS[call.status];
  let resultDisplay: React.ReactNode = null;

  if (call.status === "completed" && call.resultJson) {
    if (call.toolName === "GetUser") {
      const user = parseToolResult("GetUser", call.resultJson);
      resultDisplay = user ? (
        <div className="grid grid-cols-2 gap-2 text-xs mt-3 p-3 bg-black/40 rounded-lg border border-slate-800">
          <div><span className="text-slate-400">Name:</span> <span className="text-white font-medium">{user.name}</span></div>
          <div><span className="text-slate-400">Email:</span> <span className="text-white font-medium">{user.email}</span></div>
          <div><span className="text-slate-400">Role:</span> <span className="text-violet-300 font-mono">{user.role}</span></div>
          <div><span className="text-slate-400">Status:</span> <span className={user.isActive ? "text-emerald-400 font-medium" : "text-rose-400 font-medium"}>{user.isActive ? "✓ Active" : "✗ Deactivated"}</span></div>
        </div>
      ) : (
        <span className="text-slate-500 text-xs block mt-2">User not found</span>
      );
    } else if (call.toolName === "DeactivateUser") {
      const result = parseToolResult("DeactivateUser", call.resultJson);
      resultDisplay = (
        <div className="grid grid-cols-2 gap-2 text-xs mt-3 p-3 bg-black/40 rounded-lg border border-slate-800">
          <div><span className="text-slate-400">Result:</span> <span className={result.success ? "text-emerald-400 font-medium" : "text-rose-400 font-medium"}>{result.success ? "✓ Success" : "✗ Failed"}</span></div>
          <div><span className="text-slate-400">User ID:</span> <span className="text-white font-mono">{result.userId}</span></div>
          <div className="col-span-2"><span className="text-slate-400">Message:</span> <span className="text-slate-200">{result.message}</span></div>
        </div>
      );
    } else if (call.toolName === "CreateUser") {
      const result = parseToolResult("CreateUser", call.resultJson);
      resultDisplay = (
        <div className="text-xs mt-3 p-3 bg-black/40 rounded-lg border border-slate-800 space-y-1">
          <div className="flex justify-between">
            <span className="text-slate-400">Status:</span>
            <span className={result.success ? "text-emerald-400 font-medium" : "text-rose-400 font-medium"}>{result.success ? "✓ Created" : "✗ Error"}</span>
          </div>
          <p className="text-slate-200">{result.message}</p>
        </div>
      );
    }
  }

  return (
    <div className={`rounded-xl border p-4 mb-3 ${colorClass} transition-all duration-300 backdrop-blur-md`}>
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <span className="text-lg">
            {call.status === "pending"               ? "⚙️" :
             call.status === "completed"             ? "✅" :
             call.status === "security_blocked"      ? "🛡️" :
             call.status === "awaiting_confirmation" ? "🙋" : "❌"}
          </span>
          <span className="font-mono font-bold text-sm text-white">{call.toolName}</span>
        </div>
        <div className="flex items-center gap-2">
          {call.durationMs !== undefined && (
            <span className="text-xs font-mono opacity-60">{call.durationMs}ms</span>
          )}
          <span className={`text-xs px-2.5 py-0.5 rounded-full font-semibold border capitalize tracking-wider ${
            call.status === "security_blocked" ? "bg-orange-500/30 text-orange-200 border-orange-400/50 animate-pulse" :
            call.status === "awaiting_confirmation" ? "bg-blue-500/30 text-blue-200 border-blue-400/50 animate-pulse" : "bg-black/30 border-current"
          }`}>
            {call.status === "security_blocked" ? "RBAC Blocked" : call.status === "awaiting_confirmation" ? "Awaiting Approval" : call.status}
          </span>
        </div>
      </div>

      {call.status === "security_blocked" && (
        <div className="mt-2 p-3 bg-orange-950/60 border border-orange-500/50 rounded-lg text-xs text-orange-200 space-y-1">
          <div className="font-semibold flex items-center gap-1.5 text-orange-300">
            <span>⚠️ RBAC Security Guardrail Triggered</span>
          </div>
          <p>{call.errorMessage}</p>
          <p className="text-[11px] opacity-80">Required Role: <code className="bg-orange-900/60 px-1 py-0.5 rounded text-orange-100 font-mono">{call.requiredRole}</code></p>
        </div>
      )}

      {call.status === "awaiting_confirmation" && (
        <div className="mt-2 p-3 bg-blue-950/60 border border-blue-500/50 rounded-lg text-xs text-blue-200 space-y-1">
          <div className="font-semibold flex items-center gap-1.5 text-blue-300">
            <span>🙋 Human-in-the-Loop Confirmation Required</span>
          </div>
          <p>{call.errorMessage ?? "This action requires manual confirmation before execution."}</p>
        </div>
      )}

      <details className="text-xs mt-2">
        <summary className="cursor-pointer text-slate-400 hover:text-slate-200 transition font-mono">
          🔍 Inspect Tool Arguments (argsJson)
        </summary>
        <pre className="mt-1.5 p-2.5 bg-black/60 rounded-lg overflow-x-auto text-slate-300 font-mono text-[11px] border border-slate-800">
          {JSON.stringify(JSON.parse(call.argsJson) as unknown, null, 2)}
        </pre>
      </details>

      {resultDisplay}

      {call.status === "failed" && call.errorMessage && (
        <p className="text-xs text-rose-400 mt-2 font-mono bg-rose-950/40 p-2 rounded border border-rose-900/50">
          {call.errorMessage}
        </p>
      )}
    </div>
  );
}

type ConnectionStatus = ReturnType<typeof useAgent>["connectionStatus"];

const CONNECTION_DOT: Record<ConnectionStatus, string> = {
  idle:          "bg-slate-500",
  connecting:    "bg-amber-400 animate-pulse",
  connected:     "bg-emerald-400 shadow-sm shadow-emerald-400/50",
  reconnecting:  "bg-orange-400 animate-pulse",
  disconnected:  "bg-rose-500",
  error:         "bg-rose-600 animate-pulse",
};

// ── Registered Tool Schemas for Agent Playground (Swagger for Agents) ──────
const AGENT_PLAYGROUND_TOOLS = [
  {
    name: "GetUser",
    description: "Retrieve full user details by their numeric ID. Returns null if not found.",
    role: "Public (None)",
    params: [{ name: "id", type: "number", required: true }],
  },
  {
    name: "DeactivateUser",
    description: "Deactivate a user account by ID. Must provide a business reason for audit logging.",
    role: "Admin",
    params: [
      { name: "id", type: "number", required: true },
      { name: "reason", type: "string", required: true },
    ],
  },
  {
    name: "CreateUser",
    description: "Create a new user profile with name, email, and system role.",
    role: "Admin",
    params: [
      { name: "name", type: "string", required: true },
      { name: "email", type: "string", required: true },
      { name: "role", type: "string", required: true },
    ],
  },
];

export default function AgentDashboard() {
  const [prompt, setPrompt] = useState("");
  const [userRole, setUserRole] = useState<"User" | "Admin">("User");
  const [activeTab, setActiveTab] = useState<"console" | "playground">("console");
  const [threadId] = useState(() => "session-" + Math.floor(Math.random() * 10000));

  const {
    currentStreamText,
    activeToolCalls,
    isStreaming,
    totalTokens,
    metrics,
    rawEventLogs,
    error,
    connectionStatus,
    lastEventKind,
    sendMessage,
    stop,
    reset,
  } = useAgent({
    hubUrl: process.env.NEXT_PUBLIC_AGENT_HUB_URL ?? "http://localhost:5000/agent-hub",
    accessTokenFactory: () => generateMockJwt(userRole),
    onCompleted: (tokens) => console.log(`[Agent] Stream done. ${tokens} tokens used.`),
    onError:     (msg)    => console.error("[Agent] Error:", msg),
    onSecurityWarning: (tool, role, reason) =>
      console.warn(`[Agent Security] Intercepted tool call '${tool}'. Required role: '${role}'. Reason: ${reason}`),
  });

  const toolCallList = Array.from(activeToolCalls.values());

  function handleSend(customPrompt?: string) {
    const textToSend = customPrompt ?? prompt;
    if (!textToSend.trim()) return;
    const sent = sendMessage(textToSend, threadId);
    if (sent && !customPrompt) setPrompt("");
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans p-4 sm:p-8">
      <div className="max-w-4xl mx-auto space-y-6">

        {/* ── Header Bar ── */}
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 rounded-2xl bg-gradient-to-r from-slate-900 via-slate-900/90 to-slate-950 border border-slate-800 shadow-2xl backdrop-blur-xl">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-2xl">🛡️</span>
              <h1 className="text-2xl font-extrabold bg-gradient-to-r from-violet-400 via-cyan-400 to-emerald-400 bg-clip-text text-transparent">
                TypeSafeAgentRpc
              </h1>
            </div>
            <p className="text-slate-400 text-xs mt-1 font-mono">
              Thread Session ID: <code className="text-violet-300">{threadId}</code>
            </p>
          </div>

          <div className="flex items-center gap-3">
            {/* View Tab Switcher */}
            <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs font-semibold">
              <button
                onClick={() => setActiveTab("console")}
                className={`px-3 py-1.5 rounded-lg transition ${activeTab === "console" ? "bg-violet-600 text-white" : "text-slate-400 hover:text-white"}`}
              >
                🖥️ Agent Console
              </button>
              <button
                onClick={() => setActiveTab("playground")}
                className={`px-3 py-1.5 rounded-lg transition ${activeTab === "playground" ? "bg-violet-600 text-white" : "text-slate-400 hover:text-white"}`}
              >
                🛠️ Agent Playground
              </button>
            </div>

            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-900 border border-slate-800">
              <span className={`w-2.5 h-2.5 rounded-full ${CONNECTION_DOT[connectionStatus]}`} />
              <span className="text-xs font-mono text-slate-300 capitalize">{connectionStatus}</span>
            </div>
          </div>
        </header>

        {/* ── Main Tab 1: Agent Console ── */}
        {activeTab === "console" && (
          <>
            {/* Performance Metrics Bar */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 text-center">
                <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider block">TTFB</span>
                <span className="text-sm font-mono font-bold text-cyan-400">
                  {metrics.ttfbMs !== null ? `${metrics.ttfbMs}ms` : "—"}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 text-center">
                <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider block">Total Tokens</span>
                <span className="text-sm font-mono font-bold text-violet-400">
                  {totalTokens !== null ? totalTokens : "—"}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 text-center">
                <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider block">Tokens / Sec</span>
                <span className="text-sm font-mono font-bold text-emerald-400">
                  {metrics.tokensPerSec !== null ? metrics.tokensPerSec : "—"}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 text-center">
                <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider block">Duration</span>
                <span className="text-sm font-mono font-bold text-amber-400">
                  {metrics.totalDurationMs !== null ? `${metrics.totalDurationMs}ms` : "—"}
                </span>
              </div>
            </div>

            {/* RBAC Role Simulator */}
            <section className="p-4 rounded-xl bg-slate-900/80 border border-violet-900/40 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-bold uppercase tracking-widest text-violet-400 flex items-center gap-1">
                    <span>🔐</span> Interactive RBAC Role Simulator
                  </span>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Switch user identity to test backend tool guardrails in real-time.
                  </p>
                </div>

                <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800 self-start sm:self-auto">
                  <button
                    onClick={() => setUserRole("User")}
                    className={`px-4 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                      userRole === "User"
                        ? "bg-violet-600 text-white shadow-md shadow-violet-600/30"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    Standard User (Role: User)
                  </button>
                  <button
                    onClick={() => setUserRole("Admin")}
                    className={`px-4 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                      userRole === "Admin"
                        ? "bg-emerald-600 text-white shadow-md shadow-emerald-600/30"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    System Admin (Role: Admin)
                  </button>
                </div>
              </div>
            </section>

            {/* Quick Presets */}
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="text-slate-500 font-semibold self-center mr-1">Presets:</span>
              <button
                onClick={() => handleSend("Get user details for user 1")}
                disabled={isStreaming}
                className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 hover:border-slate-700 text-slate-300 hover:text-white transition disabled:opacity-40"
              >
                👤 Get User 1
              </button>
              <button
                onClick={() => handleSend("What is my name and role?")}
                disabled={isStreaming}
                className="px-3 py-1.5 rounded-lg bg-slate-900 border border-cyan-900/50 hover:border-cyan-700 text-cyan-200 transition disabled:opacity-40"
              >
                🧠 Multi-Turn Memory Recall
              </button>
              <button
                onClick={() => handleSend("Deactivate user 1 account due to policy violation")}
                disabled={isStreaming}
                className="px-3 py-1.5 rounded-lg bg-slate-900 border border-amber-900/50 hover:border-amber-700 text-amber-200 transition disabled:opacity-40"
              >
                🚫 Deactivate User 1 (Admin Only)
              </button>
              <button
                onClick={() => handleSend("Create a new user named David Kim with email david@example.com")}
                disabled={isStreaming}
                className="px-3 py-1.5 rounded-lg bg-slate-900 border border-emerald-900/50 hover:border-emerald-700 text-emerald-200 transition disabled:opacity-40"
              >
                ➕ Create User (Admin Only)
              </button>
            </div>

            {/* Input Bar */}
            <div className="flex gap-3">
              <input
                id="prompt-input"
                value={prompt}
                onChange={e => setPrompt(e.target.value)}
                onKeyDown={e => e.key === "Enter" && !e.shiftKey && handleSend()}
                disabled={isStreaming}
                placeholder="Ask the agent... (e.g. 'Deactivate user 1' or 'What is my name?')"
                className="flex-1 rounded-xl bg-slate-900 border border-slate-800 px-4 py-3.5 text-sm text-slate-100
                           focus:outline-none focus:ring-2 focus:ring-violet-500/50 disabled:opacity-40
                           placeholder-slate-500 transition shadow-inner font-sans"
              />
              {isStreaming ? (
                <button
                  id="stop-btn"
                  onClick={stop}
                  className="px-5 py-3.5 rounded-xl bg-rose-600/20 border border-rose-500/40 text-rose-300
                             hover:bg-rose-600/30 transition text-sm font-semibold flex items-center gap-1.5 shadow-lg"
                >
                  <span>⏹</span> Stop
                </button>
              ) : (
                <button
                  id="send-btn"
                  onClick={() => handleSend()}
                  disabled={!prompt.trim()}
                  className="px-6 py-3.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 transition
                             text-sm font-semibold text-white disabled:opacity-40 shadow-lg shadow-violet-600/20"
                >
                  Send ↵
                </button>
              )}
              <button
                id="reset-btn"
                onClick={reset}
                className="px-4 py-3.5 rounded-xl bg-slate-900 border border-slate-800
                           hover:bg-slate-800 transition text-sm text-slate-400 hover:text-slate-200"
                title="Clear Conversation"
              >
                ↺
              </button>
            </div>

            {/* Active Tool Executions */}
            {toolCallList.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-widest text-slate-400">
                      Active Tool Executions
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-mono border border-slate-700">
                      {toolCallList.length}
                    </span>
                  </div>
                  {lastEventKind && (
                    <span className="text-xs text-violet-400 font-mono">
                      last: {lastEventKind}
                    </span>
                  )}
                </div>
                {toolCallList.map(call => (
                  <ToolCallCard key={call.callId} call={call} />
                ))}
              </section>
            )}

            {/* Stream Text Output */}
            {(currentStreamText || isStreaming) && (
              <section className="rounded-2xl bg-slate-900/90 border border-slate-800 p-6 shadow-xl backdrop-blur-xl">
                <div className="flex items-center justify-between mb-3 border-b border-slate-800/80 pb-3">
                  <span className="text-xs font-bold uppercase tracking-widest text-slate-400 flex items-center gap-1.5">
                    <span>🤖</span> Agent Response Stream
                  </span>
                </div>
                <p className="text-slate-200 text-sm leading-relaxed whitespace-pre-wrap font-sans">
                  {currentStreamText}
                  {isStreaming && (
                    <span className="inline-block w-2 h-4 ml-1 bg-violet-400 animate-pulse rounded-sm align-middle" />
                  )}
                </p>
              </section>
            )}

            {/* SignalR Event Inspector */}
            {rawEventLogs.length > 0 && (
              <details className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 text-xs">
                <summary className="cursor-pointer text-slate-400 hover:text-slate-200 font-mono font-semibold flex items-center gap-2">
                  <span>📡</span> Inspect Raw SignalR Protocol Event Stream ({rawEventLogs.length} events)
                </summary>
                <pre className="mt-3 p-3 bg-black/80 rounded-lg overflow-x-auto text-emerald-400 font-mono text-[11px] max-h-60">
                  {JSON.stringify(rawEventLogs, null, 2)}
                </pre>
              </details>
            )}
          </>
        )}

        {/* ── Main Tab 2: Agent Playground (Swagger for Agents) ── */}
        {activeTab === "playground" && (
          <section className="p-6 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-6">
            <div>
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-bold text-white flex items-center gap-2">
                  <span>🛠️</span> Agent Playground (Swagger for Agents)
                </h2>
                <a
                  href="http://localhost:5000/agent-playground"
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-violet-400 hover:underline font-mono flex items-center gap-1"
                >
                  <span>🔗 GET /agent-playground API</span>
                </a>
              </div>
              <p className="text-slate-400 text-xs mt-1">
                Inspect registered C# tools, JSON Schemas, parameter specifications, and RBAC requirements.
              </p>
            </div>

            <div className="space-y-4">
              {AGENT_PLAYGROUND_TOOLS.map(tool => (
                <div key={tool.name} className="p-4 rounded-xl bg-black/50 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-violet-300 text-base">{tool.name}</span>
                    <span className={`text-xs px-2.5 py-0.5 rounded-full font-semibold border ${
                      tool.role === "Admin" ? "bg-amber-950/60 text-amber-300 border-amber-800" : "bg-emerald-950/60 text-emerald-300 border-emerald-800"
                    }`}>
                      Role: {tool.role}
                    </span>
                  </div>
                  <p className="text-slate-300 text-xs">{tool.description}</p>

                  <div className="mt-3">
                    <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                      Parameters Spec:
                    </span>
                    <div className="grid sm:grid-cols-2 gap-2 text-xs">
                      {tool.params.map(p => (
                        <div key={p.name} className="p-2 bg-slate-900 rounded border border-slate-800 flex justify-between font-mono">
                          <span className="text-cyan-300">{p.name}: <span className="text-slate-400">{p.type}</span></span>
                          <span className="text-slate-500 text-[11px]">{p.required ? "required" : "optional"}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* ── System Error ── */}
        {error && (
          <div className="rounded-xl bg-rose-950/60 border border-rose-800 p-4 text-rose-200 text-sm flex items-center gap-2 shadow-lg">
            <span>⚠️</span> <span>{error}</span>
          </div>
        )}

      </div>
    </div>
  );
}
