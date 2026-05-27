/**
 * Tool System Public API
 */

// Core Types
export type {
  ToolExecutionContext,
  ToolHandler,
  Tool,
  NamespaceSeparator,
  NamespaceConfig,
  ToolPackage,
  ResolvedToolName,
  ToolRegistry,
  ConflictStrategy,
  ToolManagerConfig,
  ToolLogger,
  ToolManager,
} from './tool-types';

// Hook Types
export type {
  ToolHookEvent,
  ToolHookCallbacks,
  ToolHookManager,
  HookExecutionResult,
  HookRegistrationOptions,
  RegisteredHook,
} from './tool-hooks';

// Serialization Types
export type {
  ToolInputSchema,
  ToolInputProperty,
  HandlerRef,
  HttpHandlerRef,
  ScriptHandlerRef,
  BuiltinHandlerRef,
  CompositeHandlerRef,
  ToolConfig,
  ToolPackageConfig,
  ToolManagerSerializedConfig,
  SerializedManagerConfig,
  HandlerResolver,
  HandlerResolverRegistry,
  CreateFromConfigOptions,
  ValidationError,
  ValidationResult,
  ConfigValidator,
  ToolManagerFactory,
  SerializationOptions,
  MergeOptions,
  ConfigDiff,
  ToolTemplate,
  ConfigGenerationOptions,
} from './tool-serialization';
