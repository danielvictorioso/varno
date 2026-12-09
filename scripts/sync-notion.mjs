#!/usr/bin/env node
// One-way, zero-dependency sync: docs/SPRINT_TRACKER.md -> this repo's own Notion tracker database.
//
// Usage: node ./scripts/sync-notion.mjs [path/to/SPRINT_TRACKER.md]
// Env:   NOTION_TOKEN           internal integration secret (the parent page must be shared with it)
//        NOTION_PARENT_PAGE_ID  page (id or URL) under which each repo's tracker database is created
// Exits 0 silently when either variable or the tracker file is missing.
//
// - The first run in a repo (or the first run after cloning the template into a new repo) creates
//   "🚀 <repo> - Sprint Tracker" and records it in .claude/.notion-tracker.json (gitignored, kept in
//   the main worktree so linked worktrees reuse the same database).
// - Every `- [ ]` / `- [~]` / `- [x]` item under a `## Sprint N ...` heading becomes one row.
//   Rows are matched by sprint + ticket id (e.g. `BE-1.1`), or by full text when there is no id.
// - Status: `[ ]` Todo, `[~]` or `[/]` In Progress, `[x]` Staging QA, or Released on main once the
//   sprint's heading or `Status:` line says `[x] DONE` / `Released on main @ <sha>`.
// - Owner: the studio skill named by the item's first `[BE]`/`[FE]`/`[QA]`/`[GTM]` tag or `studio-*`
//   mention (legacy `@agent` tags are mapped too), else its `###` section heading's, else studio-qa for QA.
// - Notion mirrors the file: rows that no longer exist in the Markdown are archived (restorable from
//   Notion's trash), and edits made in Notion are overwritten on the next sync.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const NOTION_API = (process.env.NOTION_API_BASE_URL || 'https://api.notion.com/v1').replace(/\/+$/, '');
const NOTION_VERSION = '2022-06-28';
const MIN_REQUEST_GAP_MS = 350; // Notion allows ~3 requests per second per integration.
const LOCK_WAIT_MS = 60_000;
const LOCK_STALE_MS = 120_000;
let lastRequestAt = 0;

const STATUS = {
  todo: 'Todo',
  inProgress: 'In Progress',
  stagingQa: 'Staging QA',
  released: 'Released on main',
};
const STATUS_OPTIONS = [
  { name: STATUS.todo, color: 'gray' },
  { name: STATUS.inProgress, color: 'blue' },
  { name: STATUS.stagingQa, color: 'yellow' },
  { name: STATUS.released, color: 'green' },
];
const OWNER_OPTIONS = [
  { name: 'studio-backend', color: 'purple' },
  { name: 'studio-frontend', color: 'pink' },
  { name: 'studio-release', color: 'orange' },
  { name: 'studio-qa', color: 'yellow' },
  { name: 'studio-gtm', color: 'green' },
  { name: 'studio-media', color: 'red' },
  { name: 'studio-agy', color: 'brown' },
];
const OWNERS = new Set(OWNER_OPTIONS.map((o) => o.name));
// Ticket tags and legacy @agent tags map onto the studio skills that own the work.
const OWNER_ALIASES = {
  be: 'studio-backend', fe: 'studio-frontend', qa: 'studio-qa', gtm: 'studio-gtm', media: 'studio-media',
  ops: 'studio-release', infra: 'studio-release',
  'backend-dev': 'studio-backend', 'frontend-dev': 'studio-frontend', 'infra-db': 'studio-release',
  'qa-tester': 'studio-qa', 'growth-marketer': 'studio-gtm', 'media-producer': 'studio-media', 'agy-worker': 'studio-agy',
};

const token = process.env.NOTION_TOKEN?.trim();
const parentPageId = normalizeNotionId(process.env.NOTION_PARENT_PAGE_ID?.trim());
if (!token || !parentPageId) process.exit(0);

const trackerArg = process.argv[2];
const startDir = trackerArg ? path.dirname(path.resolve(trackerArg)) : process.cwd();
const repoRoot = git(['rev-parse', '--show-toplevel'], startDir) || process.cwd();
const trackerPath = trackerArg ? path.resolve(trackerArg) : path.join(repoRoot, 'docs', 'SPRINT_TRACKER.md');
if (!fs.existsSync(trackerPath)) process.exit(0);

const mainRoot = mainWorktreeRoot(repoRoot);
const stateFile = path.join(mainRoot, '.claude', '.notion-tracker.json');
const lockFile = `${stateFile}.lock`;

main().catch((err) => {
  console.error(`sync-notion: ${err.message}`);
  process.exit(1);
});

async function main() {
  await withLock(async () => {
    const { repo, name } = repoIdentity(repoRoot);
    const rows = parseTracker(fs.readFileSync(trackerPath, 'utf8'));

    let tracker = readState();
    if (!tracker || tracker.repo !== repo || !tracker.databaseId) {
      tracker = await createDatabase(repo, name);
    }

    let pages;
    try {
      pages = await queryAllPages(tracker.databaseId);
    } catch (err) {
      if (err.status !== 404) throw err;
      // The database was deleted or unshared: start a fresh one for this repo.
      tracker = await createDatabase(repo, name);
      pages = [];
    }

    const counts = await mirror(tracker.databaseId, rows, pages);
    console.log(
      `Notion sync: ${counts.created} created, ${counts.updated} updated, ${counts.archived} archived, ` +
        `${counts.unchanged} unchanged - ${tracker.url}`,
    );
  });
}

// ---------- Markdown parsing ----------

function parseTracker(markdown) {
  const sprints = [];
  let sprint = null;
  let section = '';

  for (const line of markdown.split(/\r?\n/)) {
    let m;
    if ((m = line.match(/^##\s+(.+?)\s*$/))) {
      const number = m[1].match(/^Sprint\s+(\d+)\b/i);
      sprint = number ? { number: Number(number[1]), heading: m[1], statusLine: '', items: [] } : null;
      if (sprint) sprints.push(sprint);
      section = '';
      continue;
    }
    if (!sprint) continue;
    if ((m = line.match(/^###\s+(.+?)\s*$/))) {
      section = m[1];
      continue;
    }
    if (!section && (m = line.match(/^\s*Status:\s*(.*)$/i))) {
      sprint.statusLine = m[1];
      continue;
    }
    if ((m = line.match(/^\s*[-*+]\s+\[([ xX~/])\]\s*(.*)$/))) {
      sprint.items.push({ mark: m[1].toLowerCase(), text: m[2], section });
    }
  }

  const rows = [];
  for (const s of sprints) {
    const meta = `${s.heading} ${s.statusLine}`;
    const released = /released on main/i.test(meta) || /\[x\]/i.test(s.statusLine);
    // Headings carry the planned tag (e.g. "(v0.5.0)"); show it only once the sprint is released.
    const tag = released ? (meta.match(/\bv\d+\.\d+\.\d+\b/)?.[0] ?? '') : '';
    const commit = meta.match(/@\s*`?([0-9a-f]{7,40})\b/i)?.[1] ?? '';

    for (const item of s.items) {
      const task = stripAgentTags(item.text);
      // Skip empty template stubs such as "- [ ]" or "- [ ] BE-1.1:".
      if (!task.replace(/^[A-Z]{1,8}-\d+(?:\.\d+)*\s*:?/, '').trim()) continue;
      rows.push({
        task,
        sprint: `Sprint ${s.number}`,
        status: statusFor(item.mark, released),
        owner: ownerFor(item.text, item.section),
        tag,
        commit,
      });
    }
  }
  return rows;
}

function statusFor(mark, released) {
  if (mark === 'x') return released ? STATUS.released : STATUS.stagingQa;
  if (mark === '~' || mark === '/') return STATUS.inProgress;
  return STATUS.todo;
}

function ownerTags(text) {
  const tags = [
    ...[...text.matchAll(/(?<![\w.-])(studio-[a-z]+)\b/gi)].map((m) => m[1]),
    ...[...text.matchAll(/\[(BE|FE|QA|GTM|MEDIA|OPS|INFRA)\]/gi)].map((m) => m[1]),
    ...[...text.matchAll(/(?<![\w.])@([a-z][\w-]*)/gi)].map((m) => m[1]),
  ].map((t) => t.toLowerCase());
  return tags.map((t) => (OWNERS.has(t) ? t : OWNER_ALIASES[t])).filter(Boolean);
}

function ownerFor(text, section) {
  return ownerTags(text)[0] ?? ownerTags(section)[0] ?? (/\bQA\b/.test(section) ? 'studio-qa' : '');
}

function stripAgentTags(text) {
  return text
    .replace(/\s*\(\s*`?(?<![\w.])@[a-z][\w-]*`?\s*\)/gi, '')
    .replace(/\s*`?(?<![\w.])@[a-z][\w-]*`?/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function rowKey(sprint, task) {
  const id = task.match(/^([A-Z]{1,8}-\d+(?:\.\d+)*)\b/)?.[1];
  return `${sprint}|${id ?? task.toLowerCase().replace(/\s+/g, ' ')}`;
}

// ---------- Notion mirroring ----------

async function mirror(databaseId, rows, pages) {
  const existing = new Map();
  for (const page of pages) {
    const current = readPage(page);
    const key = rowKey(current.sprint, current.task);
    if (!existing.has(key)) existing.set(key, []);
    existing.get(key).push({ id: page.id, current });
  }

  const counts = { created: 0, updated: 0, archived: 0, unchanged: 0 };
  for (const row of rows) {
    const match = existing.get(rowKey(row.sprint, row.task))?.shift();
    if (!match) {
      await notion('POST', '/pages', { parent: { database_id: databaseId }, properties: toProperties(row) }, false);
      counts.created++;
    } else if (sameRow(match.current, row)) {
      counts.unchanged++;
    } else {
      await notion('PATCH', `/pages/${match.id}`, { properties: toProperties(row) });
      counts.updated++;
    }
  }

  for (const leftovers of existing.values()) {
    for (const page of leftovers) {
      await notion('PATCH', `/pages/${page.id}`, { archived: true });
      counts.archived++;
    }
  }
  return counts;
}

function toProperties(row) {
  const text = (value) => (value ? [{ type: 'text', text: { content: value.slice(0, 2000) } }] : []);
  return {
    Task: { title: text(row.task) },
    Sprint: { select: { name: row.sprint } },
    Status: { select: { name: row.status } },
    Owner: { select: row.owner ? { name: row.owner } : null },
    'Release Tag': { rich_text: text(row.tag) },
    Commit: { rich_text: text(row.commit) },
  };
}

function readPage(page) {
  const p = page.properties ?? {};
  const plain = (prop) => (prop?.title ?? prop?.rich_text ?? []).map((t) => t.plain_text ?? '').join('');
  return {
    task: plain(p.Task),
    sprint: p.Sprint?.select?.name ?? '',
    status: p.Status?.select?.name ?? '',
    owner: p.Owner?.select?.name ?? '',
    tag: plain(p['Release Tag']),
    commit: plain(p.Commit),
  };
}

function sameRow(current, row) {
  return ['task', 'sprint', 'status', 'owner', 'tag', 'commit'].every(
    (k) => current[k] === (k === 'task' ? row.task.slice(0, 2000) : row[k]),
  );
}

async function createDatabase(repo, name) {
  const db = await notion(
    'POST',
    '/databases',
    {
      parent: { type: 'page_id', page_id: parentPageId },
      title: [{ type: 'text', text: { content: `🚀 ${name} - Sprint Tracker` } }],
      properties: {
        Task: { title: {} },
        Sprint: { select: { options: [] } },
        Status: { select: { options: STATUS_OPTIONS } },
        Owner: { select: { options: OWNER_OPTIONS } },
        'Release Tag': { rich_text: {} },
        Commit: { rich_text: {} },
      },
    },
    false,
  );
  const tracker = { repo, databaseId: db.id, url: db.url };
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  fs.writeFileSync(stateFile, `${JSON.stringify(tracker, null, 2)}\n`);
  console.log(`Created Notion tracker: ${tracker.url}`);
  return tracker;
}

async function queryAllPages(databaseId) {
  const pages = [];
  let cursor;
  do {
    const res = await notion('POST', `/databases/${databaseId}/query`, {
      page_size: 100,
      ...(cursor ? { start_cursor: cursor } : {}),
    });
    pages.push(...res.results);
    cursor = res.has_more ? res.next_cursor : undefined;
  } while (cursor);
  return pages;
}

async function notion(method, endpoint, body, retryServerErrors = true, attempt = 0) {
  const wait = lastRequestAt + MIN_REQUEST_GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequestAt = Date.now();

  const res = await fetch(`${NOTION_API}${endpoint}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Notion-Version': NOTION_VERSION,
      'Content-Type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  // 429 means the request was not processed, so it is always safe to retry. A 5xx on a create
  // may have gone through, so creates are not retried to avoid duplicate rows or databases.
  const retryable = res.status === 429 || (retryServerErrors && res.status >= 500);
  if (retryable && attempt < 5) {
    const retryAfter = Number(res.headers.get('retry-after'));
    await sleep(retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** attempt);
    return notion(method, endpoint, body, retryServerErrors, attempt + 1);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(`${method} ${endpoint} failed (${res.status}): ${data.message ?? res.statusText}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

// ---------- Repo, state and locking ----------

function git(args, cwd) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

function mainWorktreeRoot(root) {
  const commonDir = git(['rev-parse', '--path-format=absolute', '--git-common-dir'], root);
  return commonDir && path.basename(commonDir) === '.git' ? path.dirname(commonDir) : root;
}

function repoIdentity(root) {
  const url = git(['remote', 'get-url', 'origin'], root);
  const m = url.match(/[:/]([^/:]+)\/([^/]+?)(?:\.git)?\/?$/);
  if (m) return { repo: `${m[1]}/${m[2]}`, name: m[2] };
  const name = path.basename(mainRoot);
  return { repo: name, name };
}

function readState() {
  try {
    return JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  } catch {
    return null;
  }
}

function normalizeNotionId(value) {
  if (!value) return '';
  const ids = value.replace(/-/g, '').match(/[0-9a-f]{32}/gi);
  return ids ? ids[ids.length - 1] : value;
}

async function withLock(fn) {
  // Serializes concurrent hook runs so two edits never create two databases.
  fs.mkdirSync(path.dirname(lockFile), { recursive: true });
  const deadline = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    try {
      fs.closeSync(fs.openSync(lockFile, 'wx'));
      break;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
      const mtime = fs.statSync(lockFile, { throwIfNoEntry: false })?.mtimeMs;
      if (mtime !== undefined && Date.now() - mtime > LOCK_STALE_MS) {
        fs.rmSync(lockFile, { force: true });
        continue;
      }
      if (Date.now() > deadline) throw new Error('another sync is still running; skipped this one');
      await sleep(500);
    }
  }
  try {
    return await fn();
  } finally {
    fs.rmSync(lockFile, { force: true });
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
