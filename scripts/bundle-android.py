from pathlib import Path
import shutil,re,json,time
assets=Path('android/app/src/main/assets')

def copy_file(source):
    target=assets/source
    target.parent.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(source,target)

for source in Path('mobile').iterdir():
    if source.is_file() and source.name not in ['sw.js','manifest.webmanifest']:
        copy_file(source)
for source in Path('shared-sync').rglob('*'):
    if source.is_file() and 'tooling' not in source.parts:
        copy_file(source)
# Memory cards module + chapter 3 deck + FSRS dependency (same files as web root).
for name in ['memory-cards-ui.mjs','memory-cards-core.mjs','memory-cards.css']:
    copy_file(Path(name))
for source in Path('book-cards').glob('*.json'):
    copy_file(source)
for source in Path('vendor/ts-fsrs-5.4.1').rglob('*'):
    if source.is_file():
        copy_file(source)
p=assets/'mobile/index.html'
s=p.read_text()
s=re.sub(r"<script>if\('serviceWorker'.*?</script>",'',s)
s=s.replace('<link rel="manifest" href="manifest.webmanifest">','')
release=int(time.time()*1000)
s=re.sub(r'<meta name="lambert-page-release" content="[0-9]+">','',s)
s=s.replace('</head>','<meta name="lambert-page-release" content="'+str(release)+'"></head>')
p.write_text(s)
(assets/'mobile/release.json').write_text(json.dumps({'release':release,'protocol':1}))
