/**
 * The server's JSON API (src/shared/types.ts). Writes send JSON; the browser adds the Origin.
 * URLs are relative to the page (`api/…`), which the server serves at its base path.
 */
import type {
  ChatEvent,
  ChatView,
  DraftResponse,
  Problem,
  SourceSheet,
  SourceView,
} from '../shared/chat';
import type {
  BatchView,
  BookNote,
  OutlineResponse,
  PageView,
  PicturesResponse,
  SearchResponse,
  ShelvesResponse,
} from '../shared/book';
import type { Role } from '../shared/types';
import type {
  ApiError,
  BoardResponse,
  BuildsResponse,
  CalendarResponse,
  CreatedResponse,
  IssueDetail,
  MetaResponse,
  NewRemark,
  NextResponse,
  OkResponse,
  PreviewResponse,
  RemarksResponse,
  RunNowResponse,
  SetResponse,
  SteerEdit,
  TicketsResponse,
  Weight,
  WorkResponse,
} from '../shared/types';

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    /** A record that may not be posted: the parts to remove. */
    readonly problems: Problem[] = [],
  ) {
    super(message);
  }
}

async function request<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method, headers: { accept: 'application/json' } };
  if (method === 'POST') {
    init.headers = { accept: 'application/json', 'content-type': 'application/json' };
    init.body = JSON.stringify(body ?? {});
  }
  let res: Response;
  try {
    res = await fetch(`api/${path}`, init);
  } catch {
    throw new ApiFailure(0, 'network', 'The steering server did not answer.');
  }
  if (res.status === 401) {
    // The session ended (a restart, a log-out elsewhere, 30 days): to the login page.
    location.replace('login');
    throw new ApiFailure(401, 'login', 'Log in first.');
  }
  const data = (await res.json().catch(() => null)) as unknown;
  if (!res.ok) {
    const err = data as (Partial<ApiError> & { problems?: Problem[] }) | null;
    throw new ApiFailure(
      res.status,
      err?.error ?? 'http',
      err?.message ?? `HTTP ${res.status}`,
      err?.problems ?? [],
    );
  }
  return data as T;
}

/**
 * A chat reply: a POST whose answer is a stream of server-sent events, read as it arrives.
 * A refusal before the stream starts is an ordinary JSON error.
 */
async function stream(path: string, body: unknown, on: (e: ChatEvent) => void): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`api/${path}`, {
      method: 'POST',
      headers: { accept: 'text/event-stream', 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiFailure(0, 'network', 'The steering server did not answer.');
  }
  if (res.status === 401) {
    location.replace('login');
    throw new ApiFailure(401, 'login', 'Log in first.');
  }
  if (!res.ok || res.body === null) {
    const err = (await res.json().catch(() => null)) as Partial<ApiError> | null;
    throw new ApiFailure(res.status, err?.error ?? 'http', err?.message ?? `HTTP ${res.status}`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  for (;;) {
    const { done, value } = await reader.read().catch(() => ({ done: true, value: undefined }));
    pending += decoder.decode(value, { stream: !done });
    const blocks = pending.split('\n\n');
    pending = blocks.pop() ?? '';
    for (const block of blocks) {
      const data = /^data: (.*)$/m.exec(block)?.[1];
      if (data !== undefined) on(JSON.parse(data) as ChatEvent);
    }
    if (done) return;
  }
}

const get = <T>(path: string) => request<T>('GET', path);
const post = <T>(path: string, body?: unknown) => request<T>('POST', path, body);

export const api = {
  meta: () => get<MetaResponse>('meta'),
  builds: () => get<BuildsResponse>('builds'),
  remarks: () => get<RemarksResponse>('remarks'),
  sendRemark: (r: NewRemark) => post<CreatedResponse>('remarks', r),
  tickets: () => get<TicketsResponse>('tickets'),
  answer: (n: number, text: string) => post<OkResponse>(`tickets/${n}/answer`, { text }),
  done: (n: number, note: string) => post<OkResponse>(`tickets/${n}/done`, { note }),
  drop: (n: number) => post<OkResponse>(`tickets/${n}/drop`),
  board: () => get<BoardResponse>('board'),
  issue: (n: number) => get<IssueDetail>(`issues/${n}`),
  approve: (n: number) => post<OkResponse>(`issues/${n}/approve`),
  takeBack: (n: number) => post<OkResponse>(`issues/${n}/take-back`),
  verified: (n: number) => post<OkResponse>(`issues/${n}/verified`),
  notFixed: (n: number, note: string, build: string | null) =>
    post<OkResponse>(`issues/${n}/not-fixed`, build === null ? { note } : { note, build }),
  /** `default` clears the task's model label. */
  setModel: (n: number, model: string) => post<OkResponse>(`issues/${n}/model`, { model }),
  calendar: (week: string | null) =>
    get<CalendarResponse>(week === null ? 'calendar' : `calendar?week=${week}`),
  work: () => get<WorkResponse>('work'),
  next: () => get<NextResponse>('next'),
  preview: (edits: SteerEdit[]) => post<PreviewResponse>('steer/preview', { edits }),
  set: (edits: SteerEdit[]) => post<SetResponse>('steer/set', { edits }),
  withdraw: (pr: number) => post<OkResponse>('steer/withdraw', { pr }),
  /** Run the check again: the failed jobs of the pending change's checks start again. */
  rerun: (pr: number) => post<OkResponse>('steer/rerun', { pr }),
  runNow: (preset: Weight) => post<RunNowResponse>('steer/run-now', { preset }),
  /** `also`: the sessions it builds on, as the confirm listed them. */
  takeIn: (n: number, sha: string, also: number[]) =>
    post<OkResponse>(`sessions/${n}/take-in`, { sha, also }),
  /** `also`: the sessions built on it, as the confirm listed them. */
  turnAway: (n: number, note: string, also: number[]) =>
    post<OkResponse>(`sessions/${n}/turn-away`, { note, also }),
  /** David's comment on a task that waits on him and has no ticket yet. */
  say: (n: number, text: string) => post<OkResponse>(`issues/${n}/say`, { text }),
  chat: (n: number) => get<{ chat: ChatView | null }>(`chat/${n}`).then((r) => r.chat),
  chatStart: (n: number, on: (e: ChatEvent) => void) => stream(`chat/${n}/start`, {}, on),
  chatSay: (n: number, text: string, on: (e: ChatEvent) => void) =>
    stream(`chat/${n}/say`, { text }, on),
  chatSet: (n: number, change: { model?: string; ref?: 'main' | 'session' }) =>
    post<ChatView>(`chat/${n}/settings`, change),
  chatDraft: (n: number) => post<DraftResponse>(`chat/${n}/draft`),
  chatCheck: (text: string) => post<{ problems: Problem[] }>('chat/check', { text }),
  chatPost: (n: number, text: string) => post<OkResponse>(`chat/${n}/post`, { text }),
  source: (s: SourceView) =>
    get<SourceSheet>(
      `book/source?ref=${s.ref}&path=${encodeURIComponent(s.path)}&heading=${encodeURIComponent(
        s.heading.join(' → '),
      )}${s.line === null ? '' : `&line=${String(s.line)}`}`,
    ),
  bookShelves: (v: string) => get<ShelvesResponse>(`book/shelves?v=${v}`),
  bookOutline: (v: string, path: string) =>
    get<OutlineResponse>(`book/outline?v=${v}&path=${encodeURIComponent(path)}`),
  bookPage: (v: string, path: string, slug: string | null) =>
    get<PageView>(
      `book/page?v=${v}&path=${encodeURIComponent(path)}${
        slug === null ? '' : `&slug=${encodeURIComponent(slug)}`
      }`,
    ),
  bookSearch: (v: string, q: string, shelves: readonly string[]) =>
    get<SearchResponse>(
      `book/search?v=${v}&q=${encodeURIComponent(q)}&shelves=${shelves.join(',')}`,
    ),
  bookPictures: (v: string) => get<PicturesResponse>(`book/pictures?v=${v}`),
  bookBatch: (v: string, id: string) =>
    get<BatchView>(`book/batch?v=${v}&id=${encodeURIComponent(id)}`),
  /** Refused, with the reason, when a note holds what may not be public. */
  bookCheck: (notes: BookNote[]) => post<OkResponse>('book/check', { notes }),
  bookTask: (notes: BookNote[], role: Role, batch?: string) =>
    post<CreatedResponse>(
      'book/task',
      batch === undefined ? { notes, role } : { notes, role, batch },
    ),
  refresh: () => post<OkResponse>('refresh'),
  logout: () => post<OkResponse>('logout'),
};
