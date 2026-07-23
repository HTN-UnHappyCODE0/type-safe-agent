using System.Collections.Concurrent;
using TypeSafeAgentRpc.Models;

namespace TypeSafeAgentRpc.Services;

public sealed record ChatMessageHistoryItem(
    string Role,       // "user" | "assistant" | "system" | "tool"
    string Content,
    string? ToolName = null,
    string? ToolCallId = null,
    string Timestamp = ""
);

/// <summary>
/// Stateful Conversation Context Store.
/// Maintains thread conversation history indexed by threadId in memory / Redis.
/// Eliminates the need for the client to send full chat history on every turn.
/// </summary>
public sealed class AgentSessionManager
{
    private readonly ConcurrentDictionary<string, List<ChatMessageHistoryItem>> _sessions = new();

    public List<ChatMessageHistoryItem> GetOrCreateSession(string threadId)
    {
        return _sessions.GetOrAdd(threadId, _ => new List<ChatMessageHistoryItem>
        {
            new("system", "You are an intelligent, type-safe AI Agent assistant capable of running tools securely.", Timestamp: DateTime.UtcNow.ToString("o"))
        });
    }

    public void AddUserMessage(string threadId, string prompt)
    {
        var session = GetOrCreateSession(threadId);
        lock (session)
        {
            session.Add(new("user", prompt, Timestamp: DateTime.UtcNow.ToString("o")));
        }
    }

    public void AddAssistantMessage(string threadId, string content)
    {
        var session = GetOrCreateSession(threadId);
        lock (session)
        {
            session.Add(new("assistant", content, Timestamp: DateTime.UtcNow.ToString("o")));
        }
    }

    public void AddToolResult(string threadId, string toolName, string toolCallId, string resultJson)
    {
        var session = GetOrCreateSession(threadId);
        lock (session)
        {
            session.Add(new("tool", resultJson, ToolName: toolName, ToolCallId: toolCallId, Timestamp: DateTime.UtcNow.ToString("o")));
        }
    }

    public IReadOnlyList<ChatMessageHistoryItem> GetHistory(string threadId)
    {
        var session = GetOrCreateSession(threadId);
        lock (session)
        {
            return session.ToList();
        }
    }

    public void ClearSession(string threadId)
    {
        _sessions.TryRemove(threadId, out _);
    }
}
