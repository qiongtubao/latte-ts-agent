/**
 * Agent 层类型定义
 *
 * 定义 Tool Use 循环、流事件、并发执行等 Agent 层特有类型。
 * 基础消息类型（ChatMessage, ContentBlock 等）从 latte-ts-models 导入。
 */

import type {
  ChatMessage,
  ChatResponse,
  ContentBlock,
  ToolUseBlock,
  ToolResultBlock,
  Usage,
  Logger,
} from 'latte-ts-models';

// Re-export for convenience
export type {
  ChatMessage,
  ChatResponse,
  ContentBlock,
  ToolUseBlock,
  ToolResultBlock,
  Usage,
  Logger,
};

// ============================================================================
// Tool Use Loop Types
// ============================================================================

/** Tool Use 循环状态 */
export type ToolUseLoopState =
  | 'idle'
  | 'thinking'
  | 'executing_tools'
  | 'processing_results'
  | 'finalizing'
  | 'completed'
  | 'failed';

/** Tool Use 循环结果状态 */
export type ToolUseLoopResultStatus =
  | 'completed'
  | 'max_iterations'
  | 'timeout'
  | 'error';

/** 循环错误信息 */
export interface ToolUseLoopError {
  code: 'TIMEOUT' | 'MAX_ITERATIONS' | 'TOOL_EXECUTION_FAILED' | 'UNKNOWN';
  message: string;
  originalError?: Error;
}

/** Tool Use 循环选项 */
export interface ToolUseLoopOptions {
  maxIterations?: number;
  forceFinalize?: boolean;
  timeout?: number;
  contextWindowThreshold?: number;
  extractSummary?: (response: import('latte-ts-models').ChatResponseWithTools) => string | null;
  onStateChange?: (state: ToolUseLoopState) => void;
  onToolCall?: (toolCall: ToolUseBlock) => void;
  onToolResult?: (result: ToolExecutionResult) => void;
  shouldContinue?: (iteration: number, response: import('latte-ts-models').ChatResponseWithTools) => boolean;
}

/** Tool Use 循环结果 */
export interface ToolUseLoopResult {
  status: ToolUseLoopResultStatus;
  response: ChatResponse;
  messages: ChatMessage[];
  iterations: number;
  toolCallsExecuted: number;
  state: ToolUseLoopState;
  error?: ToolUseLoopError;
}

// ============================================================================
// Tool Execution Types
// ============================================================================

/** 工具执行函数类型 */
export type ToolExecutor = (
  name: string,
  input: any,
  context: { attempt: number; maxRetries: number; toolId: string }
) => Promise<any>;

/** 工具执行结果 */
export interface ToolExecutionResult {
  success: boolean;
  result?: any;
  error?: string;
  isSystemError?: boolean;
}

/** 重试事件 */
export interface RetryEvent {
  toolName: string;
  toolId: string;
  attempt: number;
  maxRetries: number;
  delay: number;
  error: Error;
}

// ============================================================================
// Stream Types
// ============================================================================

/** 流事件 */
export interface StreamEvent {
  type:
    | 'stream_start'
    | 'text'
    | 'tool_use_start'
    | 'tool_use_input'
    | 'tool_use_end'
    | 'stream_end'
    | 'stream_error';
  delta?: string;
  toolName?: string;
  toolId?: string;
  partialInput?: any;
  error?: Error;
  model?: string;
  usage?: Usage;
}

/** 流事件回调 */
export type StreamEventCallback = (event: StreamEvent) => void;

// ============================================================================
// Format & Token Types
// ============================================================================

/** 工具结果格式化选项 */
export interface FormatOptions {
  maxErrorLines?: number;
  jsonIndent?: number;
  useMarkdown?: boolean;
}

/** Tokenizer 接口 */
export interface Tokenizer {
  estimateTokens(text: string): number;
}

/** 截断事件 */
export interface TruncateEvent {
  removedMessages: ChatMessage[];
  remainingTokens: number;
}

// ============================================================================
// Concurrency Types
// ============================================================================

/** 并发执行选项 */
export interface ParallelExecutionOptions {
  maxConcurrency?: number;
  getResourceKey?: (toolCall: ToolUseBlock) => string | null;
  isConcurrencySafe?: (toolCall: ToolUseBlock) => boolean;
  logger?: Logger;
  onRetry?: (event: RetryEvent) => void;
  onBatchStart?: (batch: ToolUseBlock[]) => void;
  onBatchEnd?: (results: Map<string, ToolExecutionResult>) => void;
}

// ============================================================================
// Persistence Types
// ============================================================================

/** 持久化存储提供者 */
export type PersistenceProvider = 'file' | 'sqlite' | 'indexeddb';

/** 历史持久化选项 */
export interface HistoryPersistenceOptions {
  provider?: PersistenceProvider;
  filePath?: string;
  autoSave?: boolean;
  autoSaveDelay?: number;
  debounce?: boolean;
  validateData?: boolean;
}

// ============================================================================
// Agent Coordinator Types
// ============================================================================

/** Agent 消息（多 Agent 通信） */
export interface AgentMessage {
  traceId: string;
  from: string;
  to: string;
  type: 'request' | 'response' | 'notification';
  payload: any;
  timestamp: number;
}

/** 会话快照 */
export interface SessionSnapshot {
  sessionId: string;
  timestamp: number;
  messages: ChatMessage[];
  state: Record<string, any>;
}

// ============================================================================
// Mock/Test Types
// ============================================================================

/** Mock 配置 */
export interface MockConfig {
  responses: Record<string, any>;
  validateSchema: boolean;
  schema?: Record<string, any>;
}

/** 模拟不稳定网络配置 */
export interface MockFlakyConfig {
  failureRate: number;
  failureTypes: ('timeout' | 'error' | 'invalid')[];
  recoveryAfter: number;
}
