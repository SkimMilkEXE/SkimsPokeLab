import { DurableObject } from 'cloudflare:workers';

// soul link live sync. each room is a durable object that forwards share codes between the players in it.
// it stores nothing: codes pass straight through, and an empty room costs nothing and is forgotten.
// messages out: share codes, `peer` (someone joined, send your code) and `room:N` (N players in the room)

const ROOM_CODE = /^[A-HJ-NP-Z2-9]{10}$/; // same alphabet as the app's newRoomCode
const MAX_MESSAGE = 64 * 1024; // the app refuses longer share codes anyway
const MAX_PEERS = 4; // two players, plus room for a reconnect before the old socket is noticed closed
const MAX_PER_MINUTE = 20;

interface Env {
  ROOMS: DurableObjectNamespace<Room>;
}

interface Budget {
  windowStart: number;
  count: number;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const room = new URL(request.url).pathname.match(/^\/room\/([^/]+)$/)?.[1];
    if (!room || !ROOM_CODE.test(room)) return new Response('not found', { status: 404 });
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('expected a websocket', { status: 426 });
    return env.ROOMS.get(env.ROOMS.idFromName(room)).fetch(request);
  },
} satisfies ExportedHandler<Env>;

export class Room extends DurableObject<Env> {
  async fetch(): Promise<Response> {
    if (this.ctx.getWebSockets().length >= MAX_PEERS) return new Response('room is full', { status: 429 });
    const [client, server] = Object.values(new WebSocketPair());
    // hibernation api: the object can sleep between messages while the sockets stay open
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ windowStart: Date.now(), count: 0 } satisfies Budget);
    this.send(server, 'peer'); // tells the others to send their latest code to the newcomer
    this.count();
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== 'string' || message.length > MAX_MESSAGE || !message.startsWith('PKL1-')) {
      ws.close(1008, 'only share codes');
      return;
    }
    const now = Date.now();
    const budget = ws.deserializeAttachment() as Budget;
    const fresh = now - budget.windowStart > 60_000;
    const next = fresh ? { windowStart: now, count: 1 } : { ...budget, count: budget.count + 1 };
    ws.serializeAttachment(next);
    if (next.count > MAX_PER_MINUTE) {
      ws.close(1008, 'too many messages');
      return;
    }
    this.send(ws, message);
  }

  async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code === 1005 ? 1000 : code, 'closed'); // 1005 is "no code" and can't be sent back
    } catch {
      // already closed
    }
    this.count(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.count(ws);
  }

  // tells everyone how many are in the room, so the app can show whether the partner is online.
  // `gone` is a socket that just closed but may still be listed
  private count(gone?: WebSocket): void {
    const open = this.ctx.getWebSockets().filter((ws) => ws !== gone);
    for (const ws of open) {
      try {
        ws.send(`room:${open.length}`);
      } catch {
        // closing right now
      }
    }
  }

  // sends to everyone in the room except `from`
  private send(from: WebSocket, message: string): void {
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === from) continue;
      try {
        ws.send(message);
      } catch {
        // a socket closing right now; the next code catches it up
      }
    }
  }
}
