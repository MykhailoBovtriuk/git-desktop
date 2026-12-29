import { useTranslation } from 'react-i18next';
import { useMergeEditor } from './useMergeEditor';
import { MergeFileTabs } from './MergeFileTabs';
import { MergeColumnHeaders } from './MergeColumnHeaders';
import { MergeBody } from './MergeBody';
import { MergeFooter } from './MergeFooter';
import { MergeWholeFile } from './MergeWholeFile';

export function MergeEditor() {
  const { t } = useTranslation('merge');
  const m = useMergeEditor();
  if (!m.session) return null;
  const { kind, ours, theirs } = m.session;
  const k = `kinds.${kind}`;
  const concludes = kind !== 'stash';

  return (
    <div className="h-full flex flex-col">
      <MergeFileTabs
        files={m.files}
        activeMergeFile={m.activeMergeFile}
        resolved={m.resolved}
        onSelect={m.setActiveMergeFile}
      />
      {m.activeFile && m.wholeFile ? (
        <MergeWholeFile
          file={m.activeFile}
          reason={m.wholeFile}
          ours={ours}
          theirs={theirs}
          saving={m.saving}
          onKeep={m.handleKeep}
        />
      ) : (
        <MergeBody
          header={
            <MergeColumnHeaders
              oursLabel={t(`${k}.ours`, { name: ours })}
              theirsLabel={t(`${k}.theirs`, { name: theirs })}
              choice={m.allChoice}
              onChoose={m.chooseAll}
              onUndo={m.undoAll}
              onReset={m.resetAll}
            />
          }
          path={m.activeMergeFile}
          segs={m.segs}
          chooseBoth={m.chooseBoth}
          undoBlock={m.undoBlock}
          setOrder={m.setOrder}
          setLine={m.setLine}
          setSide={m.setSide}
          setCustom={m.setCustom}
        />
      )}
      <MergeFooter
        progress={t(`${k}.subtitle`, { ours, theirs })}
        abortLabel={t(`${k}.abort`)}
        autoLabel={concludes ? t(`${k}.autoConclude`) : undefined}
        autoHint={concludes ? t(`${k}.autoConcludeHint`) : undefined}
        remaining={m.remaining}
        autoCommit={m.autoCommit}
        toggleAutoCommit={m.toggleAutoCommit}
        onAbort={m.handleAbort}
        onSave={m.handleMarkResolved}
        saving={m.saving}
        saveDisabled={m.saveDisabled}
      />
    </div>
  );
}
