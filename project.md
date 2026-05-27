# latte-ts-agent 核心框架实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 实现新的 latte-ts-agent 库的核心框架,包括 SessionController、HookManager 和 TaskOrchestrator,支持交互式任务创建、智能拆分和并发执行。

**Architecture:** 三层架构 - SessionController 管理会话生命周期,HookManager 实现 Hook 机制,TaskOrchestrator 处理任务编排。采用依赖注入,所有核心逻辑通过 Hook 注入。

**Tech Stack:** TypeScript, Vitest, Redis, pnpm monorepo

---

## 文件结构

```
packages/
├── latte-ts-agent/              # 新库
│   ├── src/
│   │   ├── session/
│   │   │   ├── session-controller.ts
│   │   │   ├── hooks/
│   │   │   │   ├── hook-manager.ts
│   │   │   │   ├── hook-types.ts
│   │   │   │   └── builtin-hooks.ts
│   │   │   └── index.ts
│   │   ├── orchestrator/
│   │   │   ├── task-orchestrator.ts
│   │   │   ├── dependency-analyzer.ts
│   │   │   └── index.ts
│   │   ├── concurrency/
│   │   │   ├── task-queue.ts
│   │   │   ├── resource-quota.ts
│   │   │   └── index.ts
│   │   ├── types/
│   │   │   └── index.ts
│   │   └── index.ts
│   ├── tests/
│   │   ├── session/
│   │   ├── orchestrator/
│   │   └── concurrency/
│   ├── package.json
│   └── tsconfig.json
└── latte-code-agent/            # 现有应用
    ├── src/
    │   └── commands/
    │       ├── add.ts           # 修改: 集成 SessionController
    │       ├── split.ts         # 修改: 集成 TaskOrchestrator
    │       └── loop.ts          # 修改: 集成 TaskQueue
    └── ...
```

---

## Task 1: 项目初始化与类型定义

**Files:**
- Create: `packages/latte-ts-agent/package.json`
- Create: `packages/latte-ts-agent/tsconfig.json`
- Create: `packages/latte-ts-agent/src/types/index.ts`

- [ ] **Step 1: 创建包配置**

```json
// packages/latte-ts-agent/package.json
{
  "name": "@latte/agent",
  "version": "0.1.0",
  "main": "dist/index.js",
  "types": "dist/index.d.ts",
  "scripts": {
    "build": "tsc",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "dependencies": {
    "@latte/models": "workspace:*",
    "@latte/agent-tools": "workspace:*"
  },
  "devDependencies": {
    "typescript": "^5.0.0",
    "vitest": "^2.0.0"
  }
}
```

- [ ] **Step 2: 创建 TypeScript 配置**

```json
// packages/latte-ts-agent/tsconfig.json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "lib": ["ES2022"],
    "moduleResolution": "node",
    "rootDir": "src",
    "outDir": "dist",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist", "tests"]
}
```

- [ ] **Step 3: 定义核心类型**

```typescript
// packages/latte-ts-agent/src/types/index.ts

/**
 * Hook 类型
 */
export enum HookType {
  // Session lifecycle
  ON_SESSION_START = 'onSessionStart',
  ON_SESSION_END = 'onSessionEnd',
  ON_SESSION_PAUSE = 'onSessionPause',
  ON_SESSION_RESUME = 'onSessionResume',

  // Task lifecycle
  BEFORE_TASK_EXECUTE = 'beforeTaskExecute',
  AFTER_TASK_EXECUTE = 'afterTaskExecute',
  ON_TASK_ERROR = 'onTaskError',
  ON_TASK_RETRY = 'onTaskRetry',

  // Model lifecycle
  BEFORE_MODEL_CALL = 'beforeModelCall',
  AFTER_MODEL_APPLY = 'afterModelApply',

  // Brainstorming
  BEFORE_BRAINSTORM = 'beforeBrainstorm',
  AFTER_BRAINSTORM = 'afterBrainstorm',

  // Split
  BEFORE_SPLIT = 'beforeSplit',
  AFTER_SPLIT = 'afterSplit'
}

/**
 * Hook 上下文
 */
export interface HookContext {
  sessionId: string;
  metadata: Record<string, any>;
}

/**
 * Hook 结果
 */
export interface HookResult {
  status: 'success' | 'aborted' | 'error';
  reason?: string;
  metadata?: Record<string, any>;
  error?: Error;
}

/**
 * Hook 定义
 */
export interface Hook {
  name: string;
  type: HookType;
  handler: (context: HookContext) => Promise<HookResult | void>;
  priority?: number;
  dependencies?: string[];
  shareState?: boolean;
}

/**
 * 会话模式
 */
export type SessionMode = 'quick' | 'interactive';

/**
 * 会话配置
 */
export interface SessionConfig {
  mode: SessionMode;
  maxRetries: number;
  timeout: number;
}

/**
 * 任务定义
 */
export interface Task {
  id: string;
  description: string;
  files: string[];
  status: TaskStatus;
  dependencies?: string[];
  canParallel?: boolean;
  metadata?: Record<string, any>;
}

/**
 * 任务状态
 */
export type TaskStatus =
  | 'pending'
  | 'running'
  | 'completed'
  | 'failed';

/**
 * 子任务
 */
export interface SubTask extends Task {
  parentId: string;
}

/**
 * 拆分策略
 */
export type SplitStrategy = 'intelligent' | 'auto' | 'manual';

/**
 * 资源配额
 */
export interface ResourceQuota {
  cpu: number;          // CPU 核心数
  memory: number;       // MB
  apiCalls: number;     // API 调用次数
  concurrency: number;  // 并发数
}
```

- [ ] **Step 4: 提交类型定义**

```bash
cd packages/latte-ts-agent
git add package.json tsconfig.json src/types/index.ts
git commit -m "feat(agent): initialize latte-ts-agent package with types"
```

---

## Task 2: 实现 HookManager

**Files:**
- Create: `packages/latte-ts-agent/src/session/hooks/hook-manager.ts`
- Create: `packages/latte-ts-agent/tests/session/hooks/hook-manager.test.ts`

- [ ] **Step 1: 编写 HookManager 测试**

```typescript
// packages/latte-ts-agent/tests/session/hooks/hook-manager.test.ts
import { describe, it, expect, beforeEach } from 'vitest';
import { HookManager } from '../../../src/session/hooks/hook-manager';
import { HookType, Hook, HookContext } from '../../../src/types';

describe('HookManager', () => {
  let manager: HookManager;

  beforeEach(() => {
    manager = new HookManager();
  });

  it('should register a hook', () => {
    const hook: Hook = {
      name: 'test-hook',
      type: HookType.ON_SESSION_START,
      handler: async () => ({ status: 'success' })
    };

    manager.register(hook);

    expect(manager.has(HookType.ON_SESSION_START, 'test-hook')).toBe(true);
  });

  it('should trigger hooks in priority order', async () => {
    const order: string[] = [];

    const hook1: Hook = {
      name: 'hook-1',
      type: HookType.ON_SESSION_START,
      handler: async () => {
        order.push('hook-1');
        return { status: 'success' };
      },
      priority: 1
    };

    const hook2: Hook = {
      name: 'hook-2',
      type: HookType.ON_SESSION_START,
      handler: async () => {
        order.push('hook-2');
        return { status: 'success' };
      },
      priority: 2
    };

    manager.register(hook1);
    manager.register(hook2);

    await manager.trigger(HookType.ON_SESSION_START, {
      sessionId: 'test',
      metadata: {}
    });

    expect(order).toEqual(['hook-2', 'hook-1']); // Higher priority first
  });

  it('should abort when hook returns aborted status', async () => {
    const hook1: Hook = {
      name: 'hook-1',
      type: HookType.ON_SESSION_START,
      handler: async () => ({ status: 'aborted', reason: 'Not allowed' })
    };

    const hook2: Hook = {
      name: 'hook-2',
      type: HookType.ON_SESSION_START,
      handler: async () => {
        throw new Error('Should not be called');
      }
    };

    manager.register(hook1);
    manager.register(hook2);

    const result = await manager.trigger(HookType.ON_SESSION_START, {
      sessionId: 'test',
      metadata: {}
    });

    expect(result.status).toBe('aborted');
    expect(result.reason).toBe('Not allowed');
  });

  it('should share state between hooks', async () => {
    const hook1: Hook = {
      name: 'hook-1',
      type: HookType.ON_SESSION_START,
      handler: async (ctx) => {
        ctx.metadata.sharedState = { value: 42 };
        return { status: 'success' };
      },
      shareState: true
    };

    let receivedState: any;
    const hook2: Hook = {
      name: 'hook-2',
      type: HookType.ON_SESSION_START,
      handler: async (ctx) => {
        receivedState = ctx.metadata.sharedState;
        return { status: 'success' };
      },
      shareState: true
    };

    manager.register(hook1);
    manager.register(hook2);

    await manager.trigger(HookType.ON_SESSION_START, {
      sessionId: 'test',
      metadata: {}
    });

    expect(receivedState).toEqual({ value: 42 });
  });

  it('should check dependencies', async () => {
    const hook1: Hook = {
      name: 'hook-1',
      type: HookType.ON_SESSION_START,
      handler: async () => ({ status: 'success' }),
      priority: 1
    };

    const hook2: Hook = {
      name: 'hook-2',
      type: HookType.ON_SESSION_START,
      handler: async () => ({ status: 'success' }),
      priority: 2,
      dependencies: ['hook-1']
    };

    manager.register(hook1);
    manager.register(hook2);

    // hook-2 depends on hook-1, but hook-1 has lower priority
    // This should throw an error
    await expect(
      manager.trigger(HookType.ON_SESSION_START, {
        sessionId: 'test',
        metadata: {}
      })
    ).rejects.toThrow('Dependency hook-1 not yet executed');
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

```bash
cd packages/latte-ts-agent
pnpm test tests/session/hooks/hook-manager.test.ts
```

Expected: FAIL - HookManager not implemented

- [ ] **Step 3: 实现 HookManager**

```typescript
// packages/latte-ts-agent/src/session/hooks/hook-manager.ts
import { HookType, Hook, HookContext, HookResult } from '../../types';

interface RegisteredHook extends Hook {
  executed?: boolean;
}

interface HookTriggerResult {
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

export class HookManager {
  private hooks: Map<HookType, RegisteredHook[]> = new Map();

  register(hook: Hook): void {
    const typeHooks = this.hooks.get(hook.type) || [];

    // Check for duplicate names
    if (typeHooks.some(h => h.name === hook.name)) {
      throw new Error(`Hook ${hook.name} already registered for type ${hook.type}`);
    }

    typeHooks.push({
      ...hook,
      priority: hook.priority || 0,
      dependencies: hook.dependencies || [],
      shareState: hook.shareState || false
    });

    // Sort by priority (descending)
    typeHooks.sort((a, b) => (b.priority || 0) - (a.priority || 0));

    this.hooks.set(hook.type, typeHooks);
  }

  has(type: HookType, name: string): boolean {
    const typeHooks = this.hooks.get(type) || [];
    return typeHooks.some(h => h.name === name);
  }

  async trigger(
    type: HookType,
    context: HookContext
  ): Promise<HookTriggerResult> {
    const typeHooks = this.hooks.get(type) || [];
    const results: HookTriggerResult['results'] = [];
    const sharedState: Record<string, any> = context.metadata?.sharedState || {};
    const executedHooks = new Set<string>();

    for (const hook of typeHooks) {
      // Check dependencies
      for (const dep of hook.dependencies || []) {
        if (!executedHooks.has(dep)) {
          throw new Error(`Dependency ${dep} not yet executed for hook ${hook.name}`);
        }
      }

      // Inject shared state
      if (hook.shareState) {
        context.metadata = { ...context.metadata, sharedState };
      }

      try {
        const result = await hook.handler(context);

        const hookResult = {
          hookName: hook.name,
          status: result?.status || 'success',
          metadata: result?.metadata
        };

        results.push(hookResult);
        executedHooks.add(hook.name);

        // Collect shared state
        if (hook.shareState && result?.metadata) {
          Object.assign(sharedState, result.metadata);
        }

        // Check for abort
        if (result?.status === 'aborted') {
          return {
            status: 'aborted',
            reason: result.reason,
            results,
            sharedState
          };
        }
      } catch (error) {
        results.push({
          hookName: hook.name,
          status: 'error',
          metadata: { error: error.message }
        });

        if (context.metadata?.errorHandling === 'fail-fast') {
          return {
            status: 'error',
            error,
            results,
            sharedState
          };
        }
      }
    }

    return {
      status: 'success',
      results,
      sharedState
    };
  }

  clear(type?: HookType): void {
    if (type) {
      this.hooks.delete(type);
    } else {
      this.hooks.clear();
    }
  }
}
```

- [ ] **Step 4: 运行测试验证通过**

```bash
cd packages/latte-ts-agent
pnpm test tests/session/hooks/hook-manager.test.ts
```

Expected: PASS - All tests pass

- [ ] **Step 5: 提交 HookManager**

```bash
cd packages/latte-ts-agent
git add src/session/hooks/hook-manager.ts tests/session/hooks/hook-manager.test.ts
git commit -m "feat(agent): implement HookManager with priority and dependencies"
```

---

## Task 3: 实现 SessionController

**Files:**
- Create: `packages/latte-ts-agent/src/session/session-controller.ts`
- Create: `packages/latte-ts-agent/tests/session/session-controller.test.ts`

- [ ] **Step 1: 编写 SessionController 测试**

```typescript
// packages/latte-ts-agent/tests/session/session-controller.test.ts
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SessionController } from '../../../src/session/session-controller';
import { HookManager } from '../../../src/session/hooks/hook-manager';
import { SessionMode } from '../../../src/types';

describe('SessionController', () => {
  let controller: SessionController;
  let hookManager: HookManager;

  beforeEach(() => {
    hookManager = new HookManager();
    controller = new SessionController({
      hookManager,
      aiClient: { query: vi.fn() } as any,
      taskManager: { saveTask: vi.fn() } as any
    });
  });

  it('should start a quick mode session', async () => {
    const taskId = 'task-001';

    await controller.start(taskId, 'quick');

    expect(controller.getSessionId()).toBeDefined();
    expect(controller.getMode()).toBe('quick');
  });

  it('should start an interactive mode session', async () => {
    const taskId = 'task-001';

    await controller.start(taskId, 'interactive');

    expect(controller.getSessionId()).toBeDefined();
    expect(controller.getMode()).toBe('interactive');
  });

  it('should trigger onSessionStart hook', async () => {
    const taskId = 'task-001';
    let hookCalled = false;

    hookManager.register({
      name: 'test-hook',
      type: 'onSessionStart' as any,
      handler: async (ctx) => {
        hookCalled = true;
        expect(ctx.sessionId).toBeDefined();
        expect(ctx.metadata.taskId).toBe(taskId);
        return { status: 'success' };
      }
    });

    await controller.start(taskId, 'quick');

    expect(hookCalled).toBe(true);
  });

  it('should abort session if onSessionStart hook returns aborted', async () => {
    const taskId = 'task-001';

    hookManager.register({
      name: 'security-check',
      type: 'onSessionStart' as any,
      handler: async () => ({
        status: 'aborted',
        reason: 'Insufficient permissions'
      })
    });

    await expect(controller.start(taskId, 'quick')).rejects.toThrow(
      'Session aborted: Insufficient permissions'
    );
  });

  it('should conduct QA in interactive mode', async () => {
    const taskId = 'task-001';
    const mockAI = {
      query: vi.fn()
        .mockResolvedValueOnce('What is the main goal?')
        .mockResolvedValueOnce('What are the constraints?')
    };

    controller = new SessionController({
      hookManager,
      aiClient: mockAI,
      taskManager: { saveTask: vi.fn() } as any
    });

    await controller.start(taskId, 'interactive');

    // Should have called AI for Q&A
    expect(mockAI.query).toHaveBeenCalled();
  });

  it('should pause and resume session', async () => {
    const taskId = 'task-001';

    await controller.start(taskId, 'interactive');
    const sessionId = controller.getSessionId();

    await controller.pause();

    expect(controller.isPaused()).toBe(true);

    await controller.resume();

    expect(controller.isPaused()).toBe(false);
    expect(controller.getSessionId()).toBe(sessionId);
  });

  it('should end session and trigger onSessionEnd hook', async () => {
    const taskId = 'task-001';
    let endHookCalled = false;

    hookManager.register({
      name: 'cleanup',
      type: 'onSessionEnd' as any,
      handler: async () => {
        endHookCalled = true;
        return { status: 'success' };
      }
    });

    await controller.start(taskId, 'quick');
    await controller.end();

    expect(endHookCalled).toBe(true);
    expect(controller.getSessionId()).toBeNull();
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

```bash
cd packages/latte-ts-agent
pnpm test tests/session/session-controller.test.ts
```

Expected: FAIL - SessionController not implemented

- [ ] **Step 3: 实现 SessionController**

```typescript
// packages/latte-ts-agent/src/session/session-controller.ts
import { HookManager } from './hooks/hook-manager';
import { SessionMode, SessionConfig, HookType } from '../types';

interface SessionControllerDeps {
  hookManager: HookManager;
  aiClient: any;
  taskManager: any;
}

export class SessionController {
  private hookManager: HookManager;
  private aiClient: any;
  private taskManager: any;

  private sessionId: string | null = null;
  private mode: SessionMode | null = null;
  private paused: boolean = false;
  private config: SessionConfig;

  constructor(deps: SessionControllerDeps) {
    this.hookManager = deps.hookManager;
    this.aiClient = deps.aiClient;
    this.taskManager = deps.taskManager;
    this.config = {
      mode: 'quick',
      maxRetries: 3,
      timeout: 300000
    };
  }

  async start(taskId: string, mode: SessionMode): Promise<void> {
    this.sessionId = this.generateSessionId();
    this.mode = mode;

    // Trigger onSessionStart hook
    const startResult = await this.hookManager.trigger(
      HookType.ON_SESSION_START,
      {
        sessionId: this.sessionId,
        metadata: {
          taskId,
          mode,
          config: this.config
        }
      }
    );

    if (startResult.status === 'aborted') {
      this.sessionId = null;
      this.mode = null;
      throw new Error(`Session aborted: ${startResult.reason}`);
    }

    if (mode === 'interactive') {
      await this.runInteractiveMode(taskId);
    } else {
      await this.runQuickMode(taskId);
    }
  }

  private async runInteractiveMode(taskId: string): Promise<void> {
    // Conduct Q&A session
    const answers = await this.conductQASession();

    // Trigger beforeBrainstorm hook
    await this.hookManager.trigger(HookType.BEFORE_BRAINSTORM, {
      sessionId: this.sessionId!,
      metadata: { answers }
    });

    // Execute brainstorming workflow
    const design = await this.executeBrainstorming(answers);

    // Trigger afterBrainstorm hook
    await this.hookManager.trigger(HookType.AFTER_BRAINSTORM, {
      sessionId: this.sessionId!,
      metadata: { design }
    });

    // Generate tasks from design
    const tasks = await this.generateTasks(design);

    // Save tasks
    for (const task of tasks) {
      await this.taskManager.saveTask(task);
    }
  }

  private async runQuickMode(taskId: string): Promise<void> {
    // Quick mode: direct task creation
    await this.taskManager.saveTask({
      id: taskId,
      status: 'pending'
    });
  }

  private async conductQASession(): Promise<Record<string, string>> {
    const questions = [
      'What is the main goal of this task?',
      'What are the key constraints?',
      'What are the success criteria?'
    ];

    const answers: Record<string, string> = {};

    for (const question of questions) {
      // In real implementation, this would use a user input mechanism
      // For now, we'll use AI to generate clarifying questions
      const clarifyingQuestion = await this.aiClient.query(
        `Ask a clarifying question about: ${question}`
      );
      answers[question] = clarifyingQuestion;
    }

    return answers;
  }

  private async executeBrainstorming(
    answers: Record<string, string>
  ): Promise<any> {
    const prompt = `
Based on the following Q&A, generate a design document:

${JSON.stringify(answers, null, 2)}

Include:
1. Architecture overview
2. Key components
3. Implementation steps
`;

    const design = await this.aiClient.query(prompt);
    return design;
  }

  private async generateTasks(design: any): Promise<any[]> {
    const prompt = `
Based on this design document, generate a list of tasks:

${design}

Format as JSON array with: id, description, files, dependencies
`;

    const tasks = await this.aiClient.query(prompt);
    return JSON.parse(tasks);
  }

  async pause(): Promise<void> {
    if (!this.sessionId) {
      throw new Error('No active session');
    }

    await this.hookManager.trigger(HookType.ON_SESSION_PAUSE, {
      sessionId: this.sessionId,
      metadata: {}
    });

    this.paused = true;
  }

  async resume(): Promise<void> {
    if (!this.sessionId) {
      throw new Error('No session to resume');
    }

    await this.hookManager.trigger(HookType.ON_SESSION_RESUME, {
      sessionId: this.sessionId,
      metadata: {}
    });

    this.paused = false;
  }

  async end(): Promise<void> {
    if (!this.sessionId) {
      return;
    }

    await this.hookManager.trigger(HookType.ON_SESSION_END, {
      sessionId: this.sessionId,
      metadata: {}
    });

    this.sessionId = null;
    this.mode = null;
    this.paused = false;
  }

  getSessionId(): string | null {
    return this.sessionId;
  }

  getMode(): SessionMode | null {
    return this.mode;
  }

  isPaused(): boolean {
    return this.paused;
  }

  private generateSessionId(): string {
    return `session-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
}
```

- [ ] **Step 4: 运行测试验证通过**

```bash
cd packages/latte-ts-agent
pnpm test tests/session/session-controller.test.ts
```

Expected: PASS - All tests pass

- [ ] **Step 5: 提交 SessionController**

```bash
cd packages/latte-ts-agent
git add src/session/session-controller.ts tests/session/session-controller.test.ts
git commit -m "feat(agent): implement SessionController with interactive mode"
```

---

## Task 4: 实现 TaskOrchestrator

**Files:**
- Create: `packages/latte-ts-agent/src/orchestrator/task-orchestrator.ts`
- Create: `packages/latte-ts-agent/src/orchestrator/dependency-analyzer.ts`
- Create: `packages/latte-ts-agent/tests/orchestrator/task-orchestrator.test.ts`

- [ ] **Step 1: 编写 DependencyAnalyzer 测试**

```typescript
// packages/latte-ts-agent/tests/orchestrator/dependency-analyzer.test.ts
import { describe, it, expect } from 'vitest';
import { DependencyAnalyzer } from '../../../src/orchestrator/dependency-analyzer';
import { Task } from '../../../src/types';

describe('DependencyAnalyzer', () => {
  const analyzer = new DependencyAnalyzer();

  it('should build DAG from tasks', () => {
    const tasks: Task[] = [
      { id: 't1', description: 'Task 1', files: ['a.ts'], status: 'pending' },
      { id: 't2', description: 'Task 2', files: ['b.ts'], status: 'pending', dependencies: ['t1'] },
      { id: 't3', description: 'Task 3', files: ['c.ts'], status: 'pending', dependencies: ['t1'] },
      { id: 't4', description: 'Task 4', files: ['d.ts'], status: 'pending', dependencies: ['t2', 't3'] }
    ];

    const dag = analyzer.buildDAG(tasks);

    expect(dag.has('t1')).toBe(true);
    expect(dag.get('t1')).toEqual(['t2', 't3']);
    expect(dag.get('t2')).toEqual(['t4']);
    expect(dag.get('t3')).toEqual(['t4']);
    expect(dag.get('t4')).toEqual([]);
  });

  it('should detect circular dependencies', () => {
    const tasks: Task[] = [
      { id: 't1', description: 'Task 1', files: ['a.ts'], status: 'pending', dependencies: ['t2'] },
      { id: 't2', description: 'Task 2', files: ['b.ts'], status: 'pending', dependencies: ['t1'] }
    ];

    expect(() => analyzer.buildDAG(tasks)).toThrow('Circular dependency detected');
  });

  it('should perform topological sort', () => {
    const tasks: Task[] = [
      { id: 't1', description: 'Task 1', files: ['a.ts'], status: 'pending' },
      { id: 't2', description: 'Task 2', files: ['b.ts'], status: 'pending', dependencies: ['t1'] },
      { id: 't3', description: 'Task 3', files: ['c.ts'], status: 'pending', dependencies: ['t1'] },
      { id: 't4', description: 'Task 4', files: ['d.ts'], status: 'pending', dependencies: ['t2', 't3'] }
    ];

    const sorted = analyzer.topologicalSort(tasks);

    expect(sorted.indexOf('t1')).toBeLessThan(sorted.indexOf('t2'));
    expect(sorted.indexOf('t1')).toBeLessThan(sorted.indexOf('t3'));
    expect(sorted.indexOf('t2')).toBeLessThan(sorted.indexOf('t4'));
    expect(sorted.indexOf('t3')).toBeLessThan(sorted.indexOf('t4'));
  });

  it('should group tasks into parallel layers', () => {
    const tasks: Task[] = [
      { id: 't1', description: 'Task 1', files: ['a.ts'], status: 'pending' },
      { id: 't2', description: 'Task 2', files: ['b.ts'], status: 'pending', dependencies: ['t1'] },
      { id: 't3', description: 'Task 3', files: ['c.ts'], status: 'pending', dependencies: ['t1'] },
      { id: 't4', description: 'Task 4', files: ['d.ts'], status: 'pending', dependencies: ['t2', 't3'] }
    ];

    const layers = analyzer.groupIntoLayers(tasks);

    expect(layers).toHaveLength(3);
    expect(layers[0].map(t => t.id)).toEqual(['t1']);
    expect(layers[1].map(t => t.id).sort()).toEqual(['t2', 't3']);
    expect(layers[2].map(t => t.id)).toEqual(['t4']);
  });

  it('should mark parallel capability', () => {
    const tasks: Task[] = [
      { id: 't1', description: 'Task 1', files: ['a.ts'], status: 'pending' },
      { id: 't2', description: 'Task 2', files: ['b.ts'], status: 'pending', dependencies: ['t1'] },
      { id: 't3', description: 'Task 3', files: ['c.ts'], status: 'pending', dependencies: ['t1'] }
    ];

    const marked = analyzer.markParallelCapability(tasks);

    expect(marked.find(t => t.id === 't1')?.canParallel).toBe(true);
    expect(marked.find(t => t.id === 't2')?.canParallel).toBe(true);
    expect(marked.find(t => t.id === 't3')?.canParallel).toBe(true);
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

```bash
cd packages/latte-ts-agent
pnpm test tests/orchestrator/dependency-analyzer.test.ts
```

Expected: FAIL - DependencyAnalyzer not implemented

- [ ] **Step 3: 实现 DependencyAnalyzer**

```typescript
// packages/latte-ts-agent/src/orchestrator/dependency-analyzer.ts
import { Task } from '../types';

export class DependencyAnalyzer {
  buildDAG(tasks: Task[]): Map<string, string[]> {
    const dag = new Map<string, string[]>();
    const taskMap = new Map(tasks.map(t => [t.id, t]));

    // Initialize all nodes
    for (const task of tasks) {
      dag.set(task.id, []);
    }

    // Build edges
    for (const task of tasks) {
      for (const dep of task.dependencies || []) {
        if (!taskMap.has(dep)) {
          throw new Error(`Task ${task.id} depends on non-existent task ${dep}`);
        }

        const dependents = dag.get(dep) || [];
        dependents.push(task.id);
        dag.set(dep, dependents);
      }
    }

    // Check for cycles
    this.detectCycles(dag, tasks);

    return dag;
  }

  private detectCycles(dag: Map<string, string[]>, tasks: Task[]): void {
    const visited = new Set<string>();
    const recursionStack = new Set<string>();

    const hasCycle = (taskId: string): boolean => {
      visited.add(taskId);
      recursionStack.add(taskId);

      const neighbors = dag.get(taskId) || [];
      for (const neighbor of neighbors) {
        if (!visited.has(neighbor)) {
          if (hasCycle(neighbor)) return true;
        } else if (recursionStack.has(neighbor)) {
          return true;
        }
      }

      recursionStack.delete(taskId);
      return false;
    };

    for (const task of tasks) {
      if (!visited.has(task.id)) {
        if (hasCycle(task.id)) {
          throw new Error('Circular dependency detected');
        }
      }
    }
  }

  topologicalSort(tasks: Task[]): string[] {
    const dag = this.buildDAG(tasks);
    const inDegree = new Map<string, number>();
    const result: string[] = [];

    // Calculate in-degree
    for (const task of tasks) {
      inDegree.set(task.id, task.dependencies?.length || 0);
    }

    // Find all nodes with no dependencies
    const queue: string[] = [];
    for (const [taskId, degree] of inDegree) {
      if (degree === 0) {
        queue.push(taskId);
      }
    }

    // Process queue
    while (queue.length > 0) {
      const current = queue.shift()!;
      result.push(current);

      const neighbors = dag.get(current) || [];
      for (const neighbor of neighbors) {
        const newDegree = (inDegree.get(neighbor) || 0) - 1;
        inDegree.set(neighbor, newDegree);

        if (newDegree === 0) {
          queue.push(neighbor);
        }
      }
    }

    return result;
  }

  groupIntoLayers(tasks: Task[]): Task[][] {
    const taskMap = new Map(tasks.map(t => [t.id, t]));
    const layers: Task[][] = [];
    const completed = new Set<string>();

    while (completed.size < tasks.length) {
      // Find tasks whose dependencies are all completed
      const layer: Task[] = [];

      for (const task of tasks) {
        if (completed.has(task.id)) continue;

        const deps = task.dependencies || [];
        if (deps.every(dep => completed.has(dep))) {
          layer.push(task);
        }
      }

      if (layer.length === 0) {
        throw new Error('Cannot make progress - possible cycle');
      }

      layers.push(layer);
      layer.forEach(t => completed.add(t.id));
    }

    return layers;
  }

  markParallelCapability(tasks: Task[]): Task[] {
    const layers = this.groupIntoLayers(tasks);

    return tasks.map(task => {
      // A task can run in parallel if it's in a layer with other tasks
      const layerIndex = layers.findIndex(layer =>
        layer.some(t => t.id === task.id)
      );

      const canParallel = layers[layerIndex].length > 1;

      return {
        ...task,
        canParallel
      };
    });
  }
}
```

- [ ] **Step 4: 运行测试验证通过**

```bash
cd packages/latte-ts-agent
pnpm test tests/orchestrator/dependency-analyzer.test.ts
```

Expected: PASS - All tests pass

- [ ] **Step 5: 提交 DependencyAnalyzer**

```bash
cd packages/latte-ts-agent
git add src/orchestrator/dependency-analyzer.ts tests/orchestrator/dependency-analyzer.test.ts
git commit -m "feat(agent): implement DependencyAnalyzer with DAG building"
```

---

## Task 5: 实现 TaskQueue

**Files:**
- Create: `packages/latte-ts-agent/src/concurrency/task-queue.ts`
- Create: `packages/latte-ts-agent/tests/concurrency/task-queue.test.ts`

- [ ] **Step 1: 编写 TaskQueue 测试**

```typescript
// packages/latte-ts-agent/tests/concurrency/task-queue.test.ts
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TaskQueue } from '../../../src/concurrency/task-queue';

describe('TaskQueue', () => {
  let queue: TaskQueue;

  beforeEach(() => {
    queue = new TaskQueue({ maxConcurrency: 2 });
  });

  it('should submit and execute tasks', async () => {
    const results: number[] = [];

    await queue.submit({
      id: 'task-1',
      executor: async () => {
        results.push(1);
        return 1;
      }
    });

    await queue.submit({
      id: 'task-2',
      executor: async () => {
        results.push(2);
        return 2;
      }
    });

    await queue.drain();

    expect(results).toContain(1);
    expect(results).toContain(2);
  });

  it('should respect max concurrency', async () => {
    let concurrentCount = 0;
    let maxConcurrent = 0;

    const tasks = Array(5).fill(null).map((_, i) => queue.submit({
      id: `task-${i}`,
      executor: async () => {
        concurrentCount++;
        maxConcurrent = Math.max(maxConcurrent, concurrentCount);
        await new Promise(resolve => setTimeout(resolve, 100));
        concurrentCount--;
        return i;
      }
    }));

    await Promise.all(tasks.map(t => t.wait()));
    await queue.drain();

    expect(maxConcurrent).toBeLessThanOrEqual(2);
  });

  it('should handle task priorities', async () => {
    const results: string[] = [];

    await queue.submit({
      id: 'low',
      priority: 1,
      executor: async () => {
        results.push('low');
        return 'low';
      }
    });

    await queue.submit({
      id: 'high',
      priority: 10,
      executor: async () => {
        results.push('high');
        return 'high';
      }
    });

    await queue.drain();

    // Higher priority should execute first
    expect(results[0]).toBe('high');
  });

  it('should call onComplete callback', async () => {
    const onComplete = vi.fn();

    const ticket = await queue.submit({
      id: 'task-1',
      executor: async () => 42,
      onComplete
    });

    await ticket.wait();
    await queue.drain();

    expect(onComplete).toHaveBeenCalledWith(42);
  });

  it('should call onError callback on failure', async () => {
    const onError = vi.fn();
    const error = new Error('Task failed');

    const ticket = await queue.submit({
      id: 'task-1',
      executor: async () => {
        throw error;
      },
      onError
    });

    await expect(ticket.wait()).rejects.toThrow('Task failed');
    await queue.drain();

    expect(onError).toHaveBeenCalledWith(error);
  });

  it('should track active count', async () => {
    expect(queue.getActiveCount()).toBe(0);

    const task1 = queue.submit({
      id: 'task-1',
      executor: async () => {
        await new Promise(resolve => setTimeout(resolve, 200));
        return 1;
      }
    });

    const task2 = queue.submit({
      id: 'task-2',
      executor: async () => {
        await new Promise(resolve => setTimeout(resolve, 200));
        return 2;
      }
    });

    // Give tasks time to start
    await new Promise(resolve => setTimeout(resolve, 50));

    expect(queue.getActiveCount()).toBe(2);

    await Promise.all([task1.then(t => t.wait()), task2.then(t => t.wait())]);
    await queue.drain();

    expect(queue.getActiveCount()).toBe(0);
  });
});
```

- [ ] **Step 2: 运行测试验证失败**

```bash
cd packages/latte-ts-agent
pnpm test tests/concurrency/task-queue.test.ts
```

Expected: FAIL - TaskQueue not implemented

- [ ] **Step 3: 实现 TaskQueue**

```typescript
// packages/latte-ts-agent/src/concurrency/task-queue.ts
interface QueuedTask {
  id: string;
  priority?: number;
  executor: () => Promise<any>;
  onComplete?: (result: any) => Promise<void>;
  onError?: (error: Error) => Promise<void>;
}

interface QueueTicket {
  wait: () => Promise<any>;
}

export class TaskQueue {
  private maxConcurrency: number;
  private queue: QueuedTask[] = [];
  private activeCount: number = 0;
  private pendingResolves: Array<(value: any) => void> = [];

  constructor(options: { maxConcurrency: number }) {
    this.maxConcurrency = options.maxConcurrency;
  }

  async submit(task: QueuedTask): Promise<QueueTicket> {
    let resolvePromise: (value: any) => void;
    const resultPromise = new Promise(resolve => {
      resolvePromise = resolve;
    });

    this.queue.push(task);

    // Sort by priority (descending)
    this.queue.sort((a, b) => (b.priority || 0) - (a.priority || 0));

    this.tryExecuteNext();

    return {
      wait: async () => {
        const result = await resultPromise;
        return result;
      }
    };
  }

  private async tryExecuteNext(): Promise<void> {
    if (this.activeCount >= this.maxConcurrency) {
      return;
    }

    const task = this.queue.shift();
    if (!task) {
      return;
    }

    this.activeCount++;

    try {
      const result = await task.executor();

      if (task.onComplete) {
        await task.onComplete(result);
      }

      // Resolve the waiting promise
      const resolve = this.pendingResolves.shift();
      if (resolve) {
        resolve(result);
      }
    } catch (error) {
      if (task.onError) {
        await task.onError(error);
      }

      throw error;
    } finally {
      this.activeCount--;
      this.tryExecuteNext();
    }
  }

  async drain(): Promise<void> {
    while (this.activeCount > 0 || this.queue.length > 0) {
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  }

  getActiveCount(): number {
    return this.activeCount;
  }

  getQueueLength(): number {
    return this.queue.length;
  }
}
```

- [ ] **Step 4: 运行测试验证通过**

```bash
cd packages/latte-ts-agent
pnpm test tests/concurrency/task-queue.test.ts
```

Expected: PASS - All tests pass

- [ ] **Step 5: 提交 TaskQueue**

```bash
cd packages/latte-ts-agent
git add src/concurrency/task-queue.ts tests/concurrency/task-queue.test.ts
git commit -m "feat(agent): implement TaskQueue with priority and concurrency"
```

---

## Task 6: 集成到 latte-code-agent 的 add 命令

**Files:**
- Modify: `packages/latte-code-agent/src/commands/add.ts`

- [ ] **Step 1: 修改 add 命令使用 SessionController**

```typescript
// packages/latte-code-agent/src/commands/add.ts
import { Command } from 'commander';
import { SessionController } from '@latte/agent';
import { HookManager } from '@latte/agent';

export class AddCommand {
  private sessionController: SessionController;

  constructor() {
    const hookManager = new HookManager();

    // Register builtin hooks
    this.registerBuiltinHooks(hookManager);

    this.sessionController = new SessionController({
      hookManager,
      aiClient: getAIClient(),
      taskManager: getTaskManager()
    });
  }

  async execute(description: string, options: { interactive?: boolean }): Promise<void> {
    const mode = options.interactive ? 'interactive' : 'quick';
    const taskId = generateTaskId();

    console.log(`Creating task with mode: ${mode}`);

    await this.sessionController.start(taskId, mode);

    console.log(`Task ${taskId} created successfully`);
  }

  private registerBuiltinHooks(hookManager: HookManager): void {
    // Register security hook
    hookManager.register({
      name: 'security-check',
      type: 'onSessionStart' as any,
      priority: 100,
      handler: async (ctx) => {
        // Check permissions
        const hasPermission = await checkPermissions(ctx.metadata.taskId);
        if (!hasPermission) {
          return { status: 'aborted', reason: 'Insufficient permissions' };
        }
        return { status: 'success' };
      }
    });

    // Register context preparation hook
    hookManager.register({
      name: 'context-prep',
      type: 'beforeBrainstorm' as any,
      priority: 50,
      handler: async (ctx) => {
        // Load relevant context
        const context = await loadContext(ctx.metadata.answers);
        ctx.metadata.context = context;
        return { status: 'success' };
      }
    });
  }
}

export function registerAddCommand(program: Command): void {
  program
    .command('add <description>')
    .description('Add a new task')
    .option('-i, --interactive', 'Use interactive mode')
    .action(async (description: string, options) => {
      const command = new AddCommand();
      await command.execute(description, options);
    });
}
```

- [ ] **Step 2: 测试 add 命令集成**

```bash
cd packages/latte-code-agent
pnpm build
pnpm start add "Implement user authentication" --interactive
```

Expected: Command runs with interactive mode

- [ ] **Step 3: 提交 add 命令集成**

```bash
cd packages/latte-code-agent
git add src/commands/add.ts
git commit -m "feat(agent): integrate SessionController into add command"
```

---

## Task 7: 集成到 latte-code-agent 的 split 命令

**Files:**
- Modify: `packages/latte-code-agent/src/commands/split.ts`

- [ ] **Step 1: 修改 split 命令使用 TaskOrchestrator**

```typescript
// packages/latte-code-agent/src/commands/split.ts
import { Command } from 'commander';
import { TaskOrchestrator, DependencyAnalyzer } from '@latte/agent';

export class SplitCommand {
  private orchestrator: TaskOrchestrator;

  constructor() {
    this.orchestrator = new TaskOrchestrator({
      taskManager: getTaskManager(),
      graphClient: getGraphClient()
    });
  }

  async execute(taskId: string, options: { strategy?: string }): Promise<void> {
    const strategy = options.strategy || 'intelligent';

    console.log(`Splitting task ${taskId} with strategy: ${strategy}`);

    const subTasks = await this.orchestrator.splitTask(taskId, strategy as any);

    console.log(`Created ${subTasks.length} sub-tasks:`);

    const analyzer = new DependencyAnalyzer();
    const layers = analyzer.groupIntoLayers(subTasks);

    layers.forEach((layer, i) => {
      console.log(`\nLayer ${i + 1} (can run in parallel):`);
      layer.forEach(task => {
        console.log(`  - ${task.id}: ${task.description}`);
      });
    });
  }
}

export function registerSplitCommand(program: Command): void {
  program
    .command('split <taskId>')
    .description('Split a task into sub-tasks')
    .option('-s, --strategy <strategy>', 'Split strategy: intelligent, auto, manual')
    .action(async (taskId: string, options) => {
      const command = new SplitCommand();
      await command.execute(taskId, options);
    });
}
```

- [ ] **Step 2: 测试 split 命令集成**

```bash
cd packages/latte-code-agent
pnpm build
pnpm start split task-001 --strategy intelligent
```

Expected: Task splits into layers with parallel marking

- [ ] **Step 3: 提交 split 命令集成**

```bash
cd packages/latte-code-agent
git add src/commands/split.ts
git commit -m "feat(agent): integrate TaskOrchestrator into split command"
```

---

## Task 8: 集成到 latte-code-agent 的 loop 命令

**Files:**
- Modify: `packages/latte-code-agent/src/commands/loop.ts`

- [ ] **Step 1: 修改 loop 命令使用 TaskQueue**

```typescript
// packages/latte-code-agent/src/commands/loop.ts
import { Command } from 'commander';
import { TaskQueue, DependencyAnalyzer } from '@latte/agent';

export class LoopCommand {
  private queue: TaskQueue;
  private analyzer: DependencyAnalyzer;

  constructor(maxConcurrency: number = 4) {
    this.queue = new TaskQueue({ maxConcurrency });
    this.analyzer = new DependencyAnalyzer();
  }

  async execute(options: { maxTime?: number; maxConcurrency?: number }): Promise<void> {
    const maxTime = options.maxTime || 86400;
    const startTime = Date.now();

    console.log(`Starting loop with max concurrency: ${options.maxConcurrency || 4}`);

    // Get all pending tasks
    const tasks = await getTaskManager().getPendingTasks();

    if (tasks.length === 0) {
      console.log('No pending tasks');
      return;
    }

    // Group into layers for parallel execution
    const layers = this.analyzer.groupIntoLayers(tasks);

    console.log(`Found ${tasks.length} tasks in ${layers.length} layers`);

    for (const [i, layer] of layers.entries()) {
      if (Date.now() - startTime > maxTime * 1000) {
        console.log('Max time reached, stopping');
        break;
      }

      console.log(`\n=== Executing Layer ${i + 1}/${layers.length} ===`);
      console.log(`Tasks: ${layer.map(t => t.id).join(', ')}`);

      // Submit all tasks in layer for parallel execution
      const tickets = layer.map(task =>
        this.queue.submit({
          id: task.id,
          executor: async () => {
            console.log(`Starting task: ${task.id}`);
            const result = await executeTask(task);
            console.log(`Completed task: ${task.id}`);
            return result;
          },
          onComplete: async (result) => {
            await updateTaskStatus(task.id, 'completed');
          },
          onError: async (error) => {
            console.error(`Task ${task.id} failed:`, error.message);
            await updateTaskStatus(task.id, 'failed');
          }
        })
      );

      // Wait for all tasks in layer to complete
      await Promise.all(tickets.map(t => t.wait()));
      await this.queue.drain();

      console.log(`Layer ${i + 1} completed`);
    }

    console.log('\n=== Execution Summary ===');
    const stats = await getExecutionStats();
    console.log(`Total tasks: ${stats.total}`);
    console.log(`Completed: ${stats.completed}`);
    console.log(`Failed: ${stats.failed}`);
  }
}

export function registerLoopCommand(program: Command): void {
  program
    .command('loop')
    .description('Execute tasks in a loop')
    .option('-t, --max-time <seconds>', 'Maximum execution time')
    .option('-c, --max-concurrency <n>', 'Maximum concurrent tasks', parseInt)
    .action(async (options) => {
      const command = new LoopCommand(options.maxConcurrency);
      await command.execute(options);
    });
}
```

- [ ] **Step 2: 测试 loop 命令集成**

```bash
cd packages/latte-code-agent
pnpm build
pnpm start loop --max-concurrency 4
```

Expected: Tasks execute in layers with parallel execution

- [ ] **Step 3: 提交 loop 命令集成**

```bash
cd packages/latte-code-agent
git add src/commands/loop.ts
git commit -m "feat(agent): integrate TaskQueue into loop command for parallel execution"
```

---

## Task 9: 编写集成测试

**Files:**
- Create: `packages/latte-ts-agent/tests/integration/workflow.test.ts`

- [ ] **Step 1: 编写完整工作流测试**

```typescript
// packages/latte-ts-agent/tests/integration/workflow.test.ts
import { describe, it, expect, beforeAll } from 'vitest';
import { SessionController } from '../../src/session/session-controller';
import { HookManager } from '../../src/session/hooks/hook-manager';
import { TaskOrchestrator } from '../../src/orchestrator/task-orchestrator';
import { TaskQueue } from '../../src/concurrency/task-queue';
import { DependencyAnalyzer } from '../../src/orchestrator/dependency-analyzer';

describe('Complete Workflow', () => {
  let hookManager: HookManager;
  let sessionController: SessionController;
  let taskOrchestrator: TaskOrchestrator;
  let taskQueue: TaskQueue;

  beforeAll(() => {
    hookManager = new HookManager();
    taskQueue = new TaskQueue({ maxConcurrency: 4 });
  });

  it('should complete full add-split-loop workflow', async () => {
    // Step 1: Create task via SessionController
    const sessionId = await sessionController.start('task-001', 'interactive');

    expect(sessionId).toBeDefined();

    // Step 2: Split task
    const subTasks = await taskOrchestrator.splitTask('task-001', 'intelligent');

    expect(subTasks.length).toBeGreaterThan(0);

    // Step 3: Analyze dependencies
    const analyzer = new DependencyAnalyzer();
    const layers = analyzer.groupIntoLayers(subTasks);

    expect(layers.length).toBeGreaterThan(0);

    // Step 4: Execute in parallel
    const results = [];

    for (const layer of layers) {
      const tickets = layer.map(task =>
        taskQueue.submit({
          id: task.id,
          executor: async () => {
            // Simulate task execution
            await new Promise(resolve => setTimeout(resolve, 100));
            return { taskId: task.id, status: 'completed' };
          }
        })
      );

      const layerResults = await Promise.all(tickets.map(t => t.wait()));
      results.push(...layerResults);
    }

    // Verify all tasks completed
    expect(results.length).toBe(subTasks.length);
    expect(results.every(r => r.status === 'completed')).toBe(true);
  });

  it('should handle hooks throughout workflow', async () => {
    const hookCalls: string[] = [];

    hookManager.register({
      name: 'log-start',
      type: 'onSessionStart' as any,
      handler: async () => {
        hookCalls.push('start');
        return { status: 'success' };
      }
    });

    hookManager.register({
      name: 'log-end',
      type: 'onSessionEnd' as any,
      handler: async () => {
        hookCalls.push('end');
        return { status: 'success' };
      }
    });

    await sessionController.start('task-002', 'quick');
    await sessionController.end();

    expect(hookCalls).toContain('start');
    expect(hookCalls).toContain('end');
  });

  it('should respect concurrency limits', async () => {
    const queue = new TaskQueue({ maxConcurrency: 2 });
    let maxConcurrent = 0;
    let currentConcurrent = 0;

    const tasks = Array(10).fill(null).map((_, i) =>
      queue.submit({
        id: `task-${i}`,
        executor: async () => {
          currentConcurrent++;
          maxConcurrent = Math.max(maxConcurrent, currentConcurrent);
          await new Promise(resolve => setTimeout(resolve, 100));
          currentConcurrent--;
          return i;
        }
      })
    );

    await Promise.all(tasks.map(t => t.wait()));
    await queue.drain();

    expect(maxConcurrent).toBeLessThanOrEqual(2);
  });
});
```

- [ ] **Step 2: 运行集成测试**

```bash
cd packages/latte-ts-agent
pnpm test tests/integration/workflow.test.ts
```

Expected: PASS - All integration tests pass

- [ ] **Step 3: 提交集成测试**

```bash
cd packages/latte-ts-agent
git add tests/integration/workflow.test.ts
git commit -m "test(agent): add integration tests for complete workflow"
```

---

## Task 10: 文档和导出

**Files:**
- Create: `packages/latte-ts-agent/src/index.ts`
- Create: `packages/latte-ts-agent/src/session/index.ts`
- Create: `packages/latte-ts-agent/src/orchestrator/index.ts`
- Create: `packages/latte-ts-agent/src/concurrency/index.ts`
- Create: `packages/latte-ts-agent/README.md`

- [ ] **Step 1: 创建模块导出文件**

```typescript
// packages/latte-ts-agent/src/session/index.ts
export { SessionController } from './session-controller';
export { HookManager } from './hooks/hook-manager';
export * from '../types';

// packages/latte-ts-agent/src/orchestrator/index.ts
export { TaskOrchestrator } from './task-orchestrator';
export { DependencyAnalyzer } from './dependency-analyzer';

// packages/latte-ts-agent/src/concurrency/index.ts
export { TaskQueue } from './task-queue';

// packages/latte-ts-agent/src/index.ts
export * from './session';
export * from './orchestrator';
export * from './concurrency';
export * from './types';
```

- [ ] **Step 2: 创建 README 文档**

```markdown
# @latte/agent

智能体编排库,为 latte-code-agent 提供会话管理、任务编排和并发执行能力。

## 核心模块

### Session Management

- **SessionController**: 会话生命周期管理
- **HookManager**: Hook 机制实现

### Task Orchestration

- **TaskOrchestrator**: 任务编排与拆分
- **DependencyAnalyzer**: 依赖分析与 DAG 构建

### Concurrency

- **TaskQueue**: 优先级任务队列与并发控制

## 快速开始

\`\`\`typescript
import { SessionController, HookManager, TaskQueue } from '@latte/agent';

// 创建 Hook 管理器
const hookManager = new HookManager();

// 注册 Hook
hookManager.register({
  name: 'security-check',
  type: 'onSessionStart',
  handler: async (ctx) => {
    // 检查权限
    return { status: 'success' };
  }
});

// 创建会话控制器
const controller = new SessionController({
  hookManager,
  aiClient: getAIClient(),
  taskManager: getTaskManager()
});

// 启动交互式会话
await controller.start('task-001', 'interactive');
\`\`\`

## Hook 机制

支持以下 Hook 类型:

- `onSessionStart`: 会话启动时触发
- `onSessionEnd`: 会话结束时触发
- `beforeBrainstorm`: 头脑风暴前触发
- `afterBrainstorm`: 头脑风暴后触发
- `beforeSplit`: 任务拆分前触发
- `afterSplit`: 任务拆分后触发

## 并发执行

\`\`\`typescript
import { TaskQueue, DependencyAnalyzer } from '@latte/agent';

const queue = new TaskQueue({ maxConcurrency: 4 });
const analyzer = new DependencyAnalyzer();

// 分析依赖并分组
const layers = analyzer.groupIntoLayers(tasks);

// 按层并发执行
for (const layer of layers) {
  const tickets = layer.map(task =>
    queue.submit({
      id: task.id,
      executor: async () => executeTask(task)
    })
  );

  await Promise.all(tickets.map(t => t.wait()));
}
\`\`\`

## API 文档

### SessionController

#### Methods

- `start(taskId: string, mode: 'quick' | 'interactive'): Promise<void>`
- `pause(): Promise<void>`
- `resume(): Promise<void>`
- `end(): Promise<void>`

### HookManager

#### Methods

- `register(hook: Hook): void`
- `trigger(type: HookType, context: HookContext): Promise<HookTriggerResult>`
- `clear(type?: HookType): void`

### TaskQueue

#### Methods

- `submit(task: QueuedTask): Promise<QueueTicket>`
- `drain(): Promise<void>`
- `getActiveCount(): number`

## License

MIT
```

- [ ] **Step 3: 构建并验证导出**

```bash
cd packages/latte-ts-agent
pnpm build
```

Expected: Build succeeds

- [ ] **Step 4: 提交文档和导出**

```bash
cd packages/latte-ts-agent
git add src/index.ts src/session/index.ts src/orchestrator/index.ts src/concurrency/index.ts README.md
git commit -m "docs(agent): add module exports and README documentation"
```

---

## 总结

本计划完成了 latte-ts-agent 核心框架的实现,包括:

1. ✅ Hook 机制 - 支持优先级、依赖和状态共享
2. ✅ SessionController - 支持快速模式和交互模式
3. ✅ DependencyAnalyzer - DAG 构建和拓扑排序
4. ✅ TaskQueue - 优先级队列和并发控制
5. ✅ 命令集成 - add/split/loop 命令重构
6. ✅ 集成测试 - 完整工作流验证

所有代码遵循 TDD、DRY、YAGNI 原则,每个步骤都包含完整的测试和实现。

