using System.Net;
using Microsoft.EntityFrameworkCore;
using SkiaSharp;

namespace Store.Tests;

[Collection("api")]
public sealed class MediaTests(ApiFactory f)
{
    private static byte[] Image(int width, int height, SKEncodedImageFormat format)
    {
        using var bitmap = new SKBitmap(width, height);
        bitmap.Erase(new SKColor(0x1A, 0x1F, 0x27));
        using var image = SKImage.FromBitmap(bitmap);
        return image.Encode(format, 90).ToArray();
    }

    private async Task<Client> Login(string email, string password)
    {
        var client = new Client(f);
        (await client.Post("/api/v1/auth/login", new { email, password })).AssertStatus(HttpStatusCode.OK);
        return client;
    }

    private Task<Client> Staff() => Login("staff@test.local", "test-staff-password");

    [Fact]
    public async Task Staff_upload_a_png_and_it_is_served_back_as_webp()
    {
        var client = await Staff();
        var reply = await client.PostFile("/api/v1/admin/uploads", "watch.png", Image(300, 200, SKEncodedImageFormat.Png), "image/png");
        reply.AssertStatus(HttpStatusCode.Created);
        Assert.Equal(300, reply["width"].GetInt32());
        Assert.Equal(200, reply["height"].GetInt32());
        var url = reply["url"].GetString()!;
        Assert.Matches(@"^/media/[0-9a-f-]{36}\.webp$", url);

        var id = Guid.Parse(url["/media/".Length..^".webp".Length]);
        var asset = await f.Db(db => db.MediaAssets.AsNoTracking().FirstAsync(a => a.Id == id));
        Assert.Equal((300, 200), (asset.Width, asset.Height));
        Assert.Equal(1, await f.Db(db => db.AuditLog.CountAsync(a => a.Action == "media.upload" && a.EntityId == id.ToString())));

        var served = await new Client(f, csrf: false).Get(url);
        served.Raw.EnsureSuccessStatusCode();
        Assert.Equal("image/webp", served.Raw.Content.Headers.ContentType?.MediaType);
        Assert.Equal("public, max-age=31536000, immutable", served.Raw.Headers.CacheControl?.ToString());
        Assert.Equal("nosniff", served.Raw.Headers.GetValues("X-Content-Type-Options").Single());
        var body = await served.Raw.Content.ReadAsByteArrayAsync();
        Assert.Equal("RIFF", System.Text.Encoding.ASCII.GetString(body, 0, 4));
        Assert.Equal("WEBP", System.Text.Encoding.ASCII.GetString(body, 8, 4));
        Assert.Equal(asset.Bytes, body.Length);
    }

    [Fact]
    public async Task Jpeg_and_webp_are_accepted_and_the_long_edge_is_capped_at_2400()
    {
        var client = await Staff();
        var jpeg = await client.PostFile("/api/v1/admin/uploads", "a.jpg", Image(4800, 1200, SKEncodedImageFormat.Jpeg), "image/jpeg");
        jpeg.AssertStatus(HttpStatusCode.Created);
        Assert.Equal(2400, jpeg["width"].GetInt32());
        Assert.Equal(600, jpeg["height"].GetInt32());
        (await client.PostFile("/api/v1/admin/uploads", "a.webp", Image(64, 64, SKEncodedImageFormat.Webp), "image/webp")).AssertStatus(HttpStatusCode.Created);
    }

    [Fact]
    public async Task A_text_file_renamed_png_is_unsupported_media()
    {
        var client = await Staff();
        (await client.PostFile("/api/v1/admin/uploads", "fake.png", System.Text.Encoding.UTF8.GetBytes("this is plainly not an image at all"), "image/png"))
            .AssertProblem(HttpStatusCode.UnsupportedMediaType, "unsupported_media");
        // valid magic bytes but no decodable body
        var truncated = Image(100, 100, SKEncodedImageFormat.Png).Take(20).ToArray();
        (await client.PostFile("/api/v1/admin/uploads", "cut.png", truncated, "image/png")).AssertProblem(HttpStatusCode.UnsupportedMediaType, "unsupported_media");
    }

    [Fact]
    public async Task Oversize_files_and_dimensions_are_payload_too_large()
    {
        var client = await Staff();
        (await client.PostFile("/api/v1/admin/uploads", "big.png", new byte[8 * 1024 * 1024 + 1], "image/png")).AssertProblem(HttpStatusCode.RequestEntityTooLarge, "payload_too_large");
        (await client.PostFile("/api/v1/admin/uploads", "wide.png", Image(6001, 10, SKEncodedImageFormat.Png), "image/png")).AssertProblem(HttpStatusCode.RequestEntityTooLarge, "payload_too_large");
    }

    [Fact]
    public async Task Uploads_need_staff_or_admin()
    {
        var png = Image(10, 10, SKEncodedImageFormat.Png);
        (await new Client(f).PostFile("/api/v1/admin/uploads", "a.png", png, "image/png")).AssertProblem(HttpStatusCode.Unauthorized, "unauthorized");
        var (customer, _, _) = await Kit.SignedIn(f);
        (await customer.PostFile("/api/v1/admin/uploads", "a.png", png, "image/png")).AssertProblem(HttpStatusCode.Forbidden, "forbidden");
        var admin = await Login("admin@test.local", "test-admin-password");
        (await admin.PostFile("/api/v1/admin/uploads", "a.png", png, "image/png")).AssertStatus(HttpStatusCode.Created);
    }

    [Theory]
    [InlineData("/media/not-a-guid.webp")]
    [InlineData("/media/00000000-0000-0000-0000-000000000000.webp")]
    [InlineData("/media/..%2F..%2Fetc%2Fpasswd")]
    [InlineData("/media/0198a1b2-c3d4-7e5f-8a6b-7c8d9e0f1a2b.png")]
    public async Task Unknown_or_malformed_media_names_are_404(string url)
    {
        (await new Client(f, csrf: false).Get(url)).AssertProblem(HttpStatusCode.NotFound, "not_found");
    }
}
