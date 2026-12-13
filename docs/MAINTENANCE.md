# v4 维护入口

以本文件补充原始 v3.1 交接记录。v4 取消微大纲与自动勾选，默认折叠，设置页提供只看进度。原始交接文件中的版本号、行号、测试数和发布步骤仅为旧版快照。

## 文件与验证

- `index.js` 管理 Host 注册、事件折叠、提醒和锚点。`src/host/config.js` 使用同目录临时文件替换，失败时保留原配置。Host apply 无返回值。
- `src/client` 按功能拆分，`scripts/build-client.mjs` 按固定顺序组合进同步 ModuleLoader 工厂。各文件共享工厂作用域。版本来自 package.json，Host 版本同步手改。勿单改生成物。
- `progress.js` 区分 live、buffered、snapshot、chat、cache、waiting 和 empty。离线 chat 为待办调用参数的恢复记录，不能当作实时投影。`workbench.js` 管理 UI，`panel.css` 跟随主题。`report.js` 管理结构化导出。
- DSH 0.2.2-rc.5 的 `@deepseek-ai/dsh-tool-todo/src/index.ts` 在 turn/start 清空投影，turn/end 保留。升级宿主时复核投影和槽位行为。面板 ETA 使用已观察的完成样本，v1 服务 ETA 仍保留基于整轮的旧估算供兼容。
- 在源码根目录运行 `npm run build`、`npm run check:build`、`node --check index.js`、`node --check client.js`、`npm test`、`npm run audit`、`npm run check:release`、`npm pack --dry-run`。在临时目录解包后复跑测试，检查 config.js 已打包。

## 可选浏览器测试

仅开发环境需要 Chrome、React 18、Playwright Core 及宿主主题文件。以下 PowerShell 示例将测试依赖装在临时目录，需使用满足 DSH 要求的 Node 版本。

```powershell
$dev = Join-Path $env:TEMP 'dsh-board-preview'
npm install --prefix $dev --ignore-scripts playwright-core react@18 react-dom@18 @deepseek-ai/dsh@0.2.2-rc.5
$env:NODE_PATH = Join-Path $dev 'node_modules'
npm run preview
```

该命令使用示例数据绘制深浅色及暖色完成态，并检查交互、宽度和语言。预览中的暖色背景模拟用户主题。插件本身不硬编码背景。宿主联调需另用独立 DSH_HOME 和 web profile 加载包，检查右侧栏、前后端版本、只看进度保存与重置。浏览器组件测试和 Web 验证都不能替代真实桌面模型回合。

## 版本边界

v4.0.0-rc.3 是预发布候选版。正式发布前仍需在实际桌面主题核对长任务、停止、追问、Timeline 共存、侧栏热重载和提示音。仅在获得发布授权后推送标签。

客户端 evidence.js 从对话中已结束的顶层工具回执提取文件和测试摘要。验证时覆盖先失败后重跑、跨轮边界、测试后变更、手动导入目标与复制内容。原始输出和命令不进入成果导出。
