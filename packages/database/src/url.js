// Database URL selection, validation and safe display.
// A database URL can hold a password. Never return or log the raw value.

export class DatabaseUrlError extends Error {}

/**
 * Pick the database URL for the process location.
 * local (default) = process on the host: DATABASE_URL_LOCAL, then DATABASE_URL.
 * container = process inside Compose: DATABASE_URL.
 */
export function resolveDatabaseUrl(env = process.env, { target = 'local' } = {}) {
  const keys = target === 'container' ? ['DATABASE_URL'] : ['DATABASE_URL_LOCAL', 'DATABASE_URL'];
  const key = keys.find((k) => env[k] !== undefined && String(env[k]).trim() !== '');
  if (!key) {
    throw new DatabaseUrlError(`Missing database URL: set ${keys[0]} in the root .env`);
  }

  let url;
  try {
    url = new URL(String(env[key]).trim());
  } catch {
    throw new DatabaseUrlError(`${key} is not a valid URL`);
  }
  if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') {
    throw new DatabaseUrlError(`${key} must use postgresql://`);
  }
  if (!url.hostname) throw new DatabaseUrlError(`${key} must include a host`);
  if (!url.pathname || url.pathname === '/') {
    throw new DatabaseUrlError(`${key} must include a database name`);
  }

  // Drop the Prisma-only query parameter if it is present.
  url.searchParams.delete('schema');
  return url.toString();
}

/** Replace any password in a URL with *** for safe display. Never throws. */
export function redactUrl(value) {
  return String(value).replace(/(\/\/[^:/@]*:)[^@]*@/, '$1***@');
}

/** Non-secret parts of a database URL, for logs and status lines. */
export function describeDatabaseUrl(value) {
  try {
    const url = new URL(value);
    return {
      host: url.hostname,
      port: url.port || '5432',
      database: url.pathname.replace(/^\//, ''),
      user: decodeURIComponent(url.username),
    };
  } catch {
    return null;
  }
}
