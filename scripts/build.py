#!/usr/bin/env python3
"""python3 scripts/build.py  ->  dist/explainer.html (voice, alignment, script embedded; three.js r128 and Noto Sans Telugu embedded: works offline)"""
import base64, json, pathlib
r = pathlib.Path(__file__).resolve().parent.parent
t = (r/'src/template.html').read_text(encoding='utf8')
lines = [l.strip() for l in (r/'voiceover_script_te.txt').read_text(encoding='utf8').splitlines() if l.strip()]
al = json.loads((r/'assets/audio/voice_alignment.json').read_text())
assert len(lines) == len(al['sentences']), 'sentence count mismatch: re-run scripts/align_voice.py'
rep = {'__FONT__': base64.b64encode((r/'assets/fonts/NotoSansTelugu-600.woff2').read_bytes()).decode(), '__THREE__': (r/'assets/vendor/three.min.js').read_text(encoding='utf8').replace('</script>', '<\\/script>'),
       '__AUDIO__': base64.b64encode((r/'assets/audio/voice.mp3').read_bytes()).decode(), '__ALIGN__': json.dumps(al),
       '__SCRIPT__': json.dumps(lines, ensure_ascii=False), '__SCENE__': (r/'src/scene.js').read_text(encoding='utf8').replace('</script>', '<\\/script>'),
       '__UI__': (r/'src/ui.js').read_text(encoding='utf8')}
for k, v in rep.items(): t = t.replace(k, v)
(r/'dist').mkdir(exist_ok=True); (r/'dist/explainer.html').write_text(t, encoding='utf8'); print('dist/explainer.html', len(t)//1024, 'KB')
