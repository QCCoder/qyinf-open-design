// Stub. Task 4 (Slice 1.6) replaces this with the real backlog UI backed by
// `/api/workspaces/:id/backlog` and the design-plan review flow.

import { useT } from '../../i18n';
import styles from './WorkspaceView.module.css';

export default function BacklogView({ workspaceId }: { workspaceId: string }) {
  const t = useT();
  return (
    <div className={styles.stub} data-workspace-id={workspaceId}>
      {t('loop.workspace.tab.backlog')}
    </div>
  );
}
