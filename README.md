# AI 小镇 / NPC 社交游戏 MVP

这是一个借鉴 `AI Town` 核心乐趣、但完全本地可跑的最小 demo。

当前版本默认是零额外成本模式：

- 不调用付费 OpenAI API
- 使用本地剧情模板引擎生成每日剧情
- 把世界状态持久化到 `work/rooms/*.json`
- 刷新页面或重启本地服务后，进度不会丢失
- 支持多个独立房间，每个房间各自保存一份 world state
- 支持玩家以角色身份加入房间，也支持旁观模式进入
- 支持房间聊天，玩家发言会写入房间记忆并影响后续 NPC 剧情

## 为什么没有直接把上游完整项目跑成主线

我先阅读了 `a16z-infra/ai-town` 的 README 和架构说明，并在本地成功 clone 了上游仓库到 `work/upstream-ai-town/` 作为参考。

上游项目很强，但对当前这次 1-2 天内的 MVP 不够轻：

- 标准开发路径依赖 `Convex` 账号与后端同步。
- 默认 LLM 路径依赖 `Ollama`，本机当前没有安装。
- Docker 路径虽然可行，但仍然要跑自托管 `Convex`，对“先出一个可玩 demo”来说偏重。

所以这里先做一个零外部依赖版本，先把这 4 个体验跑起来：

- 3 个角色
- 1 个场景
- 10 条初始记忆
- 每天自动生成一段小剧情

## 文件结构

```text
.
├── index.html
├── package.json
├── server.mjs
├── src
│   ├── data
│   │   └── world.js
│   ├── sim
│   │   ├── engine.js
│   │   ├── story.js
│   │   └── storyProvider.js
│   ├── ui
│   │   └── render.js
│   ├── main.js
│   └── styles.css
└── work
    ├── rooms
    │   ├── index.json
    │   └── *.json
    ├── upstream-ai-town
    └── world-state.json
```

## 实现步骤

1. 搭一个零依赖静态服务，让 demo 能直接 `npm run dev`。
2. 定义 1 个镇子场景、3 个 NPC 和 10 条种子记忆。
3. 写本地剧情引擎，让角色每天根据记忆、地点和关系自动推进剧情。
4. 增加本地文件持久化，让刷新和重启服务后还能续上之前的天数。
5. 增加多房间机制，让每个 room 拥有独立存档。
6. 增加玩家加入、旁观和房间聊天入口。
7. 做一个可验收的页面，包含地图、角色状态、剧情时间线、记忆、重试和房间切换按钮。

## 运行方式

```bash
npm run dev
```

然后打开：

```text
http://localhost:4173
```

## 后续可升级方向

- 如果未来接受额外成本，可以把 `src/sim/storyProvider.js` 切到真实 OpenAI API。
- 如果希望继续零成本，可以接本地模型，例如后续安装 `Ollama` 后走本地 LLM。
- 把当前本地状态迁移到数据库或 `Convex`，再逐步接回上游玩法。
