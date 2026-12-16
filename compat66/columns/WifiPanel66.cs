using System.Globalization;
using System.Text;

namespace PhoneBox.Agent;

// No upload route, filename parameter or separate listener. The CLI alone
// publishes the signed file with an atomic rename in the dedicated profile.
internal static class WifiPanel66
{
    internal const int Maximum = 2 * 1024 * 1024;
    private sealed record Seen(long Active, long Attempt, string State, long At);
    private static Seen? last;

    internal static long Revision(ReadOnlySpan<byte> header)
    {
        if(header.Length<21 || !header[..7].SequenceEqual("PB66-1:"u8) || header[20]!=10)return 0;
        long version=0;
        foreach(var d in header[7..20]){
            if(d<48 || d>57)return 0;
            version=version*10+d-48;
        }
        return version>=1_000_000_000_000 ? version : 0;
    }
    private static long Id(string? id) =>
        id?.Length==13 && long.TryParse(id,NumberStyles.None,CultureInfo.InvariantCulture,out var value) ? value : 0;

    public static IResult Read(HttpContext ctx,string root,int? lanPort,bool download)
    {
        ctx.Response.Headers.CacheControl="no-store";
        ctx.Response.Headers["X-Content-Type-Options"]="nosniff";
        var q=ctx.Request.Query;
        bool phone=ctx.Connection.LocalPort==lanPort && ctx.Request.IsHttps;
        if(!download && phone){
            var state=q["state"].ToString();
            if(state is "ready" or "rejected" or "staged" or "fallback" or "storage")
                Volatile.Write(ref last,new Seen(Id(q["active"]),Id(q["attempt"]),state,DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()));
        }
        var file=Path.Combine(root,"panel66.release");
        long version=0;
        long length=0;
        try{
            if(File.Exists(file) && (File.GetAttributes(file)&FileAttributes.ReparsePoint)==0){
                using var s=new FileStream(file,FileMode.Open,FileAccess.Read,FileShare.Read|FileShare.Delete);
                if(s.Length is >110 and <=Maximum){
                    Span<byte> header=stackalloc byte[21];
                    s.ReadExactly(header);
                    version=Revision(header);
                    if(version>0)length=s.Length;
                    if(download && version>0 && version==Id(q["version"])){
                        var data=new byte[length];
                        s.Position=0;
                        s.ReadExactly(data);
                        return Results.Bytes(data,"application/octet-stream");
                    }
                }
            }
        }catch(Exception e)when(e is IOException or UnauthorizedAccessException){
            return Results.StatusCode(503);
        }
        if(download)return Results.NotFound();
        return Results.Json(new { version, length, speaker=phone?null:Volatile.Read(ref last) });
    }
}
