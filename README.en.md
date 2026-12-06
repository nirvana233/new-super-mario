# New Super Mario

[简体中文](README.md)

New Super Mario is a pixel-art side-scrolling platformer you can play in your browser. Dash on the ground or in the air, wall jump, and ground pound to break blocks or activate switches. The game supports keyboards, gamepads, and touch controls.

## Game modes

- **Adventure** takes you through 5 worlds, 20 levels, and 5 bosses. Explore, collect star coins, and unlock new levels.
- **Endless Dash** lets you pick 1 of 3 ability cards after each clear. Build up your abilities as you chase higher stages and scores.
- **Daily Challenge** brings a new level every day. Retry to beat your best clear time.

## Run locally

You'll need Node.js 22.12 or later and npm.

```bash
git clone https://github.com/nirvana233/new-super-mario.git
cd new-super-mario
npm ci
npm run dev
```

Open [http://localhost:5173/](http://localhost:5173/) in your browser. If that port is in use, follow the URL printed in the terminal. To play on a phone connected to the same local network, open the Network URL shown in the terminal.

Run `npm run build` to build the game into `dist/`. Run `npm run preview` to preview the production build locally.

## Keyboard controls

| Action | Keys |
| --- | --- |
| Move left or right | ← / → or A / D |
| Jump | Space / Z / K |
| Dash | X / J / M / Shift |
| Ground pound | In the air, hold ↓ or S and press Dash |
| Use ability | C / L |
| Pause | Esc / P |

On a phone, use the left joystick and on-screen action buttons. For the gamepad layout, open the controls guide in the game's settings.
