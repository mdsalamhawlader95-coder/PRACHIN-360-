export function getDynText(
  dynamicContent: Record<string, string> | undefined | null,
  key: string,
  fallback: string,
): string {
  if (!dynamicContent) return fallback;
  const val = dynamicContent[key];
  if (typeof val === 'string' && val.trim().length > 0) {
    return val;
  }
  return fallback;
}
