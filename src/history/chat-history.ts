/**
 * ChatHistory - 对话历史管理器
 *
 * 从 latte-ts-models 迁移，提供 Token 计数、自动截断和文件持久化功能。
 */

import type {
  ChatMessage,
  ContentBlock,
  ToolUseBlock,
  ToolResultBlock,
} from 'latte-ts-models';
import type { Tokenizer, TruncateEvent, HistoryPersistenceOptions } from '../types';
import * as fs from 'fs-extra';
import * as path from 'path';

/**
 * 对话历史管理器
 */
export class ChatHistory {
  private messages: ChatMessage[] = [];
  private maxTokens: number;
  private tokenizer?: Tokenizer;
  private onTruncate?: (event: TruncateEvent) => void;
  private persistence?: HistoryPersistenceOptions;
  private saveDebounceTimer?: NodeJS.Timeout;
  private writeLock: boolean = false;

  // Token 估算常量
  private readonly TOKENS_PER_WORD = 4;
  private readonly MESSAGE_OVERHEAD = 10;

  constructor(
    maxTokens: number = 100_000,
    options?: {
      tokenizer?: Tokenizer;
      onTruncate?: (event: TruncateEvent) => void;
      persistence?: HistoryPersistenceOptions;
    }
  ) {
    this.maxTokens = maxTokens;
    this.tokenizer = options?.tokenizer;
    this.onTruncate = options?.onTruncate;
    this.persistence = options?.persistence;

    // 自动加载持久化数据
    if (this.persistence?.filePath) {
      this.loadFromFile().catch(err => {
        console.warn('Failed to load history:', err);
      });
    }
  }

  /** 触发自动保存（防抖） */
  private triggerAutoSave(): void {
    if (!this.persistence?.autoSave || !this.persistence?.filePath) return;
    if (this.saveDebounceTimer) clearTimeout(this.saveDebounceTimer);

    const delay = this.persistence.autoSaveDelay ?? 1000;
    this.saveDebounceTimer = setTimeout(async () => {
      await this.flush();
    }, delay);
  }

  /** 强制落盘 */
  async flush(): Promise<void> {
    if (this.saveDebounceTimer) {
      clearTimeout(this.saveDebounceTimer);
      this.saveDebounceTimer = undefined;
    }

    if (!this.persistence?.filePath) return;

    // 等待写入锁
    while (this.writeLock) {
      await new Promise(resolve => setTimeout(resolve, 50));
    }

    this.writeLock = true;
    try {
      await this.saveToFile();
    } finally {
      this.writeLock = false;
    }
  }

  /** 保存历史到文件 */
  async saveToFile(filePath?: string): Promise<void> {
    const targetPath = filePath || this.persistence?.filePath;
    if (!targetPath) throw new Error('Storage path is not defined');

    const data = {
      version: '1.0',
      messages: this.messages,
      timestamp: new Date().toISOString(),
      totalTokens: this.getTotalTokens(),
      metadata: {
        provider: this.persistence?.provider ?? 'file',
        maxTokens: this.maxTokens,
      },
    };

    await fs.ensureDir(path.dirname(targetPath));
    await fs.writeJson(targetPath, data, { spaces: 2 });
  }

  /** 从文件加载历史 */
  async loadFromFile(filePath?: string): Promise<void> {
    const targetPath = filePath || this.persistence?.filePath;
    if (!targetPath) throw new Error('Storage path is not defined');

    try {
      if (!(await fs.pathExists(targetPath))) return;

      const data = await fs.readJson(targetPath);

      if (this.persistence?.validateData !== false) {
        if (!Array.isArray(data?.messages)) {
          console.warn('Invalid history file format, using empty history');
          return;
        }
        for (const msg of data.messages) {
          if (msg.role !== 'user' && msg.role !== 'assistant') {
            console.warn('Invalid message role in history file, using empty history');
            return;
          }
        }
      }

      this.messages = data.messages || [];
      this.enforceLimit();
    } catch (error) {
      console.warn('Failed to load history file, using empty history:', error);
      this.messages = [];
    }
  }

  /** 估算文本 Token 数 */
  private estimateTextTokens(text: string): number {
    if (!text) return 0;
    if (this.tokenizer) return this.tokenizer.estimateTokens(text);

    const wordCount = text.split(/\s+/).filter(w => w.length > 0).length;
    const charCount = text.length;
    return Math.ceil((wordCount * this.TOKENS_PER_WORD) + (charCount * 0.5));
  }

  /** 估算单条消息 Token 数 */
  estimateTokens(message: ChatMessage): number {
    let tokens = this.MESSAGE_OVERHEAD;

    if (typeof message.content === 'string') {
      tokens += this.estimateTextTokens(message.content);
    } else {
      for (const block of message.content) {
        if (block.type === 'text') {
          tokens += this.estimateTextTokens(block.text) + 1;
        } else if (block.type === 'tool_use') {
          const toolBlock = block as ToolUseBlock;
          tokens += this.estimateTextTokens(toolBlock.name);
          tokens += this.estimateTextTokens(JSON.stringify(toolBlock.input)) + 5;
        } else if (block.type === 'tool_result') {
          const resultBlock = block as ToolResultBlock;
          const content = resultBlock.content;
          const contentStr = typeof content === 'string'
            ? content
            : content.map(c => {
                if (typeof c === 'string') return c;
                if (c.type === 'text') return c.text;
                return JSON.stringify(c);
              }).join(' ');
          tokens += this.estimateTextTokens(contentStr) + 3;
        }
      }
    }

    return tokens;
  }

  /** 获取总 Token 数 */
  getTotalTokens(): number {
    return this.messages.reduce((sum, msg) => sum + this.estimateTokens(msg), 0);
  }

  /** 强制执行 Token 限制 */
  private enforceLimit(): void {
    if (this.getTotalTokens() <= this.maxTokens) return;

    const removedMessages: ChatMessage[] = [];
    while (this.messages.length > 1 && this.getTotalTokens() > this.maxTokens) {
      const removed = this.messages.shift()!;
      removedMessages.push(removed);
    }

    if (removedMessages.length > 0 && this.onTruncate) {
      this.onTruncate({ removedMessages, remainingTokens: this.getTotalTokens() });
    }
  }

  /** 截断到最近 N 条消息 */
  truncateToRecent(count: number): void {
    if (this.messages.length <= count) return;
    this.messages = this.messages.slice(-count);
  }

  /** 添加用户消息 */
  addUserMessage(content: string): void {
    this.messages.push({ role: 'user', content });
    this.enforceLimit();
    this.triggerAutoSave();
  }

  /** 添加助手消息 */
  addAssistantMessage(text: string): void {
    this.messages.push({ role: 'assistant', content: text });
    this.enforceLimit();
    this.triggerAutoSave();
  }

  /** 添加带工具调用的助手消息 */
  addAssistantMessageWithTools(text: string, toolCalls: ToolUseBlock[]): void {
    const content: ContentBlock[] = [
      { type: 'text', text },
      ...toolCalls,
    ];
    this.messages.push({ role: 'assistant', content });
    this.enforceLimit();
    this.triggerAutoSave();
  }

  /** 添加工具结果消息 */
  addToolResult(toolUseId: string, result: any, isError: boolean = false): void {
    const content = typeof result === 'string'
      ? result
      : JSON.stringify(result, null, 2);

    const toolResultBlock: ToolResultBlock = {
      type: 'tool_result',
      tool_use_id: toolUseId,
      content,
      is_error: isError,
    };

    this.messages.push({ role: 'user', content: [toolResultBlock] });
    this.enforceLimit();
    this.triggerAutoSave();
  }

  /** 获取所有消息（只读） */
  getMessages(): readonly ChatMessage[] {
    return Object.freeze([...this.messages]);
  }

  /** 清空所有消息 */
  clear(): void {
    this.messages = [];
    this.triggerAutoSave();
  }

  /** 获取消息数量 */
  getMessageCount(): number {
    return this.messages.length;
  }
}
