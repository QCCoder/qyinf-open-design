// Stub. Task 5 (Slice 1.6) replaces this with the real skill-installation UI
// backed by `/api/workspaces/:id/skill-installations`.

import { useT } from '../../i18n';
import styles from './WorkspaceView.module.css';

export default function SkillsView({ workspaceId }: { workspaceId: string }) {
  const t = useT();
  return (
    <div className={styles.stub} data-workspace-id={workspaceId}>
      {t('loop.workspace.tab.skills')}
    </div>
  );
}
