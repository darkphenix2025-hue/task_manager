# task_manager

本地 Electron Bot 与 Bot 组客户端。群组的 `@` 识别和接力规则参考并改写自 [Orca](https://github.com/stablyai/orca) 的 `src/shared/bots/bot-group-mentions.ts`（提交 `3effa6745a774bd8585e9d80d3d4070d2c36755a`）。项目不包含 Orca 的 IDE、云服务、移动端或发布系统。

## 运行

需要 Node.js 24、pnpm，以及已安装并登录的 Claude Code 或 Codex CLI：

```sh
pnpm install
pnpm start
```

客户端会打开 Electron 窗口。Bot 和群组数据保存在 Electron 的用户数据目录下的 `data/state.json`，不读取之前的 Orca 开发配置。桌面服务只监听 `127.0.0.1` 的系统分配端口。运行测试用 `pnpm test`。

仅调试本地网页时运行 `pnpm web`，再打开 `http://127.0.0.1:4173`；此模式的数据位于项目的 `.local/state.json`，可通过 `TASK_MANAGER_PORT` 和 `TASK_MANAGER_DATA_DIR` 调整。当前未提供可安装的桌面发行包。

## 当前范围

- 创建本地 Bot，设置名称、身份和 Claude Code 或 Codex 智能体。
- 创建至少两个 Bot 的群组；`@名称`、`@everyone` 和默认 Bot 决定接收者，Bot 回复中的 `@名称` 可接力给下一位成员。
- 保留聊天记录与群组数据，重启后继续查看。CLI 当前以只读/计划模式运行；未加入任务队列、状态池、真人角色、远程执行或 Orca 原有的完整会话系统。

参考代码遵循 [MIT 许可证](LICENSE)。
