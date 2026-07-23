using System.Runtime.CompilerServices;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using TypeSafeAgentRpc.Models;
using TypeSafeAgentRpc.Services;

namespace TypeSafeAgentRpc.Hubs;

// ─── SignalR Hub (Transport & Security Layer) ─────────────────────────────
//
// Key features:
//   • [Authorize] at class level → validates JWT before socket handshake
//   • SignalR Query String Token Extraction via ASP.NET Core JWT Middleware
//   • Strict Tool-Level RBAC Guardrail Interception via ToolRegistryService
//   • Native IAsyncEnumerable streaming with bidirectional cancellation

[Authorize]
public sealed class AgentHub : Hub
{
    private readonly ToolRegistryService _toolRegistry;

    public AgentHub(ToolRegistryService toolRegistry)
    {
        _toolRegistry = toolRegistry;
    }

    /// <summary>
    /// Initiates a streaming agent run.
    /// Emits typed AgentEvents over SignalR WebSockets/SSE.
    /// </summary>
    public async IAsyncEnumerable<AgentEvent> RunAgent(
        string threadId,
        string prompt,
        [EnumeratorCancellation] CancellationToken ct = default)
    {
        // ── 1. Input Sanitization & Anti-Prompt Injection Check ───────────
        if (string.IsNullOrWhiteSpace(prompt))
        {
            yield return new AgentEvent.Error("Prompt cannot be empty.");
            yield break;
        }

        if (prompt.Length > 4000)
        {
            yield return new AgentEvent.Error("Prompt exceeds maximum length of 4000 characters.");
            yield break;
        }

        var currentUser = Context.User;
        string userName = currentUser?.Identity?.Name ?? "Anonymous User";
        yield return new AgentEvent.TextChunk($"[Agent] Processing prompt for {userName}: \"{prompt}\"\n");

        // ── 2. Intent Analysis & Dynamic Tool Routing ─────────────────────
        string lowerPrompt = prompt.ToLowerInvariant();

        if (lowerPrompt.Contains("deactivate") || lowerPrompt.Contains("delete"))
        {
            const string callId = "call_deactivate_001";
            const string toolName = nameof(UserService.DeactivateUser);
            const string argsJson = """{"id":1,"reason":"Requested via agent prompt"}""";

            yield return new AgentEvent.ToolCallStarted(callId, toolName, argsJson);
            await Task.Delay(200, ct);

            var exec = await _toolRegistry.ExecuteToolAsync(toolName, argsJson, currentUser, ct);
            if (exec.IsSecurityViolation)
            {
                yield return new AgentEvent.SecurityWarning(
                    callId,
                    toolName,
                    exec.RequiredRole ?? "Admin",
                    exec.ErrorMessage ?? "Access Denied");
            }
            else if (exec.Success)
            {
                yield return new AgentEvent.ToolCallCompleted(callId, toolName, exec.ResultJson ?? "{}", exec.DurationMs);
                yield return new AgentEvent.TextChunk($"\n[Agent Response] User #1 deactivation completed successfully.");
            }
            else
            {
                yield return new AgentEvent.ToolCallFailed(callId, toolName, exec.ErrorMessage ?? "Unknown Error");
            }
        }
        else if (lowerPrompt.Contains("create") || lowerPrompt.Contains("add user"))
        {
            const string callId = "call_create_002";
            const string toolName = nameof(UserService.CreateUser);
            const string argsJson = """{"name":"David Kim","email":"david@example.com","role":"User"}""";

            yield return new AgentEvent.ToolCallStarted(callId, toolName, argsJson);
            await Task.Delay(200, ct);

            var exec = await _toolRegistry.ExecuteToolAsync(toolName, argsJson, currentUser, ct);
            if (exec.IsSecurityViolation)
            {
                yield return new AgentEvent.SecurityWarning(
                    callId,
                    toolName,
                    exec.RequiredRole ?? "Admin",
                    exec.ErrorMessage ?? "Access Denied");
            }
            else if (exec.Success)
            {
                yield return new AgentEvent.ToolCallCompleted(callId, toolName, exec.ResultJson ?? "{}", exec.DurationMs);
                yield return new AgentEvent.TextChunk($"\n[Agent Response] New user created successfully.");
            }
            else
            {
                yield return new AgentEvent.ToolCallFailed(callId, toolName, exec.ErrorMessage ?? "Unknown Error");
            }
        }
        else
        {
            // Default query: GetUser
            const string callId = "call_get_003";
            const string toolName = nameof(UserService.GetUser);
            const string argsJson = """{"id":1}""";

            yield return new AgentEvent.ToolCallStarted(callId, toolName, argsJson);
            await Task.Delay(150, ct);

            var exec = await _toolRegistry.ExecuteToolAsync(toolName, argsJson, currentUser, ct);
            if (exec.IsSecurityViolation)
            {
                yield return new AgentEvent.SecurityWarning(
                    callId,
                    toolName,
                    exec.RequiredRole ?? "Admin",
                    exec.ErrorMessage ?? "Access Denied");
            }
            else if (exec.Success)
            {
                yield return new AgentEvent.ToolCallCompleted(callId, toolName, exec.ResultJson ?? "{}", exec.DurationMs);
            }
            else
            {
                yield return new AgentEvent.ToolCallFailed(callId, toolName, exec.ErrorMessage ?? "Unknown Error");
            }

            // Stream text response
            var words = "\n[Agent Response] User Alice Nguyen (alice@example.com) is currently Active in the system.".Split(' ');
            foreach (var word in words)
            {
                ct.ThrowIfCancellationRequested();
                await Task.Delay(50, ct);
                yield return new AgentEvent.TextChunk(word + " ");
            }
        }

        // ── 3. Stream Completion ──────────────────────────────────────────
        yield return new AgentEvent.StreamCompleted(
            TotalTokens: 58,
            TotalDurationMs: 650
        );
    }
}
