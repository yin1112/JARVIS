import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { Folder, FolderPlus, Settings, X } from "lucide-react";
import type { ProjectMeta, SettingsPayload, ThinkingLevel } from "../env";
import { useI18n } from "../i18n/I18nProvider";
import { JARVISField, JARVISSelect, JARVISSelectGroup, JARVISSelectItem } from "../ui/controls";
import { Modal, ModalClose, ModalDescription, ModalTitle } from "../ui/dialogs";
import { buttonClassName, cn, dialogActionsClassName, dialogDescriptionClassName, dialogTitleClassName } from "../ui/styles";

const THINKING_LEVELS: ThinkingLevel[] = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];

type ProjectSettingsInput = {
  name: string;
  sourceRoots: string[];
  showArchivedChildren: boolean;
  defaultModel?: { providerId: string; modelId: string };
  defaultThinkingLevel?: ThinkingLevel;
};

export function ProjectSettingsDialog({
  project,
  settings,
  onOpenChange,
  onPickFolder,
  onSubmit,
}: {
  project: ProjectMeta | null;
  settings?: SettingsPayload | null;
  onOpenChange: (open: boolean) => void;
  onPickFolder: () => Promise<string | undefined>;
  onSubmit: (id: string, input: ProjectSettingsInput) => void | Promise<void>;
}) {
  const { t } = useI18n();
  const [name, setName] = useState("");
  const [sourceRoots, setSourceRoots] = useState<string[]>([]);
  const [showArchivedChildren, setShowArchivedChildren] = useState(false);
  const [defaultModel, setDefaultModel] = useState("");
  const [defaultThinkingLevel, setDefaultThinkingLevel] = useState<ThinkingLevel | "">("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameId = useId();

  const providers = settings?.modelRegistry?.providers ?? [];
  const availableProviders = useMemo(() => providers
    .map((provider) => ({ ...provider, models: provider.models.filter((model) => model.available) }))
    .filter((provider) => provider.models.length > 0), [providers]);
  const effectiveModel = defaultModel || (settings?.globalDefaultModel
    ? `${settings.globalDefaultModel.providerId}/${settings.globalDefaultModel.modelId}`
    : "");
  const selectedModel = availableProviders
    .flatMap((provider) => provider.models)
    .find((model) => `${model.providerId}/${model.id}` === effectiveModel);
  const thinkingLevels = selectedModel?.capabilities.thinkingLevels?.length
    ? selectedModel.capabilities.thinkingLevels
    : selectedModel && !selectedModel.capabilities.reasoning ? ["off" as ThinkingLevel] : THINKING_LEVELS;

  useEffect(() => {
    if (!project) return;
    setName(project.name);
    setSourceRoots(project.sourceRoots ?? []);
    setShowArchivedChildren(project.showArchivedChildren === true);
    setDefaultModel(project.defaultModel ? `${project.defaultModel.providerId}/${project.defaultModel.modelId}` : "");
    setDefaultThinkingLevel(project.defaultThinkingLevel ?? "");
    setBusy(false);
    setError(null);
  }, [project]);

  useEffect(() => {
    if (defaultThinkingLevel && !thinkingLevels.includes(defaultThinkingLevel)) {
      setDefaultThinkingLevel(thinkingLevels.find((level) => level !== "off") ?? "off");
    }
  }, [defaultThinkingLevel, thinkingLevels]);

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
      const [providerId, ...modelParts] = defaultModel.split("/");
      await onSubmit(project.id, {
        name: name.trim(),
        sourceRoots,
        showArchivedChildren,
        ...(providerId && modelParts.length ? { defaultModel: { providerId, modelId: modelParts.join("/") } } : {}),
        ...(defaultThinkingLevel ? { defaultThinkingLevel } : {}),
      });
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
            <JARVISField label={t("projectSettings.defaultModel")} hint={t("projectSettings.defaultModelHelp")}>
              <JARVISSelect value={defaultModel || "__global__"} onValueChange={(value) => setDefaultModel(value === "__global__" ? "" : value)} disabled={busy || availableProviders.length === 0} placeholder={t("projectSettings.defaultModel")} ariaLabel={t("projectSettings.defaultModel")}>
                <JARVISSelectItem value="__global__">{t("projectSettings.useGlobalDefault")}</JARVISSelectItem>
                {availableProviders.map((provider) => <JARVISSelectGroup key={provider.id} label={provider.name}>{provider.models.map((model) => <JARVISSelectItem key={`${provider.id}/${model.id}`} value={`${provider.id}/${model.id}`}>{model.name}</JARVISSelectItem>)}</JARVISSelectGroup>)}
              </JARVISSelect>
            </JARVISField>
            <JARVISField label={t("projectSettings.defaultThinkingLevel")} hint={t("projectSettings.defaultThinkingLevelHelp")}>
              <JARVISSelect value={defaultThinkingLevel || "__global__"} onValueChange={(value) => setDefaultThinkingLevel(value === "__global__" ? "" : value as ThinkingLevel)} disabled={busy} placeholder={t("projectSettings.defaultThinkingLevel")} ariaLabel={t("projectSettings.defaultThinkingLevel")}>
                <JARVISSelectItem value="__global__">{t("projectSettings.useGlobalDefault")}</JARVISSelectItem>
                {thinkingLevels.map((level) => <JARVISSelectItem key={level} value={level}>{t(`settings.thinkingLevel.${level}`)}</JARVISSelectItem>)}
              </JARVISSelect>
            </JARVISField>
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
