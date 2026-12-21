export function getSafeNextPath(nextParam) {
  if (!nextParam || typeof nextParam !== 'string') return '';
  const trimmed = nextParam.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return '';
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('/login') || lower.startsWith('/signup')) return '';
  return trimmed;
}

export function resolvePostAuthPath(nextParam, user) {
  const safeNext = getSafeNextPath(nextParam);
  if (safeNext) return safeNext;
  return user?.role === 'admin' ? '/admin' : '/dashboard';
}
