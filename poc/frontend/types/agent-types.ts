// ============================================================
//  AUTO-GENERATED — DO NOT EDIT MANUALLY
//
//  Source: TypeSafeAgentRpc.SourceGenerator
//  Version: 0.2.0 (Security Hardened)
//  Generated at: 2026-07-23T11:00:00Z
//
//  This file is the TypeScript mirror of the C# source-of-truth.
//  Any change to the C# attributes/models triggers a regeneration
//  of this file at compile time via Roslyn Source Generators.
// ============================================================

export type DateTimeString = string;
export type GuidString = string;

// ────────────────────────────────────────────────────────────
// § 1. DTOs (mirrors of C# records in Models/AgentModels.cs)
// ────────────────────────────────────────────────────────────

/** Mirror of C# record UserDto */
export interface UserDto {
  readonly id: number;
  readonly name: string;
  readonly email: string;
  readonly role: string;
  readonly isActive: boolean;
  readonly createdAt: DateTimeString;
}

/** Mirror of C# record DeactivationResultDto */
export interface DeactivationResultDto {
  readonly success: boolean;
  readonly message: string;
  readonly userId: number;
  readonly deactivatedAt: DateTimeString;
}

/** Mirror of C# record CreateUserResultDto */
export interface CreateUserResultDto {
  readonly success: boolean;
  readonly message: string;
  readonly user: UserDto | null;
}

// ────────────────────────────────────────────────────────────
// § 2. Tool Argument Interfaces
// ────────────────────────────────────────────────────────────

/** Arguments for UserService.GetUser */
export interface GetUserArgs {
  readonly id: number;
}

/** Arguments for UserService.DeactivateUser */
export interface DeactivateUserArgs {
  readonly id: number;
  readonly reason: string;
}

/** Arguments for UserService.CreateUser */
export interface CreateUserArgs {
  readonly name: string;
  readonly email: string;
  readonly role: string;
}

// ────────────────────────────────────────────────────────────
// § 3. Tool Result Map (Type-Safe Dispatcher)
// ────────────────────────────────────────────────────────────

export interface ToolResultMap {
  GetUser: UserDto | null;
  DeactivateUser: DeactivationResultDto;
  CreateUser: CreateUserResultDto;
}

export type ToolName = keyof ToolResultMap;

// ────────────────────────────────────────────────────────────
// § 4. AgentEvent Discriminated Union (with Security Guardrails)
// ────────────────────────────────────────────────────────────

export type AgentEventKind =
  | "TextChunk"
  | "ToolCallStarted"
  | "ToolCallCompleted"
  | "ToolCallFailed"
  | "StreamCompleted"
  | "Error"
  | "SecurityWarning"
  | "ToolCallRequiresConfirmation";

export interface TextChunkEvent {
  readonly kind: "TextChunk";
  readonly delta: string;
}

export interface ToolCallStartedEvent {
  readonly kind: "ToolCallStarted";
  readonly callId: string;
  readonly toolName: ToolName;
  readonly argsJson: string;
}

export interface ToolCallCompletedEvent {
  readonly kind: "ToolCallCompleted";
  readonly callId: string;
  readonly toolName: ToolName;
  readonly resultJson: string;
  readonly durationMs: number;
}

export interface ToolCallFailedEvent {
  readonly kind: "ToolCallFailed";
  readonly callId: string;
  readonly toolName: ToolName;
  readonly errorMessage: string;
}

export interface StreamCompletedEvent {
  readonly kind: "StreamCompleted";
  readonly totalTokens: number;
  readonly totalDurationMs: number;
}

export interface ErrorEvent {
  readonly kind: "Error";
  readonly message: string;
  readonly stackTrace?: string;
}

export interface SecurityWarningEvent {
  readonly kind: "SecurityWarning";
  readonly callId: string;
  readonly toolName: ToolName;
  readonly requiredRole: string;
  readonly reason: string;
}

export interface ToolCallRequiresConfirmationEvent {
  readonly kind: "ToolCallRequiresConfirmation";
  readonly callId: string;
  readonly toolName: ToolName;
  readonly argsJson: string;
  readonly reason: string;
}

export type AgentEvent =
  | TextChunkEvent
  | ToolCallStartedEvent
  | ToolCallCompletedEvent
  | ToolCallFailedEvent
  | StreamCompletedEvent
  | ErrorEvent
  | SecurityWarningEvent
  | ToolCallRequiresConfirmationEvent;

// ────────────────────────────────────────────────────────────
// § 5. Type-Safe Result Parser
// ────────────────────────────────────────────────────────────

export function parseToolResult<K extends ToolName>(
  toolName: K,
  resultJson: string
): ToolResultMap[K] {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  return JSON.parse(resultJson) as ToolResultMap[K];
}

// ────────────────────────────────────────────────────────────
// § 6. Active Tool Call State (UI Helper)
// ────────────────────────────────────────────────────────────

export type ActiveToolCallStatus =
  | "pending"
  | "completed"
  | "failed"
  | "security_blocked"
  | "awaiting_confirmation";

export interface ActiveToolCall {
  readonly callId: string;
  readonly toolName: ToolName;
  readonly argsJson: string;
  status: ActiveToolCallStatus;
  resultJson?: string;
  errorMessage?: string;
  requiredRole?: string;
  durationMs?: number;
}
