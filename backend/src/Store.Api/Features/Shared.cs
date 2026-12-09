using System.Net.Mail;
using System.Security.Cryptography;
using System.Text.Json;
using Store.Api.Infrastructure;

namespace Store.Api.Features;

public sealed record ImageDto(string Url, string Alt, Guid? VariantId);

public sealed record CategoryDto(Guid Id, string Slug, string Name);

public static class Tokens
{
    /// <summary>Random 32 bytes, base64url without padding (43 chars).</summary>
    public static string New() => Base64Url(RandomNumberGenerator.GetBytes(32));

    public static string Base64Url(byte[] bytes) => Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    public static byte[] FromBase64Url(string value)
    {
        var s = value.Replace('-', '+').Replace('_', '/');
        s = s.PadRight(s.Length + (4 - s.Length % 4) % 4, '=');
        return Convert.FromBase64String(s);
    }

    public static bool FixedEquals(string a, string b) =>
        CryptographicOperations.FixedTimeEquals(SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(a)), SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(b)));
}

/// <summary>Collects field errors, then throws validation_failed once.</summary>
public sealed class Validator
{
    private readonly List<ProblemError> _errors = [];

    public Validator Require(bool ok, string field, string message)
    {
        if (!ok)
        {
            _errors.Add(new ProblemError(field, message));
        }

        return this;
    }

    public Validator Text(string? value, string field, int min, int max)
    {
        var length = value?.Trim().Length ?? 0;
        if (min == 1 && length == 0)
        {
            return Require(false, field, "is required");
        }

        if (length > max)
        {
            return Require(false, field, $"must be {max} characters or fewer");
        }

        return Require(length >= min, field, $"must be {min}-{max} characters");
    }

    /// <summary>Rejects CR, LF, tab and every other control character (single-line text).</summary>
    public Validator NoControlChars(string? value, string field) =>
        Require(value is null || !value.Any(char.IsControl), field, "must not contain control characters");

    public Validator Email(string? value, string field = "email")
    {
        var ok = !string.IsNullOrWhiteSpace(value) && value.Length <= 254
                 && MailAddress.TryCreate(value, out var addr) && addr.Address == value && value.Contains('.', StringComparison.Ordinal) && !value.Contains(' ', StringComparison.Ordinal);
        return Require(ok, field, "must be a valid email");
    }

    public void ThrowIfInvalid()
    {
        if (_errors.Count > 0)
        {
            throw new ApiException(ProblemCodes.ValidationFailed, "One or more fields are not valid.", _errors);
        }
    }
}

public static class JsonDocs
{
    public static JsonElement Parse(string json)
    {
        using var doc = JsonDocument.Parse(string.IsNullOrWhiteSpace(json) ? "{}" : json);
        return doc.RootElement.Clone();
    }
}

public sealed record Page<T>(IReadOnlyList<T> Items, string? NextCursor);

public static class Cursor
{
    public static string Encode(params string[] parts) => Tokens.Base64Url(System.Text.Encoding.UTF8.GetBytes(string.Join('|', parts)));

    public static string[] Decode(string cursor, int expected)
    {
        try
        {
            var parts = System.Text.Encoding.UTF8.GetString(Tokens.FromBase64Url(cursor)).Split('|');
            if (parts.Length == expected)
            {
                return parts;
            }
        }
        catch (FormatException)
        {
        }

        throw new ApiException(ProblemCodes.ValidationFailed, "The cursor is not valid.", [new ProblemError("cursor", "is not valid")]);
    }

    public static int Limit(int? limit)
    {
        if (limit is null)
        {
            return 24;
        }

        if (limit < 1 || limit > 48)
        {
            throw new ApiException(ProblemCodes.ValidationFailed, "limit must be 1-48.", [new ProblemError("limit", "must be between 1 and 48")]);
        }

        return limit.Value;
    }
}
