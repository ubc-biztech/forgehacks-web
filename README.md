# ForgeHacks 2027

UBC BizTech’s 36-hour hardware hackathon takes place February 26–28, 2027. We expect 130 teams and 400 participants.

Plain HTML, CSS and JavaScript with native WebGL illustrations. No runtime dependencies or environment variables are required.

## Run locally

Requires Node.js 20 or newer. No dependency installation is needed.

```sh
npm run dev
```

Open `http://localhost:4173`. After editing files, run `npm run build` and refresh.

## Deploy

```sh
npm run check
npm run build
```

For Vercel, import `ubc-biztech/forgehacks-web` with the repository root as the project directory and `main` as the production branch. The included `vercel.json` selects the Other framework preset, runs the checks and build, and publishes `dist/`.

For other static hosts, use build command `npm run build` and publish `dist/`.

## Edit

- `src/index.html`: content and structure.
- `src/styles.css`: layout, typography and responsive styles.
- `src/main.js` handles navigation, scroll position, keyboard and touch controls, and Web Audio.
- `src/hardware.js` draws the robot arm, the pocket synth and the partnership illustrations.
- `src/audience-chart.js`: projected 3D participant chart and program selection.
- `src/mesh-canvas.js`: shared depth-tested surfaces and antialiased strokes.
- `public/assets/` contains the wordmarks, static WebGL stills, the Funnel Display font and the social preview.
- `public/ForgeHacks-2027.ics` saves the event dates without prescribing start and end times. The end date is exclusive.

Both wordmarks use the original Figma lettering. The participant and team counts are projections. The membership and social reach figures describe UBC BizTech.

The program breakdown follows the October 30, 2026 projection. The chart combines electrical and computer engineering (30%) with mechanical engineering and related disciplines (20%) for its 50% engineering total. Computer science accounts for 40% and other programs for 10%.

The revised year-of-study projection is 10% first year, 20% second year, 30% third year, 35% fourth year or later and 5% graduate students. These are planning assumptions.

## Motion and performance

The illustrations and chart share a native WebGL renderer. The arm carries a chip between two sockets on a 20-second loop. Visitors can pause it. The same chip appears on a pocket synth that assembles as it scrolls into view.

Tap or click a synth key to play a note. When the instrument has focus, A S D F G H J K play one octave. Web Audio starts on the first note. Browsers without WebGL display a static instrument.

Scenes pause outside the viewport and in hidden tabs. Stationary charts and illustrations rest between interactions. Animation follows the browser's frame timing; pixel density is capped at 2. Reduced-motion preferences disable animation. No runtime library is required. All event information, links and native FAQ disclosures work without JavaScript. Static artwork and the SVG chart remain visible if WebGL is unavailable.

The participant chart assembles on scroll. Hovering, tapping or keyboard-selecting a program highlights its slice; selecting it again or pressing Escape restores the overview. Pointer tilt and slice movement settle to a still frame, and reduced motion disables both. Program percentages remain available as text, with an SVG chart when JavaScript or canvas is unavailable.
