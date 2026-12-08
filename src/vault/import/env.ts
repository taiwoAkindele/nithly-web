/**
 * Reads a .env file on this device: KEY=value lines, with optional `export`,
 * quoted values, and # comments. Lines that aren't variables are reported, not
 * guessed at.
 */

export type EnvVariable = { key: string; value: string; line: number };
export type EnvProblem = { line: number; reason: string };

const KEY = /^[A-Za-z_][A-Za-z0-9_.-]*$/;

const unquote = (raw: string): string | undefined => {
  const quote = raw.charAt(0);
  if (quote !== '"' && quote !== "'") {
    // Unquoted: a # after a space starts a comment.
    return raw.replace(/\s+#.*$/, '').trim();
  }

  // The closing quote, stepping over \" inside double quotes.
  let end = 1;
  while (end < raw.length && raw.charAt(end) !== quote) {
    end += quote === '"' && raw.charAt(end) === '\\' ? 2 : 1;
  }
  if (end >= raw.length) return undefined;

  const inner = raw.slice(1, end);
  if (quote === "'") return inner;
  return inner.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
};

export const parseEnv = (text: string): { variables: EnvVariable[]; problems: EnvProblem[] } => {
  const variables = new Map<string, EnvVariable>();
  const problems: EnvProblem[] = [];

  text.split(/\r\n|\n|\r/).forEach((rawLine, index) => {
    const line = index + 1;
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) return;

    const body = trimmed.replace(/^export\s+/, '');
    const equals = body.indexOf('=');
    if (equals <= 0) {
      problems.push({ line, reason: 'Not a KEY=value line.' });
      return;
    }

    const key = body.slice(0, equals).trim();
    if (!KEY.test(key)) {
      problems.push({ line, reason: 'The name before = isn’t a valid variable name.' });
      return;
    }

    const value = unquote(body.slice(equals + 1).trim());
    if (value === undefined) {
      problems.push({ line, reason: 'A quoted value is never closed.' });
      return;
    }

    if (variables.has(key)) {
      problems.push({ line, reason: `${key} appears more than once; this later value is used.` });
    }
    variables.set(key, { key, value, line });
  });

  return { variables: [...variables.values()], problems };
};
