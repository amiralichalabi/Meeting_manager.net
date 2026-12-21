using System.Text.Json.Serialization;
using MeetingManager.Core;
using MeetingManager.Data;

namespace MeetingManager.Api;

public sealed class EmailSendIn
{
    [JsonPropertyName("to")]
    public string To { get; set; } = "";

    [JsonPropertyName("subject")]
    public string Subject { get; set; } = "";

    [JsonPropertyName("body")]
    public string Body { get; set; } = "";
}

public static class EmailApi
{
    public static void Map(WebApplication app)
    {
        app.MapGet("/api/email/status", (HttpContext c, AppDb db) =>
        {
            Security.Current(c, db);
            return Http.Ok(new
            {
                enabled = EmailService.Config.Enabled,
                host = EmailService.Config.Host,
                port = EmailService.Config.Port,
                from = EmailService.Config.FromEmail
            });
        });

        app.MapPost("/api/email/send", async (HttpContext c, AppDb db) =>
        {
            Security.Current(c, db);
            var req = await Http.Body<EmailSendIn>(c);
            var (ok, msg) = await EmailService.SendAsync(req.To, req.Subject, req.Body);
            if (!ok) throw new ApiException(400, msg);
            return Http.Ok(new { sent = true, message = msg });
        });
    }
}