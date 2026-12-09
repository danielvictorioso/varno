using Microsoft.EntityFrameworkCore;
using SkiaSharp;
using Store.Api.Data;
using Store.Api.Domain;
using Store.Api.Infrastructure;

namespace Store.Api.Features.Media;

public sealed record UploadResultDto(string Url, int Width, int Height);

public interface IMediaService
{
    Task<UploadResultDto> UploadAsync(IFormFile file, Guid uploadedBy, CancellationToken ct);

    /// <summary>The stored file for a strict <c>&lt;uuid&gt;.webp</c> name, or null; the name never becomes a path.</summary>
    string? Resolve(string fileName);
}

public sealed class MediaService(StoreDbContext db, IAuditLog audit, IConfiguration config) : IMediaService
{
    public const int MaxBytes = 8 * 1024 * 1024;
    public const int MaxSide = 6000;
    public const int LongEdge = 2400;
    public const int Quality = 88;

    private string Root => Path.GetFullPath(config["Media:Root"] is { Length: > 0 } root ? root : "/app/media");

    public async Task<UploadResultDto> UploadAsync(IFormFile file, Guid uploadedBy, CancellationToken ct)
    {
        if (file.Length > MaxBytes)
        {
            throw new ApiException(ProblemCodes.PayloadTooLarge, "The image is larger than 8 MB.");
        }

        byte[] bytes;
        await using (var input = file.OpenReadStream())
        {
            using var buffer = new MemoryStream();
            await input.CopyToAsync(buffer, ct);
            bytes = buffer.ToArray();
        }

        if (bytes.Length > MaxBytes)
        {
            throw new ApiException(ProblemCodes.PayloadTooLarge, "The image is larger than 8 MB.");
        }

        var (webp, width, height) = Convert(bytes);

        var id = Guid.CreateVersion7();
        Directory.CreateDirectory(Root);
        var path = Path.Combine(Root, $"{id}.webp");
        await File.WriteAllBytesAsync(path, webp, ct);
        try
        {
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            db.MediaAssets.Add(new MediaAsset { Id = id, Width = width, Height = height, Bytes = webp.Length, UploadedBy = uploadedBy });
            await db.SaveChangesAsync(ct);
            await audit.WriteAsync("media.upload", "media", id.ToString(), $"Uploaded image {id}.webp ({width}x{height}, {webp.Length} bytes)", null, ct);
            await tx.CommitAsync(ct);
        }
        catch
        {
            File.Delete(path);
            throw;
        }

        return new UploadResultDto($"/media/{id}.webp", width, height);
    }

    public string? Resolve(string fileName)
    {
        if (fileName.Length != 41 || !fileName.EndsWith(".webp", StringComparison.Ordinal) || !Guid.TryParseExact(fileName[..36], "D", out var id))
        {
            return null;
        }

        var path = Path.Combine(Root, $"{id}.webp");
        return File.Exists(path) ? path : null;
    }

    private static (byte[] Webp, int Width, int Height) Convert(byte[] bytes)
    {
        if (!HasImageMagic(bytes))
        {
            throw Unsupported();
        }

        using var codec = SKCodec.Create(new MemoryStream(bytes));
        if (codec is null || codec.EncodedFormat is not (SKEncodedImageFormat.Jpeg or SKEncodedImageFormat.Png or SKEncodedImageFormat.Webp))
        {
            throw Unsupported();
        }

        // The header size is checked before decoding, so a small file cannot inflate into a huge bitmap.
        var info = codec.Info;
        if (info.Width < 1 || info.Height < 1)
        {
            throw Unsupported();
        }

        if (info.Width > MaxSide || info.Height > MaxSide)
        {
            throw new ApiException(ProblemCodes.PayloadTooLarge, $"The image is larger than {MaxSide} px on a side.");
        }

        var origin = codec.EncodedOrigin;
        using var decoded = SKBitmap.Decode(codec) ?? throw Unsupported();
        using var oriented = Orient(decoded, origin);

        var scale = Math.Min(1d, LongEdge / (double)Math.Max(oriented.Width, oriented.Height));
        var width = Math.Max(1, (int)Math.Round(oriented.Width * scale));
        var height = Math.Max(1, (int)Math.Round(oriented.Height * scale));
        using var sized = scale < 1d ? oriented.Resize(new SKImageInfo(width, height, oriented.ColorType, oriented.AlphaType), new SKSamplingOptions(SKCubicResampler.Mitchell)) : null;
        using var image = SKImage.FromBitmap(sized ?? oriented);
        using var data = image.Encode(SKEncodedImageFormat.Webp, Quality) ?? throw Unsupported();
        return (data.ToArray(), image.Width, image.Height);
    }

    private static ApiException Unsupported() => new(ProblemCodes.UnsupportedMedia, "Upload a JPEG, PNG or WebP image.");

    private static bool HasImageMagic(byte[] b) =>
        b.Length >= 12 && (
            (b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF)
            || (b[0] == 0x89 && b[1] == 0x50 && b[2] == 0x4E && b[3] == 0x47 && b[4] == 0x0D && b[5] == 0x0A && b[6] == 0x1A && b[7] == 0x0A)
            || (b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F' && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P'));

    /// <summary>Applies the EXIF orientation, since the re-encode drops the tag.</summary>
    private static SKBitmap Orient(SKBitmap src, SKEncodedOrigin origin)
    {
        float w = src.Width, h = src.Height;
        SKMatrix? m = origin switch
        {
            SKEncodedOrigin.TopRight => new SKMatrix(-1, 0, w, 0, 1, 0, 0, 0, 1),
            SKEncodedOrigin.BottomRight => new SKMatrix(-1, 0, w, 0, -1, h, 0, 0, 1),
            SKEncodedOrigin.BottomLeft => new SKMatrix(1, 0, 0, 0, -1, h, 0, 0, 1),
            SKEncodedOrigin.LeftTop => new SKMatrix(0, 1, 0, 1, 0, 0, 0, 0, 1),
            SKEncodedOrigin.RightTop => new SKMatrix(0, -1, h, 1, 0, 0, 0, 0, 1),
            SKEncodedOrigin.RightBottom => new SKMatrix(0, -1, h, -1, 0, w, 0, 0, 1),
            SKEncodedOrigin.LeftBottom => new SKMatrix(0, 1, 0, -1, 0, w, 0, 0, 1),
            _ => null,
        };
        if (m is null)
        {
            return src.Copy();
        }

        var swap = origin >= SKEncodedOrigin.LeftTop;
        var dst = new SKBitmap(swap ? src.Height : src.Width, swap ? src.Width : src.Height, src.ColorType, src.AlphaType);
        using var canvas = new SKCanvas(dst);
        canvas.SetMatrix(m.Value);
        canvas.DrawBitmap(src, 0, 0);
        return dst;
    }
}
