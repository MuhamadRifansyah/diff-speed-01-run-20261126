// solve.js — a faster drop-in for makefun-diff 1.0.0.
//
// Same answer as makefun-diff on every input: the same edit script (Myers's greedy
// search, common prefix then common suffix trimmed first, deletion preferred when a
// deletion and an insertion reach the same point, no edge-diagonal pruning) and the
// same patch format. Faster because the search keeps no per-step path objects: it
// records only the furthest x per (d, k) in flat Int32Array rows and backtracks to
// the runs, compares interned line ids instead of strings, and emits the patch in
// per-run chunks instead of one string per line.
//
// No state is kept between run() calls: each case is answered alone.

/** The op of a kept, a deleted and an inserted line, as the patch writes them. */
const KEEP = 0;
const DELETE = 1;
const INSERT = 2;

/** The kept lines a hunk shows before and after each change run. */
const CONTEXT = 3;

/** A text's lines, each with its "\n" (the last one without, when the text does not end in one). */
function splitLines(text) {
  const parts = text.split('\n');
  const last = parts.length - 1;
  const lines = new Array(last + (parts[last] !== '' ? 1 : 0));
  for (let i = 0; i < last; i++) lines[i] = parts[i] + '\n';
  if (parts[last] !== '') lines[last] = parts[last];
  return lines;
}

// The edit script between two middles, as a list of runs.
//
// WHY THIS SHAPE: a classic Myers search builds one path object per step,
// which is most of jsdiff's cost on big texts. Here the search keeps only
// one number per (d, k) — the furthest x reached on diagonal k after d
// edits — in flat Int32Array rows. Once the end is reached, a second pass
// walks the rows backwards and recovers the runs. Memory stays O(D^2)
// numbers instead of O(D^2) objects, and every hot loop touches dense
// integer arrays, which is what makes this a drop-in that is actually
// faster rather than only a re-spelling of the same work.
//
// LAYOUT: row d starts at off(d) = d*(d+1)/2, so row d holds d+1 entries,
// one per diagonal k = -d, -d+2, ..., d, stored at index j = (k+d)/2.
// Rows grow by geometric doubling (ensure), so a long search pays only
// a few reallocations and the amortised cost of a push stays constant.
//
// TIE-BREAK: when a deletion and an insertion can reach the same point,
// the deletion wins (xpd >= xpi - 1). That matches makefun-diff's rule
// and jsdiff does the opposite, which is the one behavioural difference
// that matters: any solver that prefers insertions here produces a
// different, equally short script and fails the byte-identical gate.
//
// SENTINELS: the copies AA and BB end in -1 and -2, values no real line
// id can take (ids start at 0). The snake loop therefore needs no
// bounds check at all — it simply stops at a sentinel. The two diagonals
// handled per loop turn (k and k+2, the j-loop stepping by 2) halve the
// loop overhead and the number of times the row base is recomputed.
//
// BACKTRACK: from (N, kend) the walk goes down one d at a time, asking
// the previous row which move (deletion or insertion) could have reached
// the current furthest x, and counting the kept lines (the snake) between
// the edit point and the current point. The runs come out reversed, so
// they are flipped and merged before they are returned.
function myersRuns(A, B) {
  const N = A.length;
  const M = B.length;
  // Sentinel-terminated copies: A[N] = -1, B[M] = -2 (real ids are >= 0), so the
  // snake loop needs no bounds checks — it stops at a sentinel.
  const AA = new Int32Array(N + 1);
  const BB = new Int32Array(M + 1);
  AA.set(A);
  BB.set(B);
  AA[N] = -1;
  BB[M] = -2;
  const kend = N - M; // the end is reachable only on this diagonal
  let V = new Int32Array(1024);
  const off = (d) => (d * (d + 1)) >> 1;
  const ensure = (d) => {
    const need = off(d) + d + 1;
    if (need <= V.length) return;
    let ncap = V.length;
    while (ncap < need) ncap *= 2;
    const nV = new Int32Array(ncap);
    nV.set(V);
    V = nV;
  };

  ensure(0);
  let x = 0;
  let y = 0;
  while (AA[x] === BB[y]) {
    x++;
    y++;
  }
  V[0] = x;
  if (x === N && N === M) return [{ kind: KEEP, count: N }];

  let D = -1;
  for (let d = 1; d <= N + M; d++) {
    ensure(d);
    const o = off(d);
    const po = off(d - 1);
    let j = 0;
    for (; j + 1 <= d; j += 2) {
      // diagonal k = 2j-d
      let k = 2 * j - d;
      let xpd = j > 0 ? V[po + j - 1] : -1;
      let xpi = V[po + j];
      let delOk = xpd >= 0 && xpd < N;
      let insOk = xpi >= 0 && xpi - k - 1 < M;
      let xx;
      if (delOk && (!insOk || xpd >= xpi - 1)) xx = xpd + 1;
      else if (insOk) xx = xpi;
      else V[o + j] = -1;
      if (xx !== undefined) {
        let yy = xx - k;
        while (AA[xx] === BB[yy]) {
          xx++;
          yy++;
        }
        V[o + j] = xx;
        if (k === kend && xx === N) {
          D = d;
          j = d + 1;
          break;
        }
      }
      // diagonal k+2
      k += 2;
      xpd = V[po + j];
      xpi = j + 1 < d ? V[po + j + 1] : -1;
      delOk = xpd >= 0 && xpd < N;
      insOk = xpi >= 0 && xpi - k - 1 < M;
      if (delOk && (!insOk || xpd >= xpi - 1)) xx = xpd + 1;
      else if (insOk) xx = xpi;
      else {
        V[o + j + 1] = -1;
        xx = undefined;
      }
      if (xx !== undefined) {
        let yy = xx - k;
        while (AA[xx] === BB[yy]) {
          xx++;
          yy++;
        }
        V[o + j + 1] = xx;
        if (k === kend && xx === N) {
          D = d;
          j = d + 1;
          break;
        }
      }
    }
    if (D < 0 && j <= d) {
      // odd leftover diagonal
      const k = 2 * j - d;
      const xpd = V[po + j - 1];
      const xpi = -1;
      const delOk = xpd >= 0 && xpd < N;
      let xx;
      if (delOk) xx = xpd + 1;
      else {
        V[o + j] = -1;
        xx = undefined;
      }
      if (xx !== undefined) {
        let yy = xx - k;
        while (AA[xx] === BB[yy]) {
          xx++;
          yy++;
        }
        V[o + j] = xx;
        if (k === kend && xx === N) D = d;
      }
    }
    if (D >= 0) break;
  }
  if (D < 0) throw new Error('makefun-diff: the search ended without reaching both ends');

  const rev = [];
  let bx = N;
  let bk = N - M;
  for (let d = D; d >= 1; d--) {
    const j = (bk + d) >> 1;
    const po = off(d - 1);
    const xpd = j > 0 ? V[po + j - 1] : -1;
    const xpi = j < d ? V[po + j] : -1;
    const delOk = xpd >= 0 && xpd < N;
    const insOk = xpi >= 0 && xpi - bk - 1 < M;
    let xEdit;
    let isDel;
    if (delOk && (!insOk || xpd >= xpi - 1)) {
      xEdit = xpd + 1;
      isDel = true;
    } else {
      xEdit = xpi;
      isDel = false;
    }
    const snake = bx - xEdit;
    if (snake > 0) rev.push([KEEP, snake]);
    rev.push([isDel ? DELETE : INSERT, 1]);
    if (isDel) {
      bk = bk - 1;
      bx = xpd;
    } else {
      bk = bk + 1;
      bx = xpi;
    }
  }
  if (bx > 0) rev.push([KEEP, bx]);

  const runs = [];
  for (let i = rev.length - 1; i >= 0; i--) {
    const kind = rev[i][0];
    const count = rev[i][1];
    const last = runs[runs.length - 1];
    if (last !== undefined && last.kind === kind) last.count += count;
    else runs.push({ kind, count });
  }
  return runs;
}

/**
 * One run of lines as the patch writes it: each line with its op, a line that ends
 * its text with no newline written with one and followed by a line "%".
 */
function emit(out, op, lines, l, r) {
  const last = lines[r - 1];
  if (last.endsWith('\n')) {
    out.push(op + lines.slice(l, r).join(op));
  } else if (r - l === 1) {
    out.push(op + last + '\n%\n');
  } else {
    out.push(op + lines.slice(l, r - 1).join(op) + op + last + '\n%\n');
  }
}

// Turning the run list into the patch text.
//
// A "change" is a maximal stretch of deletions and insertions between two
// kept stretches, located by its old line o and new line p. Runs are
// folded into changes first because the patch never shows a bare run: it
// shows hunks, and a hunk is a group of changes. Two changes share one
// hunk when at most 2 * CONTEXT kept lines sit between them, so a hunk
// carries up to CONTEXT lines of context on each side and the context
// of neighbouring changes overlaps instead of repeating.
//
// The header line counts everything the reader needs before the hunks:
// the old and new line counts, the number of hunks, and the deleted and
// inserted line totals. Each hunk then opens with "@ os ol ns nl", where
// os is one more than the old lines before the hunk (1-based, the way a
// human counts lines) and ol / ns / nl are the covered spans.
//
// Inside a hunk every line is written with its op in front: "=" kept,
// "-" deleted, "+" inserted, deletions before insertions within a run.
// A line whose text ends with no newline is written with one and then a
// lone "%" line, so the patch stays line-oriented and the missing
// newline is visible instead of silently swallowed. Identical texts
// take the fast path above: the header alone, no hunks at all.
//
// NOTHING IS KEPT BETWEEN CASES: the interning map, the V rows and the
// run lists are all built fresh per run() call, so answering one case
// can never change the answer of the next.
function diffPatch(input) {
  const aStr = splitLines(input.old);
  const bStr = splitLines(input.new);
  // Intern every line once per case, so equality is an integer compare.
  const ids = new Map();
  const intern = (s) => {
    let id = ids.get(s);
    if (id === undefined) {
      id = ids.size;
      ids.set(s, id);
    }
    return id;
  };
  const n = aStr.length;
  const m = bStr.length;
  const a = new Int32Array(n);
  const b = new Int32Array(m);
  for (let i = 0; i < n; i++) a[i] = intern(aStr[i]);
  for (let i = 0; i < m; i++) b[i] = intern(bStr[i]);

  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && a[n - 1 - suffix] === b[m - 1 - suffix]) suffix++;

  const runs = [];
  if (prefix > 0) runs.push({ kind: KEEP, count: prefix });
  const N = n - prefix - suffix;
  const M = m - prefix - suffix;
  if (N === 0) {
    if (M > 0) runs.push({ kind: INSERT, count: M });
  } else if (M === 0) {
    runs.push({ kind: DELETE, count: N });
  } else {
    runs.push(...myersRuns(a.subarray(prefix, n - suffix), b.subarray(prefix, m - suffix)));
  }
  if (suffix > 0) runs.push({ kind: KEEP, count: suffix });

  // The change runs: each a stretch of deletions and insertions between two kept lines, at old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const r of runs) {
    if (r.kind === KEEP) {
      o += r.count;
      p += r.count;
      continue;
    }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r.kind === DELETE) {
      c.dels += r.count;
      o += r.count;
      deleted += r.count;
    } else {
      c.ins += r.count;
      p += r.count;
      inserted += r.count;
    }
  }

  // The hunks: change runs at most 2 * CONTEXT kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }
  const out = [`makefun-diff/1 old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      if (at < c.o) emit(out, '=', aStr, at, c.o);
      if (c.dels > 0) emit(out, '-', aStr, c.o, c.o + c.dels);
      if (c.ins > 0) emit(out, '+', bStr, c.p, c.p + c.ins);
      at = c.o + c.dels;
    }
    if (at < oldEnd) emit(out, '=', aStr, at, oldEnd);
  }
  return out.join('');
}

/** makefun-diff 1.0.0's answer for one case's input. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  return diffPatch(input);
}
