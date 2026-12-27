import { Fragment, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { DiffLine } from '../../types';

// Tokenizing one line of a minified bundle would freeze the window.
const HIGHLIGHT_MAX_COLS = 2000;

// The textarea lies exactly over the highlighted text, so both must wrap alike.
const textBox = 'm-0 px-2 py-1 whitespace-pre-wrap wrap-anywhere';

interface BlockEditorProps {
  text: string;
  renderContent: (line: DiffLine) => ReactNode;
  onChange: (text: string) => void;
}

export function BlockEditor({ text, renderContent, onChange }: BlockEditorProps) {
  const { t } = useTranslation('merge');
  return (
    <div className="relative mx-1 mb-1 bg-base rounded focus-within:ring-1 focus-within:ring-blue">
      <pre aria-hidden className={textBox}>
        {text.split('\n').map((line, i) => (
          <Fragment key={i}>
            {line.length > HIGHLIGHT_MAX_COLS
              ? line
              : renderContent({ type: 'context', content: line })}
            {'\n'}
          </Fragment>
        ))}{' '}
      </pre>
      <textarea
        aria-label={t('blockEdit')}
        className={`${textBox} absolute inset-0 w-full h-full border-0 outline-none resize-none overflow-hidden bg-transparent text-transparent caret-text`}
        value={text}
        onChange={e => onChange(e.target.value)}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        autoFocus
      />
    </div>
  );
}
