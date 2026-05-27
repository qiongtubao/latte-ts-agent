/**
 * Tool Hook System Type Definitions
 *
 * 工具执行生命周期 Hook 系统（从 latte-ts-models 迁移）。
 */

import type { Tool, ToolExecutionContext, ToolPackage } from './tool-types';

// ============================================================================
// Hook Events
// ============================================================================

/** 所有可用的 Hook 事件类型 */
export type ToolHookEvent =
  | 'before_execute'
  | 'after_execute'
  | 'on_error'
  | 'on_retry'
  | 'on_timeout'
  | 'on_register'
  | 'on_unregister'
  | 'on_package_register'
  | 'on_package_unregister'
  | 'on_config_change'
  | 'on_destroy';

// ============================================================================
// Hook Callbacks
// ============================================================================

/** Hook 回调函数 */
export interface ToolHookCallbacks {
  beforeExecute?: (
    name: string,
    input: any,
    context: ToolExecutionContext
  ) => void | Promise<void>;

  afterExecute?: (
    name: string,
    result: any,
    context: ToolExecutionContext
  ) => void | Promise<void>;

  onError?: (
    name: string,
    error: Error,
    context: ToolExecutionContext
  ) => void | Promise<void>;

  onRetry?: (
    name: string,
    error: Error,
    context: ToolExecutionContext
  ) => void | Promise<void>;

  onTimeout?: (
    name: string,
    context: ToolExecutionContext
  ) => void | Promise<void>;

  onRegister?: (tool: Tool) => void;
  onUnregister?: (toolName: string) => void;
  onPackageRegister?: (pkg: ToolPackage) => void;
  onPackageUnregister?: (packageName: string) => void;

  onConfigChange?: (
    newConfig: Record<string, any>,
    oldConfig: Record<string, any>
  ) => void;

  onDestroy?: () => void | Promise<void>;
}

// ============================================================================
// Hook Manager Interface
// ============================================================================

export interface ToolHookManager {
  on(event: ToolHookEvent, callback: Function): void;
  off(event: ToolHookEvent, callback?: Function): void;
  registerCallbacks(callbacks: ToolHookCallbacks): void;
  clearHooks(): void;
  clearHooksForEvent(event: ToolHookEvent): void;
  getHooks(event: ToolHookEvent): Function[];
  hasHooks(event: ToolHookEvent): boolean;
  emit(event: ToolHookEvent, ...args: any[]): Promise<void>;
  emitSync(event: ToolHookEvent, ...args: any[]): void;
}

// ============================================================================
// Hook Execution Result
// ============================================================================

export interface HookExecutionResult {
  event: ToolHookEvent;
  callbackCount: number;
  success: boolean;
  errors?: Array<{
    callback: Function;
    error: Error;
  }>;
  duration?: number;
}

// ============================================================================
// Advanced Hook Options
// ============================================================================

export interface HookRegistrationOptions {
  priority?: number;
  once?: boolean;
  condition?: (...args: any[]) => boolean;
  timeout?: number;
  stopPropagation?: boolean;
  id?: string;
}

export interface RegisteredHook {
  event: ToolHookEvent;
  callback: Function;
  options?: HookRegistrationOptions;
  registeredAt: number;
  executionCount: number;
}
