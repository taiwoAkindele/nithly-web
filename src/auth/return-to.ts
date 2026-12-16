/**
 * What a locked workspace page may remember so it can open again after unlock.
 *
 * The path is kept. Query parameters are kept only where a task needs them and
 * only when they look like opaque references: starting a share with a chosen
 * trusted person or record, or updating one entry of an existing share. Nothing
 * else survives: no form contents, previews or confirmations, and no other
 * parameters. The page revalidates every reference after unlock.
 */
const reference = /^[A-Za-z0-9_-]{1,128}$/;

const taskParameters: Readonly<Record<string, readonly (readonly string[])[]>> = {
  // Each inner list is one task's parameters, kept only together.
  '/people/share': [['contact'], ['record'], ['update', 'entry']],
};

export const restorableDestination = (pathname: string, search: string): string => {
  const tasks = taskParameters[pathname];
  if (!tasks) return pathname;
  const params = new URLSearchParams(search);
  const kept = new URLSearchParams();
  for (const names of tasks) {
    const values = names.map((name) => params.getAll(name));
    // Each parameter exactly once, and every parameter of the task present and well formed.
    if (values.every((list) => list.length === 1 && reference.test(list[0] ?? '')))
      names.forEach((name, index) => kept.set(name, values[index]?.[0] ?? ''));
  }
  const query = kept.toString();
  return query ? `${pathname}?${query}` : pathname;
};
