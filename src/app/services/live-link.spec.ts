import { LiveLink, LiveSocket } from './live-link';

class FakeSocket implements LiveSocket {
  readyState = 0;
  sent: string[] = [];
  closed = false;
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  constructor(readonly url: string) {}
  send(text: string) { this.sent.push(text); }
  close() { this.closed = true; this.onclose?.(); }
  opened() { this.readyState = 1; this.onopen?.(); }
  dropped() { this.readyState = 3; this.onclose?.(); }
}

describe('LiveLink', () => {
  let sockets: FakeSocket[];
  let codes: string[];
  let peers: number;
  let link: LiveLink;

  beforeEach(() => {
    vi.useFakeTimers();
    sockets = [];
    codes = [];
    peers = 0;
    link = new LiveLink({ code: (c) => codes.push(c), peer: () => peers++ }, (url) => {
      const s = new FakeSocket(url);
      sockets.push(s);
      return s;
    });
  });

  afterEach(() => vi.useRealTimers());

  it('joins the room and asks for your code once open', () => {
    link.connect('ABCDEFGH23');
    expect(sockets[0].url).toMatch(/\/room\/ABCDEFGH23$/);
    expect(link.status()).toBe('connecting');
    sockets[0].opened();
    expect(link.status()).toBe('live');
    expect(peers).toBe(1);
  });

  it('passes codes on and answers join notices', () => {
    link.connect('ABCDEFGH23');
    sockets[0].opened();
    sockets[0].onmessage?.({ data: 'PKL1-abc' });
    sockets[0].onmessage?.({ data: 'peer' });
    expect(codes).toEqual(['PKL1-abc']);
    expect(peers).toBe(2);
  });

  it('knows when the partner is in the room', () => {
    link.connect('ABCDEFGH23');
    sockets[0].opened();
    sockets[0].onmessage?.({ data: 'room:1' });
    expect(link.partnerOnline()).toBe(false);
    sockets[0].onmessage?.({ data: 'room:2' });
    expect(link.partnerOnline()).toBe(true);
    expect(codes).toEqual([]); // counts aren't codes
    sockets[0].dropped();
    expect(link.partnerOnline()).toBe(false);
  });

  it('only sends while open', () => {
    link.connect('ABCDEFGH23');
    link.send('PKL1-early');
    sockets[0].opened();
    link.send('PKL1-late');
    expect(sockets[0].sent).toEqual(['PKL1-late']);
  });

  it('reconnects after a drop, waiting longer each time', () => {
    link.connect('ABCDEFGH23');
    sockets[0].dropped();
    expect(link.status()).toBe('offline');
    vi.advanceTimersByTime(1000);
    expect(sockets.length).toBe(2);
    sockets[1].dropped();
    vi.advanceTimersByTime(1000);
    expect(sockets.length).toBe(2);
    vi.advanceTimersByTime(1000);
    expect(sockets.length).toBe(3);
  });

  it('stays closed when closed on purpose', () => {
    link.connect('ABCDEFGH23');
    link.close();
    vi.advanceTimersByTime(120_000);
    expect(sockets.length).toBe(1);
    expect(sockets[0].closed).toBe(true);
    expect(link.status()).toBe('off');
  });
});
