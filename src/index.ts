/**
 * latte-ts-agent - Agent 编排框架
 *
 * 提供 Tool Use 循环、会话管理、对话历史和工具执行能力。
 */

// Session
export {
  SessionController,
  HookManager,
} from './session';
export type {
  SessionConfig,
  SessionControllerDeps,
  SessionMode,
  HookType,
  Hook,
  HookContext,
  HookResult,
  HookTriggerResult,
} from './session';

// Executor
export { MessageConverter, ToolExecutor } from './executor';
export type { ToolExecutorOptions } from './executor';

// Orchestrator
export { ToolUseLoop, ParallelExecutor } from './orchestrator';

// History
export { ChatHistory } from './history';

// Coordinator
export { AgentCoordinator } from './coordinator';
export type { AgentCoordinatorOptions } from './coordinator';

// Agent-level types
export type {
  ToolUseLoopState,
  ToolUseLoopResultStatus,
  ToolUseLoopError,
  ToolUseLoopOptions,
  ToolUseLoopResult,
  ToolExecutor as ToolExecutorFn,
  ToolExecutionResult,
  RetryEvent,
  StreamEvent,
  StreamEventCallback,
  FormatOptions,
  Tokenizer,
  TruncateEvent,
  ParallelExecutionOptions,
  PersistenceProvider,
  HistoryPersistenceOptions,
  AgentMessage,
  SessionSnapshot,
  MockConfig,
  MockFlakyConfig,
} from './types';

// Tool types (re-exported for convenience)
export type {
  Tool,
  ToolRegistry,
  ToolManager,
  ToolPackage,
  ToolExecutionContext,
  ToolHandler,
  ToolHookEvent,
  ToolHookCallbacks,
  ToolHookManager,
} from './tools';
