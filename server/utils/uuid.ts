import { v4 as uuidv4, validate as uuidValidate } from 'uuid';

/**
 * Safely validates an incoming string as a UUID v4.
 * If undefined, null, or a non-standard string/mock ID (e.g. prefix `tcv_...`) is passed,
 * returns a valid random UUID v4 fallback to prevent Postgres `invalid input syntax for type uuid` crashes.
 */
export function ensureValidUuid(id: string | undefined | null): string {
  if (id && uuidValidate(id)) {
    return id;
  }
  return uuidv4();
}
