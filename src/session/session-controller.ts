/**
 * SessionController - 会话生命周期管理
 *
 * 管理会话的完整生命周期，支持 quick 和 interactive 两种模式。
 */

import { HookManager, HookType, Hook, HookContext } from './hooks/hook-manager';
import type { AIClient } from 'latte-ts-models';

/** 会话模式 */
export type SessionMode = 'quick' | 'interactive';

/** 会话配置 */
export interface SessionConfig {
  mode: SessionMode;
  maxRetries: number;
  timeout: number;
}

/** SessionController 依赖 */
export interface SessionControllerDeps {
  hookManager: HookManager;
  aiClient: AIClient;
}

/**
 * 会话控制器
 */
export class SessionController {
  private hookManager: HookManager;
  private aiClient: AIClient;

  private sessionId: string | null = null;
  private mode: SessionMode | null = null;
  private paused: boolean = false;
  private config: SessionConfig;

  constructor(deps: SessionControllerDeps) {
    this.hookManager = deps.hookManager;
    this.aiClient = deps.aiClient;
    this.config = {
      mode: 'quick',
      maxRetries: 3,
      timeout: 300000,
    };
  }

  /** 启动会话 */
  async start(taskId: string, mode: SessionMode): Promise<string> {
    this.sessionId = this.generateSessionId();
    this.mode = mode;

    const startResult = await this.hookManager.trigger(HookType.ON_SESSION_START, {
      sessionId: this.sessionId,
      metadata: { taskId, mode, config: this.config },
    });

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

    return this.sessionId;
  }

  /** Quick 模式 */
  private async runQuickMode(taskId: string): Promise<void> {
    // 直接开始执行
    await this.hookManager.trigger(HookType.BEFORE_TASK_EXECUTE, {
      sessionId: this.sessionId!,
      metadata: { taskId, mode: 'quick' },
    });
  }

  /** Interactive 模式 */
  private async runInteractiveMode(taskId: string): Promise<void> {
    const questions = [
      'What is the main goal of this task?',
      'What are the key constraints?',
      'What are the success criteria?',
    ];

    const answers: Record<string, string> = {};

    for (const question of questions) {
      const clarifyingQuestion = await this.aiClient.query(
        `Ask a clarifying question about: ${question}`
      );
      answers[question] = clarifyingQuestion;
    }

    // 触发头脑风暴
    await this.hookManager.trigger(HookType.BEFORE_BRAINSTORM, {
      sessionId: this.sessionId!,
      metadata: { answers },
    });

    const prompt = `Based on the following Q&A, generate a design document:\n\n${JSON.stringify(answers, null, 2)}\n\nInclude: 1. Architecture overview 2. Key components 3. Implementation steps`;
    const design = await this.aiClient.query(prompt);

    await this.hookManager.trigger(HookType.AFTER_BRAINSTORM, {
      sessionId: this.sessionId!,
      metadata: { design },
    });

    const taskPrompt = `Based on this design document, generate a list of tasks:\n\n${design}\n\nFormat as JSON array with: id, description, files, dependencies`;
    const tasks = await this.aiClient.query(taskPrompt);

    try {
      const parsedTasks = JSON.parse(tasks);
      for (const task of parsedTasks) {
        if (task.id) {
          // Tasks parsed - will be saved by caller
          console.log(`Generated task: ${task.id}`);
        }
      }
    } catch {
      console.warn('Failed to parse generated tasks');
    }
  }

  /** 暂停会话 */
  async pause(): Promise<void> {
    if (!this.sessionId) throw new Error('No active session');

    await this.hookManager.trigger(HookType.ON_SESSION_PAUSE, {
      sessionId: this.sessionId,
      metadata: {},
    });

    this.paused = true;
  }

  /** 恢复会话 */
  async resume(): Promise<void> {
    if (!this.sessionId) throw new Error('No session to resume');

    await this.hookManager.trigger(HookType.ON_SESSION_RESUME, {
      sessionId: this.sessionId,
      metadata: {},
    });

    this.paused = false;
  }

  /** 结束会话 */
  async end(): Promise<void> {
    if (!this.sessionId) return;

    await this.hookManager.trigger(HookType.ON_SESSION_END, {
      sessionId: this.sessionId,
      metadata: {},
    });

    this.sessionId = null;
    this.mode = null;
    this.paused = false;
  }

  /** 获取会话 ID */
  getSessionId(): string | null { return this.sessionId; }

  /** 获取会话模式 */
  getMode(): SessionMode | null { return this.mode; }

  /** 是否暂停 */
  isPaused(): boolean { return this.paused; }

  /** 生成会话 ID */
  private generateSessionId(): string {
    return `session-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
}
