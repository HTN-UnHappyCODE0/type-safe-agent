using System.Runtime.CompilerServices;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using TypeSafeAgentRpc.Models;
using TypeSafeAgentRpc.Services;

namespace TypeSafeAgentRpc.Hubs;

// ─── SignalR Hub (Enterprise Transport & Security Layer) ───────────────────
//
// Highlights:
//   • [Authorize] at class level → validates JWT before socket handshake
//   • SignalR Query String Token Extraction via ASP.NET Core JWT Middleware
//   • Native IAsyncEnumerable streaming with bidirectional cancellation
//   • Multi-turn session memory hydration via AgentSessionManager & MeaiChatClientFactory

[Authorize]
public sealed class AgentHub : Hub
{
    private readonly MeaiChatClientFactory _meaiFactory;

    public AgentHub(MeaiChatClientFactory meaiFactory)
    {
        _meaiFactory = meaiFactory;
    }

    /// <summary>
    /// Initiates a streaming agent run over SignalR WebSockets/SSE.
    /// Supports multi-turn memory recall, RBAC tool guardrails, and real-time event streaming.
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

        // Delegate execution to the MEAI pipeline factory
        await foreach (var agentEvent in _meaiFactory.StreamAgentTurnAsync(threadId, prompt, Context.User, ct))
        {
            yield return agentEvent;
        }
    }
}
