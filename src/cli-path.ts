export function shortenHomePath(p: string, home: string): string {
  if (!home || !p.startsWith(home)) return p;
  if (p === home) return "~";

  // A backslash is part of a filename on POSIX. Windows accepts both separators.
  const separators = home.startsWith("/") ? "/" : "/\\";
  const boundary = separators.includes(home[home.length - 1]) ? home.length - 1 : home.length;
  return separators.includes(p[boundary]) ? "~" + p.slice(boundary) : p;
}
