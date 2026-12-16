using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace PhoneBox.Agent;

public sealed partial class QuotaMonitor
{
    private const string BalanceKey="deepseek-balance";
    private const string TodayKey="deepseek-today";
    private static readonly TimeSpan SpeakerZone=TimeSpan.FromHours(8);
    private static string Money(string currency,decimal amount)=>
        (currency=="CNY"?"¥":"$")+amount.ToString("0.00",CultureInfo.InvariantCulture);

    internal sealed record DeepSeekReading(string Currency,decimal Total,decimal Paid,decimal Grant,bool Available)
    {
        public JsonElement Card()=>JsonSerializer.SerializeToElement(new {
            value=Money(Currency,Total),
            sub=(Available?"":"不可用 · ")+"充 "+Money(Currency,Paid)+" · 赠 "+Money(Currency,Grant),
            level=Available?"":"warn"
        });
    }

    // One account, one currency per tile. Prefer CNY if the account reports both.
    internal static JsonElement DeepSeekCard(string json)=>ParseDeepSeekReading(json).Card();
    internal static DeepSeekReading ParseDeepSeekReading(string json)
    {
        using var doc=JsonDocument.Parse(json);
        var root=doc.RootElement;
        var available=root.GetProperty("is_available").GetBoolean();
        var entries=root.GetProperty("balance_infos").EnumerateArray().ToArray();
        foreach(var currency in new[]{"CNY","USD"})
        foreach(var entry in entries){
            if(entry.GetProperty("currency").GetString()!=currency)continue;
            decimal Amount(string name){
                if(!decimal.TryParse(entry.GetProperty(name).GetString(),NumberStyles.AllowDecimalPoint|NumberStyles.AllowLeadingSign,
                    CultureInfo.InvariantCulture,out var amount))throw new FormatException();
                return amount;
            }
            return new DeepSeekReading(currency,Amount("total_balance"),Amount("topped_up_balance"),Amount("granted_balance"),available);
        }
        throw new FormatException();
    }

    // Only observed net drops are counted. Top-ups cannot erase earlier spend.
    // A charge and a top-up in one interval can cancel out. Expiring grants can
    // resemble spending, so always label the amount as an estimate.
    internal sealed record DeepSeekDay(string Profile,string Currency,DateTimeOffset Start,DateTimeOffset Last,
        decimal LastTotal,decimal Spend,bool Gap)
    {
        public JsonElement Card()=>JsonSerializer.SerializeToElement(new {
            value=Money(Currency,Spend),
            sub="估算 · "+Start.ToOffset(SpeakerZone).ToString("HH:mm",CultureInfo.InvariantCulture)+" 起"+(Gap?" · 间断":"")
        });
    }

    internal static DeepSeekDay NextDeepSeekDay(DeepSeekDay? prior,string profile,DeepSeekReading reading,DateTimeOffset now)
    {
        var local=now.ToOffset(SpeakerZone);
        if(prior is null || prior.Profile!=profile || prior.Currency!=reading.Currency || prior.Spend<0 ||
           prior.Last>now || prior.Last<prior.Start || prior.Start.ToOffset(SpeakerZone).Date!=local.Date)
            return new DeepSeekDay(profile,reading.Currency,local,local,reading.Total,0m,false);
        return prior with {
            Last=local, LastTotal=reading.Total, Spend=prior.Spend+Math.Max(0m,prior.LastTotal-reading.Total),
            Gap=prior.Gap || now-prior.Last>TimeSpan.FromMinutes(7)
        };
    }

    private static DeepSeekDay StoreDeepSeekDay(string path,string profile,DeepSeekReading reading,DateTimeOffset now)
    {
        DeepSeekDay? prior=null;
        if(File.Exists(path) && new FileInfo(path).Length<=4096){
            try { prior=JsonSerializer.Deserialize<DeepSeekDay>(File.ReadAllText(path)); }
            catch(JsonException){ /* damaged checkpoint: start at this observation */ }
        }
        var day=NextDeepSeekDay(prior,profile,reading,now);
        var temp=path+".tmp";
        AppPaths.WriteAllTextPrivate(temp,JsonSerializer.Serialize(day));
        File.Move(temp,path,true);
        return day;
    }

    private static async Task<(DeepSeekReading Reading,string Profile)> ReadDeepSeek(HttpClient client,string file,CancellationToken ct)
    {
        var encrypted=await File.ReadAllBytesAsync(file,ct);
        if(encrypted.Length is 0 or >4096)throw new FormatException();
        var key=ProtectedData.Unprotect(encrypted,null,DataProtectionScope.CurrentUser);
        using var req=new HttpRequestMessage(HttpMethod.Get,"https://api.deepseek.com/user/balance");
        try{
            req.Headers.Authorization=new AuthenticationHeaderValue("Bearer",Encoding.UTF8.GetString(key));
        }
        finally{CryptographicOperations.ZeroMemory(key);}
        using var response=await client.SendAsync(req,ct);
        response.EnsureSuccessStatusCode();
        // Tie the local checkpoint to this protected blob. Neither the plaintext
        // key nor the local identifier belongs in logs or the phone's payload.
        return (ParseDeepSeekReading(await response.Content.ReadAsStringAsync(ct)),Convert.ToHexString(SHA256.HashData(encrypted)));
    }

    private async Task DeepSeekLoop(CancellationToken ct)
    {
        if(magpiePush==null)return;
        var file=Path.Combine(config.DataDir,"deepseek.dpapi");
        var checkpoint=Path.Combine(config.DataDir,"deepseek-today.json");
        using var client=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false}){
            Timeout=TimeSpan.FromSeconds(15),MaxResponseContentBufferSize=32768
        };
        DateTime? seen=null;
        DateTime? observedDay=null;
        long next=0;
        while(!ct.IsCancellationRequested){
            try{
                var stamp=File.Exists(file)?File.GetLastWriteTimeUtc(file):DateTime.MinValue;
                var today=DateTimeOffset.UtcNow.ToOffset(SpeakerZone).Date;
                if(stamp!=seen || Environment.TickCount64>=next || observedDay!=today){
                    seen=stamp;
                    observedDay=today;
                    if(stamp==DateTime.MinValue){
                        magpiePush.Remove(BalanceKey);
                        magpiePush.Remove(TodayKey);
                    }
                    else {
                        var (reading,profile)=await ReadDeepSeek(client,file,ct);
                        if(!File.Exists(file) || File.GetLastWriteTimeUtc(file)!=stamp)continue;
                        var now=DateTimeOffset.UtcNow;
                        observedDay=now.ToOffset(SpeakerZone).Date;
                        magpiePush.Set(BalanceKey,reading.Card(),660);
                        try{
                            var day=StoreDeepSeekDay(checkpoint,profile,reading,now);
                            magpiePush.Set(TodayKey,day.Card(),660);
                        }catch(Exception ex)when(ex is IOException or UnauthorizedAccessException or OverflowException){
                            log.LogWarning("DeepSeek daily checkpoint unavailable ({Kind})",ex.GetType().Name);
                            magpiePush.Set(TodayKey,JsonSerializer.SerializeToElement(new{value="—",sub="本地统计不可用",level="warn"}),660);
                        }
                        log.LogInformation("DeepSeek balance refreshed");
                    }
                    next=Environment.TickCount64+300000;
                }
            }catch(OperationCanceledException)when(ct.IsCancellationRequested){return;}
            catch(Exception e){
                var status=(e as HttpRequestException)?.StatusCode;
                var auth=status is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden || e is CryptographicException;
                var msg=auth?"请在电脑上重新设置密钥":status==HttpStatusCode.TooManyRequests?"请求频繁，稍后重试":"余额查询失败，稍后重试";
                log.LogWarning("DeepSeek balance unavailable ({Kind}, {Status})",e.GetType().Name,(int?)status);
                magpiePush.Set(BalanceKey,JsonSerializer.SerializeToElement(new{value="—",sub=msg,level="warn"}),660);
                magpiePush.Set(TodayKey,JsonSerializer.SerializeToElement(new{value="—",sub="等待余额更新",level="warn"}),660);
                next=Environment.TickCount64+(auth||status==HttpStatusCode.TooManyRequests?300000:120000);
            }
            await Task.Delay(TimeSpan.FromSeconds(5),ct);
        }
    }
}
