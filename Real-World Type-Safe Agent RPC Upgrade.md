# Technical Architecture Report: Developing the Type-Safe Agent RPC Protocol (.NET - TypeScript)

## Introduction: Redefining Communication Between Frontend and AI Agents

The rise of Artificial Intelligence Agents (AI Agents) is fundamentally transforming modern web application architecture. Unlike traditional Large Language Models (LLMs) operating on a linear "Question-Answer" (Request-Response) mechanism, a true AI Agent possesses a complex, multi-threaded "reasoning lifecycle". This process involves ingesting context, analyzing independent logic chains, making decisions to execute external tools (Tool Calls), receiving and evaluating execution results (Observations), handling errors, and finally rendering response text to the user.

In enterprise environments where C# (.NET) serves as a solid Backend foundation for business logic and TypeScript (Next.js/React) powers the Frontend, synchronizing this reasoning lifecycle creates a massive technical barrier. The traditional approach streams the entire event pipeline over WebSockets or Server-Sent Events (SSE). However, this forces Frontend engineers to manually parse and deserialize unstructured JSON payloads. The lack of type system synchronization between the two environments introduces runtime exception risks whenever the Backend modifies data structures or renames properties.

This report presents a comprehensive architectural design for **Type-Safe Agent RPC** — a specialized protocol acting as an End-to-End Type Safety interpreter. By leveraging the .NET AI ecosystem (specifically `Microsoft.Extensions.AI`), combined with SignalR as the transport foundation and Source Generators for compile-time code generation, this architecture allows the Frontend to transparently observe and interact with the AI Agent's multi-threaded reasoning lifecycle in real time, securely, and cost-effectively.

---

## 1. Analysis of Current Technical Bottlenecks (The Pain Point)

To understand the necessity of a specialized protocol, consider an AI Agent execution scenario: "Delete account of user X".
An AI Agent cannot directly execute this command with a raw text string. Instead, the model triggers an internal sequence of steps:

> 1. **Prompt Ingestion:** Analyze user intent.  
> 2. **Reasoning:** Determine that it must find the user identifier (ID) for "user X" before calling the deletion tool.  
> 3. **Tool Call 1:** Request Backend to execute C# `FindUser(name="X")`.  
> 4. **Observation:** Backend returns JSON payload indicating ID = 123.  
> 5. **Tool Call 2:** Request Backend to execute C# `DeleteUser(id=123)`.  
> 6. **Observation:** Confirm deletion success.  
> 7. **Final Output:** Generate text "Successfully deleted account" and stream to Frontend.

In conventional WebSockets/SSE architectures, the Backend packages these states into raw JSON strings like `{"type": "tool_call", "name": "FindUser", "args": {"name": "X"}}`. Frontend developers are forced to write switch/if-else blocks and manual type casting (`args as any`).

This introduces three critical risks:
1. **Breaks Type Safety:** If C# renames `name` to `username`, the TypeScript compiler doesn't know, causing runtime exceptions (`undefined`).
2. **UI State Management Complexity:** Streaming mixed text chunks and system signals makes React state complex and prone to memory leaks.
3. **Slower DX & Maintenance:** Manual schema synchronization increases maintenance overhead and development friction.

Type-Safe Agent RPC eliminates this bottleneck by making the transport layer transparent and enforcing compile-time type parity.

---

## 2. Standardizing the Source of Truth with the .NET AI Ecosystem

### 2.1 Deep Integration with Microsoft.Extensions.AI (MEAI) and IChatClient
`Microsoft.Extensions.AI` provides a unified `IChatClient` abstraction, resolving SDK fragmentation across Azure OpenAI, Anthropic, Google Gemini, and local Ollama models.
When invoked, `IChatClient.GetStreamingResponseAsync` yields `ChatResponseUpdate` objects containing `TextContent`, `FunctionCallContent`, and `UsageContent`. Type-Safe Agent RPC intercepts, serializes, and streams these updates.

### 2.2 Automated Tool Definitions with AIFunctionFactory
Instead of custom reflection, `AIFunctionFactory` automatically converts C# delegates into `AIFunction` instances with schema exposed via `AIFunctionDeclaration.JsonSchema`.

### 2.3 Retry Cycles and Self-Correction
Using `FunctionInvokingChatClient`, exceptions during tool execution are returned to the conversation context, enabling LLMs to self-correct invalid inputs in subsequent turns.

---

## 3. Transport Layer: Optimization with SignalR

### 3.1 Automatic Fallback and Resilience
SignalR negotiates WebSockets, SSE, or Long-Polling automatically, handling network reconnects transparently (`withAutomaticReconnect`).

### 3.2 Native Streaming with IAsyncEnumerable<T>
Hubs yield `IAsyncEnumerable<AgentEvent>`, streaming updates instantly for minimal Time To First Byte (TTFB).

---

## 4. End-to-End Type Safety via Source Generation
Roslyn Source Generators scan C# `[AgentService]` and `[AgentTool]` attributes at compile time to produce `agent-types.ts` containing DTO interfaces, `ToolResultMap`, and `AgentEvent` discriminated unions.

---

## 5. Bidirectional Cancellation Mechanism
Browser `AbortController.abort()` disposes SignalR stream -> triggers `[EnumeratorCancellation] CancellationToken` -> cancels `IChatClient` -> tears down LLM HTTP connection, preventing wasted tokens.

---

## 6. Stateful Session & Memory Management
Lightweight client payload sends `threadId`. Backend hydrates `IList<ChatMessage>` from Redis/CosmosDB, maintaining context statefully without forcing the client to resend full chat history.

---

## 7. Deep Security: AuthN and Tool-Level RBAC Guardrails
JWT passed via query string (`access_token`) over WSS. `[AgentTool(RequiredRole = "Admin")]` is checked by `ToolRegistryService` before invoking C# logic, emitting `SecurityWarning` events if unauthorized.

---

## 8. Developer Experience (DX): Agent Playground & React Hooks
- **Agent Playground:** Interactive local testing console for Backend developers.
- **useAgent React Hook:** Strongly-typed hook abstracting SignalR streaming, reducers, and cancellation for Frontend developers.

---

## Conclusion
Type-Safe Agent RPC delivers an enterprise-ready foundation for AI Agents combining .NET 8, SignalR, Roslyn Source Generators, and Next.js.
