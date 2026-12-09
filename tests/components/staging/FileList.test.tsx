// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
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
  const onCopyPath = vi.fn();
  const onSelect = vi.fn();
  const onStage = vi.fn();
  render(
    <FileList
      files={files}
      staged={false}
      onStage={onStage}
      onCopyPath={onCopyPath}
      onSelect={onSelect}
      selectedFile={null}
      {...props}
    />,
  );
  return { onCopyPath, onSelect, onStage };
}

const copyButtons = () => screen.getAllByTitle('copyPath');

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => vi.useRealTimers());

describe('FileList copy path', () => {
  it('hands the row path to the caller, which knows the repository root', () => {
    const { onCopyPath } = setup();

    fireEvent.click(copyButtons()[1]);
    expect(onCopyPath).toHaveBeenCalledWith('src/deep/other.ts');
  });

  it('does not change the selected file', () => {
    const { onSelect } = setup();

    fireEvent.click(copyButtons()[0]);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('offers the action on staged rows too', () => {
    const { onCopyPath } = setup({
      staged: true,
      onStage: undefined,
      onUnstage: vi.fn(),
      files: [{ path: 'src/app.ts', status: 'M', staged: true }],
    });

    fireEvent.click(copyButtons()[0]);
    expect(onCopyPath).toHaveBeenCalledWith('src/app.ts');
  });

  it('marks the row it copied, and only that row', () => {
    setup();

    fireEvent.click(copyButtons()[0]);
    expect(screen.getByTitle('copied')).toBeTruthy();
    expect(screen.getAllByTitle('copyPath')).toHaveLength(1);
  });

  it('lets the mark fade back to the copy icon', () => {
    setup();

    fireEvent.click(copyButtons()[0]);
    act(() => void vi.advanceTimersByTime(1300));

    expect(screen.queryByTitle('copied')).toBeNull();
    expect(screen.getAllByTitle('copyPath')).toHaveLength(2);
  });

  it('shows no copy button when no handler is given', () => {
    setup({ onCopyPath: undefined });
    expect(screen.queryByTitle('copyPath')).toBeNull();
  });
});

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
        onCopyPath={vi.fn()}
        onSelect={vi.fn()}
        selectedFile={null}
      />,
    );
    expect(screen.getAllByTitle('discard')).toHaveLength(1);
  });
});
