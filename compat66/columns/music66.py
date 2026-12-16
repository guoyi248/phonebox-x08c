"""QQ-only session, local art, LRC and explicitly opted-in lyric matching."""
import shutil
from pathlib import Path


def patch_music(p, change):
    shutil.copyfile(Path(__file__).with_name('Music66.cs'), p / 'Music66.cs')
    shutil.copyfile(Path(__file__).with_name('MusicCover66.cs'), p / 'MusicCover66.cs')
    change('MediaAppName.cs', 'var l = id.ToLowerInvariant();',
           '''var l = id.ToLowerInvariant();
        var player = Path.GetFileNameWithoutExtension(l);
        if (l is "qqmusic" or "qq音乐" or "qq music" || player is "qqmusic" or "qq音乐" or "qq music"
            || l.EndsWith(".qqmusic", StringComparison.Ordinal)
            || l.EndsWith("!qqmusic", StringComparison.Ordinal)
            || l.StartsWith("tencent.qqmusic_", StringComparison.Ordinal)) return Music66.Name;''')
    change('MediaArtworkCache.cs', 'public int Id { get { lock (_gate) return _id; } }',
           '''public int Id { get { lock (_gate) return _id; } }
    internal AlbumArt? ForId(int id) { lock (_gate) return id > 0 && _id == id ? _current : null; }''')
    change('MediaMonitor.cs', 'public AlbumArt? Art => _art.Current;',
           '''public AlbumArt? Art => _art.Current;
    internal AlbumArt? MusicArt(int id) =>
        _snap is { App: Music66.Name } m && m.ArtId == id ? _art.ForId(id) : null;''')
    change('Program.cs', '''app.MapGet("/api/art", (MediaMonitor media) =>
    media.Art is { } art ? Results.File(art.Bytes, art.Mime) : Results.NotFound());''',
           '''app.MapGet("/api/art", async (HttpRequest req, MediaMonitor media, ControlDeck deck, CancellationToken ct) =>
{
    if (req.Query["qq"] == "1")
    {
        if (!Music66.Allowed(configStore, req.Headers["X-PhoneBox-Device"].ToString(), req.Query["widget"].ToString()))
            return Results.NotFound();
        req.HttpContext.Response.Headers.CacheControl = "no-store";
        var cover = await MusicCover66.GetAsync(configStore.DataDir, req.Query["id"].ToString(), media, deck, ct);
        return cover == null ? Results.NotFound() : Results.File(cover.Bytes, cover.Mime);
    }
    return media.Art is { } art ? Results.File(art.Bytes, art.Mime) : Results.NotFound();
});''')
    change('MediaMonitor.cs', 'return _mgr.GetCurrentSession();',
           '''return _mgr.GetSessions().FirstOrDefault(x => MediaAppName.Friendly(x.SourceAppUserModelId) == Music66.Name)
            ?? _mgr.GetCurrentSession();''')
    # The QQ page cannot send a system-wide media key. Check the specific session
    # being controlled, including when Windows changes it during a request.
    change('MediaMonitor.cs', 'public async Task<bool> Control(string action, long? ms)\n    {\n        var s = _control;',
           '''public async Task<bool> Control(string action, long? ms, bool qqOnly = false)
    {
        var s = _control;
        if (qqOnly && (s is null || MediaAppName.Friendly(s.SourceAppUserModelId) != Music66.Name)) return false;''')
    change('Program.cs', 'var shown = deck.EffectiveMedia(media.Snapshot());',
           '''var shown = deck.EffectiveMedia(media.Snapshot());
    if (req.Query["qq"] == "1")
        return Results.Json(await Music66.LocalAsync(configStore, req.Headers["X-PhoneBox-Device"].ToString(),
            widget, deck, shown, ct, req.Query["lyricsRev"].ToString()));''')
    check = 'if (string.IsNullOrWhiteSpace(sourceId) && string.IsNullOrWhiteSpace(app)) return [];'
    change('ControlDeck.MediaVolume.cs', check, check + '''
        if (app == Music66.Name) return sessions.Where(Music66.IsPlayer).ToList();''')
    action = 'app.MapPost("/api/media/{action}", async (string action, long? ms, MediaMonitor media, ControlDeck deck, CancellationToken ct) =>\n{'
    change('Program.cs', action, action.replace('long? ms,', 'long? ms, HttpRequest req,') + '''
    if (req.Query["qq"] == "1")
    {
        if (!Music66.Allowed(configStore, req.Headers["X-PhoneBox-Device"].ToString(), req.Query["widget"].ToString())
            || deck.EffectiveMedia(media.Snapshot())?.App != Music66.Name) return Results.BadRequest();
        var accepted = await media.Control(action, ms, qqOnly: true);
        return accepted ? Results.Json(new { ok = true, media = media.Snapshot() }) : Results.BadRequest();
    }''')
    volume = 'app.MapPost("/api/media/volume", (int? level, string? op, MediaMonitor media, ControlDeck deck, AudioControl audio, ConfigStore cfg) =>\n{'
    change('Program.cs', volume, volume.replace('int? level,', 'HttpRequest req, int? level,') + '''
    if (req.Query["qq"] == "1")
    {
        if (!Music66.Allowed(configStore, req.Headers["X-PhoneBox-Device"].ToString(), req.Query["widget"].ToString()))
            return Results.BadRequest();
        var target = deck.SetMediaAppVolume(Music66.Mixer, level, op);
        if (target.Outcome != MediaVolumeOutcome.Applied || target.Audio is not { } specific) return Results.BadRequest();
        StateSignal.Poke();
        return Results.Json(new { volume = specific.Volume, muted = specific.Muted, canControl = true, perApp = true });
    }''')
