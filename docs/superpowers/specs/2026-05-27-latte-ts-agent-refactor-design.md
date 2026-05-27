# latte-ts-agent 架构重构设计规格

> **日期**: 2026-05-27
> **状态**: 待审核
> **目标**: 将 agent 层逻辑从 latte-ts-models 迁移到 latte-ts-agent

---

## 1. 背景

### 1.1 当前问题

`latte-ts-models` 项目目前包含了两层职责：
- **Route 层**: 多 Provider 路由、模型切换、基础 AI 调用
- **Agent 层**: Tool Use 循环、ChatHistory、工具执行、多 Agent 协调

这违反了单一职责原则，导致：
1. 代码耦合度高，难以独立测试
2. Route 层被 Agent 逻辑污染
3. 用户只需要简单 AI 调用时也要引入复杂的 Agent 依赖

### 1.2 目标

将 `latte-ts-models` 精简为纯粹的 Route 层，将所有 Agent 层功能迁移到 `latte-ts-agent`。

---

## 2. 架构设计

### 2.1 三层架构

```
┌─────────────────────────────────────────────────────────────┐
│                    Application Layer                         │
│                  (latte-code-agent)                          │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                     Agent Layer                              │
│                   (latte-ts-agent)                           │
│  ┌─────────────┬─────────────┬─────────────┬──────────────┐ │
│  │   session   │   executor  │ orchestrator│   history    │ │
│  │             │             │             │              │ │
│  │ SessionCtrl │ ToolExecutor│ ToolUseLoop │ ChatHistory  │ │
│  │ HookManager │ MsgConverter│ ParallelExec│ Persistence  │ │
│  └─────────────┴─────────────┴─────────────┴──────────────┘ │
│  ┌─────────────┬──────────────────────────────────────────┐ │
│  │ coordinator │              tools                       │ │
│  │             │                                          │ │
│  │ AgentCoord  │ ToolRegistry, ToolManager, ToolHooks     │ │
│  └─────────────┴──────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                     Route Layer                              │
│                   (latte-ts-models)                          │
│                                                              │
│  query(), chat(), ProviderConfig, ModelConfig, UsageStats   │
│  retry/backoff utilities, Error classes                      │
└─────────────────────────────────────────────────────────────┘
```

### 2.2 依赖关系

- `latte-ts-agent` **强依赖** `latte-ts-models`
- `latte-ts-models` **零依赖** `latte-ts-agent`
- 应用层可选择依赖 agent 层或直接使用 route 层

### 2.3 目录结构

```
latte-ts-agent/
├── src/
│   ├── session/
│   │   ├── session-controller.ts    # 会话生命周期管理
│   │   ├── types.ts                 # SessionConfig, SessionMode
│   │   ├── hooks/
│   │   │   ├── hook-manager.ts      # 优先级排序的 Hook 管理
│   │   │   └── types.ts             # HookType, HookContext
│   │   └── index.ts
│   ├── executor/
│   │   ├── tool-executor.ts         # 工具执行与重试
│   │   ├── result-formatter.ts      # 工具结果格式化
│   │   ├── message-converter.ts     # Agent ↔ Route 层消息转换
│   │   ├── types.ts                 # ToolExecutor, ToolExecutionResult
│   │   └── index.ts
│   ├── orchestrator/
│   │   ├── tool-use-loop.ts         # Tool Use 循环编排（核心大脑）
│   │   ├── parallel-executor.ts     # 并发工具执行
│   │   ├── types.ts                 # ToolUseLoopOptions, ToolUseLoopResult
│   │   └── index.ts
│   ├── history/
│   │   ├── chat-history.ts          # Token 计数，自动截断，持久化
│   │   ├── types.ts                 # HistoryPersistenceOptions
│   │   └── index.ts
│   ├── coordinator/
│   │   ├── agent-coordinator.ts     # 多 Agent 协调，会话快照
│   │   ├── types.ts                 # AgentMessage, SessionSnapshot
│   │   └── index.ts
│   ├── tools/
│   │   ├── tool-types.ts            # Tool, ToolRegistry, ToolManager
│   │   ├── tool-hooks.ts            # ToolHookEvent, ToolHookCallbacks
│   │   ├── tool-serialization.ts    # 配置序列化
│   │   └── index.ts
│   └── index.ts                     # 统一导出
├── tests/
├── package.json
├── tsconfig.json
└── README.md
```

---

## 3. 核心模块设计

### 3.1 ToolUseLoop (orchestrator/tool-use-loop.ts)

**职责**: Tool Use 循环的编排中心，是 Agent 的"大脑"。

**状态机**:
```
idle → thinking → executing_tools → processing_results → completed
                                     ↓
                                   failed
```

**接口定义**:
```typescript
interface ToolUseLoopOptions {
  maxIterations: number;         // 默认: 10
  timeout: number;               // 默认: 120000ms
  forceFinalize: boolean;        // 默认: true

  // Token 感知的强制终结
  contextWindowThreshold?: number;  // 默认: 0.9 (90%)

  // 摘要提取（避免额外 API 调用）
  extractSummary?: (response: ChatResponseWithTools) => string | null;

  // 循环控制
  shouldContinue?: (iteration: number, response: ChatResponseWithTools) => boolean;

  // 回调
  onStateChange?: (state: ToolUseLoopState) => void;
  onToolCall?: (toolCall: ToolUseBlock) => void;
  onToolResult?: (result: ToolExecutionResult) => void;
}

type ToolUseLoopState =
  | 'idle'
  | 'thinking'
  | 'executing_tools'
  | 'processing_results'
  | 'completed'
  | 'failed';

interface ToolUseLoopResult {
  status: 'completed' | 'max_iterations' | 'timeout' | 'error';
  response: ChatResponse;
  messages: ChatMessage[];
  iterations: number;
  toolCallsExecuted: number;
  error?: ToolUseLoopError;
}
```

**关键优化**:

1. **Token 感知的 forceFinalize**:
   ```typescript
   async shouldForceFinalize(history: ChatHistory): Promise<boolean> {
     const tokens = history.getTotalTokens();
     const limit = this.options.contextWindowLimit * (this.options.contextWindowThreshold ?? 0.9);

     if (tokens >= limit) {
       // 接近上下文窗口限制，尝试提取摘要
       const summary = this.extractSummaryFromLastResponse();
       if (summary) {
         history.truncateToRecent(3);
         history.addSystemMessage(`Previous context summary: ${summary}`);
       }
       return true;
     }

     return this.options.forceFinalize;
   }
   ```

2. **增强的摘要提取模式**:
   ```typescript
   private readonly SUMMARY_PATTERNS = [
     // 英文模式
     /(?:final\s*answer|summary|conclusion|result|output)[:：]?\s*(.+)/is,
     /^(?:here's|the|this)\s+(?:the\s+)?(?:final\s+)?(?:answer|result|summary)/is,

     // 中文模式
     /(?:最终答案|总结|结论|结果|输出)[:：]?\s*(.+)/s,
     /^（?:这是|以下是）(?:最终)?(?:答案|结果|总结)/s,
   ];

   extractSummaryFromLastResponse(response: ChatResponseWithTools): string | null {
     for (const pattern of this.SUMMARY_PATTERNS) {
       const match = response.text.match(pattern);
       if (match && match[1]) {
         return match[1].trim();
       }
     }
     return null;
   }
   ```

### 3.2 MessageConverter (executor/message-converter.ts)

**职责**: 在 Agent 内部格式和 Route 层基础格式之间转换。

**核心方法**:
```typescript
class MessageConverter {
  /**
   * Agent → Route (用于持久化/API 调用)
   * 将 ContentBlock[] 压缩为纯文本
   */
  toBasicMessage(msg: ChatMessage): BasicChatMessage {
    if (typeof msg.content === 'string') {
      return msg;
    }

    // 将 ContentBlock[] 序列化为 JSON 字符串
    return {
      role: msg.role,
      content: JSON.stringify(msg.content)
    };
  }

  /**
   * Route → Agent (用于恢复)
   * 将 JSON 字符串解析为 ContentBlock[]
   */
  fromBasicMessage(msg: BasicChatMessage): ChatMessage {
    if (typeof msg.content !== 'string') {
      return msg;
    }

    try {
      const parsed = JSON.parse(msg.content);
      if (Array.isArray(parsed)) {
        return { role: msg.role, content: parsed };
      }
    } catch {
      // 不是 JSON，保持原样
    }

    return msg;
  }

  /**
   * JSON 序列化（用于跨层通信）
   */
  serialize(msg: ChatMessage): string;
  deserialize(json: string): ChatMessage;
}
```

**使用场景**:
- ChatHistory 持久化时，使用 `toBasicMessage` 转换
- 从持久化恢复时，使用 `fromBasicMessage` 转换
- 多 Agent 通信时，使用 JSON 序列化

### 3.3 AgentCoordinator (coordinator/agent-coordinator.ts)

**职责**: 多 Agent 隔离和通信协调。

**接口定义**:
```typescript
interface AgentCoordinatorOptions {
  sessionDir: string;            // 会话目录
  maxRetries: number;            // 默认: 10
  retryDelay: number;            // 默认: 1000ms
  flushInterval: number;         // 默认: 100ms (内存队列刷盘间隔)
}

interface AgentMessage {
  traceId: string;               // 必须符合格式: /^[a-zA-Z0-9-_]+$/
  from: string;                  // 发送方 Agent ID
  to: string;                    // 接收方 Agent ID
  type: 'request' | 'response' | 'notification';
  payload: any;
  timestamp: number;
}
```

**关键优化**:

1. **内存队列缓冲（非阻塞写入）**:
   ```typescript
   class AgentCoordinator {
     private messageQueue: AgentMessage[] = [];
     private flushTimer?: NodeJS.Timeout;
     private flushPromise?: Promise<void>;

     async sendMessage(msg: AgentMessage): Promise<void> {
       // 验证 traceId 格式
       this.validateTraceId(msg.traceId);

       this.messageQueue.push(msg);
       this.scheduleFlush();

       // 不等待刷盘完成，立即返回
     }

     private scheduleFlush(): void {
       if (this.flushTimer) return;

       this.flushTimer = setTimeout(() => {
         this.flushPromise = this.flush();
         this.flushTimer = undefined;
       }, this.options.flushInterval);
     }

     private async flush(): Promise<void> {
       if (this.messageQueue.length === 0) return;

       const batch = this.messageQueue.splice(0, this.messageQueue.length);
       const content = batch.map(m => JSON.stringify(m)).join('\n') + '\n';

       // 原子写入: 先写临时文件，再重命名
       const tempPath = `${this.queuePath}.tmp`;
       await fs.writeFile(tempPath, content);
       await fs.rename(tempPath, this.queuePath);
     }
   }
   ```

2. **大文件引用处理**:
   ```typescript
   interface FileReference {
     path: string;
     checksum?: string;          // 用于验证
     size: number;
   }

   async createFileReference(content: string): Promise<FileReference> {
     const path = this.generateFilePath();
     const checksum = this.calculateChecksum(content);

     // 先完全写入文件
     await fs.writeFile(path, content);

     // 验证写入成功
     const stat = await fs.stat(path);

     return { path, checksum, size: stat.size };
   }
   ```

3. **waitForResult 重试策略**:
   ```typescript
   async waitForResult(traceId: string, options?: WaitForResultOptions): Promise<AgentMessage> {
     const maxRetries = options?.maxRetries ?? 10;
     const retryDelay = options?.retryDelay ?? 1000;
     const timeout = options?.timeout ?? 60000;

     const startTime = Date.now();

     for (let i = 0; i < maxRetries; i++) {
       if (Date.now() - startTime > timeout) {
         throw new TimeoutError(`waitForResult timed out after ${timeout}ms`);
       }

       const result = await this.findMessage(traceId);
       if (result) return result;

       await sleep(retryDelay * Math.pow(1.5, i)); // 指数退避
     }

     throw new MaxRetriesError(`waitForResult exceeded ${maxRetries} retries`);
   }
   ```

### 3.4 ToolExecutor (executor/tool-executor.ts)

**职责**: 执行工具调用，支持重试和 Mock。

**接口定义**:
```typescript
interface ToolExecutorOptions {
  maxRetries: number;            // 默认: 3
  timeout: number;               // 默认: 30000ms

  // Mock 支持
  mock?: MockConfig;
  mockFlaky?: MockFlakyConfig;
}

interface MockConfig {
  responses: Record<string, any>;
  validateSchema: boolean;       // 使用 Zod/JSON Schema 验证
  schema?: Record<string, Schema>;
}

interface MockFlakyConfig {
  failureRate: number;           // 0-1
  failureTypes: ('timeout' | 'error' | 'invalid')[];
  recoveryAfter: number;         // 失败 N 次后成功
}

interface ToolExecutionResult {
  success: boolean;
  result?: any;
  error?: string;
  isSystemError?: boolean;
  attempt?: number;
}
```

**Mock 功能**:

1. **Schema 验证**:
   ```typescript
   private validateMockResponse(toolName: string, response: any): void {
     if (!this.options.mock?.validateSchema) return;

     const schema = this.options.mock.schema?.[toolName];
     if (!schema) return;

     const result = schema.safeParse(response);
     if (!result.success) {
       throw new MockValidationError(
         `Mock response for ${toolName} failed schema validation: ${result.error}`
       );
     }
   }
   ```

2. **模拟不稳定网络**:
   ```typescript
   private async applyMockFlaky(): Promise<void> {
     if (!this.options.mockFlaky) return;

     const { failureRate, failureTypes, recoveryAfter } = this.options.mockFlaky;

     this.flakyAttemptCount++;

     if (this.flakyAttemptCount <= recoveryAfter && Math.random() < failureRate) {
       const failureType = failureTypes[Math.floor(Math.random() * failureTypes.length)];

       switch (failureType) {
         case 'timeout':
           throw new TimeoutError('Mock timeout');
         case 'error':
           throw new Error('Mock error');
         case 'invalid':
           throw new MockInvalidResponseError('Mock invalid response');
       }
     }
   }
   ```

### 3.5 ChatHistory (history/chat-history.ts)

**职责**: 对话历史管理，Token 计数，自动截断，持久化。

**迁移自**: `latte-ts-models/src/core/chat-history.ts`

**关键方法**:
```typescript
class ChatHistory {
  // 基础操作
  addUserMessage(content: string): void;
  addAssistantMessage(text: string): void;
  addAssistantMessageWithTools(text: string, toolCalls: ToolUseBlock[]): void;
  addToolResult(toolUseId: string, result: any, isError?: boolean): void;

  // Token 管理
  getTotalTokens(): number;
  enforceLimit(): void;
  truncateToRecent(count: number): void;

  // 持久化
  saveToFile(filePath?: string): Promise<void>;
  loadFromFile(filePath?: string): Promise<void>;
  flush(): Promise<void>;  // 强制落盘

  // 查询
  getMessages(): readonly ChatMessage[];
  getMessageCount(): number;
  clear(): void;
}
```

---

## 4. 安全与清理

### 4.1 Trace ID 格式验证

```typescript
const TRACE_ID_PATTERN = /^[a-zA-Z0-9-_]+$/;

function validateTraceId(id: string): void {
  if (!id || id.length > 128) {
    throw new ValidationError('Trace ID must be 1-128 characters');
  }
  if (!TRACE_ID_PATTERN.test(id)) {
    throw new ValidationError(`Invalid trace ID format: ${id}. Only alphanumeric, dash, underscore allowed.`);
  }
}
```

### 4.2 清理原子性

```typescript
async cleanup(sessionDir: string): Promise<void> {
  const tempDir = `${sessionDir}.cleanup.tmp`;

  try {
    // 1. 创建临时目录
    await fs.mkdir(tempDir);

    // 2. 移动文件到临时目录（原子操作）
    const files = await fs.readdir(sessionDir);
    for (const file of files) {
      await fs.rename(
        path.join(sessionDir, file),
        path.join(tempDir, file)
      );
    }

    // 3. 删除临时目录
    await fs.rm(tempDir, { recursive: true });

  } catch (error) {
    // 回滚: 将临时目录内容移回
    try {
      const tempFiles = await fs.readdir(tempDir);
      for (const file of tempFiles) {
        await fs.rename(
          path.join(tempDir, file),
          path.join(sessionDir, file)
        );
      }
      await fs.rmdir(tempDir);
    } catch (rollbackError) {
      // 记录错误但不抛出，保持原始错误
      console.error('Cleanup rollback failed:', rollbackError);
    }

    throw error;
  }
}
```

---

## 5. 迁移策略

### 5.1 Phase 1: 项目初始化

**目标**: 创建 latte-ts-agent 包结构

**步骤**:
1. 创建 `package.json`，依赖 `@latte/models`
2. 创建 `tsconfig.json`
3. 创建目录结构: `src/{session,executor,orchestrator,history,coordinator,tools}`

### 5.2 Phase 2: 类型迁移

**从 latte-ts-models 迁移到 latte-ts-agent**:

| 源文件 | 目标位置 |
|--------|----------|
| `src/tools/tool-types.ts` | `src/tools/tool-types.ts` |
| `src/tools/tool-hooks.ts` | `src/tools/tool-hooks.ts` |
| `src/tools/tool-serialization.ts` | `src/tools/tool-serialization.ts` |
| ContentBlock 类型定义 | `src/executor/types.ts` |
| ToolUseLoop 类型定义 | `src/orchestrator/types.ts` |

**保留在 latte-ts-models**:
- `ChatMessage` (基础版本: `{ role, content: string }`)
- `ChatResponse`
- `ProviderConfig`, `ModelConfig`
- `Usage`, `UsageStats`
- Error 类

### 5.3 Phase 3: 逻辑迁移

**从 latte-ts-models/src/core/ai-client.ts 迁移**:

| 方法 | 目标位置 |
|------|----------|
| `executeToolUseLoop` | `orchestrator/tool-use-loop.ts` |
| `executeToolsParallel` | `orchestrator/parallel-executor.ts` |
| `executeToolWithRetry` | `executor/tool-executor.ts` |
| `buildToolResultMessage` | `executor/result-formatter.ts` |
| `cleanupHangingToolCalls` | `history/message-cleaner.ts` |
| `chatWithTools` | 通过 `ToolUseLoop` 封装 `AIClient.chat()` |
| `chatStream` | 通过 `ToolUseLoop` 封装 `AIClient.chat()` |

**新建模块**:
- `executor/message-converter.ts`: Agent ↔ Route 层转换
- `session/session-controller.ts`: 会话生命周期
- `session/hooks/hook-manager.ts`: Hook 管理

### 5.4 Phase 4: 导出更新

**latte-ts-models/src/index.ts** (精简后):
```typescript
// 核心客户端
export { AIClient, AIClientOptions } from './core/ai-client';

// 基础类型
export type {
  ProviderConfig,
  ModelConfig,
  ChatMessage,
  ChatResponse,
  ChatOptions,
  Usage,
  UsageStats,
  Logger,
} from './types/types';

// 错误类
export {
  NetworkError,
  HttpError,
  RateLimitError,
  NonRetryableError,
  StreamInterruptedError,
  ContextLengthExceededError,
} from './types/types';

// 工具函数
export { calculateBackoff, formatDelay } from './utils/backoff';
export { executeWithRetry, classifyError, RetryOptions, ErrorType } from './utils/retry';
export { extractJson } from './utils/json-extractor';
```

**latte-ts-agent/src/index.ts**:
```typescript
// 会话管理
export { SessionController } from './session';
export { HookManager } from './session/hooks';
export type { SessionConfig, SessionMode, HookType, HookContext } from './session';

// 执行器
export { ToolExecutor, MessageConverter } from './executor';
export type { ToolExecutionResult, MockConfig, MockFlakyConfig } from './executor';

// 编排器
export { ToolUseLoop, ParallelExecutor } from './orchestrator';
export type { ToolUseLoopOptions, ToolUseLoopResult, ToolUseLoopState } from './orchestrator';

// 历史
export { ChatHistory } from './history';
export type { HistoryPersistenceOptions, TruncateEvent } from './history';

// 协调器
export { AgentCoordinator } from './coordinator';
export type { AgentMessage, SessionSnapshot } from './coordinator';

// 工具类型
export type {
  Tool,
  ToolRegistry,
  ToolManager,
  ToolPackage,
  ToolHookEvent,
  ToolHookCallbacks,
} from './tools';
```

---

## 6. 测试策略

### 6.1 单元测试

每个模块独立测试:
- `ToolUseLoop`: 状态机转换、Token 阈值检测、摘要提取
- `MessageConverter`: 序列化/反序列化、边界情况
- `AgentCoordinator`: 消息队列、重试逻辑、Trace ID 验证
- `ToolExecutor`: Mock 功能、Schema 验证、不稳定网络模拟

### 6.2 集成测试

- 端到端 Tool Use 循环
- 多 Agent 协作场景
- 持久化恢复流程

### 6.3 性能测试

- 大量消息的 Token 计数效率
- 高并发工具执行
- 内存队列刷盘延迟

---

## 7. 成功标准

1. **功能完整性**: 所有迁移的功能在新包中正常工作
2. **API 兼容性**: 现有消费者只需更新导入路径
3. **测试覆盖**: 新包测试覆盖率 > 80%
4. **文档完整**: README 和 API 文档齐全
5. **性能无损**: 无显著性能退化

---

## 8. 风险与缓解

| 风险 | 缓解措施 |
|------|----------|
| 破坏现有功能 | 完整的单元测试和集成测试 |
| API 不兼容 | 保持方法签名一致，提供类型导出 |
| 性能退化 | 基准测试对比迁移前后性能 |
| 循环依赖 | 明确层级关系，严格单向依赖 |

---

## 9. 后续工作

完成本次迁移后，可考虑：
1. 实现 `project.md` 中规划的 `TaskOrchestrator` 和 `DependencyAnalyzer`
2. 添加 Redis 持久化支持
3. 实现 Worktree 隔离机制
4. 添加分布式协调支持
