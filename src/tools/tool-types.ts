/**
 * Tool System Type Definitions
 *
 * 工具管理系统类型定义（从 latte-ts-models 迁移）。
 */

import type { ToolDefinition } from 'latte-ts-models';
import type { ToolHookEvent, ToolHookCallbacks } from './tool-hooks';

export type { ToolHookEvent, ToolHookCallbacks } from './tool-hooks';

// ============================================================================
// Tool Execution Context
// ============================================================================

/** 工具执行上下文 */
export interface ToolExecutionContext {
  toolId: string;
  attempt: number;
  maxRetries: number;
  metadata?: Record<string, any>;
  namespace?: string;
  originalName?: string;
  timestamp?: number;
}

/** 工具执行处理器 */
export type ToolHandler = (
  input: any,
  context: ToolExecutionContext
) => Promise<any>;

// ============================================================================
// Tool Definition
// ============================================================================

/** 完整工具定义（包含执行逻辑） */
export interface Tool {
  name: string;
  description: string;
  input_schema: ToolDefinition['input_schema'];
  handler: ToolHandler;
  concurrencySafe?: boolean;
  timeout?: number;
  maxRetries?: number;
  metadata?: Record<string, any>;
  version?: string;
  tags?: string[];
  deprecated?: boolean | string;
  examples?: Array<{
    input: any;
    output?: any;
    description?: string;
  }>;
}

// ============================================================================
// Namespace Configuration
// ============================================================================

export type NamespaceSeparator = '.' | '_' | '-';

export interface NamespaceConfig {
  prefix: string;
  separator?: NamespaceSeparator;
  autoPrefix?: boolean;
}

// ============================================================================
// Tool Package
// ============================================================================

export interface ToolPackage {
  name: string;
  version?: string;
  namespace?: NamespaceConfig | boolean;
  tools: Tool[];
  dependencies?: string[];
  description?: string;
  author?: string | { name: string; email?: string };
  metadata?: Record<string, any>;
  onInit?: (registry: ToolRegistry) => void | Promise<void>;
  onDestroy?: () => void | Promise<void>;
  beforeExecute?: (toolName: string, input: any, context: ToolExecutionContext) => void | Promise<void>;
  afterExecute?: (toolName: string, result: any, context: ToolExecutionContext) => void | Promise<void>;
}

// ============================================================================
// Tool Registry
// ============================================================================

export interface ResolvedToolName {
  tool: Tool;
  namespace?: string;
  originalName: string;
}

export interface ToolRegistry {
  register(tool: Tool, packageName?: string): void;
  registerPackage(pkg: ToolPackage): Promise<void>;
  unregister(toolName: string): void;
  unregisterPackage(packageName: string): Promise<void>;
  getTool(name: string): Tool | undefined;
  getToolNames(): string[];
  getToolDefinitions(): ToolDefinition[];
  has(name: string): boolean;
  getPackage(name: string): ToolPackage | undefined;
  getPackageNames(): string[];
  execute(name: string, input: any, context?: Partial<ToolExecutionContext>): Promise<any>;
  resolveToolName(name: string): ResolvedToolName | undefined;
}

// ============================================================================
// Tool Manager Config
// ============================================================================

export type ConflictStrategy = 'error' | 'warn' | 'override' | 'skip';

export interface ToolManagerConfig {
  defaultTimeout?: number;
  defaultMaxRetries?: number;
  defaultSeparator?: NamespaceSeparator;
  conflictStrategy?: ConflictStrategy;
  allowOverride?: boolean;
  priority?: Record<string, number>;
  hooks?: ToolHookCallbacks;
  logger?: ToolLogger;
  validateSchemas?: boolean;
  metadata?: Record<string, any>;
}

export interface ToolLogger {
  debug?(message: string, ...args: any[]): void;
  info?(message: string, ...args: any[]): void;
  warn?(message: string, ...args: any[]): void;
  error?(message: string, ...args: any[]): void;
}

// ============================================================================
// Tool Manager
// ============================================================================

export interface ToolManager extends ToolRegistry {
  readonly config: ToolManagerConfig;

  registerPackages(packages: ToolPackage[]): Promise<void>;
  createExecutor(options?: {
    timeout?: number;
    maxRetries?: number;
  }): import('latte-ts-models').ToolExecutor;

  on(event: ToolHookEvent, callback: Function): void;
  off(event: ToolHookEvent, callback?: Function): void;
  registerHooks(callbacks: ToolHookCallbacks): void;
  clearHooks(): void;

  findToolsByNamespace(namespace: string): Tool[];
  findToolsByMetadata(key: string, value: any): Tool[];
  findToolsByTag(tag: string): Tool[];

  createScope(toolNames: string[]): ToolManager;
  createNamespaceScope(namespace: string): ToolManager;

  exportConfig(): import('./tool-serialization').ToolManagerSerializedConfig;

  destroy(): Promise<void>;
}

export type { ToolDefinition } from 'latte-ts-models';
