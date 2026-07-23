// ============================================================
//  @typesafe-agent-rpc/react — Package Export Index
// ============================================================

export { useAgent } from "../../../poc/frontend/hooks/useAgent";
export type {
  UseAgentOptions,
  UseAgentReturn,
  AgentHookState,
  ConnectionStatus,
  StreamMetricsState,
} from "../../../poc/frontend/hooks/useAgent";

export { parseToolResult } from "../../../poc/frontend/types/agent-types";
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
  ActiveToolCallStatus,
  ActiveToolCall,
} from "../../../poc/frontend/types/agent-types";
