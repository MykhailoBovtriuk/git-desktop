import fs from 'fs/promises';
import type { DirEntry, FilePreview } from '../../src/types';
import { GitContext } from './context';

const PREVIEW_MAX_BYTES = 5 * 1024 * 1024;
const BINARY_SNIFF_BYTES = 8000;

const nameOrder = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export async function readFile(ctx: GitContext, filePath: string): Promise<string> {
  const abs = await ctx.resolveRepoPath(filePath);
  return fs.readFile(abs, 'utf-8');
}

export async function writeFile(ctx: GitContext, filePath: string, content: string): Promise<void> {
  const abs = await ctx.resolveRepoPath(filePath);
  await fs.writeFile(abs, content, 'utf-8');
}

const isMissing = (err: unknown) =>
  ['ENOENT', 'ENOTDIR'].includes((err as { code?: string }).code ?? '');

/** One level of the working tree ('' is the repository root); null when the folder is gone. */
export async function listDir(ctx: GitContext, dir: string): Promise<DirEntry[] | null> {
  const abs = await ctx.resolveRepoPath(dir || '.');
  const found = await fs.readdir(abs, { withFileTypes: true }).catch((err: unknown) => {
    // Not an error to log: a checkout removes folders that are open in the tree.
    if (isMissing(err)) return null;
    throw err;
  });
  if (!found) return null;
  const entries = await Promise.all(
    found
      .filter(e => e.name.toLowerCase() !== '.git')
      .map(async e => ({
        name: e.name,
        isDir: e.isSymbolicLink()
          ? await fs.stat(`${abs}/${e.name}`).then(
              s => s.isDirectory(),
              () => false,
            )
          : e.isDirectory(),
      })),
  );
  return entries.sort(
    (a, b) => Number(b.isDir) - Number(a.isDir) || nameOrder.compare(a.name, b.name),
  );
}

/** The file as the last commit has it; null when it is not there or too large to compare. */
export async function readCommitted(ctx: GitContext, filePath: string): Promise<string | null> {
  const git = ctx.ensureRepo();
  if (!(await ctx.hasHead())) return null;
  const find = async (name: string) => {
    const entry = await git.raw(['--literal-pathspecs', 'ls-tree', '-l', 'HEAD', '--', name]);
    return /^\d+ blob (\w+) +(\d+)\t/.exec(entry);
  };
  let blob = await find(filePath);
  if (!blob) {
    const oldPath = (await git.status()).renamed.find(r => r.to === filePath)?.from;
    blob = oldPath ? await find(oldPath) : null;
  }
  if (!blob || Number(blob[2]) > PREVIEW_MAX_BYTES) return null;
  return git.raw(['cat-file', 'blob', blob[1]]);
}

export async function previewFile(ctx: GitContext, filePath: string): Promise<FilePreview> {
  const abs = await ctx.resolveRepoPath(filePath);
  try {
    const stat = await fs.stat(abs);
    // Reading a named pipe would never finish.
    if (!stat.isFile()) return { kind: 'binary' };
    if (stat.size > PREVIEW_MAX_BYTES) return { kind: 'tooLarge', size: stat.size };
    const data = await fs.readFile(abs);
    if (data.subarray(0, BINARY_SNIFF_BYTES).includes(0)) return { kind: 'binary' };
    const content = data.toString('utf-8');
    return { kind: 'text', content, utf8: Buffer.from(content).equals(data) };
  } catch (err) {
    if (isMissing(err)) return { kind: 'missing' };
    throw err;
  }
}
