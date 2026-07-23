namespace TypeSafeAgentRpc.Attributes;

/// <summary>
/// Applied to a class to mark it as the Source-of-Truth for the Source Generator.
/// The generator will scan all [AgentTool] methods in this class
/// and emit the corresponding TypeScript interfaces + union discriminators.
/// </summary>
[AttributeUsage(AttributeTargets.Class, AllowMultiple = false)]
public sealed class AgentServiceAttribute : Attribute { }
