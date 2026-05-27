/**
 * ToolUseLoop - Tool Use 循环编排器
 *
 * Agent 的"大脑"：管理 Tool Use 循环的完整生命周期。
 * 从 latte-ts-models (executeToolUseLoop) 迁移并增强。
 */

import type {
  ChatMessage,
  ChatOptions,
  ChatResponseWithTools,
  ToolUseBlock,
  ToolResultBlock,
  Logger,
  AIClient,
} from 'latte-ts-models';
import type {
  ToolUseLoopOptions,
  ToolUseLoopResult,
  ToolUseLoopState,
  ToolUseLoopError,
  ToolUseLoopResultStatus,
  ToolExecutor as ToolExecutorFn,
  ToolExecutionResult,
} from '../types';
import { ToolExecutor } from '../executor/tool-executor';

/** 摘要提取默认模式 */
const DEFAULT_SUMMARY_PATTERNS = [
  // 英文模式
  /(?:final\s*answer|summary|conclusion|result|output)[:：]?\s*(.+)/is,
  /^(?:here's|the|this)\s+(?:the\s+)?(?:final\s+)?(?:answer|result|summary)/is,

  // 中文模式
  /(?:最终答案|总结|结论|结果|输出)[:：]?\s*(.+)/s,
  /^（?:这是|以下是）(?:最终)?(?:答案|结果|总结)/s,
];

/** 默认选项 */
const DEFAULT_OPTIONS: Required<ToolUseLoopOptions> = {
  maxIterations: 10,
  timeout: 120_000,
  forceFinalize: true,
  contextWindowThreshold: 0.9,
  extractSummary: undefined as any,
  onStateChange: () => {},
  onToolCall: () => {},
  onToolResult: () => {},
  shouldContinue: () => true,
};

/**
 * Tool Use 循环编排器
 */
export class ToolUseLoop {
  private aiClient: AIClient;
  private toolExecutor: ToolExecutor;

  constructor(aiClient: AIClient, toolExecutor: ToolExecutor) {
    this.aiClient = aiClient;
    this.toolExecutor = toolExecutor;
  }

  /**
   * 从 last response 中提取摘要（避免额外 API 调用）
   */
  static extractSummary(response: ChatResponseWithTools): string | null {
    for (const pattern of DEFAULT_SUMMARY_PATTERNS) {
      const match = response.text.match(pattern);
      if (match && match[1]) {
        return match[1].trim();
      }
    }
    return null;
  }

  /**
   * 构建工具结果消息
   */
  static buildToolResultMessage(
    toolUseId: string,
    result: any,
    isError: boolean = false
  ): ChatMessage {
    const content = typeof result === 'string'
      ? result
      : JSON.stringify(result, null, 2);

    const toolResultBlock: ToolResultBlock = {
      type: 'tool_result',
      tool_use_id: toolUseId,
      content,
      is_error: isError,
    };

    return { role: 'user', content: [toolResultBlock] };
  }

  /**
   * 清理悬空的 tool_use 和 tool_result 块
   */
  static cleanupHangingToolCalls(messages: ChatMessage[]): ChatMessage[] {
    const cleaned = [...messages];

    // Step 1: 收集所有 tool_use ID
    const toolUseIds = new Set<string>();
    for (const msg of cleaned) {
      if (msg.role === 'assistant' && Array.isArray(msg.content)) {
        for (const block of msg.content) {
          if (block.type === 'tool_use') {
            toolUseIds.add((block as ToolUseBlock).id);
          }
        }
      }
    }

    // Step 2: 收集所有 tool_result ID
    const toolResultIds = new Set<string>();
    for (const msg of cleaned) {
      if (msg.role === 'user' && Array.isArray(msg.content)) {
        for (const block of msg.content) {
          if (block.type === 'tool_result') {
            toolResultIds.add((block as ToolResultBlock).tool_use_id);
          }
        }
      }
    }

    // Step 3: 移除悬空的 tool_use
    for (let i = 0; i < cleaned.length; i++) {
      const msg = cleaned[i];
      if (msg.role === 'assistant' && Array.isArray(msg.content)) {
        const filtered = msg.content.filter(block => {
          if (block.type !== 'tool_use') return true;
          return toolResultIds.has((block as ToolUseBlock).id);
        });
        if (filtered.length !== msg.content.length) {
          cleaned[i] = { ...msg, content: filtered };
        }
      }
    }

    // Step 4: 移除孤立的 tool_result
    for (let i = 0; i < cleaned.length; i++) {
      const msg = cleaned[i];
      if (msg.role === 'user' && Array.isArray(msg.content)) {
        const filtered = msg.content.filter(block => {
          if (block.type !== 'tool_result') return true;
          return toolUseIds.has((block as ToolResultBlock).tool_use_id);
        });
        if (filtered.length !== msg.content.length) {
          cleaned[i] = { ...msg, content: filtered };
        }
      }
    }

    return cleaned;
  }

  /**
   * 执行 Tool Use 循环
   */
  async execute(
    messages: ChatMessage[],
    options: ChatOptions,
    executor: ToolExecutorFn,
    loopOptions?: ToolUseLoopOptions,
    logger?: Logger
  ): Promise<ToolUseLoopResult> {
    const opts = { ...DEFAULT_OPTIONS, ...loopOptions };
    const startTime = Date.now();
    let currentMessages = [...messages];
    let iterations = 0;
    let toolCallsExecuted = 0;
    let currentState: ToolUseLoopState = 'idle';

    const setState = (state: ToolUseLoopState) => {
      currentState = state;
      opts.onStateChange(state);
    };

    const buildResult = (
      status: ToolUseLoopResultStatus,
      response: ChatResponseWithTools,
      error?: ToolUseLoopError
    ): ToolUseLoopResult => ({
      status,
      response,
      messages: currentMessages,
      iterations,
      toolCallsExecuted,
      state: currentState,
      error,
    });

    try {
      for (let iteration = 0; iteration < opts.maxIterations; iteration++) {
        iterations = iteration + 1;

        // 检查超时
        if (Date.now() - startTime > opts.timeout) {
          logger?.warn('Loop timeout exceeded');
          setState('failed');
          const cleaned = ToolUseLoop.cleanupHangingToolCalls(currentMessages);
          currentMessages = cleaned;
          return buildResult('timeout', { text: '', stopReason: 'error', model: '', usage: undefined }, {
            code: 'TIMEOUT',
            message: `Loop exceeded timeout of ${opts.timeout}ms`,
          });
        }

        const isLastIteration = iteration === opts.maxIterations - 1;
        setState('thinking');

        // 最后迭代：forceFinalize 时移除工具
        const forceFinalize = isLastIteration && opts.forceFinalize;
        const currentOptions = forceFinalize
          ? { ...options, tools: undefined }
          : options;

        logger?.debug(`Loop iteration ${iterations}/${opts.maxIterations}`, {
          isLastIteration,
          forceFinalize,
        });

        // 调用 AI
        const response = await this.aiClient.chatWithTools(currentMessages, currentOptions, logger);

        // 无工具调用，返回结果
        if (!response.toolCalls || response.toolCalls.length === 0) {
          logger?.debug('No tool calls, returning final response');
          setState('completed');
          return buildResult('completed', response);
        }

        // 检查 shouldContinue
        if (opts.shouldContinue && !opts.shouldContinue(iteration, response)) {
          logger?.debug('shouldContinue returned false, stopping loop');
          setState('completed');
          return buildResult('completed', response);
        }

        // 最后迭代：尝试提取摘要，不发送额外 API 调用
        if (isLastIteration) {
          if (forceFinalize) {
            logger?.warn('Model attempted tool call on final iteration');
            setState('failed');
            return buildResult('max_iterations', response, {
              code: 'MAX_ITERATIONS',
              message: 'Model attempted tool call on final iteration',
            });
          } else {
            setState('failed');
            return buildResult('max_iterations', response, {
              code: 'MAX_ITERATIONS',
              message: `Reached max iterations of ${opts.maxIterations}`,
            });
          }
        }

        // 添加助手消息（含工具调用）
        currentMessages.push({
          role: 'assistant',
          content: response.contentBlocks || [{ type: 'text', text: response.text }],
        });

        // 执行工具
        setState('executing_tools');
        for (const toolCall of response.toolCalls) {
          opts.onToolCall(toolCall);

          logger?.debug(`Executing tool: ${toolCall.name}`, {
            toolId: toolCall.id,
            input: toolCall.input,
          });

          const result = await this.toolExecutor.executeWithRetry(toolCall, executor);

          opts.onToolResult(result);
          toolCallsExecuted++;

          // 构建工具结果消息（注入错误上下文）
          const errorMessage = result.success
            ? result.result
            : `工具执行失败，错误原因：${result.error}，请尝试其他方法或告知用户`;

          const toolResultMessage = ToolUseLoop.buildToolResultMessage(
            toolCall.id,
            errorMessage,
            !result.success
          );

          currentMessages.push(toolResultMessage);

          logger?.debug('Tool result added', {
            toolName: toolCall.name,
            success: result.success,
          });
        }

        setState('processing_results');

        logger?.debug(`Iteration ${iterations} complete`, {
          toolCallsExecuted,
          totalMessages: currentMessages.length,
        });
      }

      setState('completed');
      return buildResult('completed', { text: '', stopReason: 'end_turn', model: '', usage: undefined });

    } catch (error) {
      logger?.error('Loop failed with error', { error });
      setState('failed');
      return buildResult('error', { text: '', stopReason: 'error', model: '', usage: undefined }, {
        code: 'UNKNOWN',
        message: error instanceof Error ? error.message : String(error),
        originalError: error instanceof Error ? error : new Error(String(error)),
      });
    }
  }
}
