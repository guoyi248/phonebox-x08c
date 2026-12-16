using System.Diagnostics;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace PhoneBox.Agent;

internal static class Music66
{
    internal const string Name = "QQ 音乐";
    // With or without a media session, volume controls target QQMusic.exe only.
    internal static readonly MediaSnapshot Mixer = new(Name, "", "", "", false, 0, 0, 0, false) { SourceId = "QQMusic.exe" };
    internal static bool IsPlayer(DeckSession s) => s.Pid != 0 && string.Equals(s.ProcessName, "QQMusic", StringComparison.OrdinalIgnoreCase);
    internal static bool Allowed(ConfigStore store, string? device, string? widget) =>
        PanelWidgets.Find(store.Get(), device, widget, "media")?.Bool("qqMusic") == true;

    // Reuse the same track selection for the lyric sheet and the artwork request.
    internal static (string Source, string Title, string Artist) CurrentTrack(MediaSnapshot? shown)
    {
        var smtc = shown?.App == Name;
        var source = smtc ? "session" : "off";
        var title = smtc ? shown!.Title ?? "" : "";
        var artist = smtc ? shown!.Artist ?? "" : "";
        if (string.IsNullOrWhiteSpace(title))
        {
            try
            {
                var candidates = Process.GetProcessesByName("QQMusic");
                try
                {
                    foreach (var proc in candidates)
                    {
                        try
                        {
                            if (proc.SessionId != Session.Value) continue;
                            if (!smtc) source = "window";
                            if (WindowTrack(proc.MainWindowTitle) is not { } song) continue;
                            title = song.Title;
                            artist = song.Artist;
                            break;
                        }
                        catch (InvalidOperationException) { }
                        catch (System.ComponentModel.Win32Exception) { }
                    }
                }
                finally { foreach (var proc in candidates) proc.Dispose(); }
            }
            catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or InvalidOperationException) { }
        }
        return (source, title, artist);
    }

    // The panel cannot supply a path, a query, an opt-in or a player name.
    // Only called while the QQ music card is visible.
    internal static async Task<object> LocalAsync(ConfigStore store, string? device, string? widget,
        ControlDeck deck, MediaSnapshot? shown, CancellationToken ct, string? knownRev = null)
    {
        if (!Allowed(store, device, widget)) return new { source = "off" };
        var (source, title, artist) = CurrentTrack(shown);
        var smtc = source == "session" && !string.IsNullOrWhiteSpace(shown?.Title);
        var lyrics = new Words("idle");
        if (!string.IsNullOrWhiteSpace(title))
        {
            var text = await ReadLrc(store.DataDir, artist, title, ct);
            lyrics = !string.IsNullOrWhiteSpace(text) ? LocalWords(text)
                : Lookup(store.DataDir, title.Trim(), artist.Trim(), smtc ? shown!.DurMs : 0);
        }
        var (audio, signal) = deck.QQAudio();
        // Window-only playback needs a short poll for track changes. Don't send
        // the whole lyric sheet every time the volume or signal changes.
        var rev = lyrics.Revision;
        var lrc = knownRev == rev ? null : lyrics.Text;
        var albumName = (smtc ? Album(shown!.Album) : null) ?? lyrics.AlbumName;
        var durationMs = smtc && shown!.DurMs > 0 ? shown.DurMs : lyrics.DurationMs;
        var coverId = MusicCover66.Id(store.DataDir, shown, title, artist);
        return new { source, title, artist, lrc, rev, lyricStatus = lyrics.Status, audio, signal,
            albumName, durationMs, coverId };
    }

    private static readonly Lazy<int> Session = new(() => { using var p = Process.GetCurrentProcess(); return p.SessionId; });
    // Do not treat a generic title, account screen or dialog as a song.
    internal static (string Title, string Artist)? WindowTrack(string? caption)
    {
        if (string.IsNullOrWhiteSpace(caption) || caption.Length > 230 || caption.Any(char.IsControl)) return null;
        var parts = caption.Split(" - ", StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length is < 2 or > 3) return null;
        if (parts.Length == 3 && !IsBrand(parts[2])) return null;
        if (IsBrand(parts[0]) || IsBrand(parts[1])) return null;
        return (parts[0], parts[1]);
        static bool IsBrand(string s) => s.Replace(" ", "").ToLowerInvariant() is "qq音乐" or "qqmusic";
    }

    private const int MaxBytes = 48 * 1024;
    private static async Task<string?> ReadLrc(string dir, string artist, string title, CancellationToken ct)
    {
        var folder = Path.Combine(dir, "lyrics");
        if (!Directory.Exists(folder)) return null;
        var names = new[] { artist + " - " + title, title + " - " + artist, title };
        foreach (var name in names)
        {
            if (string.IsNullOrWhiteSpace(name) || name.Length > 220 || name.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0) continue;
            try
            {
                if ((File.GetAttributes(folder) & FileAttributes.ReparsePoint) != 0) return null;
                var file = new FileInfo(Path.Combine(folder, name + ".lrc"));
                if (!file.Exists || (file.Attributes & FileAttributes.ReparsePoint) != 0 || file.Length is < 1 or > MaxBytes) continue;
                await using var stream = file.OpenRead();
                if (stream.Length is < 1 or > MaxBytes) continue;
                var data = new byte[stream.Length];
                await stream.ReadExactlyAsync(data, ct);
                var text = new UTF8Encoding(false, true).GetString(data).TrimStart('\uFEFF');
                if (!string.IsNullOrWhiteSpace(text)) return text;
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or DecoderFallbackException) { }
        }
        return null;
    }

    private sealed record Words(string Status, string? Text = null, string? AlbumName = null, long DurationMs = 0)
    {
        public string? Revision { get; } = Text == null ? null :
            Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(Text)).AsSpan(0, 12));
    }

    private static string? Album(string? value) =>
        value?.Trim() is { Length: > 0 and <= 160 } name && !name.Any(char.IsControl) ? name : null;

    private static Words LocalWords(string text)
    {
        string? album = null;
        long duration = 0;
        using var reader = new StringReader(text);
        for (int i = 0; i < 32 && reader.ReadLine() is { } line; i++)
        {
            line = line.Trim();
            if (!line.EndsWith(']')) continue;
            if (line.StartsWith("[al:", StringComparison.OrdinalIgnoreCase)) album ??= Album(line[4..^1]);
            if (line.StartsWith("[length:", StringComparison.OrdinalIgnoreCase)
                && line[8..^1].Split(':') is [var min, var sec]
                && int.TryParse(min, out var m) && m is >= 0 and <= 120
                && int.TryParse(sec, out var s) && s is >= 0 and < 60) duration = (m * 60 + s) * 1000L;
        }
        return new("local", text, album, duration);
    }

    // Separate from PhoneBox's generic lyrics widget. Nothing in a panel request
    // or in the web editor can enable this. Re-check even on in-memory hits.
    private static bool OptedIn(string dir)
    {
        try
        {
            var folder = new DirectoryInfo(dir);
            if (folder.Name != "X08C-Magpie" || folder.Parent?.Name != "private"
                || (folder.Attributes & FileAttributes.ReparsePoint) != 0) return false;
            var flag = new FileInfo(Path.Combine(dir, "lyrics-online.flag"));
            if (!flag.Exists || flag.Length is < 6 or > 32 || (flag.Attributes & FileAttributes.ReparsePoint) != 0) return false;
            using var stream = flag.OpenRead();
            if (stream.Length is < 6 or > 32) return false;
            Span<byte> data = stackalloc byte[(int)stream.Length];
            stream.ReadExactly(data);
            return Encoding.UTF8.GetString(data).TrimStart('\uFEFF').Trim() == "lrclib";
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { return false; }
    }

    // Reject account screens, URLs, file names with paths, long numeric IDs,
    // and ambiguous captions. Only a song/artist pair may leave the PC.
    private static bool SongField(string s)
    {
        if (s.Length is < 1 or > 100 || !s.Any(char.IsLetterOrDigit) || s.Any(char.IsControl)
            || s.IndexOfAny(['@', '\\', ':', '?', '=', '#', '|']) >= 0
            || s.Contains("//") || s.Contains("登录") || s.Contains("账号") || s.Contains("帐号")
            || s.Contains("QQMusic", StringComparison.OrdinalIgnoreCase) || s.Contains("QQ音乐")
            || s.Contains("sk-", StringComparison.OrdinalIgnoreCase)) return false;
        int digits = 0;
        foreach (var c in s)
        {
            digits = char.IsDigit(c) ? digits + 1 : 0;
            if (digits >= 6) return false;
        }
        return true;
    }

    private readonly record struct Track(string Title, string Artist, int Seconds);
    private static readonly object Gate = new();
    private static readonly Dictionary<Track, (Words Words, long Until)> Cache = [];
    private static long _nextSearch;
    private static long _backoff;
    private static bool _pending;
    private static readonly Lazy<HttpClient> Client = new(() => new HttpClient(new SocketsHttpHandler
    {
        AllowAutoRedirect = false, UseCookies = false, UseProxy = false, Credentials = null,
        ActivityHeadersPropagator = null, AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Brotli,
        ConnectTimeout = TimeSpan.FromSeconds(2), PooledConnectionLifetime = TimeSpan.FromMinutes(5)
    }) { Timeout = TimeSpan.FromSeconds(4), MaxResponseContentBufferSize = 512 * 1024 });

    private static Words Lookup(string dir, string title, string artist, long ms)
    {
        if (!OptedIn(dir)) return new("disabled");
        if (!SongField(title) || !SongField(artist)) return new("metadata");
        var key = new Track(title, artist, ms is > 0 and <= 3600000 ? (int)Math.Round(ms / 1000d) : 0);
        lock (Gate)
        {
            var now = Environment.TickCount64;
            if (Cache.TryGetValue(key, out var hit) && now < hit.Until) return hit.Words;
            if (now < _backoff) return new("error");
            if (!_pending && now >= _nextSearch)
            {
                // Never delay the title, volume controls or the panel's 2.5 s API deadline.
                _pending = true;
                _nextSearch = now + 5000;
                _ = Task.Run(() => SearchAsync(dir, key));
            }
            return new("searching");
        }
    }

    // Exact artist aliases only. Title-only search is never a title-only match.
    private static string[] ArtistAliases(string artist) => artist switch
    {
        "孙燕姿" or "孫燕姿" => ["孙燕姿", "孫燕姿", "Sun Yanzi", "Stefanie Sun", "Sun, Stefanie", "Yanzi Sun"],
        "李荣浩" or "李榮浩" => ["李荣浩", "李榮浩", "Ronghao Li", "Li Ronghao"],
        "方大同" => ["Khalil Fong"],
        "徐良" => ["Xu Liang"],
        _ => []
    };

    private static async Task SearchAsync(string dir, Track key)
    {
        Words result = new("error");
        var cooldown = 120_000L;
        try
        {
            var endpoint = "https://lrclib.net/api/search?track_name=" + Uri.EscapeDataString(key.Title);
            var exact = endpoint + "&artist_name=" + Uri.EscapeDataString(key.Artist);
            foreach (var path in key.Seconds > 0 && ArtistAliases(key.Artist).Length != 0 ? new[] { exact, endpoint } : new[] { exact })
            {
                var url = new Uri(path);
                if (url.Scheme != Uri.UriSchemeHttps || url.Host != "lrclib.net" || !url.IsDefaultPort
                    || url.AbsolutePath != "/api/search" || !OptedIn(dir)) { result = new("disabled"); return; }
                using var message = new HttpRequestMessage(HttpMethod.Get, url);
                message.Headers.UserAgent.ParseAdd("PhoneBox/0.11.3 (+https://github.com/ersinkoc/phonebox)");
                using var response = await Client.Value.SendAsync(message);
                if (!response.IsSuccessStatusCode)
                {
                    var retry = response.Headers.RetryAfter;
                    var delay = retry?.Delta ?? (retry?.Date - DateTimeOffset.UtcNow);
                    if (delay.HasValue) cooldown = Math.Max(cooldown, (long)delay.Value.TotalMilliseconds);
                    return;
                }
                using var json = JsonDocument.Parse(await response.Content.ReadAsByteArrayAsync(),
                    new JsonDocumentOptions { MaxDepth = 12 });
                result = Match(json.RootElement, key);
                if (result.Status != "missing") break;
            }
        }
        catch (Exception ex) when (ex is HttpRequestException or IOException or OperationCanceledException
            or JsonException or InvalidOperationException or FormatException) { /* No query or track names in logs. */ }
        finally
        {
            lock (Gate)
            {
                _pending = false;
                var now = Environment.TickCount64;
                if (result.Status == "error") _backoff = now + cooldown;
                else if (result.Status != "disabled")
                {
                    Cache.Remove(key);
                    if (Cache.Count >= 6) Cache.Remove(Cache.MinBy(x => x.Value.Until).Key);
                    Cache[key] = (result, now + (result.Status == "missing" ? 600_000 : 3600_000));
                }
            }
        }
    }

    private static Words Match(JsonElement results, Track key)
    {
        if (results.ValueKind != JsonValueKind.Array) return new("error");
        static string Normal(string s) => string.Join(' ', s.Normalize(NormalizationForm.FormKC)
            .Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        static bool Same(JsonElement row, string field, string normalized) =>
            row.TryGetProperty(field, out var v) && v.ValueKind == JsonValueKind.String
            && v.GetString() is { Length: <= 220 } s && string.Equals(Normal(s), normalized, StringComparison.OrdinalIgnoreCase);
        var title = Normal(key.Title);
        var artist = Normal(key.Artist);
        var aliases = ArtistAliases(artist);
        Words best = new("missing");
        var score = double.MaxValue;
        foreach (var row in results.EnumerateArray().Take(50))
        {
            if (row.ValueKind != JsonValueKind.Object || !Same(row, "trackName", title)) continue;
            var byAlias = !Same(row, "artistName", artist);
            if (byAlias && (key.Seconds == 0 || !aliases.Any(alias => Same(row, "artistName", alias)))) continue;
            var seconds = row.TryGetProperty("duration", out var d) && d.ValueKind == JsonValueKind.Number
                && d.TryGetDouble(out var duration) && duration is > 0 and <= 7200 ? duration : 0;
            var delta = key.Seconds > 0 ? Math.Abs(seconds - key.Seconds) : 0;
            if (key.Seconds > 0 && (seconds == 0 || delta > (byAlias ? 2 : 5))) continue;
            if (LyricsService.FromEntry(row) is not { } entry) continue;
            var album = row.TryGetProperty("albumName", out var a) && a.ValueKind == JsonValueKind.String ? Album(a.GetString()) : null;
            var ms = (long)Math.Round(seconds * 1000);
            var synced = !string.IsNullOrWhiteSpace(entry.Synced);
            var text = synced ? entry.Synced : entry.Plain;
            if (string.IsNullOrWhiteSpace(text))
            {
                if (entry.Instrumental && best.Text == null) best = new("instrumental", null, album, ms);
                continue;
            }
            var rank = delta + (synced ? 0 : 6);
            if (rank >= score || Encoding.UTF8.GetByteCount(text) > MaxBytes) continue;
            best = new("lrclib", text, album, ms);
            score = rank;
        }
        return best;
    }
}

public sealed partial class ControlDeck
{
    internal (AudioSnapshot? Audio, bool Signal) QQAudio()
    {
        try
        {
            var sessions = Audio().Sessions.Where(Music66.IsPlayer).ToList();
            return (Summarize(sessions), sessions.Any(s => s.Peak > 0.0005 && !s.Muted));
        }
        catch { return (null, false); }
    }
}
