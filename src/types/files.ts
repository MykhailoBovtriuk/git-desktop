export interface DirEntry {
  name: string;
  isDir: boolean;
}

export type FilePreview =
  /** Not `utf8`: decoding lost bytes, so writing the content back would damage the file. */
  | { kind: 'text'; content: string; utf8: boolean }
  | { kind: 'binary' }
  | { kind: 'tooLarge'; size: number }
  | { kind: 'missing' };
