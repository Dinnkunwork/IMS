export interface DiffLine {
  type: "same" | "added" | "removed";
  content: string;
  oldLine?: number;
  newLine?: number;
}

export function slugifyTitle(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 64);
  return base || "runbook";
}

/**
 * Menghitung diff baris-per-baris sederhana (LCS) antar dua versi Markdown Runbook.
 */
export function computeLineDiff(oldText: string, newText: string): DiffLine[] {
  const a = oldText.split("\n");
  const b = newText.split("\n");
  const m = a.length;
  const n = b.length;

  // Batasi DP agar aman untuk dokumen sangat besar
  if (m * n > 250_000) {
    const out: DiffLine[] = [];
    const maxLen = Math.max(m, n);
    for (let i = 0; i < maxLen; i++) {
      if (i < m && i < n && a[i] === b[i]) {
        out.push({ type: "same", content: a[i], oldLine: i + 1, newLine: i + 1 });
      } else {
        if (i < m) out.push({ type: "removed", content: a[i], oldLine: i + 1 });
        if (i < n) out.push({ type: "added", content: b[i], newLine: i + 1 });
      }
    }
    return out;
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      result.push({ type: "same", content: a[i], oldLine: i + 1, newLine: j + 1 });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      result.push({ type: "removed", content: a[i], oldLine: i + 1 });
      i++;
    } else {
      result.push({ type: "added", content: b[j], newLine: j + 1 });
      j++;
    }
  }
  while (i < m) {
    result.push({ type: "removed", content: a[i], oldLine: i + 1 });
    i++;
  }
  while (j < n) {
    result.push({ type: "added", content: b[j], newLine: j + 1 });
    j++;
  }

  return result;
}
