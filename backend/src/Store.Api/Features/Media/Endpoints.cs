using System.Security.Claims;
using Microsoft.AspNetCore.Http.Features;
using Store.Api.Infrastructure;

namespace Store.Api.Features.Media;

public static class MediaEndpoints
{
    public static IEndpointRouteBuilder MapMedia(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/v1/admin/uploads", Upload).RequireAuthorization(Policies.StaffOrAdmin);
        app.MapGet("/media/{file}", Serve);
        return app;
    }

    private static async Task<IResult> Upload(HttpContext http, IMediaService media, CancellationToken ct)
    {
        // 8 MB of image plus the multipart framing; larger bodies are refused by Kestrel with 413.
        var limit = http.Features.Get<IHttpMaxRequestBodySizeFeature>();
        if (limit is { IsReadOnly: false })
        {
            limit.MaxRequestBodySize = MediaService.MaxBytes + 512 * 1024;
        }

        if (!http.Request.HasFormContentType)
        {
            throw new ApiException(ProblemCodes.UnsupportedMedia, "Send the image as multipart/form-data in the file field.");
        }

        var form = await http.Request.ReadFormAsync(ct);
        var file = form.Files["file"] ?? throw new ApiException(ProblemCodes.ValidationFailed, "The file field is required.", [new ProblemError("file", "is required")]);
        var uploader = Guid.Parse(http.User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        return Results.Json(await media.UploadAsync(file, uploader, ct), statusCode: StatusCodes.Status201Created);
    }

    private static IResult Serve(string file, HttpContext http, IMediaService media)
    {
        var path = media.Resolve(file);
        if (path is null)
        {
            return new ApiProblem(ProblemCodes.NotFound);
        }

        http.Response.Headers.CacheControl = "public, max-age=31536000, immutable";
        http.Response.Headers.XContentTypeOptions = "nosniff";
        return Results.File(path, "image/webp");
    }
}
