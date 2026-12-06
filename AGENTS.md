# New Super Mario (H5)

## Commands
- Dev server: `npm run dev` (Vite, http://localhost:5173, LAN-accessible for phone testing)
- Type check: `npm run typecheck`
- Production build: `npm run build` → `dist/` (static, relative paths, deploy anywhere / CDN / WebView)
- Content validation (levels / chunks / songs / generator): `npm run validate` (`node tools/validate-content.ts`)
- Node runs TS directly (type stripping): keep `.ts` extensions in relative imports and only erasable TS syntax (no enum/namespace/parameter properties).

## Layout
- `src/engine/` loop, input (keyboard/gamepad/touch), touch controls, audio (synth SFX + chiptune sequencer), storage, layout
- `src/gfx/` pixel sprites (`sprites.ts` = all character art, swap here to replace IP), atlas/procedural tiles, bitmap font, backgrounds, particles
- `src/game/` level parser, physics, player, enemies, items, bosses, world rules, HUD, buffs, sessions (campaign / endless / daily)
- `src/content/` level data, procedural chunks, generator, songs (formats in `src/content/types.ts`, `LEGEND`)
- `src/ui/` DOM menus/screens + meta systems (skins, missions, sign-in, achievements)
- Game logic (World/Player/entities) is DOM-free at construction/update so it can be simulated headlessly in Node.
