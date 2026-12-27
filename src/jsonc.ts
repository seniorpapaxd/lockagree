/**
 * Minimal JSONC reader for files such as bun.lock that may contain
 * line comments, block comments and trailing commas.
 *
 * The implementation is deliberately small: it walks the text once,
 * tracks string state, drops comments, drops commas that are directly
 * followed by a closing brace or bracket, and hands the result to
 * JSON.parse. It does not try to preserve formatting or positions.
 */

export function parseJsonc(text: string): unknown {
  let out = "";
  let i = 0;
  const n = text.length;
  let inString = false;
  let stringChar = "";

  while (i < n) {
    const ch = text[i]!;
    if (inString) {
      out += ch;
      if (ch === "\\") {
        // copy the escaped character verbatim
        if (i + 1 < n) {
          out += text[i + 1]!;
          i += 2;
          continue;
        }
      } else if (ch === stringChar) {
        inString = false;
        stringChar = "";
      }
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      // JSON only allows double quotes, but be forgiving on input
      inString = true;
      stringChar = ch;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === "/" && i + 1 < n && text[i + 1] === "/") {
      while (i < n && text[i] !== "\n") i += 1;
      continue;
    }
    if (ch === "/" && i + 1 < n && text[i + 1] === "*") {
      i += 2;
      while (i + 1 < n && !(text[i] === "*" && text[i + 1] === "/")) i += 1;
      i += 2;
      continue;
    }
    if (ch === ",") {
      // drop a comma that is directly followed by a closing token
      let j = i + 1;
      while (j < n && /\s/.test(text[j]!)) j += 1;
      if (j < n && (text[j] === "}" || text[j] === "]")) {
        i += 1;
        continue;
      }
    }
    out += ch;
    i += 1;
  }
  return JSON.parse(out);
}
