import { useEffect, useId, useState, type FormEvent } from "react";
import { Folder, FolderPlus, Settings, X } from "lucide-react";
import type { ProjectMeta } from "../env";
import { useI18n } from "../i18n/I18nProvider";
import { Modal, ModalClose, ModalDescription, ModalTitle } from "../ui/dialogs";
import { buttonClassName, cn, dialogActionsClassName, dialogDescriptionClassName, dialogTitleClassName } from "../ui/styles";

export function ProjectSettingsDialog({
  project,
  onOpenChange,
  onPickFolder,
  onSubmit,
}: {
  project: ProjectMeta | null;
  onOpenChange: (open: boolean) => void;
  onPickFolder: () => Promise<string | undefined>;
  onSubmit: (id: string, input: { name: string; sourceRoots: string[]; showArchivedChildren: boolean }) => void | Promise<void>;
}) {
  const { t } = useI18n();
  const [name, setName] = useState("");
  const [sourceRoots, setSourceRoots] = useState<string[]>([]);
  const [showArchivedChildren, setShowArchivedChildren] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameId = useId();

  useEffect(() => {
    if (!project) return;
    setName(project.name);
    setSourceRoots(project.sourceRoots ?? []);
    setShowArchivedChildren(project.showArchivedChildren === true);
    setBusy(false);
    setError(null);
  }, [project]);

  const addFolder = async () => {
    try {
      const path = await onPickFolder();
      if (path) setSourceRoots((current) => current.includes(path) ? current : [...current, path]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("dialog.pickFolderFailed"));
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!project || !name.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit(project.id, { name: name.trim(), sourceRoots, showArchivedChildren });
      onOpenChange(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("projectSettings.saveFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={Boolean(project)} onOpenChange={onOpenChange} variant="compact" className="project-create-dialog" dismissDisabled={busy}>
      <div className="project-dialog-head">
        <span className="project-dialog-icon" aria-hidden="true"><Settings size={17} /></span>
        <div className="project-dialog-heading">
          <ModalTitle className={cn("dlg-title", dialogTitleClassName)}>{t("projectSettings.title")}</ModalTitle>
          <ModalDescription className={cn("dlg-desc", dialogDescriptionClassName, "project-dialog-description")}>{t("projectSettings.description")}</ModalDescription>
        </div>
        <ModalClose asChild><button className="project-dialog-close" type="button" aria-label={t("dialog.close")} disabled={busy}><X size={16} /></button></ModalClose>
      </div>
      <form className="project-dialog-form" onSubmit={submit}>
        <div className="project-dialog-body">
          <div className="project-name-field">
            <label htmlFor={nameId}>{t("dialog.projectName")}</label>
            <input id={nameId} autoFocus required disabled={busy} value={name} onChange={(event) => setName(event.target.value)} />
          </div>
          <section className="project-source-section">
            <h3 className="project-source-title">{t("dialog.projectDirectory")}</h3>
            <button className="project-source-drop" type="button" aria-label={t("dialog.addDirectory")} onClick={addFolder} disabled={busy}>
              <FolderPlus size={16} />
              <span className="project-source-copy"><strong>{t("dialog.addDirectory")}</strong><small>{t("dialog.directoryHelp")}</small></span>
            </button>
            {sourceRoots.length > 0 && <div className="project-source-list">{sourceRoots.map((folder) => (
              <div className="project-source-row" key={folder} title={folder}>
                <Folder size={14} /><span>{folder}</span>
                <button type="button" aria-label={t("dialog.removeDirectory", { folder })} disabled={busy} onClick={() => setSourceRoots((current) => current.filter((item) => item !== folder))}><X size={13} /></button>
              </div>
            ))}</div>}
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={showArchivedChildren} disabled={busy} onChange={(event) => setShowArchivedChildren(event.target.checked)} />
              <span>{t("projectSettings.showArchivedChildren")}</span>
            </label>
            <small className="text-Jarvis-faint">{t("projectSettings.showArchivedChildrenHelp")}</small>
            {error && <div className="project-source-error" role="alert">{error}</div>}
          </section>
        </div>
        <div className={cn("dlg-actions", dialogActionsClassName, "project-dialog-actions")}>
          <ModalClose asChild><button className={buttonClassName()} type="button" disabled={busy}>{t("dialog.cancel")}</button></ModalClose>
          <button className={buttonClassName("primary")} type="submit" disabled={!name.trim() || busy}>{busy ? t("projectSettings.saving") : t("dialog.save")}</button>
        </div>
      </form>
    </Modal>
  );
}
