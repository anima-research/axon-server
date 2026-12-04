import { existsSync, realpathSync } from 'fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'path';

const WINDOWS_ABS_RE = /^[a-zA-Z]:[\\/]|^\\\\/;

/**
 * Validate a logical AXON module name so it cannot contain path separators,
 * traversal segments, or null bytes.
 */
export function assertSafeModuleName(name: string): void {
  if (typeof name !== 'string' || !name.trim()) {
    throw new Error('Invalid module name: must be a non-empty string');
  }
  if (name.includes('\0')) {
    throw new Error('Invalid module name: null byte is not allowed');
  }
  if (name === '.' || name === '..' || name.includes('/') || name.includes('\\')) {
    throw new Error(`Invalid module name: "${name}" contains disallowed path characters`);
  }
}

function nearestExistingRealpath(target: string): { existing: string; tail: string } | null {
  let cur = target;
  const segments: string[] = [];
  while (!existsSync(cur)) {
    const parent = dirname(cur);
    if (parent === cur) {
      return null;
    }
    const base = cur.slice(parent.length).replace(/^[\\/]+/, '');
    segments.unshift(base);
    cur = parent;
  }
  return {
    existing: realpathSync(cur),
    tail: segments.join(sep),
  };
}

/**
 * Resolve `targetPath` strictly inside `baseDir`, rejecting null bytes,
 * absolute paths, `..` traversal, and symlink escapes outside `baseDir`.
 */
export function resolveSafeModulePath(baseDir: string, targetPath: string): string {
  if (typeof baseDir !== 'string' || !baseDir.trim() || baseDir.includes('\0')) {
    throw new Error('Invalid base directory');
  }
  if (typeof targetPath !== 'string' || !targetPath.trim()) {
    throw new Error('Invalid module path: must be a non-empty string');
  }
  if (targetPath.includes('\0')) {
    throw new Error('Invalid module path: null byte is not allowed');
  }
  if (isAbsolute(targetPath) || WINDOWS_ABS_RE.test(targetPath)) {
    throw new Error(`Unsafe module path: absolute path "${targetPath}" is not allowed`);
  }

  // Normalize Windows separators so `..\\` is treated as traversal on POSIX too.
  const normalizedTarget = targetPath.replace(/\\/g, '/');
  const resolvedBase = resolve(baseDir);
  const resolvedTarget = resolve(resolvedBase, normalizedTarget);

  const rel = relative(resolvedBase, resolvedTarget);
  if (!rel || rel === '.' || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    throw new Error(`Path traversal rejected: "${targetPath}" escapes "${resolvedBase}"`);
  }

  // If the base directory exists on disk, also guard against symlink escapes.
  if (existsSync(resolvedBase)) {
    const realBase = realpathSync(resolvedBase);
    const nearest = nearestExistingRealpath(resolvedTarget);
    if (nearest) {
      const realTarget = nearest.tail ? resolve(nearest.existing, nearest.tail) : nearest.existing;
      const realRel = relative(realBase, realTarget);
      if (!realRel || realRel === '.' || realRel === '..' || realRel.startsWith(`..${sep}`) || isAbsolute(realRel)) {
        throw new Error(`Symlink escape rejected: "${targetPath}" resolves outside "${realBase}"`);
      }
    }
  }

  return resolvedTarget;
}
