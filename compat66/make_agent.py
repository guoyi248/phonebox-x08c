"""Local build from v0.11.3 sources using Roslyn and original win-x64 bundle's .NET 10 reference assemblies."""
import os, sys, hashlib, struct, subprocess, zipfile, shutil, json, base64
from pathlib import Path
os.chdir(Path(__file__).resolve().parent)
assert __debug__
def digest(data):return hashlib.sha256(data).hexdigest()
def check(p,h):
    if digest(Path(p).read_bytes())!=h.lower():raise ValueError(p)
def prepare():
    for name,h,d in [
        ('compiler','E3F0207E7A8CAF2CF79AD8F276EB20B2B880B3A7BB0E8AD27B4D3183D0A81627','roslyn'),
        ('core-ref','8F2B6F7741A571640BA2598DDDB9C15CA8A3A0020240D024F2CE1ED264FA0A9B','core-ref')]:
        p=name+'.nupkg';check(p,h)
        with zipfile.ZipFile(p) as z:z.extractall('build/'+d)
BASE=Path('../Windows/PhoneBoxAgent-0.11.3-win-x64.zip')
PROJ=Path('agent66/agent/PhoneBox.Agent')
WWW=Path('agent66/android/app/src/main/assets/www')
CSC='build/roslyn/tasks/net472/csc.exe'
GEN='build/core-ref/analyzers/dotnet/cs/System.Text.RegularExpressions.Generator.dll'
MAGPIE='--magpie' in sys.argv
DIR=Path('build/csharp-magpie' if MAGPIE else 'build/csharp')
DIR.mkdir(parents=True,exist_ok=True)
DLL=DIR/'PhoneBoxAgent.dll'
class Bundle:
    # Uncompressed .NET bundle v6, x64 only. Reject any other format, including signed host images.
    def __init__(self,b):
        self.b=b
        self.ptr=b.index(bytes.fromhex('8b1202b96a612038727b930214d7a032'))-8
        self.header=struct.unpack_from('<q',b,self.ptr)[0]
        major,minor,n=struct.unpack_from('<iii',b,self.header)
        pe=struct.unpack_from('<I',b,60)[0]
        assert b[pe+24+144:pe+24+152]==bytes(8)
        assert (major,minor,n)==(6,0,432) and b[self.header+12]==12
        self.entries={}
        pos=self.header+12+13+40
        for _ in range(n):
            off,size,zipped,kind,length=struct.unpack_from('<qqqBB',b,pos)
            assert zipped==0 and length<128 and 0<off<off+size<=self.header
            name=b[pos+26:pos+26+length].decode('utf8')
            self.entries[name]=(off,size,kind,pos)
            pos+=26+length
        assert pos==len(b) and len(self.entries)==n
    def get(self,name):
        off,size,_,_=self.entries[name]
        return self.b[off:off+size]
    def refs(self):
        refs=[]
        for name,(_,_,kind,_) in self.entries.items():
            if kind!=1 or '/' in name or name=='PhoneBoxAgent.dll':continue
            assert Path(name).name==name and name.endswith('.dll')
            path=DIR/name
            path.write_bytes(self.get(name))
            refs.append(str(path))
        return sorted(refs)
    def pack(self,dll):
        # Use the pinned, unsigned single-file host as the runtime container. No release IL is patched.
        # Zero out the old entry, write the new assembly and update its manifest position, size and bundle ID.
        off,size,kind,pos=self.entries['PhoneBoxAgent.dll']
        assert kind==1 and off%4096==0 and dll[:2]==b'MZ'
        padding=(-self.header)%4096
        newpos=self.header+padding
        b=bytearray(self.b[:self.header])+bytes(padding)+dll
        b[off:off+size]=bytes(size)
        head=bytearray(self.b[self.header:])
        struct.pack_into('<qq',head,pos-self.header,newpos,len(dll))
        head[13:25]=base64.urlsafe_b64encode(hashlib.sha256(dll).digest())[:12]
        struct.pack_into('<q',b,self.ptr,len(b))
        b.extend(head)
        test=Bundle(b)
        assert test.get('PhoneBoxAgent.dll')==dll
        assert all(test.get(k)==self.get(k) for k in self.entries if k!='PhoneBoxAgent.dll')
        return b
def build(bundle,smoke=False):
    target=DLL
    if smoke:
        target=DIR/'smoke'/DLL.name
        target.parent.mkdir(exist_ok=True)
    refs=bundle.refs()
    print('Managed references',len(refs))
    implicit='System System.Collections.Generic System.IO System.Linq System.Net.Http System.Net.Http.Json System.Threading System.Threading.Tasks Microsoft.AspNetCore.Builder Microsoft.AspNetCore.Hosting Microsoft.AspNetCore.Http Microsoft.AspNetCore.Routing Microsoft.Extensions.Configuration Microsoft.Extensions.DependencyInjection Microsoft.Extensions.Hosting Microsoft.Extensions.Logging'
    globals=DIR/'Globals.cs'
    globals.write_text('\n'.join('global using '+s+';' for s in implicit.split())+'''
[assembly:System.Reflection.AssemblyVersion("0.11.3.0")]
[assembly:System.Reflection.AssemblyInformationalVersion("0.11.3+WV66")]
[assembly:System.Runtime.Versioning.TargetFramework(".NETCoreApp,Version=v10.0")]
[assembly:System.Runtime.Versioning.SupportedOSPlatform("windows10.0.19041.0")]
''',encoding='utf8')
    subprocess.run(['powershell.exe','-NoProfile','-NonInteractive','-Command',
        "$ErrorActionPreference='Stop'; $res=[System.Resources.ResourceWriter]::new('"+DIR.as_posix()+"/TrayStrings.resources'); "+
        "$xml=[xml](Get-Content -Encoding UTF8 -LiteralPath 'agent66/agent/PhoneBox.Agent/TrayStrings.resx' -Raw); "+
        "foreach($n in $xml.root.data){$res.AddResource([string]$n.name,[string]$n.value)}; $res.Close()"],check=True)
    res=[(DIR/'TrayStrings.resources','PhoneBox.Agent.TrayStrings.resources')]
    res.extend((PROJ/p,Path(p).name) for p in ['config.default.json','config.default.linux.json','config.default.macos.json','phonebox.ico','Unix/notifier.swift','settings.html','cast.html','widgets.json','templates.json'])
    res.extend((f,'www/'+f.relative_to(WWW).as_posix()) for f in sorted(WWW.rglob('*')) if f.is_file())
    args=['-nologo','-nostdlib+','-langversion:14','-utf8output','-optimize+','-deterministic','-nullable:enable','-platform:x64','-target:winexe','-out:'+str(DLL),'-analyzer:'+GEN,'-define:TRACE;WINDOWS;NET;NET10_0;NET10_0_OR_GREATER;NETCOREAPP;WINDOWS10_0_19041_0;WINDOWS10_0_19041_0_OR_GREATER','-win32icon:'+str(PROJ/'phonebox.ico')]
    args[args.index('-out:'+str(DLL))]='-out:'+str(target)
    args.extend('-r:'+s for s in refs)
    args.extend('-resource:"'+str(f)+'",'+n for f,n in res)
    args.append(str(globals))
    for f in sorted(PROJ.glob('*.cs')):
        if smoke and f.name=='AdbReverse.cs':
            # In the offline test assembly, replace the one subprocess boundary with a closed set
            # of canned responses. No native ADB subprocess, device, tracker, sockets or web host.
            src=f.read_text(encoding='utf8')
            pos=src.index('    private static async Task<string> RunAdb(')
            end=src.index('\n}',pos)
            f=DIR/'AdbOffline.cs'
            f.write_text(src[:pos]+'''
    internal static Func<ProcessStartInfo,string> Respond = _ => throw new Exception("offline only");
    internal Task<bool> TestRound() => EnsureCoreAsync(CancellationToken.None, null);
    private static Task<string> RunAdb(ProcessStartInfo psi, CancellationToken ct, bool anyExit)
        => Task.FromResult(Respond(psi));
''' +src[end:],encoding='utf8')
        if smoke and f.name=='Program.cs':
            src=f.read_text(encoding='utf8')
            pos=src.index('// absolute from here on')
            f=DIR/'Offline.cs'
            from columns.agent import check_code
            f.write_text(src[:pos]+(check_code() if MAGPIE else Path('check_usb.cs').read_text(encoding='utf8'))+'\n'+src[src.index('/// <summary>Body of POST /api/pair/claim.'):],encoding='utf8')
        args.append(str(f))
    rsp=DIR/'build.rsp';rsp.write_text('\n'.join(args),'utf8')
    r=subprocess.run([CSC,'-noconfig','@'+str(rsp)],stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
    Path('results/'+('magpie-' if MAGPIE else '')+('smoke' if smoke else 'agent')+'-build.txt').write_bytes(r.stdout)
    print(r.stdout.decode('utf8','replace')[:2600].encode('ascii','replace').decode())
    r.check_returncode()
    print(target.stat().st_size)
    return bundle.pack(target.read_bytes())
def main():
    global PROJ
    if not __debug__:raise RuntimeError('Run without -O')
    subprocess.run([sys.executable,'apply-agent66.py','--check'],check=True)
    if MAGPIE:
        from columns.agent import build_inputs
        PROJ=build_inputs(PROJ)
    check(BASE,'CBFF6F57C2880573D6B00C5D40F40ECE05E6C90EC1DB5C107BDF9EB1FB853F44')
    prepare()
    with zipfile.ZipFile(BASE) as z:
        bundle=Bundle(z.read('PhoneBoxAgent.exe'))
        if '--refs' in sys.argv:
            print(len(bundle.refs()));return
        smoke='--smoke' in sys.argv
        data=build(bundle,smoke)
        if smoke:
            f=DIR/'OfflineCheck.exe';f.write_bytes(data)
            subprocess.run([f],check=True,timeout=35)
            return
        dest=Path('dist/PhoneBoxAgent-0.11.3-WV66-win-x64-test.zip')
        if MAGPIE:dest=dest.with_name('PhoneBoxAgent-0.11.3-WV66-Magpie-win-x64.zip')
        with zipfile.ZipFile(dest,'w',zipfile.ZIP_DEFLATED,compresslevel=6) as out:
            for name in z.namelist():
                if name.endswith('.pdb'):continue
                out.writestr(zipfile.ZipInfo(name),data if name=='PhoneBoxAgent.exe' else z.read(name),compress_type=8)
            out.writestr(zipfile.ZipInfo('LICENSE.txt'),Path('upstream/LICENSE').read_bytes())
            out.writestr(zipfile.ZipInfo('WV66.txt'),b'Experimental PB WV 66 only. Rebuilt from source using original win-x64 runtime. Read README.md before launch. Do not run alongside the official agent.\r\n')
        with zipfile.ZipFile(dest) as out:
            assert out.testzip() is None and Bundle(out.read('PhoneBoxAgent.exe')).get('PhoneBoxAgent.dll')==DLL.read_bytes()
        print(dest,digest(dest.read_bytes()))
if __name__=='__main__':main()
