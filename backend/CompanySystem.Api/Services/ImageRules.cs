namespace CompanySystem.Api.Services;

/// <summary>
/// Which pictures are accepted (an item's photo): JPEG, PNG or WebP, up to 2 MB.
/// The kind is read from the file's first bytes, never from its name or from what
/// the browser claimed — so the type we store and send back is always the real one.
/// </summary>
public static class ImageRules
{
    public const long MaxBytes = 2 * 1024 * 1024;

    public record Kind(string Extension, string ContentType);

    private static readonly Kind Jpeg = new(".jpg", "image/jpeg");
    private static readonly Kind Png = new(".png", "image/png");
    private static readonly Kind Webp = new(".webp", "image/webp");

    /// <summary>What kind of picture these bytes are, or null when they're not one we take.</summary>
    public static Kind? Detect(ReadOnlySpan<byte> b)
    {
        if (b.Length >= 3 && b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF) return Jpeg;
        if (b.Length >= 8 && b[..8].SequenceEqual(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A })) return Png;
        if (b.Length >= 12 && b[..4].SequenceEqual("RIFF"u8) && b[8..12].SequenceEqual("WEBP"u8)) return Webp;
        return null;
    }

    /// <summary>The type to send back for a stored file, from the extension we gave it.</summary>
    public static string ContentTypeFor(string storedName) => Path.GetExtension(storedName).ToLowerInvariant() switch
    {
        ".jpg" => Jpeg.ContentType,
        ".png" => Png.ContentType,
        ".webp" => Webp.ContentType,
        _ => "application/octet-stream",
    };
}
