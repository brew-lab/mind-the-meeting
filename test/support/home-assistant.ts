/**
 * A pretend Home Assistant: a plain HTTP server on 127.0.0.1 that writes down what arrives and when. It answers as our
 * integration does, or, when that is not there, as Home Assistant itself: 404, which the browser keeps from the extension.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { readFileSync } from 'node:fs';
import type { HaPayload, HaReply } from '../../src/shared/contract';
import { HOME_NAME } from './browser';

export interface Arrival {
  /** Epoch milliseconds when the whole request was in. */
  at: number;
  method: string;
  path: string;
  headers: Record<string, string | string[] | undefined>;
  text: string;
  /** What was reported, without the key. Null when it was anything else. */
  payload: HaPayload | null;
  /** False when the sender gave up before it had an answer. */
  answered: boolean;
}

export type Mood =
  | { kind: 'fine' }
  /** Runs, but without Mind the Meeting. */
  | { kind: 'absent' }
  /** Mind the Meeting is there, and says this. */
  | { kind: 'says'; result: HaReply['result']; status: number }
  /** Answers 200, but only after this long. `Infinity` never answers. */
  | { kind: 'slow'; ms: number }
  /** Takes the request and hangs up without an answer. */
  | { kind: 'refuse' }
  | { kind: 'error'; status: number }
  /** Sends the caller to `/elsewhere` on this same server, where it would be written down too. */
  | { kind: 'redirect' };

/** The real page behind the invitation. */
const PAGE = readFileSync(
  new URL('../../custom_components/mind_the_meeting/join.html', import.meta.url),
  'utf8',
);

export class PretendHomeAssistant {
  readonly code = 'ABCDEFGH23';
  /** Who was let in: names by key. */
  readonly browsers = new Map<string, string>();
  readonly arrivals: Arrival[] = [];
  mood: Mood = { kind: 'fine' };
  private server: Server | null = null;
  private port = 0;

  static async start(): Promise<PretendHomeAssistant> {
    const pretend = new PretendHomeAssistant();
    await pretend.comeBack();
    return pretend;
  }

  get url(): string {
    return `http://127.0.0.1:${this.port}`;
  }

  /** The same, by the name that everybody at home can use. */
  get homeUrl(): string {
    return `http://${HOME_NAME}:${this.port}`;
  }

  get invitation(): string {
    return `${this.homeUrl}/api/mind_the_meeting/join#${this.code}`;
  }

  /** What was reported, oldest first. */
  get payloads(): HaPayload[] {
    return this.arrivals.flatMap(({ payload }) => payload ?? []);
  }

  get last(): HaPayload | undefined {
    return this.payloads.at(-1);
  }

  /** Stops listening and cuts every connection, as when it restarts. Same address after `comeBack`. */
  async goAway(): Promise<void> {
    const { server } = this;
    this.server = null;
    if (!server) return;
    const closed = new Promise((resolve) => server.close(resolve));
    server.closeAllConnections();
    await closed;
  }

  async comeBack(): Promise<void> {
    if (this.server) return;
    const server = createServer((request, response) => void this.receive(request, response));
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(this.port, '127.0.0.1', resolve);
    });
    this.port = (server.address() as AddressInfo).port;
    this.server = server;
  }

  private async receive(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const chunks: Buffer[] = [];
    try {
      for await (const chunk of request) chunks.push(chunk as Buffer);
    } catch {
      return; // The sender went away halfway, so nothing arrived.
    }
    const path = request.url ?? '/';
    if (request.method === 'GET') {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(PAGE);
      return;
    }
    const text = Buffer.concat(chunks).toString('utf8');
    const { key, ...payload } = parse(text) ?? {};
    const arrival: Arrival = {
      at: Date.now(),
      method: request.method ?? '',
      path,
      headers: request.headers,
      text,
      payload:
        path === '/api/mind_the_meeting/report' && key ? (payload as unknown as HaPayload) : null,
      answered: false,
    };
    this.arrivals.push(arrival);
    response.on('finish', () => (arrival.answered = true));
    this.answer(request, response, () =>
      path === '/api/mind_the_meeting/join'
        ? this.letIn(parse(text) ?? {})
        : { result: 'accepted' },
    );
  }

  /** As household.py does it. */
  private letIn({ code, key = '', name = '', choice }: Request): Omit<HaReply, 'app'> {
    const known = this.browsers.get(key);
    if (!known && code !== this.code) return { result: 'no-invitation' };
    const namesake = [...this.browsers].find(([, taken]) => taken === name)?.[0];
    if (!known && namesake && !choice) return { result: 'taken' };
    if (namesake && choice === 'replace') this.browsers.delete(namesake);
    const given = known ?? (namesake && choice === 'keep-both' ? `${name} 2` : name);
    this.browsers.set(key, given);
    return { result: 'accepted', name: given, outside: null };
  }

  private answer(
    request: IncomingMessage,
    response: ServerResponse,
    accept: () => Omit<HaReply, 'app'>,
  ): void {
    const say = (reply: Omit<HaReply, 'app'>, status = 200) => {
      // Home Assistant names the origin that asked, so that its browser lets it read the answer.
      const cors = { 'access-control-allow-origin': request.headers.origin ?? '' };
      response.writeHead(status, { 'content-type': 'application/json', ...cors });
      response.end(JSON.stringify({ app: 'mind_the_meeting', ...reply }));
    };
    const { mood } = this;
    switch (mood.kind) {
      case 'fine':
        say(accept());
        return;
      case 'says':
        say({ result: mood.result }, mood.status);
        return;
      case 'absent':
        response.writeHead(404).end('404: Not Found');
        return;
      case 'slow': {
        if (mood.ms === Infinity) return;
        const timer = setTimeout(() => say(accept()), mood.ms);
        response.on('close', () => clearTimeout(timer));
        return;
      }
      case 'refuse':
        request.socket.destroy();
        return;
      case 'error':
        response.writeHead(mood.status).end();
        return;
      case 'redirect':
        if (request.url === '/elsewhere') response.writeHead(200).end();
        else response.writeHead(307, { location: '/elsewhere' }).end();
        return;
    }
  }
}

/** What a browser that wants to be let in sends. */
type Request = Partial<Record<'code' | 'key' | 'name' | 'choice', string>>;

function parse(text: string): Request | null {
  try {
    return JSON.parse(text) as Request;
  } catch {
    return null;
  }
}
