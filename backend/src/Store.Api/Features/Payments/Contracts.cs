namespace Store.Api.Features.Payments;

public sealed record FakePayRequest(string? AccessToken, string? CardNumber);

public sealed record PaymentConfigDto(string Provider, string? PublishableKey);
