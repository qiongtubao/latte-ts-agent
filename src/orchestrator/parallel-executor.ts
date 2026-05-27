/**
 * ParallelExecutor - 并发工具执行器
 *
 * 从 latte-ts-models (executeToolsParallel) 迁移。
 */

import type { ToolUseBlock, Logger } from 'latte-ts-models';
import type {
  ToolExecutor as ToolExecutorFn,
  ToolExecutionResult,
  ParallelExecutionOptions,
} from '../types';
import { ToolExecutor } from '../executor/tool-executor';

/**
 * 并发工具执行器
 */
export class ParallelExecutor {
  private toolExecutor: ToolExecutor;

  constructor(toolExecutor: ToolExecutor) {
    this.toolExecutor = toolExecutor;
  }

  /**
   * 并行执行多个工具调用
   */
  async executeParallel(
    toolCalls: ToolUseBlock[],
    executor: ToolExecutorFn,
    options?: ParallelExecutionOptions,
    logger?: Logger
  ): Promise<Map<string, ToolExecutionResult>> {
    const maxConcurrency = options?.maxConcurrency ?? 5;
    const getResourceKey = options?.getResourceKey;
    const isConcurrencySafe = options?.isConcurrencySafe;
    const results = new Map<string, ToolExecutionResult>();

    if (toolCalls.length === 0) return results;

    // Step 1: 分离并发安全工具和资源分组工具
    const safeTools: ToolUseBlock[] = [];
    const resourceQueues = new Map<string | null, ToolUseBlock[]>();

    for (const toolCall of toolCalls) {
      if (isConcurrencySafe?.(toolCall)) {
        safeTools.push(toolCall);
        continue;
      }

      const key = getResourceKey?.(toolCall) ?? null;
      if (!resourceQueues.has(key)) {
        resourceQueues.set(key, []);
      }
      resourceQueues.get(key)!.push(toolCall);
    }

    // Step 2: 构建执行批次
    const batches: ToolUseBlock[][] = [];

    // 安全工具可以全部并发（受 maxConcurrency 限制）
    if (safeTools.length > 0) {
      for (let i = 0; i < safeTools.length; i += maxConcurrency) {
        batches.push(safeTools.slice(i, i + maxConcurrency));
      }
    }

    // 资源队列：同资源串行，不同资源可并发
    const queueArrays = Array.from(resourceQueues.values());
    if (queueArrays.length > 0) {
      const maxLen = Math.max(...queueArrays.map(q => q.length));
      for (let j = 0; j < maxLen; j++) {
        const parallelGroup: ToolUseBlock[] = [];
        for (const queue of queueArrays) {
          if (queue[j]) {
            parallelGroup.push(queue[j]);
          }
        }
        if (parallelGroup.length > 0) {
          for (let i = 0; i < parallelGroup.length; i += maxConcurrency) {
            batches.push(parallelGroup.slice(i, i + maxConcurrency));
          }
        }
      }
    }

    // Step 3: 执行批次
    for (const batch of batches) {
      options?.onBatchStart?.(batch);

      const batchPromises = batch.map(async (toolCall) => {
        try {
          const result = await this.toolExecutor.executeWithRetry(toolCall, executor, 3);
          results.set(toolCall.id, result);
          return { toolCall, result };
        } catch (error) {
          const failedResult: ToolExecutionResult = {
            success: false,
            error: error instanceof Error ? error.message : String(error),
            isSystemError: true,
          };
          results.set(toolCall.id, failedResult);
          return { toolCall, result: failedResult };
        }
      });

      await Promise.all(batchPromises);

      options?.onBatchEnd?.(results);
      logger?.debug('Batch completed', {
        batchSize: batch.length,
        successCount: batch.filter(tc => results.get(tc.id)?.success).length,
      });
    }

    return results;
  }
}
