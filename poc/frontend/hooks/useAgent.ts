"use client";

// ─── useAgent.ts ──────────────────────────────────────────────────────────
//
// PRIMARY DESIGN GOALS:
//   1. Zero `any` — TypeScript strict mode throughout
//   2. Bidirectional cancellation — browser AbortController ↔ C# CancellationToken
//   3. Transparent reconnection — SignalR handles WebSocket → SSE → Long-Poll
//   4. Security Guardrails — handles SecurityWarning RBAC blocks seamlessly
//   5. DX first — minimal surface area for consumers, maximal type inference

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ActiveToolCall,
  AgentEvent,
  AgentEventKind,
} from "../types/agent-types";

// ────────────────────────────────────────────────────────────
// § 1. Public API types for the hook
// ────────────────────────────────────────────────────────────

export type ConnectionStatus =
  | "idle"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "disconnected"
  | "error";

export interface AgentHookState {
  currentStreamText: string;
  activeToolCalls: Map<string, ActiveToolCall>;
  lastEventKind: AgentEventKind | null;
  isStreaming: boolean;
  totalTokens: number | null;
  error: string | null;
  connectionStatus: ConnectionStatus;
}

export interface UseAgentOptions {
  hubUrl: string;
  accessTokenFactory?: () => string | Promise<string>;
  onCompleted?: (totalTokens: number, totalDurationMs: number) => void;
  onError?: (message: string) => void;
  onSecurityWarning?: (toolName: string, requiredRole: string, reason: string) => void;
}

export interface UseAgentReturn extends AgentHookState {
  sendMessage: (prompt: string, threadId?: string) => boolean;
  stop: () => void;
  reset: () => void;
}

// ────────────────────────────────────────────────────────────
// § 2. Initial state factory
// ────────────────────────────────────────────────────────────

function makeInitialState(): AgentHookState {
  return {
    currentStreamText: "",
    activeToolCalls:   new Map<string, ActiveToolCall>(),
    lastEventKind:     null,
    isStreaming:       false,
    totalTokens:       null,
    error:             null,
    connectionStatus:  "idle",
  };
}

// ────────────────────────────────────────────────────────────
// § 3. Pure Event Reducer (with Security Warning Support)
// ────────────────────────────────────────────────────────────

function applyEvent(
  prev: AgentHookState,
  event: AgentEvent
): AgentHookState {
  const toolCalls = new Map(prev.activeToolCalls);

  switch (event.kind) {
    case "TextChunk":
      return {
        ...prev,
        currentStreamText: prev.currentStreamText + event.delta,
        lastEventKind:     event.kind,
      };

    case "ToolCallStarted":
      toolCalls.set(event.callId, {
        callId:   event.callId,
        toolName: event.toolName,
        argsJson: event.argsJson,
        status:   "pending",
      });
      return { ...prev, activeToolCalls: toolCalls, lastEventKind: event.kind };

    case "ToolCallCompleted": {
      const existing = toolCalls.get(event.callId);
      if (existing) {
        toolCalls.set(event.callId, {
          ...existing,
          status:     "completed",
          resultJson: event.resultJson,
          durationMs: event.durationMs,
        });
      }
      return { ...prev, activeToolCalls: toolCalls, lastEventKind: event.kind };
    }

    case "ToolCallFailed": {
      const existing = toolCalls.get(event.callId);
      if (existing) {
        toolCalls.set(event.callId, {
          ...existing,
          status:       "failed",
          errorMessage: event.errorMessage,
        });
      }
      return { ...prev, activeToolCalls: toolCalls, lastEventKind: event.kind };
    }

    case "SecurityWarning": {
      const existing = toolCalls.get(event.callId);
      if (existing) {
        toolCalls.set(event.callId, {
          ...existing,
          status:       "security_blocked",
          errorMessage: event.reason,
          requiredRole: event.requiredRole,
        });
      }
      return { ...prev, activeToolCalls: toolCalls, lastEventKind: event.kind };
    }

    case "StreamCompleted":
      return {
        ...prev,
        isStreaming:   false,
        totalTokens:   event.totalTokens,
        lastEventKind: event.kind,
      };

    case "Error":
      return {
        ...prev,
        isStreaming:   false,
        error:         event.message,
        lastEventKind: event.kind,
      };
  }
}

// ────────────────────────────────────────────────────────────
// § 4. The Hook Implementation
// ────────────────────────────────────────────────────────────

export function useAgent({
  hubUrl,
  accessTokenFactory,
  onCompleted,
  onError,
  onSecurityWarning,
}: UseAgentOptions): UseAgentReturn {

  const [state, setState] = useState<AgentHookState>(makeInitialState);

  const connectionRef   = useRef<import("@microsoft/signalr").HubConnection | null>(null);
  const abortRef        = useRef<AbortController | null>(null);

  const ensureConnection = useCallback(async () => {
    if (
      connectionRef.current &&
      connectionRef.current.state === "Connected"
    ) {
      return connectionRef.current;
    }

    const signalR = await import("@microsoft/signalr");

    const conn = new signalR.HubConnectionBuilder()
      .withUrl(hubUrl, {
        ...(accessTokenFactory && { accessTokenFactory }),
      })
      .withAutomaticReconnect()
      .configureLogging(signalR.LogLevel.Warning)
      .build();

    conn.onreconnecting(() =>
      setState(s => ({ ...s, connectionStatus: "reconnecting" }))
    );
    conn.onreconnected(() =>
      setState(s => ({ ...s, connectionStatus: "connected" }))
    );
    conn.onclose(() =>
      setState(s => ({ ...s, connectionStatus: "disconnected" }))
    );

    setState(s => ({ ...s, connectionStatus: "connecting" }));
    await conn.start();
    setState(s => ({ ...s, connectionStatus: "connected" }));

    connectionRef.current = conn;
    return conn;
  }, [hubUrl, accessTokenFactory]);

  const sendMessage = useCallback(
    (prompt: string, threadId = crypto.randomUUID()): boolean => {
      if (state.isStreaming) return false;

      setState(s => ({
        ...s,
        currentStreamText: "",
        isStreaming:       true,
        error:             null,
        lastEventKind:     null,
        totalTokens:       null,
      }));

      const abortController = new AbortController();
      abortRef.current = abortController;

      void (async () => {
        try {
          const conn = await ensureConnection();

          const subscription = conn.stream<AgentEvent>(
            "RunAgent",
            threadId,
            prompt
          ).subscribe({
            next: (event) => {
              setState(s => applyEvent(s, event));

              if (event.kind === "StreamCompleted") {
                onCompleted?.(event.totalTokens, event.totalDurationMs);
              }
              if (event.kind === "Error") {
                onError?.(event.message);
              }
              if (event.kind === "SecurityWarning") {
                onSecurityWarning?.(event.toolName, event.requiredRole, event.reason);
              }
            },
            error: (err: unknown) => {
              const message = err instanceof Error ? err.message : "Stream error";
              setState(s => ({ ...s, isStreaming: false, error: message }));
              onError?.(message);
            },
            complete: () => {
              setState(s => ({ ...s, isStreaming: false }));
            },
          });

          abortController.signal.addEventListener("abort", () => {
            subscription.dispose();
            setState(s => ({ ...s, isStreaming: false }));
          });
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : "Connection error";
          setState(s => ({
            ...s,
            isStreaming:      false,
            error:            message,
            connectionStatus: "error",
          }));
          onError?.(message);
        }
      })();

      return true;
    },
    [state.isStreaming, ensureConnection, onCompleted, onError, onSecurityWarning]
  );

  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setState(makeInitialState);
  }, []);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      void connectionRef.current?.stop();
    };
  }, []);

  return { ...state, sendMessage, stop, reset };
}
