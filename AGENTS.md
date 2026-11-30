# task_manager 开发约定

这是本地 Bot 最小实现。只保留 Bot、Bot 组、聊天存储、`@` 路由、Claude/Codex CLI 执行和对应界面。需要更多 Orca 实现时，从参考目录按依赖引入，并在 README 注明来源。

- 修改前阅读相关文件，沿用已有存储、路由和 UI 模式。
- 运行 `pnpm test`，并在涉及服务或界面时验证真实 HTTP 请求和 Electron 窗口。
- 保持服务仅监听 `127.0.0.1`；桌面状态留在 Electron 用户数据目录，网页调试状态留在 `.local/`，不要提交状态文件或凭据。
- 不引入 Orca 的 IDE、移动端、云端或发布流水线来解决 Bot 局部问题。
