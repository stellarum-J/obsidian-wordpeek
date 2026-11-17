export interface WordPeekSettings {
  /** vault-relative folder holding 采集首页 / 记录 / 词汇索引 */
  collectionFolder: string;
  preferLocalDict: boolean;
  youdaoEnabled: boolean;
  /** experimental Web Viewer integration — public builds default to OFF and opt in on first run */
  webviewerEnabled: boolean;
  /** append （YYYY-MM-DD） to the entry headline */
  includeDate: boolean;
}

export const DEFAULT_SETTINGS: WordPeekSettings = {
  collectionFolder: "WordPeek",
  preferLocalDict: true,
  youdaoEnabled: true,
  webviewerEnabled: false,
  includeDate: false,
};
