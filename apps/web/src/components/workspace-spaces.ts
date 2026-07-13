export type WorkspaceSpaceKind = 'main' | 'user';

export interface WorkspaceSpace {
  id: string;
  name: string;
  kind: WorkspaceSpaceKind;
}

const MAIN_SPACE: WorkspaceSpace = {
  id: 'main',
  name: 'Main 空间',
  kind: 'main',
};

export function createInitialWorkspaceSpaces(): WorkspaceSpace[] {
  return [MAIN_SPACE];
}

export function createWorkspaceSpace(rawName: string): WorkspaceSpace {
  const name = rawName.trim() || 'Untitled space';
  return {
    id: `space-${slugifySpaceName(name)}`,
    name,
    kind: 'user',
  };
}

function slugifySpaceName(name: string): string {
  const ascii = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{Letter}\p{Number}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();

  if (!ascii) return 'untitled-space';

  return ascii
    .split('-')
    .map((part) => (/^[\x00-\x7F]+$/.test(part) ? part : pinyinFallback(part)))
    .join('-')
    .replace(/-+/g, '-');
}

function pinyinFallback(part: string): string {
  const map: Record<string, string> = {
    产: 'chan',
    品: 'pin',
    原: 'yuan',
    型: 'xing',
    空: 'kong',
    间: 'jian',
  };
  return Array.from(part).map((char) => map[char] ?? char.codePointAt(0)?.toString(36) ?? 'x').join('-');
}
