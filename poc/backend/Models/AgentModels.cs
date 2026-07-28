// DTOs — these are the input/output contracts for tools.
// The Source Generator will transpile these records into TypeScript interfaces.

namespace TypeSafeAgentRpc.Models;

// ─── Input / Output Records ────────────────────────────────────────────────

/// <summary>Returned by GetUser. Generator → TypeScript: UserDto</summary>
public record UserDto(
    int    Id,
    string Name,
    string Email,
    string Role,
    bool   IsActive,
    string CreatedAt   // C# DateTime → TS string (ISO 8601)
);

/// <summary>Returned by DeactivateUser. Generator → TypeScript: DeactivationResultDto</summary>
public record DeactivationResultDto(
    bool   Success,
    string Message,
    int    UserId,
    string DeactivatedAt
);

/// <summary>Returned by CreateUser. Generator → TypeScript: CreateUserResultDto</summary>
public record CreateUserResultDto(
    bool     Success,
    string   Message,
    UserDto? User
);

// ─── Agent Event Discriminated Union ──────────────────────────────────────
// This is the core streaming payload. Every event pushed via SignalR
// conforms to ONE of the variants below. The generator turns this into
// a TypeScript discriminated union (AgentEvent) so the frontend can do
// exhaustive switch/narrowing without casting.

public enum AgentEventKind
{
    TextChunk,          // partial text streaming
    ToolCallStarted,    // LLM decided to invoke a tool
    ToolCallCompleted,  // tool returned a result
    ToolCallFailed,     // tool threw an exception
    StreamCompleted,    // full turn is done
    Error,              // system-level error
    SecurityWarning,    // RBAC security guardrail interception
    ToolCallRequiresConfirmation // Human-in-the-Loop approval required
}

public record AgentEvent(AgentEventKind Kind)
{
    public sealed record TextChunk(string Delta) : AgentEvent(AgentEventKind.TextChunk);

    public sealed record ToolCallStarted(
        string CallId,
        string ToolName,
        string ArgsJson
    ) : AgentEvent(AgentEventKind.ToolCallStarted);

    public sealed record ToolCallCompleted(
        string CallId,
        string ToolName,
        string ResultJson,
        long   DurationMs
    ) : AgentEvent(AgentEventKind.ToolCallCompleted);

    public sealed record ToolCallFailed(
        string CallId,
        string ToolName,
        string ErrorMessage
    ) : AgentEvent(AgentEventKind.ToolCallFailed);

    public sealed record StreamCompleted(
        int  TotalTokens,
        long TotalDurationMs
    ) : AgentEvent(AgentEventKind.StreamCompleted);

    public sealed record Error(
        string  Message,
        string? StackTrace = null
    ) : AgentEvent(AgentEventKind.Error);

    public sealed record SecurityWarning(
        string CallId,
        string ToolName,
        string RequiredRole,
        string Reason
    ) : AgentEvent(AgentEventKind.SecurityWarning);

    public sealed record ToolCallRequiresConfirmation(
        string CallId,
        string ToolName,
        string ArgsJson,
        string Reason
    ) : AgentEvent(AgentEventKind.ToolCallRequiresConfirmation);
}
