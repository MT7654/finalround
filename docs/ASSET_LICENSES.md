# FINAL ROUND — Asset & Code Licences

All code and 3D assets in this repository were created from scratch on 5 December 2026 for **Just Build Lah! with Gemini 4**.

## Code Licence
- **MIT License** — see [LICENSE](../LICENSE).

## 3D Assets (Original — Created via Blender 5.2.3 LTS MCP & Three.js)
| Asset | Path | Size | Author / Licence |
| :--- | :--- | :--- | :--- |
| APEX Lobby Reception Desk & Monolith | `apps/web/public/models/apex_lobby_desk.glb` | 17.1 KB | Original (Blender 5.2.3 LTS, MIT) |
| Glass Elevator Control Podium | `apps/web/public/models/elevator_panel.glb` | 10.6 KB | Original (Blender 5.2.3 LTS, MIT) |
| Courtroom Brutalist Bench & Scale | `apps/web/public/models/courtroom_bench.glb` | 16.4 KB | Original (Blender 5.2.3 LTS, MIT) |
| Hydra Circular War Table | `apps/web/public/models/hydra_war_table.glb` | 47.4 KB | Original (Blender 5.2.3 LTS, MIT) |
| Stylised Humanoid Characters (6 presets) | `apps/web/src/characters/StylizedHumanoid.tsx` | Procedural | Original Three.js geometry & animation rig (MIT) |

## Audio & Sound Effects
- All UI sound effects (artifact discovery chime, elevator chime, gavel strike, pass fanfare, interruption cue) are synthesized procedurally via the browser Web Audio API (`apps/web/src/audio/audioEngine.ts`). Zero copyrighted audio samples.
- All NPC speech is generated in real time by **Gemini Live (`gemini-3.8-live`)**.

## Fonts & Open-Source Packages
- UI Fonts: `Space Grotesk` and `JetBrains Mono` via Google Fonts (SIL Open Font License 1.1) with system sans/monospace fallbacks.
- Open-source npm dependencies: React (MIT), Three.js (MIT), React Three Fiber / Drei (MIT), Zustand (MIT), Express (MIT), ws (MIT), Zod (MIT), `@google/genai` (Apache-2.0), Lucide React (ISC), Vitest (MIT).
