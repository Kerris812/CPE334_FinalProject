/** Read every URL parameter, including repeats beyond Express's default key limit. */
export function completeQuery(url: string): Record<string, string | string[]> {
  const query = Object.create(null) as Record<string, string | string[]>;
  const start = url.indexOf('?');
  if (start < 0) return query;
  for (const [key, value] of new URLSearchParams(url.slice(start + 1))) {
    const previous = query[key];
    if (previous === undefined) query[key] = value;
    else if (typeof previous === 'string') query[key] = [previous, value];
    else previous.push(value);
  }
  return query;
}
