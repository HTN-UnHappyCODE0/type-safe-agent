namespace TypeSafeAgentRpc.Attributes;

/// <summary>
/// Marks a method as an Agent Tool that will be:
/// 1. Registered with AIFunctionFactory for LLM function-calling
/// 2. Transpiled by the Source Generator into a TypeScript interface
/// </summary>
[AttributeUsage(AttributeTargets.Method, AllowMultiple = false)]
public sealed class AgentToolAttribute : Attribute
{
    /// <summary>
    /// Human-readable description injected into the LLM's function schema.
    /// Tip: the more precise this is, the better the LLM picks the right tool.
    /// </summary>
    public string Description { get; }

    /// <summary>
    /// RBAC role required to execute this tool.
    /// Empty string = no restriction.
    /// </summary>
    public string RequiredRole { get; set; } = string.Empty;

    public AgentToolAttribute(string description)
    {
        Description = description;
    }
}
