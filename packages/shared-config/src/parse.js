// Strict .env parser. It fails closed on malformed lines.

const KEY_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

export class EnvParseError extends Error {}

/**
 * Parse .env text into a plain object.
 * Rules: skip blank lines and "#" comments; each other line must be KEY=VALUE.
 * Matching single or double quotes around a value are removed.
 */
export function parseEnvFile(content) {
  if (typeof content !== 'string') {
    throw new EnvParseError('env content must be a string');
  }

  const text = content.replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/);
  const result = {};

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i].trim();
    if (raw === '' || raw.startsWith('#')) continue;

    const eq = raw.indexOf('=');
    if (eq === -1) {
      throw new EnvParseError(`Invalid .env line ${i + 1}: missing "="`);
    }

    const key = raw.slice(0, eq).trim();
    if (!KEY_RE.test(key)) {
      throw new EnvParseError(`Invalid .env key on line ${i + 1}`);
    }

    let value = raw.slice(eq + 1).trim();
    const quoted =
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")));
    if (quoted) value = value.slice(1, -1);

    result[key] = value;
  }

  return result;
}
