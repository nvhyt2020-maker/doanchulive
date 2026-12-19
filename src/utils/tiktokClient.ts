import type { TikTokComment, TikTokConnectionState } from '../types/game';
import { isSafeWebSocketUrl } from './normalize';

export interface TikTokClientCallbacks {
  onStatus: (state: TikTokConnectionState, message?: string) => void;
  onComment: (comment: TikTokComment) => void;
}

/**
 * Lightweight WebSocket client connecting to the standalone tiktok-bridge service.
 * Includes automatic reconnection and idempotent comment ID deduplication.
 */
export class TikTokBridgeClient {
  private ws: WebSocket | null = null;
  private bridgeUrl = '';
  private username = '';
  private callbacks: TikTokClientCallbacks;
  private reconnectTimer: number | null = null;
  private shouldReconnect = false;
  private seenIds = new Set<string>();

  constructor(callbacks: TikTokClientCallbacks) {
    this.callbacks = callbacks;
  }

  public connect(bridgeUrl: string, username: string): void {
    this.disconnect();
    const cleanUrl = bridgeUrl.trim();
    const cleanUser = username.trim().replace(/^@+/, '');

    if (!isSafeWebSocketUrl(cleanUrl)) {
      this.callbacks.onStatus('error', 'Link WebSocket phải bắt đầu bằng ws:// hoặc wss://');
      return;
    }
    if (!cleanUser) {
      this.callbacks.onStatus('error', 'Vui lòng nhập username TikTok đang phát live.');
      return;
    }

    this.bridgeUrl = cleanUrl;
    this.username = cleanUser;
    this.shouldReconnect = true;
    this.openSocket();
  }

  private openSocket(): void {
    this.callbacks.onStatus('connecting', 'Đang kết nối cầu nối TikTok...');
    try {
      const socket = new WebSocket(this.bridgeUrl);
      this.ws = socket;

      socket.onopen = () => {
        socket.send(
          JSON.stringify({
            type: 'connect',
            username: this.username,
          })
        );
      };

      socket.onmessage = (event) => {
        try {
          const payload = JSON.parse(String(event.data)) as {
            type?: string;
            status?: TikTokConnectionState;
            message?: string;
            id?: string;
            uniqueId?: string;
            nickname?: string;
            avatar?: string;
            comment?: string;
            timestamp?: number;
          };

          if (payload.type === 'status' && payload.status) {
            this.callbacks.onStatus(payload.status, payload.message);
            return;
          }

          if (payload.type === 'comment' && payload.comment) {
            const commentId =
              payload.id || `${payload.uniqueId || 'anon'}-${payload.timestamp || Date.now()}`;
            if (this.seenIds.has(commentId)) return;
            this.seenIds.add(commentId);
            if (this.seenIds.size > 500) {
              const first = this.seenIds.values().next().value;
              if (first) this.seenIds.delete(first);
            }

            this.callbacks.onComment({
              id: commentId,
              uniqueId: payload.uniqueId || 'viewer',
              nickname: payload.nickname || payload.uniqueId || 'Khán giả',
              avatar: payload.avatar,
              comment: payload.comment,
              timestamp: payload.timestamp || Date.now(),
            });
          }
        } catch {
          // Ignore malformed non-JSON messages
        }
      };

      socket.onerror = () => {
        this.callbacks.onStatus(
          'error',
          'Không kết nối được tới máy chủ cầu nối TikTok.'
        );
      };

      socket.onclose = () => {
        this.ws = null;
        if (this.shouldReconnect) {
          this.callbacks.onStatus('connecting', 'Mất kết nối, đang thử nối lại...');
          this.reconnectTimer = window.setTimeout(() => {
            if (this.shouldReconnect) this.openSocket();
          }, 3000);
        } else {
          this.callbacks.onStatus('disconnected');
        }
      };
    } catch {
      this.callbacks.onStatus('error', 'Địa chỉ WebSocket không hợp lệ.');
    }
  }

  public disconnect(): void {
    this.shouldReconnect = false;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.send(JSON.stringify({ type: 'disconnect' }));
      } catch {
        // Ignore send error during close
      }
      this.ws.close();
      this.ws = null;
    }
    this.seenIds.clear();
  }
}
