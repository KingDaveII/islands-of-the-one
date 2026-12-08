import { useEffect, useState } from 'preact/hooks';
import type { Build, MetaResponse } from '../shared/types';
import { api } from './api';
import { BoardTab } from './board';
import { CommentsTab } from './comments';
import { NeedsTab } from './needs';
import { NightsTab } from './nights';
import { Lamp, NIGHT_AT, Shard, toast, Toaster } from './ui';
import { message, readStore, useLoad, when, writeStore } from './util';

export type Tab = 'comments' | 'needs' | 'board' | 'nights';

export interface Route {
  tab: Tab;
  card: number | null;
}

/** `#/comments`, `#/needs`, `#/board`, `#/board/123`, `#/nights`. */
export function parseRoute(hash: string): Route {
  const [, tab = '', id = ''] = hash.replace(/^#/, '').split('/');
  if (tab === 'needs' || tab === 'nights') return { tab, card: null };
  if (tab === 'board') return { tab, card: /^\d+$/.test(id) ? Number(id) : null };
  return { tab: 'comments', card: null };
}

const BUILD_KEY = 'steering.build';

/** What every tab shares: the build picked, the version to reload on, and a way to bump it. */
export interface Shared {
  version: number;
  changed: () => void;
  builds: Build[] | null;
  build: Build | null;
  pickBuild: (sha: string) => void;
}

export function App() {
  const [route, setRoute] = useState<Route>(() => parseRoute(location.hash));
  const [version, setVersion] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(() => readStore(BUILD_KEY));

  useEffect(() => {
    const onHash = () => {
      setRoute(parseRoute(location.hash));
    };
    addEventListener('hashchange', onHash);
    return () => {
      removeEventListener('hashchange', onHash);
    };
  }, []);

  const meta = useLoad<MetaResponse>(api.meta, 0);
  const builds = useLoad(api.builds, version);
  const tickets = useLoad(api.tickets, version);
  const nights = useLoad(api.nights, version);

  const list = builds.data?.builds ?? null;
  const build = list === null ? null : (list.find((b) => b.sha === picked) ?? list[0] ?? null);

  const shared: Shared = {
    version,
    changed: () => {
      setVersion((v) => v + 1);
    },
    builds: list,
    build,
    pickBuild: (sha) => {
      setPicked(sha);
      writeStore(BUILD_KEY, sha);
    },
  };

  async function refresh() {
    setRefreshing(true);
    setRefreshError(null);
    try {
      await api.refresh();
      setVersion((v) => v + 1);
      toast('Read again from GitHub.');
    } catch (e) {
      setRefreshError(message(e));
    } finally {
      setRefreshing(false);
    }
  }

  async function logout() {
    try {
      await api.logout();
    } finally {
      location.replace('login');
    }
  }

  const unanswered = tickets.data?.unanswered ?? 0;
  const tabs: [Tab, string][] = [
    ['comments', 'Word'],
    ['needs', 'Needs you'],
    ['board', 'Board'],
    ['nights', 'Nights'],
  ];
  const settings = nights.data?.settings ?? null;
  const preset = settings === null ? '' : settings.skip ? ', skipped' : `, ${settings.preset}`;

  return (
    <>
      <header class="top">
        <div class="brand">
          <Shard />
          <div class="plate">
            <p class="title">Islands of the One</p>
            <p>Steering. The nights read what you leave here.</p>
          </div>
        </div>
        <nav class="tabs" aria-label="Tabs">
          {tabs.map(([id, name]) => (
            <a
              key={id}
              href={`#/${id}`}
              class="key tab"
              aria-current={route.tab === id ? 'page' : undefined}
            >
              {name}
              {id === 'needs' && unanswered > 0 && (
                <span class="badge" aria-label={`${unanswered} unanswered`}>
                  <Lamp kind="ember" blink />
                  {unanswered}
                </span>
              )}
            </a>
          ))}
        </nav>
        <div class="tablet bar">
          <label class="label muted" for="build">
            Build
          </label>
          <select
            id="build"
            name="build"
            value={build?.sha ?? ''}
            disabled={list === null}
            title={build?.title ?? ''}
            onChange={(e) => {
              shared.pickBuild(e.currentTarget.value);
            }}
          >
            {(list ?? []).map((b) => (
              <option key={b.sha} value={b.sha}>
                {b.short} {when(b.date)} {b.title}
              </option>
            ))}
          </select>
          <span class="night">
            <Lamp kind="ember" blink />
            Night at {NIGHT_AT}
            {preset}
          </span>
          <span class="grow" />
          {meta.data && (
            <a href={meta.data.repoUrl} target="_blank" rel="noopener noreferrer">
              {meta.data.repo}
            </a>
          )}
          <button type="button" class="key" onClick={() => void refresh()} disabled={refreshing}>
            {refreshing ? 'Reading' : 'Refresh'}
          </button>
          {meta.data?.login === true && (
            <button type="button" class="key" onClick={() => void logout()}>
              Log out
            </button>
          )}
        </div>
      </header>
      {meta.data?.demo === true && (
        <p class="tablet note" role="status">
          <Lamp kind="ember" />
          Demo mode: no GitHub token, so this shows fixtures. Nothing you do here reaches GitHub.
        </p>
      )}
      {refreshError !== null && (
        <p class="tablet note error" role="alert">
          {refreshError}
        </p>
      )}
      <main>
        {route.tab === 'comments' && <CommentsTab shared={shared} />}
        {route.tab === 'needs' && <NeedsTab shared={shared} />}
        {route.tab === 'board' && <BoardTab shared={shared} card={route.card} />}
        {route.tab === 'nights' && <NightsTab shared={shared} />}
      </main>
      <Toaster />
    </>
  );
}
