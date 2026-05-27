/**
 * MessageConverter - Agent ↔ Route 层消息转换
 *
 * 在 Agent 内部的 ContentBlock[] 格式和 Route 层的纯文本格式之间转换。
 */

import type { ChatMessage, ContentBlock } from 'latte-ts-models';

/**
 * Route 层基础消息格式（仅文本）
 */
interface BasicChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

/**
 * 消息转换器
 */
export class MessageConverter {
  /**
   * Agent → Route：将 ContentBlock[] 序列化为 JSON 字符串
   */
  toBasicMessage(msg: ChatMessage): BasicChatMessage {
    if (typeof msg.content === 'string') {
      return msg as BasicChatMessage;
    }

    return {
      role: msg.role,
      content: JSON.stringify(msg.content),
    };
  }

  /**
   * Agent → Route：批量转换
   */
  toBasicMessages(msgs: ChatMessage[]): BasicChatMessage[] {
    return msgs.map(m => this.toBasicMessage(m));
  }

  /**
   * Route → Agent：将 JSON 字符串解析为 ContentBlock[]
   */
  fromBasicMessage(msg: BasicChatMessage): ChatMessage {
    try {
      const parsed = JSON.parse(msg.content);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return { role: msg.role, content: parsed as ContentBlock[] };
      }
    } catch {
      // 不是 JSON，保持原样
    }

    return { role: msg.role, content: msg.content };
  }

  /**
   * 序列化为 JSON（用于跨层/跨 Agent 通信）
   */
  serialize(msg: ChatMessage): string {
    return JSON.stringify(msg);
  }

  /**
   * 从 JSON 反序列化
   */
  deserialize(json: string): ChatMessage {
    return JSON.parse(json) as ChatMessage;
  }
}
