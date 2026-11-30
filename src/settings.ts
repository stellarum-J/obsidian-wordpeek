export interface WordPeekSettings {
  /** vault-relative folder holding 记录/ and 词汇索引.md */
  collectionFolder: string;
  preferLocalDict: boolean;
  youdaoEnabled: boolean;
  /** experimental Web Viewer integration — off until the user opts in */
  webviewerEnabled: boolean;
  /** in Reading view, right-clicking a selection opens the lookup menu instead of the default menu */
  readingContextMenu: boolean;
  /** append （YYYY-MM-DD） to the entry headline */
  includeDate: boolean;
}

export const DEFAULT_SETTINGS: WordPeekSettings = {
  collectionFolder: "WordPeek",
  preferLocalDict: true,
  youdaoEnabled: true,
  webviewerEnabled: false,
  readingContextMenu: false,
  includeDate: false,
};
