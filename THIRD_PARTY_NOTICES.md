# Third-party notices

## ECDICT dictionary data

The bundled offline dictionary (`assets/ecdict-core.json`, also inlined into `main.js`) is a filtered subset generated from [ECDICT](https://github.com/skywind3000/ECDICT) release 1.0.28. ECDICT is licensed under the MIT License; the original notice follows verbatim:

```
MIT License

Copyright (c) 2017 Linwei

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

Note: the WordPeek project license (MIT) covers WordPeek's own code and its generated dictionary asset; it is not a blanket license for all upstream material. See [DICTIONARY.md](./DICTIONARY.md) for the exact upstream version, generation parameters and hashes.

## Youdao Dictionary (online fallback)

Optional lookups may query `https://dict.youdao.com/jsonapi` — a public web endpoint operated by Youdao/NetEase. This is **not** an official, contracted API: no stability, rate or availability guarantee is made on its behalf, and it can be disabled in the plugin settings. Only the queried word or phrase is sent.

## Other

- [Electron](https://www.electronjs.org/) `<webview>` tag is used (via Obsidian's embedded runtime) for the experimental Web Viewer integration.
- Built with [esbuild](https://esbuild.github.io/) and TypeScript; runtime dependency: [Obsidian](https://obsidian.md) API only.
