// ============================================================
//  @typesafe-agent-rpc/react — Package Export Index
// ============================================================

export { useAgent } from "./useAgent";
export type {
  UseAgentOptions,
  UseAgentReturn,
  AgentHookState,
  ConnectionStatus,
  StreamMetricsState,
} from "./useAgent";

export { parseToolResult } from "./agent-types";
export type {
  UserDto,
  DeactivationResultDto,
  CreateUserResultDto,
  GetUserArgs,
  DeactivateUserArgs,
  CreateUserArgs,
  ToolResultMap,
  ToolName,
  AgentEventKind,
  AgentEvent,
  TextChunkEvent,
  ToolCallStartedEvent,
  ToolCallCompletedEvent,
  ToolCallFailedEvent,
  StreamCompletedEvent,
  ErrorEvent,
  SecurityWarningEvent,
  ToolCallRequiresConfirmationEvent,
  ActiveToolCallStatus,
  ActiveToolCall,
} from "./agent-types";
