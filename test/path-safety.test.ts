import { describe, expect, test } from 'bun:test';
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { assertSafeModuleName, resolveSafeModulePath } from '../src/path-safety';

describe('axon-server path safety', () => {
  test('assertSafeModuleName accepts valid names and rejects traversal/separators/null bytes', () => {
    for (const ok of ['discord-chat', 'my_module', 'mod.v1', 'a123']) {
      expect(() => assertSafeModuleName(ok)).not.toThrow();
    }

    for (const bad of ['', '   ', '.', '..', '../secret', 'a/b', 'a\\b', 'mod\0.ts']) {
      expect(() => assertSafeModuleName(bad)).toThrow();
    }
  });

  test('resolveSafeModulePath allows valid relative paths inside baseDir', () => {
    const dir = mkdtempSync(join(tmpdir(), 'axon-safe-'));
    try {
      mkdirSync(join(dir, 'nested'), { recursive: true });
      const flat = resolveSafeModulePath(dir, 'my_mod.ts');
      const nested = resolveSafeModulePath(dir, 'nested/sub_mod.ts');
      expect(flat).toBe(resolve(dir, 'my_mod.ts'));
      expect(nested).toBe(resolve(dir, 'nested/sub_mod.ts'));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('resolveSafeModulePath rejects traversal, absolute paths, and null bytes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'axon-trav-'));
    try {
      const attacks = [
        '../secret.ts',
        '../../etc/passwd',
        'nested/../../secret.ts',
        '..\\secret.ts',
        'nested\\..\\..\\secret.ts',
        '/etc/passwd',
        'C:\\Windows\\win.ini',
        '\\\\server\\share\\mod.ts',
        'valid\0.ts',
        '../bad\0file.ts',
        '.',
        '',
        '   ',
      ];
      for (const attack of attacks) {
        expect(() => resolveSafeModulePath(dir, attack)).toThrow();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('resolveSafeModulePath rejects symlinks pointing outside baseDir', () => {
    const parent = mkdtempSync(join(tmpdir(), 'axon-sym-'));
    const modulesDir = join(parent, 'modules');
    const outsideFile = join(parent, 'outside.ts');
    try {
      mkdirSync(modulesDir);
      writeFileSync(outsideFile, 'export const secret = true;\n');
      symlinkSync(outsideFile, join(modulesDir, 'escape.ts'));

      expect(() => resolveSafeModulePath(modulesDir, 'escape.ts')).toThrow(/Symlink escape/);
    } finally {
      rmSync(parent, { recursive: true, force: true });
    }
  });
});
