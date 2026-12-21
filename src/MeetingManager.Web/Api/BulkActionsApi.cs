using System.Text.Json.Serialization;
using MeetingManager.Core;
using MeetingManager.Data;

namespace MeetingManager.Api;

public sealed class BulkStatusIn
{
    [JsonPropertyName("ids")]
    public List<int> Ids { get; set; } = new();

    [JsonPropertyName("status")]
    public string Status { get; set; } = "";

    [JsonPropertyName("progress")]
    public int? Progress { get; set; }
}

public static class BulkActionsApi
{
    public static void Map(WebApplication app)
    {
        app.MapPost("/api/actions/bulk-status", async (HttpContext c, AppDb db) =>
        {
            var u = Security.Current(c, db);
            Security.Require(c, db, "actions.manage");

            var body = await Http.Body<BulkStatusIn>(c);
            var ids = (body.Ids ?? new()).Where(i => i > 0).Distinct().ToList();
            if (ids.Count == 0) throw new ApiException(400, "هیچ اقدامی انتخاب نشده است.");

            var status = (body.Status ?? "").Trim().Replace("انجام\u200cشده", "انجام شده");
            if (status is "Done" or "done" or "Closed") status = "انجام شده";
            if (status == "") throw new ApiException(400, "وضعیت جدید مشخص نشده است.");

            var items = db.Actions
                .Where(a => ids.Contains(a.Id) && a.DeletedAt == null)
                .ToList()
                .Where(a => Security.ActionAllowed(db, u, a))
                .ToList();

            var isDone = status is "انجام‌شده" or "انجام شده" or "Done" or "done" or "Closed";
            var now = Clock.Now();
            foreach (var a in items)
            {
                a.Status = status;
                if (body.Progress.HasValue) a.Progress = Math.Clamp(body.Progress.Value, 0, 100);
                else if (isDone) a.Progress = 100;
                a.UpdatedAt = now;
            }
            db.SaveChanges();
            return Http.Ok(new { updated = items.Count, status });
        });
    }
}