// Line diff between an old and a new file version, used for the chat diff card
// and for the one-click revert stored with the activity record.

export interface DiffLine {
  /** " " = unchanged context, "-" = old line, "+" = new line, "…" = skipped lines */
  t: string;
  n: string;
}

export interface RepoEdit {
  path: string;
  repo?: string;
  url?: string;
  commit?: string;
  created?: boolean;
  added: number;
  removed: number;
  more?: number;
  diff: DiffLine[];
  /** Activity row id that holds the old content, for the revert button. */
  revertId?: string;
}

const MAX_CHARS_PER_LINE = 140;

/** Compare two file versions line by line. Returns the changed lines (with a little context), capped at maxLines. */
export function lineDiff(before: string, after: string, maxLines = 30): { diff: DiffLine[]; added: number; removed: number; more: number } {
  const a = String(before ?? "").replace(/\r\n/g, "\n").split("\n");
  const b = String(after ?? "").replace(/\r\n/g, "\n").split("\n");
  // Strip the shared start and end first, so only the changed middle is compared.
  let p = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let s = 0;
  while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
  const am = a.slice(p, a.length - s);
  const bm = b.slice(p, b.length - s);
  const ops: DiffLine[] = [];
  const cell = (n: string): DiffLine => ({ t: " ", n: n.length > MAX_CHARS_PER_LINE ? n.slice(0, MAX_CHARS_PER_LINE) + "…" : n });
  if (am.length * bm.length > 250000 || am.length + bm.length > 3000) {
    // Too big for a full table: show the whole old middle as removed and the new middle as added.
    for (const n of am) ops.push({ t: "-", n: n.slice(0, MAX_CHARS_PER_LINE) });
    for (const n of bm) ops.push({ t: "+", n: n.slice(0, MAX_CHARS_PER_LINE) });
  } else {
    const n = am.length;
    const m = bm.length;
    const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        dp[i][j] = am[i] === bm[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (am[i] === bm[j]) {
        ops.push(cell(am[i]));
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        ops.push({ t: "-", n: am[i].slice(0, MAX_CHARS_PER_LINE) });
        i++;
      } else {
        ops.push({ t: "+", n: bm[j].slice(0, MAX_CHARS_PER_LINE) });
        j++;
      }
    }
    while (i < n) ops.push({ t: "-", n: am[i++].slice(0, MAX_CHARS_PER_LINE) });
    while (j < m) ops.push({ t: "+", n: bm[j++].slice(0, MAX_CHARS_PER_LINE) });
  }
  const added = ops.filter((o) => o.t === "+").length;
  const removed = ops.filter((o) => o.t === "-").length;
  // Keep changed lines plus one line of context on each side; skip long unchanged runs.
  const wanted = new Set<number>();
  for (let i = 0; i < ops.length; i++) {
    if (ops[i].t === " ") continue;
    for (let k = Math.max(0, i - 1); k <= Math.min(ops.length - 1, i + 1); k++) wanted.add(k);
  }
  let out: DiffLine[] = [];
  let prev = -2;
  for (let i = 0; i < ops.length; i++) {
    if (!wanted.has(i)) continue;
    if (i !== prev + 1 && out.length) out.push({ t: " ", n: "…" });
    out.push(ops[i]);
    prev = i;
  }
  let more = 0;
  if (out.length > maxLines) {
    more = out.length - maxLines;
    out = out.slice(0, maxLines);
  }
  return { diff: out, added, removed, more };
}
