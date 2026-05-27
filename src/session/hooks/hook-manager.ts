/**
 * HookManager - Hook 管理
 *
 * 提供优先级排序、依赖检查和状态共享的 Hook 机制。
 */

import type { Logger } from 'latte-ts-models';

/** Hook 类型 */
export enum HookType {
  ON_SESSION_START = 'onSessionStart',
  ON_SESSION_END = 'onSessionEnd',
  ON_SESSION_PAUSE = 'onSessionPause',
  ON_SESSION_RESUME = 'onSessionResume',
  BEFORE_TASK_EXECUTE = 'beforeTaskExecute',
  AFTER_TASK_EXECUTE = 'afterTaskExecute',
  ON_TASK_ERROR = 'onTaskError',
  ON_TASK_RETRY = 'onTaskRetry',
  BEFORE_MODEL_CALL = 'beforeModelCall',
  AFTER_MODEL_APPLY = 'afterModelApply',
  BEFORE_BRAINSTORM = 'beforeBrainstorm',
  AFTER_BRAINSTORM = 'afterBrainstorm',
  BEFORE_SPLIT = 'beforeSplit',
  AFTER_SPLIT = 'afterSplit',
}

/** Hook 上下文 */
export interface HookContext {
  sessionId: string;
  metadata: Record<string, any>;
}

/** Hook 结果 */
export interface HookResult {
  status: 'success' | 'aborted' | 'error';
  reason?: string;
  metadata?: Record<string, any>;
  error?: Error;
}

/** Hook 定义 */
export interface Hook {
  name: string;
  type: HookType;
  handler: (context: HookContext) => Promise<HookResult | void>;
  priority?: number;
  dependencies?: string[];
  shareState?: boolean;
}

/** Hook 触发结果 */
export interface HookTriggerResult {
  status: 'success' | 'aborted' | 'error';
  reason?: string;
  error?: Error;
  results: Array<{
    hookName: string;
    status: string;
    metadata?: Record<string, any>;
  }>;
  sharedState?: Record<string, any>;
}

/**
 * Hook 管理器
 */
export class HookManager {
  private hooks: Map<HookType, Hook[]> = new Map();

  /** 注册 Hook */
  register(hook: Hook): void {
    const typeHooks = this.hooks.get(hook.type) || [];

    if (typeHooks.some(h => h.name === hook.name)) {
      throw new Error(`Hook ${hook.name} already registered for type ${hook.type}`);
    }

    typeHooks.push({
      ...hook,
      priority: hook.priority || 0,
      dependencies: hook.dependencies || [],
      shareState: hook.shareState || false,
    });

    // 按优先级降序排列
    typeHooks.sort((a, b) => (b.priority || 0) - (a.priority || 0));
    this.hooks.set(hook.type, typeHooks);
  }

  /** 检查 Hook 是否存在 */
  has(type: HookType, name: string): boolean {
    const typeHooks = this.hooks.get(type) || [];
    return typeHooks.some(h => h.name === name);
  }

  /** 触发 Hook */
  async trigger(type: HookType, context: HookContext): Promise<HookTriggerResult> {
    const typeHooks = this.hooks.get(type) || [];
    const results: HookTriggerResult['results'] = [];
    const sharedState: Record<string, any> = context.metadata?.sharedState || {};
    const executedHooks = new Set<string>();

    for (const hook of typeHooks) {
      // 检查依赖
      for (const dep of hook.dependencies || []) {
        if (!executedHooks.has(dep)) {
          throw new Error(`Dependency ${dep} not yet executed for hook ${hook.name}`);
        }
      }

      // 注入共享状态
      if (hook.shareState) {
        context.metadata = { ...context.metadata, sharedState };
      }

      try {
        const result = await hook.handler(context);
        const hookResult = {
          hookName: hook.name,
          status: result?.status || 'success',
          metadata: result?.metadata,
        };

        results.push(hookResult);
        executedHooks.add(hook.name);

        // 收集共享状态
        if (hook.shareState && result?.metadata) {
          Object.assign(sharedState, result.metadata);
        }

        // 检查中断
        if (result?.status === 'aborted') {
          return {
            status: 'aborted',
            reason: result.reason,
            results,
            sharedState,
          };
        }
      } catch (error: any) {
        results.push({
          hookName: hook.name,
          status: 'error',
          metadata: { error: error.message },
        });

        if (context.metadata?.errorHandling === 'fail-fast') {
          return {
            status: 'error',
            error,
            results,
            sharedState,
          };
        }
      }
    }

    return { status: 'success', results, sharedState };
  }

  /** 清理 Hook */
  clear(type?: HookType): void {
    if (type) {
      this.hooks.delete(type);
    } else {
      this.hooks.clear();
    }
  }
}
