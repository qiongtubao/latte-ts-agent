/**
 * ToolExecutor - 工具执行器
 *
 * 从 latte-ts-models 迁移，提供工具执行、自动重试和 Mock 功能。
 */

import type { ToolUseBlock, Logger } from 'latte-ts-models';
import type {
  ToolExecutor as ToolExecutorFn,
  ToolExecutionResult,
  RetryEvent,
  MockConfig,
  MockFlakyConfig,
} from '../types';
import { NonRetryableError } from 'latte-ts-models';

/** 工具执行器选项 */
export interface ToolExecutorOptions {
  logger?: Logger;
  maxRetries?: number;
  onRetry?: (event: RetryEvent) => void;
  mock?: MockConfig;
  mockFlaky?: MockFlakyConfig;
}

/**
 * 工具执行器
 */
export class ToolExecutor {
  private options: ToolExecutorOptions;
  private defaultMaxRetries: number = 3;
  private flakyAttemptCount: number = 0;

  constructor(options: ToolExecutorOptions = {}) {
    this.options = options;
  }

  /**
   * 执行工具调用并自动重试
   */
  async executeWithRetry(
    toolCall: ToolUseBlock,
    executor: ToolExecutorFn,
    maxRetries?: number
  ): Promise<ToolExecutionResult> {
    const retries = maxRetries ?? this.defaultMaxRetries;
    const logger = this.options.logger;
    const onRetry = this.options.onRetry;

    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        // Mock：模拟不稳定网络
        await this.applyMockFlaky();

        logger?.debug(`Executing tool (attempt ${attempt}/${retries})`, {
          toolName: toolCall.name,
          toolId: toolCall.id,
          input: toolCall.input,
        });

        const result = await executor(toolCall.name, toolCall.input, {
          attempt,
          maxRetries: retries,
          toolId: toolCall.id,
        });

        // Mock：验证响应 Schema
        this.validateMockResponse(toolCall.name, result);

        logger?.debug('Tool execution successful', { toolName: toolCall.name, attempt });

        return { success: true, result };

      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));

        logger?.warn(`Tool execution failed (attempt ${attempt}/${retries})`, {
          toolName: toolCall.name,
          error: lastError.message,
        });

        // 不可重试错误直接退出
        if (error instanceof NonRetryableError) {
          logger?.error('Tool execution failed with non-retryable error', {
            toolName: toolCall.name,
            error: lastError.message,
          });
          break;
        }

        // 重试前等待（指数退避）
        if (attempt < retries) {
          const delay = Math.min(1000 * Math.pow(2, attempt - 1), 10000);

          onRetry?.({
            toolName: toolCall.name,
            toolId: toolCall.id,
            attempt,
            maxRetries: retries,
            delay,
            error: lastError,
          });

          logger?.debug(`Waiting ${delay}ms before retry`);
          await new Promise(resolve => setTimeout(resolve, delay));
        }
      }
    }

    return {
      success: false,
      error: lastError?.message || 'Unknown error',
      isSystemError: true,
    };
  }

  /**
   * 验证 Mock 响应 Schema
   */
  private validateMockResponse(toolName: string, response: any): void {
    if (!this.options.mock?.validateSchema) return;

    const schema = this.options.mock.schema?.[toolName];
    if (!schema) return;

    // 使用 JSON Schema 验证（轻量实现）
    if (schema.type && typeof response !== schema.type) {
      console.warn(`Mock response for ${toolName} type mismatch`);
    }
  }

  /**
   * 模拟不稳定网络
   */
  private async applyMockFlaky(): Promise<void> {
    if (!this.options.mockFlaky) return;

    const { failureRate, failureTypes, recoveryAfter } = this.options.mockFlaky;
    this.flakyAttemptCount++;

    if (this.flakyAttemptCount <= recoveryAfter && Math.random() < failureRate) {
      const failureType = failureTypes[Math.floor(Math.random() * failureTypes.length)];

      switch (failureType) {
        case 'timeout':
          throw new Error('MockTimeout: Simulated timeout');
        case 'error':
          throw new Error('MockError: Simulated tool error');
        case 'invalid':
          throw new Error('MockInvalidResponse: Simulated invalid response');
      }
    }
  }
}
