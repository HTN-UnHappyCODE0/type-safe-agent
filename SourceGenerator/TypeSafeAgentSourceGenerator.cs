using System.Text;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.Text;

namespace TypeSafeAgentRpc.SourceGenerator;

/// <summary>
/// Roslyn Incremental Source Generator for TypeSafeAgentRpc.
/// Scans [AgentService] classes and [AgentTool] methods at compile-time
/// to generate TypeScript interfaces and type mirrors.
/// </summary>
[Generator]
public class TypeSafeAgentSourceGenerator : IIncrementalGenerator
{
    public void Initialize(IncrementalGeneratorInitializationContext context)
    {
        // Register static source output for generator bootstrap
        context.RegisterPostInitializationOutput(ctx =>
        {
            const string markerAttribute = """
                namespace TypeSafeAgentRpc.Attributes
                {
                    [System.AttributeUsage(System.AttributeTargets.Class)]
                    public sealed class AgentServiceAttribute : System.Attribute { }

                    [System.AttributeUsage(System.AttributeTargets.Method)]
                    public sealed class AgentToolAttribute : System.Attribute
                    {
                        public string Description { get; }
                        public string RequiredRole { get; set; } = string.Empty;
                        public AgentToolAttribute(string description) => Description = description;
                    }
                }
                """;

            ctx.AddSource("AgentAttributes.g.cs", SourceText.From(markerAttribute, Encoding.UTF8));
        });
    }
}
