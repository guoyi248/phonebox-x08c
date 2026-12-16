using System.Diagnostics;
using System.Globalization;
using System.Text;
using System.Text.Json;

namespace PhoneBox.Agent;

// This X08C profile delegates Codex usage queries to Magpie. Only plan, display
// position, active state and quota windows leave the parser. Never export the
// user field, arbitrary labels, command output or upstream error messages.
public sealed partial class QuotaMonitor
{
    private volatile QuotaProvider[] _mpRows = [];
    internal QuotaProvider[] MonitorRows()
    {
        var ag = _antigravity;
        var visible = ag is { Limits.Count: > 0 }
            ? ag with { Name="Antigravity", Plan="反重力", Extra=null, Error=ag.Error is null ? null : "上次读数" }
            : new QuotaProvider("antigravity","Antigravity","反重力",[],null,null,_antigravityNeedsSignIn?"请在电脑上登录 agy":"未获取到额度");
        return [.._mpRows, visible];
    }

    internal static QuotaProvider[] ParseMagpie(string json)
    {
        using var doc=JsonDocument.Parse(json);
        if (doc.RootElement.ValueKind!=JsonValueKind.Array) throw new FormatException();
        var list=new List<QuotaProvider>();
        foreach(var a in doc.RootElement.EnumerateArray())
        {
            if (a.ValueKind!=JsonValueKind.Object || Str(a,"agent")!="codex") continue;
            if(a.TryGetProperty("on",out var on)&&on.ValueKind==JsonValueKind.False) continue;
            var active=a.TryGetProperty("active",out var act)&&act.ValueKind==JsonValueKind.True;
            var plan=(Str(a,"plan")??"").ToLowerInvariant() switch {
                "team"=>"Team","plus"=>"Plus","pro"=>"Pro","business"=>"Business",
                "enterprise"=>"Enterprise","free"=>"Free","edu"=>"Edu","go"=>"Go",_=>"Codex"};
            long? When(JsonElement x,string prop)=>DateTimeOffset.TryParse(Str(x,prop),CultureInfo.InvariantCulture,
                DateTimeStyles.AssumeUniversal,out var t)?t.ToUnixTimeMilliseconds():null;
            var limits=new List<QuotaLimit>();
            if(a.TryGetProperty("windows",out var ws)&&ws.ValueKind==JsonValueKind.Array)
            foreach(var w in ws.EnumerateArray())
            {
                if(w.ValueKind!=JsonValueKind.Object)continue;
                var sec=(Str(w,"name")??"").Trim().ToLowerInvariant() switch{
                    "5 hours" or "5h" or "5-hour" or "5 小时"=>18000,
                    "7 days" or "7d" or "weekly" or "7 天"=>604800,_=>0};
                if(sec==0||limits.Any(l=>l.WindowSec==sec))continue;
                if(!w.TryGetProperty("used",out var u)||u.ValueKind!=JsonValueKind.Number||
                    !u.TryGetDouble(out var used)||!double.IsFinite(used)||used<0||used>100)continue;
                limits.Add(new QuotaLimit(sec==18000?"5-hour session":"Weekly",used,When(w,"resetsAt"),sec,
                    used>=95?"critical":used>=80?"warning":"normal"));
            }
            var idx=(list.Count+1).ToString("00",CultureInfo.InvariantCulture);
            list.Add(new QuotaProvider("codex@"+idx,"Codex · 账号 "+idx,plan,
                limits.OrderBy(l=>l.WindowSec).ToArray(),active?"当前登录":null,When(a,"readAt"),
                limits.Count==2?null:"部分额度暂缺",Source:"magpie"));
        }
        return list.ToArray();
    }
    internal static JsonElement MagpieSummary(QuotaProvider[] rows)
    {
        return JsonSerializer.SerializeToElement(rows.Select(p=>{
            int? Left(int seconds)=>p.Limits.FirstOrDefault(l=>l.WindowSec==seconds) is { } l ?
                Math.Clamp((int)Math.Round(100-l.Percent,MidpointRounding.AwayFromZero),0,100):null;
            string Value(int? left)=>left is int n?n.ToString(CultureInfo.InvariantCulture)+"%":"—";
            var left5h=Left(18000);
            var left7d=Left(604800);
            var stale=p.Error=="刷新失败，显示上次读数";
            return new {label=(p.Extra is null?"":"● ")+"账号 "+p.Id.Substring(6)+" · "+p.Plan,
                left5h,left7d,stale,active=p.Extra=="当前登录",num=p.Id.Substring(6),plan=p.Plan,
                value=(stale?"旧 ":"")+"剩余 5 小时 "+Value(left5h)+" / 每周 "+Value(left7d),
                level=stale?"warn":p.Limits.Any(l=>l.Percent>=95)?"error":p.Limits.Any(l=>l.Percent>=80)?"warn":""};
        }).ToArray());
    }
    private static async Task<QuotaProvider[]> ReadMagpie(CancellationToken ct)
    {
        var exe=Environment.GetEnvironmentVariable("PHONEBOX_MAGPIE_EXE");
        if(string.IsNullOrEmpty(exe)||!Path.IsPathFullyQualified(exe)||!File.Exists(exe))throw new FileNotFoundException();
        using var proc=new Process{StartInfo=new ProcessStartInfo(exe){
            UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true,
            StandardOutputEncoding=Encoding.UTF8,ArgumentList={"accounts","codex","--json"}}};
        using var deadline=CancellationTokenSource.CreateLinkedTokenSource(ct);
        deadline.CancelAfter(TimeSpan.FromSeconds(50));
        if(!proc.Start())throw new IOException();
        try {
            var read=proc.StandardOutput.ReadToEndAsync(deadline.Token);
            var drain=proc.StandardError.BaseStream.CopyToAsync(Stream.Null,deadline.Token);
            await proc.WaitForExitAsync(deadline.Token);
            await drain;
            var raw=await read;
            if(proc.ExitCode!=0)throw new IOException();
            return ParseMagpie(raw.TrimStart('\uFEFF'));
        } finally {
            if(!proc.HasExited){try{proc.Kill(true);}catch{}}
        }
    }
    private async Task MagpieLoop(CancellationToken ct)
    {
        while(!ct.IsCancellationRequested){
            bool ok=false;
            try{
                _mpRows=await ReadMagpie(ct);
                ok=true;
                log.LogInformation("Magpie Codex: {Count} enabled records, {Windows} windows",_mpRows.Length,_mpRows.Sum(x=>x.Limits.Count));
            }catch(OperationCanceledException)when(ct.IsCancellationRequested){return;}
            catch(Exception ex){
                log.LogWarning("Magpie read failed ({Kind})",ex.GetType().Name);
                _mpRows=_mpRows.Select(p=>p with{Error="刷新失败，显示上次读数",Extra=null}).ToArray();
            }
            if(magpiePush!=null){
                var rows=_mpRows;
                var summary=rows.Length>0?MagpieSummary(rows):JsonSerializer.SerializeToElement(
                    new[]{new{label="Magpie",value=ok?"暂无启用的账号":"读取失败，稍后重试",level="warn"}});
                magpiePush.Set("codex-accounts",summary,360);
                // Refresh just the quota snapshot. Never rebuild the home layout as accounts change.
                magpiePush.Emit("quotas");
            }
            await Task.Delay(TimeSpan.FromSeconds(ok?120:60),ct);
        }
    }
    private async Task AntigravityUsbLoop(CancellationToken ct)
    {
        var path=Environment.GetEnvironmentVariable("PHONEBOX_AGY_EXE");
        int misses=0;
        while(!ct.IsCancellationRequested){
            bool ok=false;
            try{
                if(!IsAntigravityEnabled()){ResetAntigravityState();ok=true;}
                else if(!string.IsNullOrEmpty(path)&&Path.IsPathFullyQualified(path)&&File.Exists(path)){
                    var psi=new ProcessStartInfo(path);
                    psi.Environment["AGY_CLI_DISABLE_AUTO_UPDATE"]="true";
                    psi.ArgumentList.Add("login");psi.ArgumentList.Add("--status");
                    var auth=await ToolProcess.RunAsync(psi,TimeSpan.FromSeconds(15),ct,stdin:"");
                    _antigravityNeedsSignIn=auth.ExitCode!=0;
                    if(_antigravityNeedsSignIn){_antigravity=null;}
                    else{
                        psi.ArgumentList.Clear();
                        psi.ArgumentList.Add("usage");psi.ArgumentList.Add("--json");
                        var result=await ToolProcess.RunAsync(psi,TimeSpan.FromSeconds(45),ct,stdin:"");
                        if(result.ExitCode!=0||result.Output.Length>1048576)throw new IOException();
                        using var doc=JsonDocument.Parse(result.Output.TrimStart('\uFEFF'));
                        var limits=ParseAntigravityLimits(doc.RootElement);
                        if(limits.Count==0)throw new FormatException();
                        _antigravity=new QuotaProvider("antigravity","Antigravity","反重力",limits,null,
                            DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),null,Source:"agy");
                        ok=true;
                        log.LogInformation("Antigravity CLI: {Count} quota windows",limits.Count);
                    }
                }else ok=await RefreshAntigravity(ct);
            }catch(OperationCanceledException)when(ct.IsCancellationRequested){return;}
            catch(Exception ex){
                log.LogWarning("Antigravity not available ({Kind})",ex.GetType().Name);
                if(_antigravity is { Limits.Count:>0 } prior)_antigravity=prior with{Error="上次读数"};
            }
            misses=ok?0:misses+1;
            if(_antigravity!=null||_antigravityNeedsSignIn)magpiePush?.Emit("quotas");
            await Task.Delay(TimeSpan.FromSeconds(misses==1&&!_antigravityNeedsSignIn?25:120),ct);
        }
    }
}
