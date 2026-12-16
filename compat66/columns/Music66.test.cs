    // Compiled only into the offline Agent test harness. No listeners, players or network.
    {
        var qq = new MediaSnapshot(Music66.Name, "Song", "Artist", "Album", true, 0, 184500, 8, false);
        var location = Path.Combine("build", "offline-qq-no-art");
        Expect(MusicCover66.Id(location, qq, "Song", "Artist") == "8" &&
            MusicCover66.Id(location, qq with { App="Edge" }, "Song", "Artist") == null &&
            MusicCover66.Id(location, qq, "Other", "Artist") == null, "cover only for the current QQ track");
        Expect(MusicCover66.Thumbnail(new byte[32]) == null &&
            MusicCover66.Thumbnail(new byte[8 * 1024 * 1024 + 1]) == null, "reject invalid or oversized art");
        using var imageStream = new MemoryStream();
        using (var bmp = new System.Drawing.Bitmap(888,602)) bmp.Save(imageStream,System.Drawing.Imaging.ImageFormat.Png);
        var art66 = MusicCover66.Thumbnail(imageStream.ToArray());
        Expect(art66 is { Mime:"image/jpeg", Bytes.Length:<=262144 }, "compact cover");
        using (var thumb=System.Drawing.Image.FromStream(new MemoryStream(art66!.Bytes)))
            Expect(thumb.Width==448 && thumb.Height==448, "448px square JPEG");
        var match66=typeof(Music66).GetMethod("Match",System.Reflection.BindingFlags.NonPublic|System.Reflection.BindingFlags.Static)!;
        string Pick66(string who, int secs) {
            var song=Activator.CreateInstance(match66.GetParameters()[1].ParameterType,"180度",who,secs);
            var matches=JsonSerializer.SerializeToElement(new[]{
                new {trackName="180度", artistName="Other", duration=304, syncedLyrics="badArtist"},
                new {trackName="180度", artistName="Sun Yanzi", duration=300, syncedLyrics="badVersion"},
                new {trackName="180度", artistName="Stefanie Sun", duration=304, syncedLyrics="correct"}
            });
            var picked=JsonSerializer.SerializeToElement(match66.Invoke(null,[matches,song]));
            return picked.GetProperty("Text").GetString() ?? "";
        }
        Expect(Pick66("孙燕姿",304)=="correct" && Pick66("孙燕姿",0)=="" && Pick66("Unknown",304)=="" &&
            Pick66("Stefanie Sun",304)=="correct","strict artist aliases, duration and alternate recordings");
    }
