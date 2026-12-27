import type { ActiveView } from '../../types';
import { useRepoStore } from '../../stores/repo-store';
import { useUiStore, isOverlayView } from '../../stores/ui-store';
import { Titlebar } from './Titlebar';
import { BareTitlebar } from './BareTitlebar';
import { Sidebar } from './Sidebar';
import { Footer } from './Footer';
import { WelcomeScreen } from '../welcome/WelcomeScreen';
import { Toast } from '../common/Toast';
import { DiffViewer } from '../diff/DiffViewer';
import { CommitGraph } from '../graph/CommitGraph';
import { HistoryView } from '../history/HistoryView';
import { MergeEditor } from '../merge/MergeEditor';
import { MergeConflictModal } from '../merge/MergeConflictModal';
import { ConflictBanner } from '../merge/ConflictBanner';
import { CheckoutConflictModal } from '../checkout/CheckoutConflictModal';
import { PullStrategyModal } from '../sync/PullStrategyModal';
import { NewBranchModal } from '../branches/NewBranchModal';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { FilesPanel } from '../files/FilesPanel';
import { FileViewer } from '../files/FileViewer';
import { StashView } from '../stash/StashView';
import { SettingsView } from '../settings/SettingsView';
import { AboutView } from '../about/AboutView';
import { SignInModal } from '../account/SignInModal';
import { ConnectionModal } from '../account/ConnectionModal';
import { UpdateModal } from '../update/UpdateModal';
import { RightPanel } from '../panel/RightPanel';
import { PanelBoundary } from '../common/PanelBoundary';
import { PanelButtons } from './PanelButtons';

function OverlayContent({ activeView }: { activeView: ActiveView }) {
  if (activeView === 'settings') return <SettingsView />;
  return <AboutView />;
}

function MainContent() {
  const activeView = useUiStore(s => s.activeView);

  switch (activeView) {
    case 'history':
      return <HistoryView />;
    case 'merge-editor':
      return <MergeEditor />;
    case 'graph':
      return <CommitGraph />;
    case 'stash':
      return <StashView />;
    case 'files':
      return <FileViewer />;
    default:
      return <DiffViewer />;
  }
}

export function Shell() {
  const repoPath = useRepoStore(s => s.repoPath);
  const activeView = useUiStore(s => s.activeView);
  const showsOverlay = isOverlayView(activeView);
  const sidebarOpen = useUiStore(s => s.sidebarOpen);
  const filesOpen = activeView === 'files';

  if (!repoPath) {
    return (
      <>
        {showsOverlay ? (
          <div className="h-screen flex flex-col bg-base overflow-hidden">
            <BareTitlebar />
            <main className="flex-1 overflow-hidden">
              <PanelBoundary>
                <OverlayContent activeView={activeView} />
              </PanelBoundary>
            </main>
          </div>
        ) : (
          <div className="h-screen flex bg-base overflow-hidden">
            <div className="relative flex-1 min-w-0">
              <WelcomeScreen />
              <div className="absolute bottom-3 right-3">
                <PanelButtons logsOnly />
              </div>
            </div>
            <PanelBoundary>
              <RightPanel logsOnly />
            </PanelBoundary>
          </div>
        )}
        <GlobalOverlays />
      </>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-base overflow-hidden">
      <Titlebar />
      <ConflictBanner />
      <div className="flex flex-1 overflow-hidden">
        {showsOverlay ? (
          <main className="flex-1 overflow-hidden">
            <PanelBoundary>
              <OverlayContent activeView={activeView} />
            </PanelBoundary>
          </main>
        ) : (
          <>
            {/* Hidden, not unmounted: the commit form keeps an unsent message
                in local state. */}
            <div className={sidebarOpen && !filesOpen ? 'contents' : 'hidden'}>
              <PanelBoundary>
                <Sidebar />
              </PanelBoundary>
            </div>
            {sidebarOpen && filesOpen && (
              <PanelBoundary>
                <FilesPanel />
              </PanelBoundary>
            )}
            <main className="flex-1 overflow-hidden">
              <PanelBoundary>
                <MainContent />
              </PanelBoundary>
            </main>
          </>
        )}
        {/* Settings and About are a different place, not a view beside the
            tools: the panel steps aside but stays mounted, so terminals keep
            their screens and come back as they were. */}
        <div className={showsOverlay ? 'hidden' : 'contents'}>
          <PanelBoundary>
            <RightPanel />
          </PanelBoundary>
        </div>
      </div>
      <Footer />
      <MergeConflictModal />
      <CheckoutConflictModal />
      <PullStrategyModal />
      <NewBranchModal />
      <ConnectionModal />
      <GlobalOverlays />
    </div>
  );
}

function GlobalOverlays() {
  return (
    <>
      <Toast />
      <ConfirmDialog />
      <SignInModal />
      <UpdateModal />
    </>
  );
}
