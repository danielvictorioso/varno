using System.Globalization;
using System.Net;
using System.Text;
using System.Text.Json;

namespace Store.Api.Infrastructure.Email;

public sealed record RenderedEmail(string Subject, string Html, string Text);

/// <summary>The ten transactional templates: 600 px, inline CSS, brand tokens of section 7.2, plus a plain-text part. No tracking pixels.</summary>
public static class EmailTemplates
{
    private const string Ground = "#F2F3F1";
    private const string Ink = "#151B26";
    private const string Muted = "#5A6270";
    private const string Rule = "#D5D8D4";
    private const string Signal = "#E4571E";
    private const string Font = "Archivo, 'Helvetica Neue', Helvetica, Arial, sans-serif";

    private sealed record Body(string Subject, string Heading, string[] Paragraphs, (string Label, string Value)[] Facts, (string Text, string Url)? Cta, string? Footnote);

    public static RenderedEmail Render(string template, JsonElement payload, string origin)
    {
        var site = origin.TrimEnd('/');
        var body = template switch
        {
            EmailTemplateNames.OrderPlaced => OrderPlaced(payload, site),
            EmailTemplateNames.OrderShipped => OrderShipped(payload, site),
            EmailTemplateNames.OrderDelivered => OrderDelivered(payload, site),
            EmailTemplateNames.ReturnRequested => ReturnRequested(payload, site),
            EmailTemplateNames.ReturnUpdate => ReturnUpdate(payload, site),
            EmailTemplateNames.RefundIssued => RefundIssued(payload, site),
            EmailTemplateNames.EmailChangeConfirm => EmailChangeConfirm(payload, site),
            EmailTemplateNames.EmailChangeNotice => EmailChangeNotice(payload, site),
            EmailTemplateNames.PasswordChanged => PasswordChanged(site),
            EmailTemplateNames.AccountDeleted => AccountDeleted(site),
            _ => throw new ArgumentException($"Unknown email template '{template}'.", nameof(template)),
        };
        return new RenderedEmail(body.Subject, Html(body, site), Text(body));
    }

    public static string Money(int cents) =>
        (cents < 0 ? "-" : string.Empty) + "$" + (Math.Abs(cents) / 100m).ToString("N2", CultureInfo.InvariantCulture);

    private static string Str(JsonElement p, string name) =>
        p.ValueKind == JsonValueKind.Object && p.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() ?? string.Empty : string.Empty;

    private static int Int(JsonElement p, string name) =>
        p.ValueKind == JsonValueKind.Object && p.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number ? v.GetInt32() : 0;

    private static string OrderUrl(string site, JsonElement p)
    {
        var url = $"{site}/orders/{Uri.EscapeDataString(Str(p, "number"))}";
        var token = Str(p, "accessToken");
        return token.Length > 0 ? $"{url}?t={Uri.EscapeDataString(token)}" : url;
    }

    private static Body OrderPlaced(JsonElement p, string site)
    {
        var number = Str(p, "number");
        var lines = new List<(string, string)>();
        if (p.TryGetProperty("items", out var items) && items.ValueKind == JsonValueKind.Array)
        {
            foreach (var i in items.EnumerateArray())
            {
                var variant = Str(i, "variant");
                var name = Str(i, "name") + (variant.Length > 0 ? $" - {variant}" : string.Empty);
                lines.Add(($"{Int(i, "quantity")} x {name}", Money(Int(i, "unitPriceCents") * Int(i, "quantity"))));
            }
        }

        lines.Add(("Total", Money(Int(p, "totalCents"))));
        return new Body($"Order {number} confirmed", "Thank you. Your order is confirmed.",
            [$"We received your payment for order {number} and are preparing it now. You will get another email when it ships."],
            [.. lines], ("View your order", OrderUrl(site, p)), null);
    }

    private static Body OrderShipped(JsonElement p, string site)
    {
        var number = Str(p, "number");
        var facts = new List<(string, string)> { ("Carrier", Str(p, "carrier").ToUpperInvariant()), ("Tracking", Str(p, "trackingNumber")) };
        if (Str(p, "estimatedDelivery") is { Length: > 0 } eta)
        {
            facts.Add(("Estimated delivery", eta));
        }

        var url = Str(p, "trackingUrl");
        return new Body($"Order {number} has shipped", "Your order is on its way.",
            [$"Order {number} left our workshop and is with the carrier."], [.. facts],
            ("Track your parcel", url.Length > 0 ? url : $"{site}/orders/{Uri.EscapeDataString(number)}"), null);
    }

    private static Body OrderDelivered(JsonElement p, string site)
    {
        var number = Str(p, "number");
        return new Body($"Order {number} was delivered", "Your order has arrived.",
            [$"The carrier marked order {number} as delivered. If anything is not right, you can start a return from your order page."], [],
            ("View your order", $"{site}/orders/{Uri.EscapeDataString(number)}"), null);
    }

    private static Body ReturnRequested(JsonElement p, string site) =>
        new($"We have your return request {Str(p, "returnNumber")}", "We have your return request.",
            [$"Return {Str(p, "returnNumber")} for order {Str(p, "orderNumber")} is with our team. We will review it and email you the decision."], [],
            ("View your return", $"{site}/account/returns/{Uri.EscapeDataString(Str(p, "returnNumber"))}"), null);

    private static Body ReturnUpdate(JsonElement p, string site)
    {
        var status = Str(p, "status");
        var note = Str(p, "resolutionNote");
        var paragraphs = new List<string> { $"Return {Str(p, "returnNumber")} for order {Str(p, "orderNumber")} is now {status}." };
        if (note.Length > 0)
        {
            paragraphs.Add($"Note from our team: {note}");
        }

        return new Body($"Return {Str(p, "returnNumber")} {status}", $"Your return is {status}.", [.. paragraphs], [],
            ("View your return", $"{site}/account/returns/{Uri.EscapeDataString(Str(p, "returnNumber"))}"), null);
    }

    private static Body RefundIssued(JsonElement p, string site) =>
        new($"Refund for order {Str(p, "orderNumber")}", "Your refund is on its way.",
            [$"We refunded {Money(Int(p, "amountCents"))} for order {Str(p, "orderNumber")}.",
             "The money goes back to the original payment method. It can take 5 to 10 business days to appear on your statement."],
            [("Order", Str(p, "orderNumber")), ("Refund amount", Money(Int(p, "amountCents")))],
            ("View your order", $"{site}/orders/{Uri.EscapeDataString(Str(p, "orderNumber"))}"), null);

    private static Body EmailChangeConfirm(JsonElement p, string site)
    {
        var url = $"{site}/account/confirm-email?userId={Uri.EscapeDataString(Str(p, "userId"))}&newEmail={Uri.EscapeDataString(Str(p, "newEmail"))}&token={Uri.EscapeDataString(Str(p, "token"))}";
        return new Body("Confirm your new email", "Confirm your new email address.",
            ["Use the button below to make this address the one on your Varno account. If you did not ask for this, ignore this email and nothing changes."], [],
            ("Confirm email", url), null);
    }

    private static Body EmailChangeNotice(JsonElement p, string site) =>
        new("Your Varno email is changing", "Someone asked to change your email.",
            [$"A request was made to change the email on your account to {Str(p, "newEmail")}. Nothing changes until that address is confirmed.",
             "If this was not you, change your password now."], [], ("Open your account", $"{site}/account"), null);

    private static Body PasswordChanged(string site) =>
        new("Your password was changed", "Your password was changed.",
            ["Your Varno password was just changed and every other session was signed out. If this was not you, reset it now and contact us."], [],
            ("Open your account", $"{site}/account"), null);

    private static Body AccountDeleted(string site) =>
        new("Your account was deleted", "Your account is deleted.",
            ["Your Varno account and saved details were removed. Past orders stay on file for our records. Thank you for being a customer."], [], null,
            $"You are always welcome back at {site}.");

    private static string H(string value) => WebUtility.HtmlEncode(value);

    private static string Html(Body b, string site)
    {
        var sb = new StringBuilder();
        sb.Append($"<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width\"><title>{H(b.Subject)}</title></head>");
        sb.Append($"<body style=\"margin:0;padding:0;background:{Ground};\">");
        sb.Append($"<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"background:{Ground};\"><tr><td align=\"center\" style=\"padding:24px 12px;\">");
        sb.Append($"<table role=\"presentation\" width=\"600\" cellpadding=\"0\" cellspacing=\"0\" style=\"width:100%;max-width:600px;background:{Ground};font-family:{Font};color:{Ink};\">");
        sb.Append($"<tr><td style=\"padding:0 0 20px 0;font-size:20px;font-weight:700;letter-spacing:0.18em;color:{Ink};\">VARNO</td></tr>");
        sb.Append($"<tr><td style=\"border-top:2px solid {Signal};font-size:0;line-height:0;height:0;\">&nbsp;</td></tr>");
        sb.Append($"<tr><td style=\"padding:28px 0 8px 0;font-size:26px;line-height:32px;font-weight:700;color:{Ink};\">{H(b.Heading)}</td></tr>");
        foreach (var para in b.Paragraphs)
        {
            sb.Append($"<tr><td style=\"padding:8px 0;font-size:16px;line-height:24px;color:{Ink};\">{H(para)}</td></tr>");
        }

        if (b.Facts.Length > 0)
        {
            sb.Append("<tr><td style=\"padding:16px 0 8px 0;\"><table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\">");
            foreach (var (label, value) in b.Facts)
            {
                sb.Append($"<tr><td style=\"padding:10px 0;border-top:1px solid {Rule};font-size:14px;color:{Muted};\">{H(label)}</td>");
                sb.Append($"<td align=\"right\" style=\"padding:10px 0;border-top:1px solid {Rule};font-size:14px;color:{Ink};\">{H(value)}</td></tr>");
            }

            sb.Append($"<tr><td colspan=\"2\" style=\"border-top:1px solid {Rule};font-size:0;line-height:0;height:0;\">&nbsp;</td></tr></table></td></tr>");
        }

        if (b.Cta is { } cta)
        {
            sb.Append($"<tr><td style=\"padding:20px 0 8px 0;\"><a href=\"{H(cta.Url)}\" style=\"display:inline-block;background:{Ink};color:{Ground};font-family:{Font};font-size:15px;font-weight:600;text-decoration:none;padding:13px 22px;\">{H(cta.Text)}</a></td></tr>");
        }

        if (b.Footnote is not null)
        {
            sb.Append($"<tr><td style=\"padding:8px 0;font-size:14px;line-height:20px;color:{Muted};\">{H(b.Footnote)}</td></tr>");
        }

        sb.Append($"<tr><td style=\"padding:28px 0 0 0;font-size:12px;line-height:18px;color:{Muted};\">Varno - <a href=\"{H(site)}\" style=\"color:{Muted};\">{H(site)}</a><br>You are receiving this because of activity on your Varno account or order.</td></tr>");
        sb.Append("</table></td></tr></table></body></html>");
        return sb.ToString();
    }

    private static string Text(Body b)
    {
        var sb = new StringBuilder();
        sb.AppendLine("VARNO").AppendLine().AppendLine(b.Heading).AppendLine();
        foreach (var para in b.Paragraphs)
        {
            sb.AppendLine(para).AppendLine();
        }

        foreach (var (label, value) in b.Facts)
        {
            sb.AppendLine($"{label}: {value}");
        }

        if (b.Facts.Length > 0)
        {
            sb.AppendLine();
        }

        if (b.Cta is { } cta)
        {
            sb.AppendLine($"{cta.Text}: {cta.Url}").AppendLine();
        }

        if (b.Footnote is not null)
        {
            sb.AppendLine(b.Footnote);
        }

        return sb.ToString().TrimEnd() + "\n";
    }
}
