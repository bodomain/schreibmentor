export type DiffSegmentType = "equal" | "insert" | "delete";

export interface DiffSegment {
  type: DiffSegmentType;
  text: string;
}

const MAX_LCS_CELLS = 4_000_000;

export function diffWords(original: string, corrected: string): DiffSegment[] {
  if (original === corrected) {
    return original ? [{ type: "equal", text: original }] : [];
  }

  const sourceTokens = tokenize(original);
  const targetTokens = tokenize(corrected);

  let start = 0;
  while (start < sourceTokens.length && start < targetTokens.length && sourceTokens[start] === targetTokens[start]) {
    start += 1;
  }
  let endSource = sourceTokens.length;
  let endTarget = targetTokens.length;
  while (
    endSource > start &&
    endTarget > start &&
    sourceTokens[endSource - 1] === targetTokens[endTarget - 1]
  ) {
    endSource -= 1;
    endTarget -= 1;
  }

  const middleSource = sourceTokens.slice(start, endSource);
  const middleTarget = targetTokens.slice(start, endTarget);

  let middleSegments: DiffSegment[];
  if (middleSource.length === 0 && middleTarget.length === 0) {
    middleSegments = [];
  } else if (middleSource.length === 0) {
    middleSegments = [{ type: "insert", text: middleTarget.join("") }];
  } else if (middleTarget.length === 0) {
    middleSegments = [{ type: "delete", text: middleSource.join("") }];
  } else if (middleSource.length * middleTarget.length <= MAX_LCS_CELLS) {
    middleSegments = lcsDiff(middleSource, middleTarget);
  } else {
    middleSegments = [
      { type: "delete", text: middleSource.join("") },
      { type: "insert", text: middleTarget.join("") },
    ];
  }

  const segments: DiffSegment[] = [];
  pushSegment(segments, "equal", sourceTokens.slice(0, start).join(""));
  for (const segment of middleSegments) {
    pushSegment(segments, segment.type, segment.text);
  }
  pushSegment(segments, "equal", sourceTokens.slice(endSource).join(""));
  return segments.filter((segment) => segment.text.length > 0);
}

function pushSegment(segments: DiffSegment[], type: DiffSegmentType, text: string) {
  if (!text) return;
  const last = segments[segments.length - 1];
  if (last && last.type === type) {
    last.text += text;
    return;
  }
  segments.push({ type, text });
}

function tokenize(text: string): string[] {
  return text.match(/\S+\s*|\s+/g) ?? [];
}

function lcsDiff(source: string[], target: string[]): DiffSegment[] {
  const rows = source.length + 1;
  const columns = target.length + 1;
  const table = new Uint32Array(rows * columns);

  for (let i = source.length - 1; i >= 0; i -= 1) {
    for (let j = target.length - 1; j >= 0; j -= 1) {
      table[i * columns + j] =
        source[i] === target[j]
          ? table[(i + 1) * columns + j + 1] + 1
          : Math.max(table[(i + 1) * columns + j], table[i * columns + j + 1]);
    }
  }

  const segments: DiffSegment[] = [];
  let i = 0;
  let j = 0;
  while (i < source.length && j < target.length) {
    if (source[i] === target[j]) {
      pushSegment(segments, "equal", source[i]);
      i += 1;
      j += 1;
    } else if (table[(i + 1) * columns + j] >= table[i * columns + j + 1]) {
      pushSegment(segments, "delete", source[i]);
      i += 1;
    } else {
      pushSegment(segments, "insert", target[j]);
      j += 1;
    }
  }
  while (i < source.length) {
    pushSegment(segments, "delete", source[i]);
    i += 1;
  }
  while (j < target.length) {
    pushSegment(segments, "insert", target[j]);
    j += 1;
  }
  return segments;
}
