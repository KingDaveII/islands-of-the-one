/**
 * The server's JSON API (src/shared/types.ts). Writes send JSON; the browser adds the Origin.
 * URLs are relative to the page (`api/…`), which the server serves at its base path.
 */
import type {
  ApiError,
  BoardResponse,
  BuildsResponse,
  CreatedResponse,
  IssueDetail,
  MetaResponse,
  NewRemark,
  NightsResponse,
  OkResponse,
  PreviewResponse,
  RemarksResponse,
  SetResponse,
  SteerEdit,
  TicketsResponse,
} from '../shared/types';

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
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
    const err = data as Partial<ApiError> | null;
    throw new ApiFailure(res.status, err?.error ?? 'http', err?.message ?? `HTTP ${res.status}`);
  }
  return data as T;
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
  nights: () => get<NightsResponse>('nights'),
  preview: (edits: SteerEdit[]) => post<PreviewResponse>('steer/preview', { edits }),
  set: (edits: SteerEdit[]) => post<SetResponse>('steer/set', { edits }),
  withdraw: (pr: number) => post<OkResponse>('steer/withdraw', { pr }),
  takeIn: (n: number, sha: string) => post<OkResponse>(`nightly/${n}/take-in`, { sha }),
  turnAway: (n: number, note: string) => post<OkResponse>(`nightly/${n}/turn-away`, { note }),
  runOnceMore: () => post<{ ok: true; startedAt: string }>('run-once-more'),
  refresh: () => post<OkResponse>('refresh'),
  logout: () => post<OkResponse>('logout'),
};
