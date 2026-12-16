"""Build locally from the pinned release. Never invokes adb or the Windows Agent."""
import os, hashlib, re, struct, secrets, subprocess, zipfile, sys
from pathlib import Path
os.chdir(Path(__file__).resolve().parent)
BASE = Path('../APK/PhoneBox-0.11.3.apk')
SHA = '8773c440936e4ef7d3e4a9a2c6f6a8e1a460db00c37326718aac48c66f7984a5'
OLD, NEW = 'net.oxog.phonebox.deskpanel','net.oxog.phonebox.panelwv66'
BT = Path('../Tools/signing/build-tools-36')
AAPT = '../Tools/aapt2-8.7.3/aapt2.exe'
SIGN = ['java','-jar',BT/'apksigner.jar']
OUT = Path('dist/PhoneBox-0.11.3-X08C-WV66-test.apk')
STOCK = '--stock-ui' in sys.argv
if STOCK:
    OUT = OUT.with_name('PhoneBox-0.11.3-X08C-WV66-three.apk')
def run(*args, **kwargs):
    return subprocess.run(args, check=True, **kwargs)
def log(*args):
    return run(*args,stdout=subprocess.PIPE).stdout.decode('utf-8','replace')
def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def same_size(data,a,b):
    x,y=[(s+'\0').encode('utf-16le') for s in (a,b)]
    assert len(x)==len(y) and data.count(x)==1, a
    return data.replace(x,y)
def manifest(data):
    # The checked AAPT2 file stores complete UTF-16 strings and absolute Java class names.
    for suffix in ('','.usb','.HomeAlias'):
        data=same_size(data,OLD+suffix,NEW+suffix)
    data=same_size(data,'PhoneBox','PB WV 66')
    # Drop auto-resolution of pairing links (explicit VIEW by component still works), and installer permission.
    # Keep every index in the string pool intact. Remove only complete start/end node ranges.
    def u32(k): return struct.unpack_from('<I',data,k)[0]
    assert u32(0)==0x80003 and u32(8)==0x1c0001 and u32(24)==0
    def name(i):
        if i==0xffffffff:return ''
        k=8+u32(28)+u32(36+4*i)
        n=struct.unpack_from('<H',data,k)[0]
        return data[k+2:k+2+2*n].decode('utf-16le')
    cut=[];stack=[];i=8
    while i<len(data):
        kind,h,n=struct.unpack_from('<HHI',data,i)
        assert n>=8 and i+n<=len(data)
        if kind==0x102:
            tag=name(u32(i+20))
            start,size,count=struct.unpack_from('<HHH',data,i+24)
            vals=[name(u32(i+16+start+j*size+8)) for j in range(count)]
            stack.append([tag,i,tag=='uses-permission' and 'android.permission.REQUEST_INSTALL_PACKAGES' in vals])
            if tag=='action' and 'android.intent.action.VIEW' in vals:
                assert stack[-2][0]=='intent-filter'
                stack[-2][2]=True
        if kind==0x103:
            tag,first,drop=stack.pop()
            assert tag==name(u32(i+20))
            if drop:cut.append((first,i+n))
        i+=n
    assert len(cut)==3 and not stack
    for a,b in reversed(cut): data=data[:a]+data[b:]
    return data[:4]+struct.pack('<I',len(data))+data[8:]
def key():
    priv=Path('private')
    priv.mkdir(exist_ok=True)
    ks,pw=priv/'local.p12',priv/'local.pass'
    if not ks.exists():
        if not pw.exists():pw.write_text(secrets.token_hex(30),'ascii')
        run('keytool','-genkeypair','-alias','wv66','-keyalg','RSA','-keysize','3072','-validity','7300','-storetype','PKCS12',
            '-keystore',ks,'-storepass:file',pw,'-dname','CN=X08C WV66 Local Test')
    return ks,pw
def build():
    if not __debug__:raise RuntimeError('Run without -O')
    assert sha(BASE)==SHA
    for d in ('build','dist','results'):Path(d).mkdir(exist_ok=True)
    with zipfile.ZipFile(BASE) as z:
        for n in z.namelist():
            if n.startswith('assets/www/'):z.extract(n,'original')
    run('node','build.cjs',*(['--stock-ui'] if STOCK else []))
    build_dir=Path('build/stock-ui' if STOCK else 'build')
    if STOCK:
        from columns.mijia import build_mijia,add_mijia_application
        extra_dex=build_mijia(build_dir/'mijia')
    www=build_dir/'www'
    import json
    stats=json.loads((build_dir/'analysis.json').read_text('utf8'))
    keep=set(stats['shippedClassic']+stats['css']+['wv66.js','main.js','core-js-LICENSE.txt','index.html','storage-move.html'])
    raw,aligned=build_dir/'unsigned.apk',build_dir/'aligned.apk'
    with zipfile.ZipFile(BASE) as z,zipfile.ZipFile(raw,'w') as out:
        keep.update(n[11:] for n in z.namelist() if n.startswith('assets/www/') and not n.endswith(('.css','.js','.html')))
        for entry in z.infolist():
            n=entry.filename
            if n.startswith('assets/www/') or re.fullmatch(r'META-INF/(MANIFEST.MF|[^/]+\.(?:SF|RSA|DSA|EC))',n):continue
            content=z.read(n)
            if n=='AndroidManifest.xml':
                content=manifest(content)
                if STOCK:content=add_mijia_application(content)
            if n=='resources.arsc':
                # ResTable_package.name has a fixed 128 UTF-16 character slot.
                content=same_size(content,OLD,NEW)
            out.writestr(entry,content)
        if STOCK:out.writestr(zipfile.ZipInfo('classes2.dex'),extra_dex,compress_type=8)
        for f in sorted(keep):
            out.writestr(zipfile.ZipInfo('assets/www/'+f),(www/f).read_bytes(),compress_type=8,compresslevel=9)
        out.writestr(zipfile.ZipInfo('assets/PhoneBox-LICENSE.txt'),Path('upstream/LICENSE').read_bytes())
    run(BT/'zipalign.exe','-f','4',raw,aligned)
    ks,pw=key()
    run(*SIGN,'sign','--ks',ks,'--ks-pass','file:'+str(pw),'--v4-signing-enabled','false','--out',OUT,aligned)
    run(BT/'zipalign.exe','-c','4',OUT)
    verify=log(*SIGN,'verify','--verbose','--print-certs',OUT)
    assert 'Verified using v2 scheme (APK Signature Scheme v2): true' in verify
    tree=log(AAPT,'dump','xmltree',OUT,'--file','AndroidManifest.xml')
    badging=log(AAPT,'dump','badging',OUT)
    for s in ['package="'+NEW+'"','"'+NEW+'.usb"','"'+NEW+'.HomeAlias"','"'+OLD+'.MainActivity"','"'+OLD+'.UsbKeyProvider"','"PB WV 66"']:
        assert s in tree, s
    assert tree.count('="android.permission.DUMP"')==2
    assert 'android.intent.action.VIEW' not in tree and 'REQUEST_INSTALL_PACKAGES' not in tree
    assert "launchable-activity: name='"+OLD+".MainActivity'" in badging
    with zipfile.ZipFile(OUT) as z, zipfile.ZipFile(BASE) as old:
        assert not z.testzip()
        assert z.read('classes.dex')==old.read('classes.dex')
        assert all(z.read('assets/www/'+f)==(www/f).read_bytes() for f in keep)
        assert z.getinfo('resources.arsc').compress_type==0
        assert len(z.namelist())==len(set(z.namelist()))
    if STOCK:
        with zipfile.ZipFile(OUT) as z,zipfile.ZipFile('dist/PhoneBox-0.11.3-X08C-WV66-test.apk') as old:
            names={n for n in z.namelist() if n.startswith('assets/www/')}
            assert names=={n for n in old.namelist() if n.startswith('assets/www/')}
            changed=sorted(n for n in names if z.read(n)!=old.read(n))
            assert z.read('classes2.dex')==extra_dex
            assert 'android.permission.SYSTEM_ALERT_WINDOW' in tree
            assert 'net.oxog.phonebox.panelwv66.MijiaApplication' in tree
            assert 'net.oxog.phonebox.panelwv66.Boot66' in tree
            assert b'PB66Boot' in z.read('assets/www/main.js')
            assert Path('columns/update66.pub').read_bytes().strip() in z.read('assets/www/main.js')
            assert b'PRIVATE KEY' not in z.read('assets/www/main.js')
            assert changed==['assets/www/cq-units.js','assets/www/i18n.js','assets/www/main.js','assets/www/style.css'],changed
        Path('results/native-columns-verify.txt').write_text(verify+'\nzipalign -c 4 OK\nclasses.dex unchanged\nChanged panel assets vs WV66-test\n'+'\n'.join(changed)+'\n'+badging,'utf8')
        OUT.with_suffix('.apk.sha256').write_text(sha(OUT)+'  '+OUT.name+'\n','ascii')
        print(OUT,sha(OUT))
        return
    Path('results/manifest.txt').write_text(tree,'utf8')
    Path('results/verify.txt').write_text(verify+'\nzipalign -c 4 OK\nclasses.dex unchanged\n'+badging,'utf8')
    Path('dist/SHA256SUMS.txt').write_text(''.join(sha(p)+'  '+p.name+'\n' for p in [OUT,*Path('dist').glob('PhoneBoxAgent-*-WV66-win-x64-test.zip')]),'ascii')
    print(OUT,sha(OUT))
if __name__=='__main__': build()
