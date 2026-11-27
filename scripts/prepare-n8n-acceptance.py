"""Prepare the separate n8n runtime without upstream lifecycle scripts or owner data."""
import argparse
import hashlib
import io
import json
from pathlib import Path
import platform
import shutil
import subprocess
import tarfile
from urllib.request import urlopen

from verification_runtime import ROOT, clean_environment


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--prefix',type=Path,required=True)
    parser.add_argument('--verify-installed',action='store_true',help='Audit and prepare an existing matching npm installation')
    parser.add_argument('--sqlite-archive',type=Path,help='Use a local copy of the integrity-pinned SQLite release archive')
    args=parser.parse_args()
    prefix=args.prefix.resolve()
    if prefix.is_relative_to(ROOT):
        raise ValueError('External n8n must remain outside the checkout/distribution')
    prefix.mkdir(parents=True,exist_ok=True)
    source=(ROOT/'integrations/n8n-acceptance-package.json').read_bytes()
    manifest=json.loads(source)
    package=prefix/'package.json'
    if package.exists() and json.loads(package.read_bytes())!=manifest:
        raise ValueError('Existing external package configuration differs; retained for review')
    if not package.exists():
        if args.verify_installed:
            raise ValueError('Existing external package configuration is missing')
        package.write_bytes(source)
    node=shutil.which('node')
    npm=shutil.which('npm.cmd' if platform.system()=='Windows' else 'npm')
    if not node or not npm:
        raise ValueError('Install the reviewed Node24 runtime explicitly first')
    npm_cli=Path(npm).parent/'node_modules/npm/bin/npm-cli.js' if platform.system()=='Windows' else Path(npm).resolve()
    if not npm_cli.is_file():
        raise ValueError('Reviewed npm JavaScript entry point is unavailable')
    npm_command=[node,str(npm_cli)]
    env=clean_environment()
    version=subprocess.check_output([node,'--version'],env=env,text=True).strip()
    if version!='v24.22.3':
        raise ValueError('This acceptance setup requires reviewed Node24.22.3')
    empty_config=prefix/'empty-user-npmrc'
    empty_config.write_text('',encoding='utf-8')
    # The setup loads only the core types used by the reviewed workflows.
    if not args.verify_installed:
        command=[*npm_command,'install','--legacy-peer-deps','--ignore-scripts','--no-audit','--no-fund',
                 '--prefer-offline','--maxsockets=5','--fetch-retries=1','--fetch-timeout=30000',
                 '--registry=https://registry.npmjs.org','--userconfig='+str(empty_config)]
        subprocess.run(command,cwd=prefix,env=env,check=True,timeout=900)
    expected=manifest['dependencies']['n8n']
    installed=prefix/'node_modules/n8n'
    lock=json.loads((prefix/'package-lock.json').read_bytes())['packages']
    if lock['']['dependencies']['n8n']!=expected or lock['node_modules/n8n']['version']!=expected:
        raise ValueError('External lockfile differs from the reviewed n8n version')
    if json.loads((installed/'package.json').read_text(encoding='utf-8'))['version']!=expected:
        raise ValueError('External n8n version changed')
    if 'Sustainable Use License' not in (installed/'LICENSE.md').read_text(encoding='utf-8'):
        raise ValueError('Review changed external license')
    audit=subprocess.run([*npm_command,'audit','--json','--registry=https://registry.npmjs.org','--userconfig='+str(empty_config)],
                         cwd=prefix,env=env,capture_output=True,text=True,timeout=120)
    report=json.loads(audit.stdout)
    counts=report.get('metadata',{}).get('vulnerabilities')
    if not isinstance(counts,dict):
        raise ValueError('No completed external dependency audit')
    (prefix/'dependency-audit.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
    print('EXTERNAL_N8N_AUDIT_COUNTS '+json.dumps(counts),flush=True)
    if counts.get('critical',0):
        raise ValueError('Critical dependency findings remain; refuse engine acceptance')
    sqlite=prefix/'node_modules/sqlite3'
    if json.loads((sqlite/'package.json').read_text(encoding='utf-8'))['version']!='5.1.7':
        raise ValueError('Review changed native SQLite dependency')
    target='win32' if platform.system()=='Windows' else 'linux' if platform.system()=='Linux' else None
    if not target or platform.machine().lower() not in {'amd64','x86_64'}:
        raise ValueError('Native acceptance currently supports Windows/Linux x64 only')
    name='sqlite3-v5.1.7-napi-v6-'+target+'-x64.tar.gz'
    url='https://github.com/TryGhost/node-sqlite3/releases/download/v5.1.7/'+name
    # Observed integrity pins from independent HTTPS release downloads, not
    # vendor-published checksums. Avoid unauthenticated shared-runner API limits.
    size,expected={
        'win32':(1005116,'7a55f7adb5fc3126156c56253511ec5ac38110531281ecbafbe71244555e93ce'),
        'linux':(1091820,'6d1f7a95e5aca90db1fd6a2839380a021d5ee23d46f2d7c520ded094da813fed'),
    }[target]
    if args.sqlite_archive:
        with args.sqlite_archive.open('rb') as archive_file:
            data=archive_file.read(size+1)
    else:
        with urlopen(url,timeout=60) as response:
            data=response.read(size+1)
    digest=hashlib.sha256(data).hexdigest()
    if len(data)!=size or digest!=expected:
        raise ValueError('Native archive differs from the reviewed release integrity pin')
    with tarfile.open(fileobj=io.BytesIO(data),mode='r:gz') as archive:
        members=archive.getmembers()
        if len(members)!=1 or not members[0].isfile() or members[0].name!='build/Release/node_sqlite3.node' or members[0].size>8*1024*1024:
            raise ValueError('Unexpected native archive member')
        content=archive.extractfile(members[0]).read()
    binary=sqlite/'build/Release/node_sqlite3.node'
    binary.parent.mkdir(parents=True,exist_ok=True)
    if binary.exists() and binary.read_bytes()!=content:
        raise ValueError('Existing native binding differs; retained for review')
    binary.write_bytes(content)
    subprocess.run([node,'-e',"require('sqlite3');console.log('EXTERNAL_SQLITE_IMPORT_OK')"],cwd=prefix,env=env,check=True,timeout=30)
    (prefix/'native-provenance.json').write_text(json.dumps({'url':url,'sha256':digest,
        'vendor_digest_available':False,'digest_source':'Observed independent release download; not vendor-published',
        'scripts_executed':False,'bundled_with_javo':False},indent=2),encoding='utf-8')
    print('EXTERNAL_N8N_PREPARED_FOR_ISOLATED_ACCEPTANCE; remaining audit findings are not cleared',flush=True)


if __name__=='__main__':
    main()
