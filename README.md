```
██████████████████████████████████████████████████████████████████████████████████████████████
█▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓█
█▓▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▓█
█▓▒░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░▒▓█
█▓▒░                                                                                      ░▒▓█
█▓▒░ ████████  ████████  ██    ██     ██████    ████████    ████    ██████    ██    ██    ░▒▓█
█▓▒░ ██        ██        ██    ██     ██    ██  ██        ██    ██  ██    ██  ██    ██    ░▒▓█
█▓▒░ ██        ████████  ████████     ██████    ██████    ████████  ██    ██    ████      ░▒▓█
█▓▒░ ██        ██    ██        ██     ██  ██    ██        ██    ██  ██    ██    ████      ░▒▓█
█▓▒░ ████████  ████████        ██     ██    ██  ████████  ██    ██  ██████      ████   ██ ░▒▓█
█▓▒░                                                                                      ░▒▓█
█▓▒░                     ░▒▓█  Serious emulation,  retro vibes.  █▓▒░                     ░▒▓█
█▓▒░                                                                                      ░▒▓█
█▓▒░ READY.                                                                               ░▒▓█
█▓▒░ █                                                                                    ░▒▓█
█▓▒░                                                                                      ░▒▓█
█▓▒░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░▒▓█
█▓▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▓█
█▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓█
██████████████████████████████████████████████████████████████████████████████████████████████
```

## What it is

The Commodore 64 is where a lot of us learned that a computer does wonderful things. Real
hardware and emulators have kept it running for forty years. C64 READY. is an attempt to
keep it going. Open a link and it runs on your phone or your desktop computer. No app download,
no native install. Drop in a game or demo, and go!

If you were there the first time, it should feel like sitting back down at your breadbin:
the drive chattering, the border flashing under a fastloader, a proper CRT glow instead of
flat pixels. If you weren't, it should be worth a look anyway. You get the whole machine on
your desk in 3D or even VR.

Underneath, it is a real emulator. Every chip is written from specs in modern JavaScript and
WASM (SID), then held to real hardware. VICE serves as an oracle alongside the Lorenz and
Klaus Dormann test suites, C64 hardware test programs, and real games and demos. 2,600+ tests
in this repository keep it that way.

**▶ Play it live at [c64ready.com](https://www.c64ready.com)**

![C64 READY. emulator overview in Phosphor dark with the default panels.](public/screens/c64rdy-emulator-v9.png)

## Features

- **Get started quickly**: it runs in the browser, and installs as an app on desktop or phone if you want (with offline support)
- **Built for PAL software**: cycle-based CPU and video timing, dual SID sound and a true 1541 with its own CPU for custom fastloaders. See [compatibility limits](docs/KNOWN-ISSUES.md)
- **See inside the machine**: [Live Monitor (Beta)](docs/GUIDE-MONITOR.md) connects visual activity to plain-language explanations. Pause to explore a frame, its code, graphics, sound and memory
- **Virtual Breadbin**: the C64, drive and monitor as a 3D model with your live screen on the glass, in seven nostalgic scenes
- **Load your collection**: drop a `.d64`, `.d81`, `.g64`, `.nbz`, `.prg`, `.tap`, `.wav`, `.dmp`, `.crt`, `.t64`, `.sid` or `.reu` on the screen and it works out the rest
- **Play it the way you like**: a gamepad in either port, the keyboard, or a touch joystick on your phone
- **Call a BBS**: use a C64 terminal with the built-in [Hayes Modem](docs/GUIDE-MEDIA.md#hayes-modem) for TCP/Telnet connections, with a relay supplied by `c64rdy serve`
- **Make it yours**: arrange the side-panel cards or hide the ones you never touch
- **Your old cassettes may play again**: automatic recovery for worn tapes, originals and turbo compilations alike
- **RAM Expansion**: a 1700, 1764, 1750, 1750 XL or up to 16 MB, for the demos that ask for it
- **Keep and share**: named save states with instant load, and MP4 recording of the whole window

→ [Full feature list](docs/FEATURES.md) · [What's new](docs/WHATS-NEW.md)

## Getting started

The easiest way in is the [live version](https://www.c64ready.com). To run it locally you
need **Node.js 20.19+ or 22.12+** (22 LTS or newer recommended) and your own C64 ROMs in
`roms/` (see below), then:

```bash
npm install
npm run dev      # dev server
npm test         # the full test suite
npm run build    # production build
```

`npm test` runs unit, timing, hardware-program and browser tests. Install the
headless browser with `npx playwright install chromium`. Tests that cannot run
because a browser or optional fixture is missing report a skip.
The suite requires the three C64 ROMs in `roms/`. Without `roms/1541.bin`,
true-drive tests are skipped.

→ [Getting started](docs/GETTING-STARTED.md) · [User guide](docs/USER-GUIDE.md) · [Testing & debugging](docs/TESTING.md)

### Why the ROMs are not included

The Commodore KERNAL, BASIC and character ROMs are still under copyright, so they cannot
be redistributed here. Supply your own `kernal.bin`, `basic.bin` and `chargen.bin`, plus
`1541.bin` for the true drive: put them in `roms/`, or add them once in the emulator UI,
where the browser keeps them for next time.

### The 3D models are a manual download

Virtual Breadbin, the 3D viewer, loads `commodore_64.glb` (18 MB) or the 4K-texture
`commodore_64_4k.glb` (95 MB). At 113 MB together they are not in the repository, and
nothing else needs them. A missing model just shows `COULD NOT LOAD MODEL` in the viewer.

Get it from the source, *"Commodore 64 || Computer (Full Pack)"* by dark_igorek, [CC BY
4.0](https://creativecommons.org/licenses/by/4.0/): **<https://skfb.ly/oUKFx>**

Save the `.glb` in `public/models/`, named to match, beside the other 3D assets. The
viewer asks for it at `/models/`:

```text
public/models/commodore_64.glb        # the default
public/models/commodore_64_4k.glb     # optional 4K export
```

The light one is enough. 4K is only used when **Options ▸ Display ▸ 3D MODEL SIZE** is
LARGE, or AUTO on a desktop. Both are git-ignored, and `npm run build` copies `public/`
into `dist/`, so whichever you add ships with the build.

## Documentation

Hosted at **[c64ready.com/docs](https://www.c64ready.com/docs/)**, with sources in [`docs/`](docs/).

- Start exploring: [User guide](docs/USER-GUIDE.md) · [Live Monitor](docs/GUIDE-MONITOR.md) · [Inside the C64](docs/INSIDE-THE-C64.md)
- [Architecture](docs/ARCHITECTURE.md) · [Component status](docs/COMPONENT-STATUS.md) · [Known issues](docs/KNOWN-ISSUES.md)
- Deep dives: [Machine](docs/MACHINE-ARCHITECTURE.md) · [CPU](docs/CPU-ARCHITECTURE.md) · [VIC-II](docs/VIC2-ARCHITECTURE.md) · [SID](docs/SID-ARCHITECTURE.md) · [Memory](docs/MEMORY-ARCHITECTURE.md) · [Drive](docs/DRIVE-ARCHITECTURE.md) · [Datasette](docs/DATASETTE-ARCHITECTURE.md)
- [Virtual Breadbin](docs/RETROVIBES-ARCHITECTURE.md) · [Performance](docs/PERFORMANCE-ANALYSIS.md) · [Testing & debugging](docs/TESTING.md) · [Specifications & sources](docs/SPECIFICATIONS.md)

## Project structure

```
.
├── src/               # the emulator, one module per chip / subsystem
│   ├── machine.js     # wires the machine together on a PAL master clock
│   ├── machine-facade.js  # the UI's only way into the machine (the `c64` object)
│   ├── cpu.js         # 6510 CPU (official + illegal opcodes)
│   ├── vic2.js        # VIC-II video, raster-level (+ vic2-tables/line/sprites/render.js)
│   ├── sid/           # SID audio: voices, filter, the audio worklet, the WASM engine
│   ├── cia.js         # CIA timers & I/O
│   ├── memory.js      # RAM / ROM / PLA banking
│   ├── drive1541.js   # true 1541 drive (+ 6522.js VIA, gcr.js, media/d64.js)
│   ├── media/         # disk, cartridge, tape and SID formats, loading and the library
│   ├── cartridges/    # .crt types: generic, Action Replay, Final Cartridge III, Magic Desk, EasyFlash
│   ├── reu.js         # RAM Expansion Unit, the 8726 REC as a second bus master
│   ├── iec/           # IEC bus devices as plugins, such as the printer
│   ├── userport/      # User Port devices as plugins, such as the modem
│   ├── monitor/       # visual inspection, frame replay and hardware explanations
│   ├── assembly64/    # the Assembly64 catalog browser
│   ├── online/        # the Achievements window: game, activity, chat, games, account
│   ├── achievements/  # rcheevos in the browser, the game pages and leaderboards
│   ├── autopilot/     # supported cartridge hashes and live joystick controllers
│   ├── account/       # passkey accounts and profile pictures
│   ├── chat/          # chat, activity notifications, peer game sharing and replay
│   ├── virtual/       # Virtual Breadbin, the machine in 3D scenes
│   ├── ui/            # dialogs, panels, splash, appearance and themes
│   ├── styles/        # the stylesheets, styles.css first
│   └── …              # datasette, control ports, CRT, input, recording, save states
├── server/            # the Node server (no dependencies): chat, accounts, achievements and the admin console
│   └── sets/          # the achievement sets, one JSON file per game
├── native/rcheevos/   # RetroAchievements' rcheevos, built to the WebAssembly the app embeds
├── rust/              # reSID engine in Rust, compiled to the WebAssembly SID
├── cli/               # c64rdy, the command-line tool for tapes and disks
├── docs/              # Markdown docs, compiled to HTML by tools/build-docs.mjs
├── blog/              # RetroMorty's Turbo Blog: posts/*.md and their media/, its look and fonts, compiled to /blog/ by tools/build-blog.mjs
├── test/              # unit + spec + hardware-testprog suites (npm test)
├── public/            # fonts, icons, logos, screenshots, guide media, compiled docs
│   └── gameicons/     # each game's icon, drawn by tools/game-icons.mjs
├── tools/             # build + dev tooling: docs compile, WASM embed, screenshot & perf harnesses
├── dist/              # npm run build output, ready to serve (git-ignored)
├── roms/              # your own C64 ROMs, read by npm test (git-ignored)
└── index.html         # app entry point
```

## Chat server

The chat, accounts and achievements use a separate Node server. `npm run dev`
starts a local one for development. Open **Achievements** in two signed-out
tabs to try Chat and game sharing as two temporary players without passkeys.
See the [chat server guide](server/README.md) for connecting the app,
deployment and administration.

## Reporting a problem

Bug reports and pull requests are welcome. Check [Known issues](docs/KNOWN-ISSUES.md)
first, then open an issue on
[GitHub](https://github.com/mortyeriksen/c64ready/issues) with what you loaded (and where
it came from, if it is freely available), what you expected, what happened instead, and
your browser and OS. A screenshot or short recording helps a lot.

→ [Contributing](CONTRIBUTING.md)

## How it was built

C64 READY. was developed with extensive generative-AI assistance, and would not exist
without it: a project this size was not a spare-time undertaking a few years ago. The
maintainer directs the architecture, verification, releases and maintenance. Correctness is
evaluated through reproducible tests, differential comparison with VICE and real C64
software.

## Acknowledgements

C64 READY. stands on decades of C64 reverse-engineering and the demoscene. Full credits
(hardware references, tools, groups, fonts, and the 3D model) are in the in-app **About**
dialog and in [Specifications & sources](docs/SPECIFICATIONS.md).

## Privacy

A signed-in player can invite up to four signed-in viewers. Each must accept.
WebRTC carries the C64 picture and optional SID sound. Cloudflare helps
find a direct route and can relay the encrypted stream. Connecting can reveal
your public IP to the other player unless either of you chooses **Relay only**.
The chat server forwards connection details
and never receives the media stream.

Everything runs in your browser. ROMs, disks, tapes, cartridges and save states are kept in
the browser's own storage (localStorage / IndexedDB) and are never uploaded. Achievements and
the chat are the one part that talks to a server of ours. Loaded files are matched against
the list of games with achievements in the browser, so only those games are looked up. An
account is a name and a passkey (no email, no password), and its achievements, best scores
and activity are public. Sign-ins are logged with the IP address and browser for 90 days,
for the admin only. Signed-in players receive a signal when a new chat message arrives.
Opening CHAT joins the channel and loads its history. The server logs its
messages, joins, leaves and moderation with the username and IP address for 90 days
(`CHAT_LOG_DAYS`) so abuse and crime can be investigated. The admin's live view shows only a
keyed hash of the address. The site sets no cookies and loads no third-party scripts.

The only telemetry is a few empty marker pages the app requests: `/pwa.html`,
`/pwa-installed.html`, `/roms-loaded.html`, `/roms-vice.html`, `/returned.html`, and one
`/roms-theme-<theme>.html` per built-in theme plus `custom` for imported ones (see
`src/main.js`). The host's server-side statistics (Netlify Analytics) count them. That shows
how many sessions run installed or with ROMs, how many return with their ROMs already set up,
and which theme people set their ROMs up in. The pages carry no payload and no identifier,
and an imported theme's name never leaves the browser.

## License

Copyright © 2026 Morten Øien Eriksen.

Licensed under **GPL-3.0-or-later**, see [`LICENSE`](./LICENSE). Bundled third-party
materials (the fonts, the 3D model, three.js and Workbox) remain under their own licenses.
They and the reSID lineage of the SID engine are attributed in [`NOTICE.txt`](NOTICE.txt).
The Commodore / MOS ROMs are copyrighted by their rights holders and are **not** included.
Supply your own.

![C64 READY. running in the Virtual Breadbin 3D viewer, the live emulator picture on a modelled 1702 monitor.](public/screens/c64rdy-3d-vibes-v5.webp)
