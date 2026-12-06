# New Super Mario

[English](README.en.md)

New Super Mario（新版超级马里奥）是一款像素风 H5 横版平台动作游戏。你可以在地面和空中冲刺、蹬墙跳，也能用地面重击砸碎砖块或触发开关。游戏支持键盘、手柄和手机触屏。

## 游戏模式

- **冒险模式**覆盖 5 个世界、20 个关卡和 5 位 Boss。探索关卡、收集星币，逐步解锁后续关卡。
- **无尽冲刺**在每次通关后提供 3 张能力卡，选 1 张强化本局，挑战更高关卡和分数。
- **每日挑战**每天更换关卡，可以反复尝试，刷新自己的通关纪录。

## 本地运行

准备 Node.js 22.12 或更新版本和 npm。

```bash
git clone https://github.com/nirvana233/new-super-mario.git
cd new-super-mario
npm ci
npm run dev
```

在浏览器打开 [http://localhost:5173/](http://localhost:5173/)。如果端口已被占用，请使用终端输出的地址。同一局域网内的手机可以打开终端显示的 Network 地址。

运行 `npm run build` 会将生产构建输出到 `dist/`。运行 `npm run preview` 可以在本地预览构建结果。

## 键盘操作

| 操作 | 按键 |
| --- | --- |
| 左右移动 | ← / → 或 A / D |
| 跳跃 | 空格 / Z / K |
| 冲刺 | X / J / M / Shift |
| 地面重击 | 空中按 ↓ 或 S，同时按冲刺 |
| 使用技能 | C / L |
| 暂停 | Esc / P |

手机可用左侧摇杆和屏幕上的动作按钮。手柄按键可在游戏的「设置 → 操作说明」中查看。
