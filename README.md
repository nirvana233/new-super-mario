# New Super Mario

[简体中文](#简体中文) · [English](#english)

## 简体中文

New Super Mario（新版超级马里奥）是一款像素风 H5 横版平台动作游戏。你可以在地面和空中冲刺、蹬墙跳，也能用地面重击砸碎砖块或触发开关。游戏支持键盘、手柄和手机触屏。

[在线游玩](http://47.108.181.38/new-super-mario/)

### 游戏模式

- **冒险模式**覆盖 5 个世界、20 个关卡和 5 位 Boss。探索关卡、收集星币，逐步解锁后续关卡。
- **无尽冲刺**在每次通关后提供 3 张能力卡，选 1 张强化本局，挑战更高关卡和分数。
- **每日挑战**每天更换关卡，可以反复尝试，刷新自己的通关纪录。

### 本地运行

准备 Node.js 22.12 或更新版本和 npm。

```bash
git clone https://github.com/nirvana233/new-super-mario.git
cd new-super-mario
npm ci
npm run dev
```

在浏览器打开 [http://localhost:5173/](http://localhost:5173/)。如果端口已被占用，请使用终端输出的地址。同一局域网内的手机可以打开终端显示的 Network 地址。

运行 `npm run build` 会将生产构建输出到 `dist/`。运行 `npm run preview` 可以在本地预览构建结果。

### 键盘操作

| 操作 | 按键 |
| --- | --- |
| 左右移动 | ← / → 或 A / D |
| 跳跃 | 空格 / Z / K |
| 冲刺 | X / J / M / Shift |
| 地面重击 | 空中按 ↓ 或 S，同时按冲刺 |
| 使用技能 | C / L |
| 暂停 | Esc / P |

手机可用左侧摇杆和屏幕上的动作按钮。手柄按键可在游戏的「设置 → 操作说明」中查看。

## English

New Super Mario is a pixel-art side-scrolling platformer you can play in your browser. Dash on the ground or in the air, wall jump, and ground pound to break blocks or activate switches. The game supports keyboards, gamepads, and touch controls.

[Play online](http://47.108.181.38/new-super-mario/)

### Game modes

- **Adventure** takes you through 5 worlds, 20 levels, and 5 bosses. Explore, collect star coins, and unlock new levels.
- **Endless Dash** lets you pick 1 of 3 ability cards after each clear. Build up your abilities as you chase higher stages and scores.
- **Daily Challenge** brings a new level every day. Retry to beat your best clear time.

### Run locally

You'll need Node.js 22.12 or later and npm.

```bash
git clone https://github.com/nirvana233/new-super-mario.git
cd new-super-mario
npm ci
npm run dev
```

Open [http://localhost:5173/](http://localhost:5173/) in your browser. If that port is in use, follow the URL printed in the terminal. To play on a phone connected to the same local network, open the Network URL shown in the terminal.

Run `npm run build` to build the game into `dist/`. Run `npm run preview` to preview the production build locally.

### Keyboard controls

| Action | Keys |
| --- | --- |
| Move left or right | ← / → or A / D |
| Jump | Space / Z / K |
| Dash | X / J / M / Shift |
| Ground pound | In the air, hold ↓ or S and press Dash |
| Use ability | C / L |
| Pause | Esc / P |

On a phone, use the left joystick and on-screen action buttons. For the gamepad layout, open the controls guide in the game's settings.
