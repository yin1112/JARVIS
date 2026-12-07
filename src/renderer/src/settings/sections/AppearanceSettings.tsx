import { useCallback, useEffect, useMemo } from "react";
import type { Locale } from "../../i18n/i18n";
import type { SurfaceCtx } from "../../surfaces";
import { useI18n } from "../../i18n/I18nProvider";
import { JARVISSelect, JARVISSelectItem } from "../../ui/controls";
import { SettingsSaveBar } from "../components/SettingsSection";
import { useSettingsDraft } from "../hooks/useSettingsDraft";

export function AppearanceSettings({ ctx }: { ctx: SurfaceCtx }) {
  const { locale, setLocale, t } = useI18n();
  const initial = useMemo(() => ({ locale, theme: ctx.settings?.appearance.theme ?? "system" }), [ctx.settings?.appearance.theme, locale]);
  const save = useCallback(async (value: typeof initial) => {
    await window.api?.settings?.set({ appearance: { theme: value.theme } });
    setLocale(value.locale);
    ctx.reloadSettings();
  }, [ctx, setLocale]);
  const draft = useSettingsDraft({ initial, onSave: save });
  useEffect(() => {
    ctx.setSettingsSectionState?.({ dirty: draft.dirty, save: draft.save, discard: draft.discard });
    return () => ctx.setSettingsSectionState?.(null);
  }, [ctx.setSettingsSectionState, draft.discard, draft.dirty, draft.save]);
  if (!ctx.settings) return null;

  return (
    <>
      <div className="settings-form-grid">
        <label className="field">
          <span>{t("settings.language")}</span>
          <JARVISSelect value={draft.draft.locale} onValueChange={(value) => draft.setDraft((current) => ({ ...current, locale: value as Locale }))} placeholder={t("settings.language")} ariaLabel={t("settings.language")}>
            <JARVISSelectItem value="zh-CN">{t("settings.languageChinese")}</JARVISSelectItem>
            <JARVISSelectItem value="en">{t("settings.languageEnglish")}</JARVISSelectItem>
          </JARVISSelect>
          <em className="src">{t("settings.languageHelp")}</em>
        </label>
        <label className="field">
          <span>{t("settings.theme")}</span>
          <JARVISSelect value={draft.draft.theme} onValueChange={(value) => draft.setDraft((current) => ({ ...current, theme: value as typeof current.theme }))} placeholder={t("settings.theme")} ariaLabel={t("settings.theme")}>
            <JARVISSelectItem value="system">{t("settings.system")}</JARVISSelectItem>
            <JARVISSelectItem value="light">{t("settings.light")}</JARVISSelectItem>
            <JARVISSelectItem value="dark">{t("settings.dark")}</JARVISSelectItem>
          </JARVISSelect>
        </label>
      </div>
      <SettingsSaveBar {...draft} onSave={draft.save} onDiscard={draft.discard} />
    </>
  );
}
