import { App, PluginSettingTab, Setting, SettingDefinitionItem } from "obsidian";
import type WordPeekPlugin from "../main";
import { t } from "../i18n";

export class WordPeekSettingTab extends PluginSettingTab {
  declare plugin: WordPeekPlugin;

  constructor(app: App, plugin: WordPeekPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  /**
   * Obsidian 1.13+ renders the tab from these definitions and skips
   * display(); they also index the settings for the global settings search.
   * Settings are plain data here — nothing has to run when one changes — so
   * every row is a simple control bound to a property of plugin.settings.
   * Keep this list and display() in sync (the latter serves Obsidian < 1.13).
   */
  getSettingDefinitions(): SettingDefinitionItem[] {
    return [
      { name: t().setFolder, desc: t().setFolderDesc, control: { type: "folder", key: "collectionFolder" } },
      { name: t().setLocalDict, desc: t().setLocalDictDesc, control: { type: "toggle", key: "preferLocalDict" } },
      { name: t().setYoudao, desc: t().setYoudaoDesc, control: { type: "toggle", key: "youdaoEnabled" } },
      { name: t().setWebviewer, desc: t().setWebviewerDesc, control: { type: "toggle", key: "webviewerEnabled" } },
      {
        name: t().setReadingMenu,
        desc: t().setReadingMenuDesc,
        control: { type: "toggle", key: "readingContextMenu" },
      },
      { name: t().setIncludeDate, desc: t().setIncludeDateDesc, control: { type: "toggle", key: "includeDate" } },
    ];
  }

  /** Imperative rendering for Obsidian < 1.13.0. Mirrors getSettingDefinitions(). */
  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    new Setting(containerEl).setName(t().settingsHeading).setHeading();

    const s = this.plugin.settings;
    const save = (): Promise<void> => this.plugin.saveSettings();

    new Setting(containerEl)
      .setName(t().setFolder)
      .setDesc(t().setFolderDesc)
      .addText((text) =>
        text.setValue(s.collectionFolder).onChange(async (value) => {
          s.collectionFolder = value;
          await save();
        })
      );

    type ToggleKey = "preferLocalDict" | "youdaoEnabled" | "webviewerEnabled" | "readingContextMenu" | "includeDate";
    const toggle = (name: string, desc: string, key: ToggleKey): void => {
      new Setting(containerEl)
        .setName(name)
        .setDesc(desc)
        .addToggle((tg) =>
          tg.setValue(s[key]).onChange(async (value) => {
            s[key] = value;
            await save();
          })
        );
    };
    toggle(t().setLocalDict, t().setLocalDictDesc, "preferLocalDict");
    toggle(t().setYoudao, t().setYoudaoDesc, "youdaoEnabled");
    toggle(t().setWebviewer, t().setWebviewerDesc, "webviewerEnabled");
    toggle(t().setReadingMenu, t().setReadingMenuDesc, "readingContextMenu");
    toggle(t().setIncludeDate, t().setIncludeDateDesc, "includeDate");
  }
}
