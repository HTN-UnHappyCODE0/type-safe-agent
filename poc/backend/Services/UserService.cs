using TypeSafeAgentRpc.Attributes;
using TypeSafeAgentRpc.Models;

namespace TypeSafeAgentRpc.Services;

// ─── C# Agent Tool Definitions ────────────────────────────────────────────
//
// This class is the "Source of Truth" for the tool system.
//   • [AgentService]  → marks service for tool registration and scanning
//   • [AgentTool]     → defines description and RBAC RequiredRole
//   • Thread-safe store for PoC demonstration

[AgentService]
public sealed class UserService
{
    private static readonly Dictionary<int, UserDto> _users = new()
    {
        [1] = new(1, "Alice Nguyen",   "alice@example.com",  "User",  IsActive: true,  "2024-01-15T08:00:00Z"),
        [2] = new(2, "Bob Tran",       "bob@example.com",    "Admin", IsActive: true,  "2024-03-22T10:30:00Z"),
        [3] = new(3, "Charlie Le",     "charlie@example.com","User",  IsActive: false, "2023-11-01T14:00:00Z"),
    };

    private static int _nextId = 4;
    private static readonly object _lock = new();

    /// <summary>
    /// Retrieves a user by ID. Public tool (no role required).
    /// </summary>
    [AgentTool("Retrieve full user details by their numeric ID. Returns null if not found.")]
    public Task<UserDto?> GetUser(
        int id,
        CancellationToken ct = default)
    {
        ct.ThrowIfCancellationRequested();

        lock (_lock)
        {
            _users.TryGetValue(id, out var user);
            return Task.FromResult(user);
        }
    }

    /// <summary>
    /// Deactivates a user. Admin-only tool.
    /// </summary>
    [AgentTool(
        "Deactivate a user account by ID. Must provide a business reason for audit logging.",
        RequiredRole = "Admin")]
    public Task<DeactivationResultDto> DeactivateUser(
        int    id,
        string reason,
        CancellationToken ct = default)
    {
        ct.ThrowIfCancellationRequested();

        lock (_lock)
        {
            if (!_users.TryGetValue(id, out var user))
            {
                return Task.FromResult(new DeactivationResultDto(
                    Success:       false,
                    Message:       $"User {id} not found.",
                    UserId:        id,
                    DeactivatedAt: string.Empty));
            }

            _users[id] = user with { IsActive = false };

            return Task.FromResult(new DeactivationResultDto(
                Success:       true,
                Message:       $"User {id} ({user.Name}) deactivated. Reason: {reason}",
                UserId:        id,
                DeactivatedAt: DateTime.UtcNow.ToString("o")));
        }
    }

    /// <summary>
    /// Creates a new user. Admin-only tool.
    /// </summary>
    [AgentTool(
        "Create a new user profile with name, email, and system role.",
        RequiredRole = "Admin")]
    public Task<CreateUserResultDto> CreateUser(
        string name,
        string email,
        string role,
        CancellationToken ct = default)
    {
        ct.ThrowIfCancellationRequested();

        if (string.IsNullOrWhiteSpace(name) || string.IsNullOrWhiteSpace(email))
        {
            return Task.FromResult(new CreateUserResultDto(
                Success: false,
                Message: "Name and Email are required.",
                User:    null));
        }

        lock (_lock)
        {
            var newUser = new UserDto(
                Id:        _nextId++,
                Name:      name,
                Email:     email,
                Role:      string.IsNullOrWhiteSpace(role) ? "User" : role,
                IsActive:  true,
                CreatedAt: DateTime.UtcNow.ToString("o")
            );

            _users[newUser.Id] = newUser;

            return Task.FromResult(new CreateUserResultDto(
                Success: true,
                Message: $"User '{name}' created successfully with ID {newUser.Id}.",
                User:    newUser));
        }
    }
}
