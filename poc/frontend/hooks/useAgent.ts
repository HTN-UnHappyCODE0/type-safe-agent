"use client";

// ─── useAgent.ts ──────────────────────────────────────────────────────────
//
// PRIMARY DESIGN GOALS:
//   1. Zero `any` — TypeScript strict mode throughout
//   2. Bidirectional cancellation — browser AbortController ↔ C# CancellationToken
//   3. Transparent reconnection — SignalR handles WebSocket → SSE → Long-Poll
//   4. Security Guardrails — handles SecurityWarning RBAC blocks seamlessly
//   5. Performance Metrics — tracks TTFB, Total Duration, and Tokens per Second
//   6. Stateful Thread Context — maintains threadId across multi-turn turns

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ActiveToolCall,
  AgentEvent,
  AgentEventKind,
} from "../types/agent-types";

export type ConnectionStatus =
  | "idle"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "disconnected"
  | "error";

export interface StreamMetricsState {
  ttfbMs: number | null;
  totalDurationMs: number | null;
  tokensPerSec: number | null;
}

export interface AgentHookState {
  currentStreamText: string;
  activeToolCalls: Map<string, ActiveToolCall>;
  lastEventKind: AgentEventKind | null;
  isStreaming: boolean;
  totalTokens: number | null;
  metrics: StreamMetricsState;
  error: string | null;
  connectionStatus: ConnectionStatus;
  rawEventLogs: AgentEvent[];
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

function makeInitialState(): AgentHookState {
  return {
    currentStreamText: "",
    activeToolCalls:   new Map<string, ActiveToolCall>(),
    lastEventKind:     null,
    isStreaming:       false,
    totalTokens:       null,
    metrics:           { ttfbMs: null, totalDurationMs: null, tokensPerSec: null },
    error:             null,
    connectionStatus:  "idle",
    rawEventLogs:      [],
  };
}

function applyEvent(
  prev: AgentHookState,
  event: AgentEvent,
  startTimeMs: number
): AgentHookState {
  const toolCalls = new Map(prev.activeToolCalls);
  const now = performance.now();
  const rawLogs = [...prev.rawEventLogs, event];

  let ttfb = prev.metrics.ttfbMs;
  if (ttfb === null && (event.kind === "TextChunk" || event.kind === "ToolCallStarted")) {
    ttfb = Math.round(now - startTimeMs);
  }

  switch (event.kind) {
    case "TextChunk":
      return {
        ...prev,
        currentStreamText: prev.currentStreamText + event.delta,
        lastEventKind:     event.kind,
        rawEventLogs:      rawLogs,
        metrics:           { ...prev.metrics, ttfbMs: ttfb },
      };

    case "ToolCallStarted":
      toolCalls.set(event.callId, {
        callId:   event.callId,
        toolName: event.toolName,
        argsJson: event.argsJson,
        status:   "pending",
      });
      return { ...prev, activeToolCalls: toolCalls, lastEventKind: event.kind, rawEventLogs: rawLogs, metrics: { ...prev.metrics, ttfbMs: ttfb } };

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
      return { ...prev, activeToolCalls: toolCalls, lastEventKind: event.kind, rawEventLogs: rawLogs };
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
      return { ...prev, activeToolCalls: toolCalls, lastEventKind: event.kind, rawEventLogs: rawLogs };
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
      return { ...prev, activeToolCalls: toolCalls, lastEventKind: event.kind, rawEventLogs: rawLogs };
    }

    case "ToolCallRequiresConfirmation": {
      toolCalls.set(event.callId, {
        callId:       event.callId,
        toolName:     event.toolName,
        argsJson:     event.argsJson,
        status:       "awaiting_confirmation",
        errorMessage: event.reason,
      });
      return { ...prev, activeToolCalls: toolCalls, lastEventKind: event.kind, rawEventLogs: rawLogs };
    }

    case "StreamCompleted": {
      const totalDurationMs = event.totalDurationMs;
      const tokensPerSec = totalDurationMs > 0
        ? Math.round((event.totalTokens / (totalDurationMs / 1000)) * 10) / 10
        : 0;

      return {
        ...prev,
        isStreaming:   false,
        totalTokens:   event.totalTokens,
        lastEventKind: event.kind,
        rawEventLogs:  rawLogs,
        metrics: {
          ttfbMs: ttfb ?? Math.round(now - startTimeMs),
          totalDurationMs: totalDurationMs,
          tokensPerSec: tokensPerSec,
        },
      };
    }

    case "Error":
      return {
        ...prev,
        isStreaming:   false,
        error:         event.message,
        lastEventKind: event.kind,
        rawEventLogs:  rawLogs,
      };
  }
}

export function useAgent({
  hubUrl,
  accessTokenFactory,
  onCompleted,
  onError,
  onSecurityWarning,
}: UseAgentOptions): UseAgentReturn {

  const [state, setState] = useState<AgentHookState>(makeInitialState);

  const connectionRef  = useRef<import("@microsoft/signalr").HubConnection | null>(null);
  const abortRef       = useRef<AbortController | null>(null);
  const startTimeRef   = useRef<number>(0);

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
    (prompt: string, threadId = "default-session"): boolean => {
      if (state.isStreaming) return false;

      startTimeRef.current = performance.now();

      setState(s => ({
        ...s,
        currentStreamText: "",
        isStreaming:       true,
        error:             null,
        lastEventKind:     null,
        totalTokens:       null,
        rawEventLogs:      [],
        metrics:           { ttfbMs: null, totalDurationMs: null, tokensPerSec: null },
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
              setState(s => applyEvent(s, event, startTimeRef.current));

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
