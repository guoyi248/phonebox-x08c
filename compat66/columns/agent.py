"""Build-time changes for X08C. USB provisioning and pinned LAN are opt-in."""
from pathlib import Path
import shutil, re, json
from .layout import apply

def build_inputs(src):
    p=Path('build/magpie-src')
    p.mkdir(parents=True,exist_ok=True)
    for f in src.iterdir():
        if f.is_file():shutil.copyfile(f,p/f.name)
    for f in ('Unix/notifier.swift',):
        (p/f).parent.mkdir(exist_ok=True)
        shutil.copyfile(src/f,p/f)
    apply(p)
    shutil.copyfile('columns/Magpie.cs',p/'Magpie.cs')
    shutil.copyfile('columns/DeepSeek.cs',p/'DeepSeek.cs')
    def change(file,a,b):
        f=p/file
        s=f.read_text('utf8')
        assert s.count(a)==1,(file,a)
        f.write_bytes(s.replace(a,b).encode())
    from .music66 import patch_music
    patch_music(p,change)
    shutil.copyfile('columns/WifiPanel66.cs',p/'WifiPanel66.cs')
    change('Lan.cs','|| path == "/api/lyrics"','|| path == "/api/panel66" || path == "/api/panel66/file" || path == "/api/lyrics"')
    change('Program.cs','app.MapGet("/api/quotas",','''app.MapGet("/api/panel66", (HttpContext ctx) => WifiPanel66.Read(ctx,configDir,activeLanPort,false));
app.MapGet("/api/panel66/file", (HttpContext ctx) => WifiPanel66.Read(ctx,configDir,activeLanPort,true));
app.MapGet("/api/quotas",''')
    change('QuotaMonitor.cs','class QuotaMonitor(ConfigStore config, ILogger<QuotaMonitor> log)',
           'class QuotaMonitor(ConfigStore config, ILogger<QuotaMonitor> log, PushStore? magpiePush=null)')
    change('QuotaMonitor.cs','await Task.WhenAll(RunUsageLoopAsync(ct), RunOverviewLoopAsync(ct), RunCodexLiveLoopAsync(ct));',
           'await Task.WhenAll(MagpieLoop(ct),AntigravityUsbLoop(ct),DeepSeekLoop(ct));')
    # When the standalone CLI is absent, keep the original desktop-only read.
    change('QuotaMonitor.Antigravity.cs','cli = FindAntigravityCli();','cli = null;')
    change('Program.cs','providers = q.Snapshot(), overview = q.Overview()','providers = q.MonitorRows(), overview = (object?)null')
    change('Program.cs','var lanCfg = configStore.Get().Lan;', '''var lanCfg = configStore.Get().Lan;
IPAddress.TryParse(Environment.GetEnvironmentVariable("PHONEBOX_WV66_LAN"), out var localPanelIp);
IPAddress.TryParse(Environment.GetEnvironmentVariable("PHONEBOX_WV66_PEER"), out var speakerIp);
lanCfg.Enabled = lanCfg.Enabled && localPanelIp != null && speakerIp != null
    && Lan.AcceptedExtraAddress(localPanelIp) && Lan.AcceptedExtraAddress(speakerIp)
    && lanCfg.Port == 8766 && !lanCfg.BrowserPanel;''')
    change('Program.cs','Lan.PortProblem(lanCfg.Port) : null;', 'Lan.PortProblem(lanCfg.Port, localPanelIp) : null;')
    change('Program.cs','k.Listen(IPAddress.Any, lanCfg.Port,', 'k.Listen(localPanelIp!, lanCfg.Port,')
    change('Program.cs','app.UseWebSockets();','''app.Use(async (ctx, next) =>
{
    if (ctx.Connection.LocalPort == activeLanPort && !Equals(ctx.Connection.RemoteIpAddress?.MapToIPv4(), speakerIp))
    {
        ctx.Response.StatusCode = 403;
        return;
    }
    await next(ctx);
});
app.UseWebSockets();''')
    pair='if (!lan.Enabled || lanCert is null) return Results.Json(new { enabled = false, pc = Environment.MachineName });'
    change('Program.cs',pair,pair+'\n        Console.WriteLine("X08C Wi-Fi settings served over authenticated USB");')
    f=p/'Program.cs'
    s=f.read_text('utf8')
    hosts='            hosts = Lan.Addresses(lan.ExtraHosts),'
    assert s.count(hosts)==2
    f.write_bytes(s.replace(hosts,'            hosts = new[] { Environment.GetEnvironmentVariable("PHONEBOX_WV66_LAN")! },').encode())
    change('Program.cs','while (usbPort == Port)', '''var provisionUsb = Environment.GetEnvironmentVariable("PHONEBOX_WV66_USB") == "1";
if (activeLanPort == null) throw new InvalidOperationException("X08C Wi-Fi unavailable. Check the launcher, IP and port.");
while (usbPort == Port || usbPort == activeLanPort)''')
    change('Program.cs','k.Listen(IPAddress.Loopback, usb.Port,','if (provisionUsb) k.Listen(IPAddress.Loopback, usb.Port,')
    change('Program.cs','WifiAdb.Map(app);','// No wireless debugging on X08C.')
    change('Program.cs','AddMonitor<AdbReverse>(builder.Services);','''if (provisionUsb)
    AddMonitor<AdbReverse>(builder.Services);
else builder.Services.AddSingleton<AdbReverse>();''')
    # Keep dependencies available to the stock endpoints, but only poll what this page uses.
    source=(p/'Program.cs').read_text('utf8')
    for name in re.findall(r'(?m)^AddMonitor<(\w+)>\(builder.Services\);',source):
        if name not in ('AdbReverse','SystemMonitor','MediaMonitor','ProcessMonitor','QuotaMonitor','SessionLockMonitor','PrivacyMonitor'):
            change('Program.cs',f'AddMonitor<{name}>(builder.Services);',f'builder.Services.AddSingleton<{name}>();')
    change('Program.cs','builder.Services.AddHostedService(sp => sp.GetRequiredService<IosUsbBridge>());','// Android USB only')
    # Development process can be stopped gracefully by its launcher without touching a different Agent.
    change('Program.cs','var app = builder.Build();','''var app = builder.Build();
if (Environment.GetEnvironmentVariable("PHONEBOX_WV66_STOP") is { Length: >0 } stopName)
{
    var stopSignal=new EventWaitHandle(false,EventResetMode.AutoReset,stopName);
    var reg=ThreadPool.RegisterWaitForSingleObject(stopSignal,(_,_)=>app.Lifetime.StopApplication(),null,-1,true);
    app.Lifetime.ApplicationStopped.Register(()=>{reg.Unregister(null);stopSignal.Dispose();});
}''')
    return p

def check_code():
    c=Path('check_usb.cs').read_text('utf8')
    c=c.replace('results/','results/magpie-')
    c=c.replace('results/magpie-manifest.txt','results/manifest.txt')
    checks=c.replace('    File.WriteAllLines("results/magpie-usb-check.txt"', '''    var sample=QuotaMonitor.ParseMagpie("""
    [{"agent":"codex","user":"anonymous@example.test","on":true,"active":true,"plan":"team","readAt":"2026-12-16T03:00:00Z","windows":[{"name":"7 days","used":100},{"name":"5 hours","used":0,"resetsAt":"2026-12-17T03:00:00Z"}]},
    {"agent":"codex","user":"anonymous@example.test","on":true,"plan":"plus","windows":[{"name":"7 days","used":16}]},
    {"agent":"codex","on":false,"plan":"team"},{"agent":"other"}]
    """);
    Expect(sample.Length==2&&sample[0].Id!=sample[1].Id,"duplicate name and disabled account");
    Expect(sample[0].Limits[0].Percent==0&&sample[0].Limits[1].Percent==100&&sample[0].Limits[0].ResetsAt>0,"windows and timestamp");
    var summary=QuotaMonitor.MagpieSummary(sample);
    Expect(!JsonSerializer.Serialize(sample).Contains("example")&&!summary.ToString().Contains("example")&&summary[1].GetProperty("value").GetString()!.Contains("—"),"redaction, unknown quota");
    var monitorPage=JsonSerializer.Deserialize<PageConfig>(File.ReadAllText("columns/page.json"),ConfigStore.ReadOpts)!;
    var m=ConfigStore.Normalize(new AgentConfig{Pages=[monitorPage]});
    Expect(m.Pages[0].Widgets!.Count==9 && m.Pages[0].Widgets!.Count(x=>x.Type=="chart"&&x.H==1)==2,"full monitor layout");
    Expect(m.Pages[0].Widgets!.First(x=>x.Id=="today").W==2 && m.Pages[0].Widgets!.First(x=>x.Id=="deepseek").W==2,"side-by-side billing panels");
    Expect(summary[0].GetProperty("left5h").GetInt32()==100 && summary[0].GetProperty("left7d").GetInt32()==0 && summary[1].GetProperty("left5h").ValueKind==JsonValueKind.Null,"remaining quota and unknown window");
    var current=m.Pages[0].Widgets!.Single(w=>w.Id=="codex");
    Expect(current.Type=="quotas" && current.Bool("currentOnly")==true && current.Bool("rotate")==false && current.Opt("widgets")==null,"one current Codex card");
    Expect(sample.Single(p=>p.Extra=="当前登录").Id=="codex@01" && sample.All(p=>p.Source=="magpie"),"Magpie current account marker");
    Expect(m.Pages[0].Widgets!.Single(w=>w.Id=="antigravity").Bool("stableLimits")==true,"stable Antigravity dials");
    Expect(Lan.AllowedOverLan("/api/panel66") && Lan.AllowedOverLan("/api/panel66/file") && !Lan.AllowedOverLan("/api/panel66/write"),"only two update routes");
    Expect(WifiPanel66.Revision("PB66-1:1797410334406\\n"u8)==1797410334406 && WifiPanel66.Revision("PB66-1:179741033440A\\n"u8)==0 && WifiPanel66.Revision("PB66-1"u8)==0,"wireless revision header");
    var ds=QuotaMonitor.DeepSeekCard("""{"is_available":true,"balance_infos":[{"currency":"CNY","total_balance":"18.20","granted_balance":"0.10","topped_up_balance":"18.10"}],"other":"do-not-display"}""");
    Expect(ds.GetProperty("value").GetString()=="¥18.20" && ds.GetProperty("sub").GetString()!.Contains("¥0.10") && !ds.ToString().Contains("do-not-display"),"CNY total, grant and data minimisation");
    var zero=QuotaMonitor.DeepSeekCard("""{"is_available":false,"balance_infos":[{"currency":"USD","total_balance":"0","granted_balance":"0","topped_up_balance":"0"}]}""");
    Expect(zero.GetProperty("value").GetString()=="$0.00" && zero.GetProperty("level").GetString()=="warn","zero balance is a reading");
    bool bad=false;
    try {QuotaMonitor.DeepSeekCard("""{"is_available":true,"balance_infos":[]}""");}catch(FormatException){bad=true;}
    Expect(bad,"missing balance is not zero");
    File.WriteAllLines("results/magpie-usb-check.txt"''')
    hook='    File.WriteAllLines("results/magpie-usb-check.txt"'
    fixtures = ('DailyChecks.cs.txt', 'Music66.test.cs')
    return checks.replace(hook, ''.join((Path('columns') / f).read_text('utf8')+'\n' for f in fixtures)+hook)
