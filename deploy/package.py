"""Build a self-contained release tree from trusted local build outputs."""
import hashlib
import json
from pathlib import Path
import shutil
import sys
import xml.etree.ElementTree as ET

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / 'scripts'))
from database import SCHEMA
from dev import SERVICES


def copy(source, target):
    if not source.is_file() or source.is_symlink():
        raise ValueError(source)
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source, target)


def digest(path):
    with path.open('rb') as stream:
        result = hashlib.sha256()
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            result.update(chunk)
        return result.hexdigest()


def package(out):
    out.mkdir(mode=0o700, parents=True, exist_ok=False)
    version = json.loads((root / 'electron-app/package.json').read_text())['version']
    portal = root / 'frontend/pc-portal'
    if json.loads((portal / 'package.json').read_text())['version'] != version:
        raise ValueError('客户端版本不一致')
    release = root / 'electron-app/release'
    files = {'mac.dmg': release / f'法智通-{version}-arm64.dmg',
             'windows.exe': release / f'法智通 Setup {version}.exe',
             'android.apk': portal / 'android/app/build/outputs/apk/debug/app-debug.apk'}
    for name, source in files.items():
        target = out / 'downloads' / version / name
        copy(source, target)
        target.with_name(name + '.sha256').write_text(digest(target) + '\n')
    for app, dest in [('pc-portal', 'web'), ('admin', 'admin')]:
        dist = root / 'frontend' / app / 'dist'
        for source in dist.rglob('*'):
            rel = source.relative_to(dist)
            if (source.is_file() and rel.parts[0] not in ('mobile', 'desktop')
                    and not any(p.startswith('.') for p in rel.parts) and source.suffix != '.map'):
                copy(source, out / dest / rel)
        if not (out / dest / 'index.html').is_file():
            raise ValueError(dest)
    backend = ET.parse(root / 'backend/pom.xml').findtext('{*}version')
    paths = [".env.example", "backend/pom.xml", 'deploy/Caddyfile', f'docs/upgrade-{version}.md']
    paths += [f'backend/{s}/target/{s}-{backend}.jar' for s in SERVICES]
    paths += [f'docs/{s}.sql' for s in (*SCHEMA, 'seed-templates', 'seed-templates-2')]
    paths += [f'scripts/{s}.py' for s in ('config', 'database', 'dev', 'research_sync', 'research_data')]
    paths += [s.relative_to(root) for s in (root / 'scripts/library_sync').glob('*.py')]
    paths += [f'data/research/{s}' for s in ('manifest.json', 'catalog.jsonl.gz', 'cases.jsonl.gz', 'regulations.jsonl.gz')]
    paths += [f'deploy/relay/{s}' for s in ('package.json', 'package-lock.json', 'relay.mjs', 'start.mjs')]
    for path in paths:
        copy(root / path, out / path)
    sums = [digest(f) + '  ' + f.relative_to(out).as_posix() for f in sorted(out.rglob('*')) if f.is_file()]
    (out / 'SHA256SUMS').write_text('\n'.join(sums) + '\n')


if __name__ == '__main__':
    package(Path(sys.argv[1]).resolve())
