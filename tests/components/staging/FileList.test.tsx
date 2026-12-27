// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { FileList } from '../../../src/components/staging/FileList';
import type { FileStatus } from '../../../src/types';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

const files: FileStatus[] = [
  { path: 'src/app.ts', status: 'M', staged: false },
  { path: 'src/deep/other.ts', status: 'M', staged: false },
];

function setup(props: Partial<React.ComponentProps<typeof FileList>> = {}) {
  const onSelect = vi.fn();
  const onStage = vi.fn();
  render(
    <FileList
      files={files}
      staged={false}
      onStage={onStage}
      onSelect={onSelect}
      selectedFile={null}
      {...props}
    />,
  );
  return { onSelect, onStage };
}

describe('FileList discard', () => {
  it('offers no Discard for a conflicted file, which git cannot check out', () => {
    render(
      <FileList
        files={[
          { path: 'f.txt', status: 'U', staged: false },
          { path: 'g.txt', status: 'M', staged: false },
        ]}
        staged={false}
        onDiscard={vi.fn()}
        onSelect={vi.fn()}
        selectedFile={null}
      />,
    );
    expect(screen.getAllByTitle('discard')).toHaveLength(1);
  });
});

describe('FileList open in project files', () => {
  it('opens the row file without selecting its diff, and not a deleted one', () => {
    const onOpenFile = vi.fn();
    const { onSelect } = setup({
      onOpenFile,
      files: [...files, { path: 'gone.ts', status: 'D', staged: false }],
    });
    const buttons = screen.getAllByTitle('openFile');
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[1]);
    expect(onOpenFile).toHaveBeenCalledWith('src/deep/other.ts');
    expect(onSelect).not.toHaveBeenCalled();
  });
});
