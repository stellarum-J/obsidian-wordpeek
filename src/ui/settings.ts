import { App, PluginSettingTab, Setting } from "obsidian";
import { WordPeekSettings } from "../settings";
import { t } from "../i18n";

interface PluginHost {
  settings: WordPeekSettings;
  saveSettings(): Promise<void>;
}

export class WordPeekSettingTab extends PluginSettingTab {
  constructor(app: App, private plugin: PluginHost) {
    super(app, plugin as any);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h3", { text: t().settingsHeading });
    const s = this.plugin.settings;
    const save = () => this.plugin.saveSettings();

    new Setting(containerEl)
      .setName(t().setFolder)
      .setDesc(t().setFolderDesc)
      .addText((text) =>
        text.setValue(s.collectionFolder).onChange(async (v) => {
          s.collectionFolder = v.trim() || "WordPeek";
          await save();
        })
      );

    new Setting(containerEl)
      .setName(t().setLocalDict)
      .setDesc(t().setLocalDictDesc)
      .addToggle((tg) =>
        tg.setValue(s.preferLocalDict).onChange(async (v) => {
          s.preferLocalDict = v;
          await save();
        })
      );

    new Setting(containerEl)
      .setName(t().setYoudao)
      .setDesc(t().setYoudaoDesc)
      .addToggle((tg) =>
        tg.setValue(s.youdaoEnabled).onChange(async (v) => {
          s.youdaoEnabled = v;
          await save();
        })
      );

    new Setting(containerEl)
      .setName(t().setWebviewer)
      .setDesc(t().setWebviewerDesc)
      .addToggle((tg) =>
        tg.setValue(s.webviewerEnabled).onChange(async (v) => {
          s.webviewerEnabled = v;
          await save();
        })
      );

    new Setting(containerEl)
      .setName(t().setReadingMenu)
      .setDesc(t().setReadingMenuDesc)
      .addToggle((tg) =>
        tg.setValue(s.readingContextMenu).onChange(async (v) => {
          s.readingContextMenu = v;
          await save();
        })
      );

    new Setting(containerEl)
      .setName(t().setIncludeDate)
      .setDesc(t().setIncludeDateDesc)
      .addToggle((tg) =>
        tg.setValue(s.includeDate).onChange(async (v) => {
          s.includeDate = v;
          await save();
        })
      );
  }
}
