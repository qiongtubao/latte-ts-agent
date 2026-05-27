/**
 * AgentCoordinator - 多 Agent 协调器
 *
 * 管理多 Agent 隔离和通信协调。
 */

import type { AgentMessage, SessionSnapshot } from '../types';
import * as fs from 'fs-extra';
import * as path from 'path';

/** Trace ID 格式验证 */
const TRACE_ID_PATTERN = /^[a-zA-Z0-9-_]+$/;

/** 协调器选项 */
export interface AgentCoordinatorOptions {
  sessionDir: string;
  maxRetries?: number;
  retryDelay?: number;
  flushInterval?: number;   // 内存队列刷盘间隔（ms）
  timeout?: number;          // waitForResult 超时
}

/**
 * Agent 协调器
 */
export class AgentCoordinator {
  private options: Required<AgentCoordinatorOptions>;
  private messageQueue: AgentMessage[] = [];
  private flushTimer?: NodeJS.Timeout;
  private flushPromise?: Promise<void>;

  constructor(options: AgentCoordinatorOptions) {
    this.options = {
      sessionDir: options.sessionDir,
      maxRetries: options.maxRetries ?? 10,
      retryDelay: options.retryDelay ?? 1000,
      flushInterval: options.flushInterval ?? 100,
      timeout: options.timeout ?? 60000,
    };

    fs.ensureDirSync(this.options.sessionDir);
  }

  /** 获取队列文件路径 */
  private get queuePath(): string {
    return path.join(this.options.sessionDir, 'message-queue.jsonl');
  }

  /** 验证 Trace ID 格式 */
  private validateTraceId(id: string): void {
    if (!id || id.length > 128) {
      throw new Error(`Trace ID must be 1-128 characters`);
    }
    if (!TRACE_ID_PATTERN.test(id)) {
      throw new Error(`Invalid trace ID: ${id}`);
    }
  }

  /**
   * 发送消息（非阻塞）
   */
  async sendMessage(msg: AgentMessage): Promise<void> {
    this.validateTraceId(msg.traceId);
    this.messageQueue.push(msg);
    this.scheduleFlush();
  }

  /** 调度批量刷盘 */
  private scheduleFlush(): void {
    if (this.flushTimer) return;

    this.flushTimer = setTimeout(() => {
      this.flushPromise = this.flush();
      this.flushTimer = undefined;
    }, this.options.flushInterval);
  }

  /** 批量刷盘（原子写入） */
  private async flush(): Promise<void> {
    if (this.messageQueue.length === 0) return;

    const batch = this.messageQueue.splice(0, this.messageQueue.length);
    const content = batch.map(m => JSON.stringify(m)).join('\n') + '\n';

    // 原子写入: 先写临时文件，再重命名
    const tempPath = `${this.queuePath}.tmp`;
    await fs.ensureDir(path.dirname(this.queuePath));
    await fs.writeFile(tempPath, content);
    await fs.rename(tempPath, this.queuePath);
  }

  /**
   * 等待结果消息
   */
  async waitForResult(
    traceId: string,
    options?: { maxRetries?: number; retryDelay?: number; timeout?: number }
  ): Promise<AgentMessage> {
    const maxRetries = options?.maxRetries ?? this.options.maxRetries;
    const retryDelay = options?.retryDelay ?? this.options.retryDelay;
    const timeout = options?.timeout ?? this.options.timeout;
    const startTime = Date.now();

    for (let i = 0; i < maxRetries; i++) {
      if (Date.now() - startTime > timeout) {
        throw new Error(`waitForResult timed out after ${timeout}ms`);
      }

      const result = await this.findMessage(traceId);
      if (result) return result;

      // 指数退避
      await new Promise(r => setTimeout(r, retryDelay * Math.pow(1.5, i)));
    }

    throw new Error(`waitForResult exceeded ${maxRetries} retries`);
  }

  /** 根据 traceId 查找消息 */
  private async findMessage(traceId: string): Promise<AgentMessage | null> {
    try {
      if (!(await fs.pathExists(this.queuePath))) return null;

      const content = await fs.readFile(this.queuePath, 'utf-8');
      const lines = content.split('\n').filter(line => line.trim());

      for (const line of lines) {
        try {
          const msg = JSON.parse(line) as AgentMessage;
          if (msg.traceId === traceId) return msg;
        } catch {
          // 跳过无效行
          continue;
        }
      }
    } catch {
      // 文件读取失败，返回 null
    }

    return null;
  }

  /**
   * 创建会话快照
   */
  async createSnapshot(sessionId: string, messages: any[], state: Record<string, any> = {}): Promise<SessionSnapshot> {
    const snapshot: SessionSnapshot = {
      sessionId,
      timestamp: Date.now(),
      messages: messages as any,
      state,
    };

    const snapshotPath = path.join(this.options.sessionDir, `snapshot-${sessionId}.json`);
    await fs.writeJson(snapshotPath, snapshot, { spaces: 2 });

    return snapshot;
  }

  /**
   * 恢复会话快照
   */
  async restoreSnapshot(sessionId: string): Promise<SessionSnapshot | null> {
    const snapshotPath = path.join(this.options.sessionDir, `snapshot-${sessionId}.json`);

    try {
      if (!(await fs.pathExists(snapshotPath))) return null;
      return await fs.readJson(snapshotPath);
    } catch {
      return null;
    }
  }

  /**
   * 清理会话
   */
  async cleanup(sessionId: string): Promise<void> {
    const sessionDir = path.join(this.options.sessionDir, sessionId);
    const tempDir = `${sessionDir}.cleanup.tmp`;

    try {
      // 创建临时目录
      await fs.mkdir(tempDir);

      // 移动文件到临时目录
      if (await fs.pathExists(sessionDir)) {
        const files = await fs.readdir(sessionDir);
        for (const file of files) {
          await fs.rename(
            path.join(sessionDir, file),
            path.join(tempDir, file)
          );
        }
      }

      // 删除临时目录
      await fs.rm(tempDir, { recursive: true });
    } catch (error) {
      // 回滚
      try {
        if (await fs.pathExists(tempDir)) {
          const tempFiles = await fs.readdir(tempDir);
          for (const file of tempFiles) {
            await fs.rename(
              path.join(tempDir, file),
              path.join(sessionDir, file)
            );
          }
          await fs.rmdir(tempDir);
        }
      } catch (rollbackError) {
        console.error('Cleanup rollback failed:', rollbackError);
      }
      throw error;
    }
  }
}
