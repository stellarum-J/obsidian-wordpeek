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

/**
 * Settings are plain data: nothing has to run when one changes — every
 * consumer reads the value when it is used. That keeps the declarative
 * settings API (Obsidian 1.13+) to plain `control` definitions.
 *
 * Loaded data is untrusted (an edited or half-written data.json): a value is
 * only taken over when it has the right type, otherwise the default stays.
 */
export function resolveSettings(raw: unknown): WordPeekSettings {
  const s: WordPeekSettings = { ...DEFAULT_SETTINGS };
  if (typeof raw !== "object" || raw === null) return s;
  const r = raw as Record<string, unknown>;
  if (typeof r.collectionFolder === "string") s.collectionFolder = r.collectionFolder;
  if (typeof r.preferLocalDict === "boolean") s.preferLocalDict = r.preferLocalDict;
  if (typeof r.youdaoEnabled === "boolean") s.youdaoEnabled = r.youdaoEnabled;
  if (typeof r.webviewerEnabled === "boolean") s.webviewerEnabled = r.webviewerEnabled;
  if (typeof r.readingContextMenu === "boolean") s.readingContextMenu = r.readingContextMenu;
  if (typeof r.includeDate === "boolean") s.includeDate = r.includeDate;
  if (!s.collectionFolder.trim()) s.collectionFolder = DEFAULT_SETTINGS.collectionFolder;
  return s;
}
