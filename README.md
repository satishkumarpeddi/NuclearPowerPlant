# How Does a Nuclear Power Plant Work? (Telugu, 9:16, Three.js)
Build: `python3 scripts/build.py` -> `dist/explainer.html` (open in Chrome/Edge; fully offline, voice + three.js + Telugu font embedded).
New voice: `python3 scripts/align_voice.py new.wav voiceover_script_te.txt assets/audio/voice_alignment.json`, convert to `assets/audio/voice.mp3`, rebuild.
Test: `node tests/smoke.js`.
Make the video: open dist/explainer.html, press Record (webm with audio), or convert: `ffmpeg -i nuclear_power_plant.webm -c:v libx264 -crf 18 -c:a aac out.mp4`.
