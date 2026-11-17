# WordPeek（右键查词）

> 英文文档：[README.md](./README.md)

在 Obsidian 里阅读英文时：选中单词 → 右键查词 → 把**这个词条、它在原句里的用法和出处**一键收进你自己的 Markdown 笔记。

**离线优先**：内置 ECDICT 精简词典（5.8 万条，带音标与中文释义）本地毫秒级出结果、零联网；查不到的词自动回落有道。收录时冻结原句快照 + 页面标题 + URL，按来源文章各存一个文件，读完全文回看一目了然，日后也能顺着记录回到原文。

## 功能

- **md 笔记右键查词**：实时预览（编辑态）与阅读视图
- **内置浏览器右键查词**（桌面、实验性，默认关闭，设置里显式开启）：网页里选中文字 → 右键 → 查词并采集原句
- **一键收录原句**：写入按来源文章组织的采集笔记（带原句、释义确认状态、词典来源、来源链接、采集时间、稳定块 ID）
- **重复保护按「一次遇见」计**：连点只写一次；同一个词在另一句话里出现，是合法的新记录
- **词汇索引**：跨文章按词索引到具体记录块，可随时重建；记录正文是唯一事实来源
- **词形还原**：pumas→puma、wolves→wolf、running→run
- 无 API key、无账号、无遥测

## 安装

尚未上架官方商店。手动安装：把 `main.js`、`manifest.json`、`styles.css` 复制到 `<库>/.obsidian/plugins/wordpeek/`，在 设置 → 第三方插件 启用。词典已内嵌进 `main.js`，无需其他文件。

## 数据落在哪

```text
<采集目录>/            默认 WordPeek，可配置（如 英语学习/网页词汇采集）
  词汇索引.md          跨文章索引，可重建
  记录/
    <文章标题>--<URL指纹>.md   每个来源一篇文章一个文件
```

查词本身不落盘；只有你点「收录原句」才写笔记。所有记录都是普通 Markdown，卸载插件后照常可读、可搜索、可被其他工具消费。

## 已知限制

- 只查词和短语（≤12 个词），不做整句翻译
- 内置浏览器部分依赖未公开接口（注入只读探针 + 宿主菜单），Obsidian 更新可能失效——只影响网页查词，不影响笔记查词；默认关闭
- 有道为非官方公开接口，仅作可选兜底，只发送查询词本身
- 跨源 iframe / PDF / canvas 文本暂不能自动取原句——面板会如实显示「未取得原句」并允许手动粘贴
- `Vault.process()` 是本设备原子写，不是跨设备锁；多设备并发走 git 合并

## 开发

```bash
npm ci && npm test && npm run build
node scripts/deploy-local.mjs --to <库根目录>
python scripts/build-dict.py stardict.db assets/ecdict-core.json
```

## 许可

[MIT](./LICENSE)。词典数据来自 [ECDICT](https://github.com/skywind3000/ECDICT)（MIT），声明见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。
