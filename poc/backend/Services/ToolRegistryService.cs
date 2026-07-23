using System.Reflection;
using System.Security.Claims;
using System.Text.Json;
using TypeSafeAgentRpc.Attributes;
using TypeSafeAgentRpc.Models;

namespace TypeSafeAgentRpc.Services;

public sealed record ToolMetadata(
    string ToolName,
    string Description,
    string RequiredRole,
    MethodInfo Method,
    object TargetInstance,
    ParameterInfo[] Parameters
);

public sealed record ToolExecutionResult(
    bool Success,
    bool IsSecurityViolation,
    string? ResultJson,
    string? ErrorMessage,
    string? RequiredRole,
    long DurationMs
);

/// <summary>
/// Reflection & Registry engine that acts as the Backend Source of Truth.
/// Scans [AgentService] classes, indexes [AgentTool] methods, enforces RBAC guardrails,
/// and executes tools with strongly-typed JSON argument deserialization.
/// </summary>
public sealed class ToolRegistryService
{
    private readonly Dictionary<string, ToolMetadata> _tools = new(StringComparer.OrdinalIgnoreCase);
    private readonly JsonSerializerOptions _jsonOptions = new()
    {
        PropertyNameCaseInsensitive = true
    };

    public ToolRegistryService(UserService userService)
    {
        RegisterService(userService);
    }

    /// <summary>
    /// Scans a service instance for [AgentTool] annotated methods.
    /// </summary>
    public void RegisterService(object serviceInstance)
    {
        var type = serviceInstance.GetType();
        var methods = type.GetMethods(BindingFlags.Public | BindingFlags.Instance);

        foreach (var method in methods)
        {
            var attr = method.GetCustomAttribute<AgentToolAttribute>();
            if (attr == null) continue;

            var meta = new ToolMetadata(
                ToolName:       method.Name,
                Description:    attr.Description,
                RequiredRole:   attr.RequiredRole,
                Method:         method,
                TargetInstance: serviceInstance,
                Parameters:     method.GetParameters()
            );

            _tools[method.Name] = meta;
        }
    }

    public IReadOnlyDictionary<string, ToolMetadata> GetAllTools() => _tools;

    public bool TryGetTool(string toolName, out ToolMetadata? metadata)
    {
        return _tools.TryGetValue(toolName, out metadata);
    }

    /// <summary>
    /// Executes a tool with RBAC security validation and type-safe argument parsing.
    /// </summary>
    public async Task<ToolExecutionResult> ExecuteToolAsync(
        string toolName,
        string argsJson,
        ClaimsPrincipal? user,
        CancellationToken ct = default)
    {
        var sw = System.Diagnostics.Stopwatch.StartNew();

        if (!_tools.TryGetValue(toolName, out var meta))
        {
            return new ToolExecutionResult(
                Success:             false,
                IsSecurityViolation: false,
                ResultJson:          null,
                ErrorMessage:        $"Tool '{toolName}' is not registered in the system.",
                RequiredRole:        null,
                DurationMs:          sw.ElapsedMilliseconds);
        }

        // ── 1. RBAC Guardrail Interception ──────────────────────────────────
        if (!string.IsNullOrEmpty(meta.RequiredRole))
        {
            bool hasRole = user != null && (
                user.IsInRole(meta.RequiredRole) ||
                user.HasClaim(ClaimTypes.Role, meta.RequiredRole) ||
                user.HasClaim("role", meta.RequiredRole)
            );

            if (!hasRole)
            {
                sw.Stop();
                return new ToolExecutionResult(
                    Success:             false,
                    IsSecurityViolation: true,
                    ResultJson:          null,
                    ErrorMessage:        $"Permission denied. User lacks required role '{meta.RequiredRole}'.",
                    RequiredRole:        meta.RequiredRole,
                    DurationMs:          sw.ElapsedMilliseconds);
            }
        }

        // ── 2. Parameter Deserialization & Binding ─────────────────────────
        try
        {
            using var doc = string.IsNullOrWhiteSpace(argsJson)
                ? JsonDocument.Parse("{}")
                : JsonDocument.Parse(argsJson);

            var root = doc.RootElement;
            var paramValues = new object?[meta.Parameters.Length];

            for (int i = 0; i < meta.Parameters.Length; i++)
            {
                var p = meta.Parameters[i];

                if (p.ParameterType == typeof(CancellationToken))
                {
                    paramValues[i] = ct;
                    continue;
                }

                string paramName = p.Name ?? $"arg{i}";
                if (root.TryGetProperty(paramName, out var propElement))
                {
                    paramValues[i] = JsonSerializer.Deserialize(propElement.GetRawText(), p.ParameterType, _jsonOptions);
                }
                else if (p.HasDefaultValue)
                {
                    paramValues[i] = p.DefaultValue;
                }
                else
                {
                    paramValues[i] = p.ParameterType.IsValueType
                        ? Activator.CreateInstance(p.ParameterType)
                        : null;
                }
            }

            // ── 3. Tool Execution ──────────────────────────────────────────
            var invokeResult = meta.Method.Invoke(meta.TargetInstance, paramValues);

            object? rawReturn = invokeResult;
            if (invokeResult is Task task)
            {
                await task.ConfigureAwait(false);
                var taskType = task.GetType();
                if (taskType.IsGenericType)
                {
                    rawReturn = taskType.GetProperty("Result")?.GetValue(task);
                }
                else
                {
                    rawReturn = null;
                }
            }

            string resultJson = JsonSerializer.Serialize(rawReturn, _jsonOptions);
            sw.Stop();

            return new ToolExecutionResult(
                Success:             true,
                IsSecurityViolation: false,
                ResultJson:          resultJson,
                ErrorMessage:        null,
                RequiredRole:        meta.RequiredRole,
                DurationMs:          sw.ElapsedMilliseconds);
        }
        catch (TargetInvocationException ex) when (ex.InnerException != null)
        {
            sw.Stop();
            // Sanitize exception: hide raw stack trace from client output
            return new ToolExecutionResult(
                Success:             false,
                IsSecurityViolation: false,
                ResultJson:          null,
                ErrorMessage:        $"Execution error: {ex.InnerException.Message}",
                RequiredRole:        meta.RequiredRole,
                DurationMs:          sw.ElapsedMilliseconds);
        }
        catch (Exception ex)
        {
            sw.Stop();
            return new ToolExecutionResult(
                Success:             false,
                IsSecurityViolation: false,
                ResultJson:          null,
                ErrorMessage:        $"Argument parsing error: {ex.Message}",
                RequiredRole:        meta.RequiredRole,
                DurationMs:          sw.ElapsedMilliseconds);
        }
    }
}
