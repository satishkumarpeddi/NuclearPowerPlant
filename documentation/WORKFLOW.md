# Workflow
Voice: 215.5 s, 40 sentences, aligned by silence gaps + DP (not a transcript). INTRO=3.5 s silent aerial, TAIL=2.5 s.
Story: hook (power cut at a house) -> plant reveal -> containment cutaway -> pellets/fuel rods -> fission and chain reaction (atom lab at y=100, reached by a flash-masked dive) -> control rods + coolant -> steam generator (primary vs secondary) -> turbine/generator -> condenser + cooling towers -> safety -> transformer/grid -> house fan restarts (power returns when current arrives) -> end card.
Constants in src/scene.js: INTRO, TAIL, G[] (fission generation times), K[] (camera keys, all tied to sentence times).

## v3 additions
- Offline single file: three.js r128 (assets/vendor) and Noto Sans Telugu 600 (assets/fonts) are embedded by scripts/build.py. No network needed.
- Look: sky-lit PMREM environment for reflections, concrete textures on containment and towers, farmland ground, distant hills, clouds, unit 2 + striped vent stack, mixed conifer/deciduous trees, bloom + vignette + grain in the 2D overlay (toggle `window.__setPost(false)`).
- Camera: grander opening (aerial sweep), wide reveal at sentences 3-4, wide beats at 21, 26, 32, pulled-back generator (25), transformer hold (35).
- Sync: voice_alignment.json re-derived from the uploaded WAV (84cf9686): identical to committed (max start diff 0.0 s). In-page check: seeking to sentences 1, 13, 25, 40 puts audio.currentTime exactly on the aligned start (video time = audio time + INTRO).
- Tunable constants: INTRO, TAIL, G[] (fission generation times), K[] (camera keys), LIFT-style heights live in src/scene.js.
