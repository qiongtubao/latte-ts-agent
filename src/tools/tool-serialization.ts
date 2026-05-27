/**
 * Tool Serialization Type Definitions
 *
 * 工具配置的 JSON 序列化/反序列化类型（从 latte-ts-models 迁移）。
 */

import type {
  Tool,
  ToolHandler,
  NamespaceConfig,
  NamespaceSeparator,
  ConflictStrategy,
  ToolManagerConfig,
} from './tool-types';

// ============================================================================
// JSON Schema for Tool Input
// ============================================================================

export interface ToolInputSchema {
  type: 'object';
  properties: Record<string, ToolInputProperty>;
  required?: string[];
  additionalProperties?: boolean;
}

export interface ToolInputProperty {
  type: 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object' | 'null';
  description?: string;
  enum?: any[];
  default?: any;
  items?: ToolInputProperty;
  properties?: Record<string, ToolInputProperty>;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  format?: string;
  examples?: any[];
}

// ============================================================================
// Handler Reference Types
// ============================================================================

export type HandlerRef =
  | string
  | HttpHandlerRef
  | ScriptHandlerRef
  | BuiltinHandlerRef
  | CompositeHandlerRef;

export interface HttpHandlerRef {
  type: 'http';
  url: string;
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
  headers?: Record<string, string>;
  timeout?: number;
  responsePath?: string;
  includeInput?: boolean;
  bodyTemplate?: Record<string, any>;
}

export interface ScriptHandlerRef {
  type: 'script';
  command: string;
  args?: string[];
  env?: Record<string, string>;
  cwd?: string;
  timeout?: number;
  stdinJson?: boolean;
  parseJson?: boolean;
}

export interface BuiltinHandlerRef {
  type: 'builtin';
  name: string;
  params?: Record<string, any>;
}

export interface CompositeHandlerRef {
  type: 'composite';
  chain: HandlerRef[];
  combine?: 'sequence' | 'parallel' | 'merge';
  stopOnError?: boolean;
}

// ============================================================================
// Serializable Tool Config
// ============================================================================

export interface ToolConfig {
  name: string;
  description: string;
  input_schema: ToolInputSchema;
  handler: HandlerRef;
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
// Serializable Package Config
// ============================================================================

export interface ToolPackageConfig {
  name: string;
  version?: string;
  namespace?: NamespaceConfig | boolean;
  tools: ToolConfig[];
  dependencies?: string[];
  description?: string;
  author?: string | { name: string; email?: string };
  metadata?: Record<string, any>;
}

// ============================================================================
// ToolManager Serialized Config
// ============================================================================

export interface ToolManagerSerializedConfig {
  version: string;
  config?: SerializedManagerConfig;
  packages: ToolPackageConfig[];
  standaloneTools?: ToolConfig[];
  metadata?: {
    createdAt?: string;
    updatedAt?: string;
    author?: string;
    description?: string;
    custom?: Record<string, any>;
  };
}

export interface SerializedManagerConfig {
  defaultTimeout?: number;
  defaultMaxRetries?: number;
  defaultSeparator?: NamespaceSeparator;
  conflictStrategy?: ConflictStrategy;
  allowOverride?: boolean;
  priority?: Record<string, number>;
  validateSchemas?: boolean;
  metadata?: Record<string, any>;
}

// ============================================================================
// Handler Resolver
// ============================================================================

export type HandlerResolver = (
  ref: HandlerRef,
  toolName: string
) => ToolHandler | Promise<ToolHandler>;

export interface HandlerResolverRegistry {
  register(name: string, handler: ToolHandler): void;
  get(name: string): ToolHandler | undefined;
  has(name: string): boolean;
  resolve(ref: HandlerRef, toolName: string): Promise<ToolHandler>;
  unregister(name: string): void;
  getNames(): string[];
}

// ============================================================================
// Create From Config Options
// ============================================================================

export interface CreateFromConfigOptions {
  handlerResolver: HandlerResolver;
  validate?: boolean;
  mergeInto?: import('./tool-types').ToolManager;
  skipInitHooks?: boolean;
  skipDependencyChecks?: boolean;
  configOverrides?: Partial<ToolManagerConfig>;
}

// ============================================================================
// Validation
// ============================================================================

export interface ValidationError {
  path: string;
  message: string;
  severity: 'error' | 'warning';
  suggestion?: string;
  code?: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
  warnings: ValidationError[];
  toolCount: number;
  packageCount: number;
}

export type ConfigValidator = (
  config: ToolManagerSerializedConfig
) => ValidationResult;

// ============================================================================
// Factory Interface
// ============================================================================

export interface ToolManagerFactory {
  createFromConfig(
    config: ToolManagerSerializedConfig,
    options: CreateFromConfigOptions
  ): Promise<import('./tool-types').ToolManager>;

  toConfig(
    manager: import('./tool-types').ToolManager,
    options?: SerializationOptions
  ): ToolManagerSerializedConfig;

  validateConfig(config: ToolManagerSerializedConfig): ValidationResult;

  mergeConfigs(
    configs: ToolManagerSerializedConfig[],
    options?: MergeOptions
  ): ToolManagerSerializedConfig;

  createScopeConfig(
    config: ToolManagerSerializedConfig,
    toolNames: string[]
  ): ToolManagerSerializedConfig;

  diffConfigs(
    configA: ToolManagerSerializedConfig,
    configB: ToolManagerSerializedConfig
  ): ConfigDiff;
}

// ============================================================================
// Serialization Options
// ============================================================================

export interface SerializationOptions {
  handlerMode?: 'reference' | 'skip' | 'inline';
  handlerIdResolver?: (handler: ToolHandler, toolName: string) => string | null;
  includeMetadata?: boolean;
  includeExamples?: boolean;
  includeDeprecated?: boolean;
  toolFilter?: (tool: Tool) => boolean;
}

// ============================================================================
// Merge Options
// ============================================================================

export interface MergeOptions {
  conflictStrategy?: ConflictStrategy;
  mergeHooks?: boolean;
  mergeMetadata?: boolean;
  priorityOrder?: 'first' | 'last';
  customMerge?: (field: string, values: any[]) => any;
}

// ============================================================================
// Config Diff
// ============================================================================

export interface ConfigDiff {
  added: ToolConfig[];
  removed: ToolConfig[];
  modified: Array<{
    name: string;
    old: ToolConfig;
    new: ToolConfig;
    changes: Array<{
      field: string;
      oldValue: any;
      newValue: any;
    }>;
  }>;
  addedPackages: ToolPackageConfig[];
  removedPackages: ToolPackageConfig[];
  modifiedPackages: Array<{
    name: string;
    old: ToolPackageConfig;
    new: ToolPackageConfig;
  }>;
  configChanges?: Array<{
    field: string;
    oldValue: any;
    newValue: any;
  }>;
  identical: boolean;
}

// ============================================================================
// Utility Types
// ============================================================================

export interface ToolTemplate {
  name: string;
  namePattern?: string;
  description?: string;
  input_schema?: ToolInputSchema;
  handlerType?: 'http' | 'script' | 'builtin' | 'composite' | string;
  metadata?: Record<string, any>;
  requiredFields?: string[];
  suggestedTags?: string[];
}

export interface ConfigGenerationOptions {
  availableHandlers?: string[];
  templates?: ToolTemplate[];
  constraints?: {
    maxTools?: number;
    maxPackages?: number;
    requiredPackages?: string[];
    allowedNamespaces?: string[];
  };
  context?: string;
  format?: 'json' | 'yaml';
}
