import type { DirEntry } from '../../types';

export interface TreeRow {
  path: string;
  name: string;
  depth: number;
  isDir: boolean;
  open: boolean;
}

export function treeRows(
  entries: Record<string, DirEntry[]>,
  expanded: ReadonlySet<string>,
): TreeRow[] {
  const rows: TreeRow[] = [];
  const walk = (dir: string, depth: number) => {
    for (const { name, isDir } of entries[dir] ?? []) {
      const path = dir ? `${dir}/${name}` : name;
      const open = isDir && expanded.has(path);
      rows.push({ path, name, depth, isDir, open });
      if (open) walk(path, depth + 1);
    }
  };
  walk('', 0);
  return rows;
}
