import { isDevMode, signal } from '@angular/core';

// the soul link relay (relay/ folder). `npm run dev` there serves it on port 8787 for testing.
// shortcut: the deployed address is set here by hand after `npm run deploy`; move it to settings if others host relays
export const RELAY_URL = isDevMode() ? 'ws://localhost:8787' : '';

export type LiveStatus = 'off' | 'connecting' | 'live' | 'offline';

export interface LiveHandlers {
  code: (text: string) => void; // a partner's share code arrived
  peer: () => void; // connected, or someone joined: send your latest code
}

// the part of a browser WebSocket this uses, so tests can pass a fake
export interface LiveSocket {
  readyState: number;
  onopen: (() => void) | null;
  onclose: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  send(text: string): void;
  close(): void;
}

const OPEN = 1; // WebSocket.OPEN
const MAX_DELAY = 60_000;

// one live sync connection to a relay room. reconnects on its own, waiting longer each time, until closed
export class LiveLink {
  readonly status = signal<LiveStatus>('off');
  readonly partnerOnline = signal(false); // someone else is in the room
  private socket: LiveSocket | null = null;
  private room: string | null = null;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private delay = 1000;

  constructor(
    private readonly handlers: LiveHandlers,
    // the dom's handler types take event objects this never reads, so the real socket is cast to the small shape
    private readonly open: (url: string) => LiveSocket = (url) => new WebSocket(url) as unknown as LiveSocket,
  ) {}

  connect(room: string): void {
    if (room === this.room) return;
    this.close();
    this.room = room;
    this.dial();
  }

  send(code: string): void {
    if (this.socket?.readyState === OPEN) this.socket.send(code);
  }

  close(): void {
    this.room = null;
    clearTimeout(this.retry);
    const socket = this.socket;
    this.socket = null; // before close(), so its onclose doesn't retry
    socket?.close();
    this.status.set('off');
    this.partnerOnline.set(false);
  }

  private dial(): void {
    const socket = this.open(`${RELAY_URL}/room/${this.room}`);
    this.socket = socket;
    this.status.set('connecting');
    socket.onopen = () => {
      this.delay = 1000;
      this.status.set('live');
      this.handlers.peer();
    };
    socket.onmessage = ({ data }) => {
      if (typeof data !== 'string') return;
      if (data === 'peer') this.handlers.peer();
      else if (data.startsWith('room:')) this.partnerOnline.set(Number(data.slice(5)) > 1);
      else this.handlers.code(data);
    };
    socket.onclose = () => {
      if (this.socket !== socket) return; // replaced or closed on purpose
      this.socket = null;
      this.status.set('offline');
      this.partnerOnline.set(false);
      this.retry = setTimeout(() => this.dial(), this.delay);
      this.delay = Math.min(this.delay * 2, MAX_DELAY);
    };
  }
}
