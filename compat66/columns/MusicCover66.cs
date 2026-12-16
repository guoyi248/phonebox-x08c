using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace PhoneBox.Agent;

// This page never falls back to the global /art result (often a browser thumbnail).
// Files are selected by the observed QQ track only. The HTTP parameter is a revision,
// never a file name or URL. Keep only one small, metadata-free JPEG in memory.
internal static class MusicCover66
{
    private const int MaxInput = 8 * 1024 * 1024;
    private const int Side = 448;
    private static readonly SemaphoreSlim Gate = new(1, 1);
    private static (string? Id, AlbumArt? Art) _last;

    internal static string? Id(string dir, MediaSnapshot? shown, string title, string artist) =>
        Select(dir, shown, title, artist).Id;

    private static (string? Id, FileInfo? Local) Select(string dir, MediaSnapshot? shown, string title, string artist)
    {
        if (string.IsNullOrWhiteSpace(title)) return default;
        if (shown is { App: Music66.Name, ArtId: > 0 } && !string.IsNullOrWhiteSpace(shown.Title)
            && shown.Title == title && shown.Artist == artist)
            return (shown.ArtId.ToString(CultureInfo.InvariantCulture), null);

        var folder = new DirectoryInfo(Path.Combine(dir, "covers"));
        try
        {
            if (!folder.Exists || (folder.Attributes & FileAttributes.ReparsePoint) != 0) return default;
            string[] names = string.IsNullOrWhiteSpace(artist) ? [title] : [artist + " - " + title, title + " - " + artist];
            foreach (var name in names)
            {
                if (name.Length > 220 || name.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0) continue;
                foreach (var ext in new[] { ".jpg", ".jpeg", ".png" })
                {
                    var file = new FileInfo(Path.Combine(folder.FullName, name + ext));
                    if (!file.Exists || (file.Attributes & FileAttributes.ReparsePoint) != 0
                        || file.Length is < 16 or > MaxInput) continue;
                    var key = $"{file.Name}|{file.Length}|{file.LastWriteTimeUtc.Ticks}";
                    var digest = SHA256.HashData(Encoding.UTF8.GetBytes(key));
                    return ("local-" + Convert.ToHexString(digest.AsSpan(0, 12)), file);
                }
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException) { }
        return default;
    }

    internal static async Task<AlbumArt?> GetAsync(string dir, string id, MediaMonitor media, ControlDeck deck, CancellationToken ct)
    {
        if (id.Length is < 1 or > 30) return null;
        await Gate.WaitAsync(ct);
        try
        {
            var shown = deck.EffectiveMedia(media.Snapshot());
            var (_, title, artist) = Music66.CurrentTrack(shown);
            var source = Select(dir, shown, title, artist);
            if (source.Id != id) return null;
            if (_last.Id == id) return _last.Art;
            byte[] bytes;
            if (source.Local is { } file)
            {
                await using var stream = file.OpenRead();
                if (stream.Length is < 16 or > MaxInput) return null;
                bytes = new byte[stream.Length];
                await stream.ReadExactlyAsync(bytes, ct);
            }
            else
            {
                // The artwork cache may have moved ahead of the published session.
                if (shown == null || media.MusicArt(shown.ArtId) is not { } art) return null;
                bytes = art.Bytes;
            }
            var converted = await Task.Run(() => Thumbnail(bytes), ct);
            var now = deck.EffectiveMedia(media.Snapshot());
            var (_, newTitle, newArtist) = Music66.CurrentTrack(now);
            if (newTitle != title || newArtist != artist || Id(dir, now, newTitle, newArtist) != id) return null;
            _last = (id, converted);
            return converted;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { return null; }
        finally { Gate.Release(); }
    }

    internal static AlbumArt? Thumbnail(byte[] data)
    {
        if (data.Length is < 16 or > MaxInput || !(data is [0xFF, 0xD8, 0xFF, ..]
            or [0x89, 0x50, 0x4E, 0x47, 13, 10, 26, 10, ..])) return null;
        try
        {
            using var input = new MemoryStream(data, writable: false);
            using var image = Image.FromStream(input, useEmbeddedColorManagement: false, validateImageData: false);
            if (image.Width is < 1 or > 4096 || image.Height is < 1 or > 4096) return null;
            int crop = Math.Min(image.Width, image.Height);
            int side = Math.Min(crop, Side);
            using var bitmap = new Bitmap(side, side, PixelFormat.Format24bppRgb);
            using (var g = Graphics.FromImage(bitmap))
            {
                g.InterpolationMode = InterpolationMode.HighQualityBilinear;
                g.DrawImage(image, new Rectangle(0, 0, side, side),
                    (image.Width - crop) / 2, (image.Height - crop) / 2, crop, crop, GraphicsUnit.Pixel);
            }
            using var output = new MemoryStream();
            bitmap.Save(output, ImageFormat.Jpeg);
            return output.Length <= 256 * 1024 ? new AlbumArt(output.ToArray(), "image/jpeg") : null;
        }
        catch (Exception ex) when (ex is ArgumentException or OutOfMemoryException
            or System.Runtime.InteropServices.ExternalException) { return null; }
    }
}
