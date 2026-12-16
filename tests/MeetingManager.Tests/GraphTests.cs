using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using MeetingManager.Core;
using MeetingManager.Data;
using Xunit;

namespace MeetingManager.Tests;

public class GraphFixture : IDisposable
{
    readonly string? _oldEnv;
    public string Dir { get; }
    public WebApplicationFactory<Program> Factory { get; }
    public HttpClient Client { get; }

    public GraphFixture()
    {
        _oldEnv = Environment.GetEnvironmentVariable("MEETING_MANAGER_DATA_DIR");
        Dir = Path.Combine(Path.GetTempPath(), "mm_kg_" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(Dir);
        Environment.SetEnvironmentVariable("MEETING_MANAGER_DATA_DIR", Dir);
        Factory = new WebApplicationFactory<Program>();
        Client = Factory.CreateClient();
    }

    public void Dispose()
    {
        Client.Dispose();
        Factory.Dispose();
        Environment.SetEnvironmentVariable("MEETING_MANAGER_DATA_DIR", _oldEnv);
    }
}

[CollectionDefinition("graph", DisableParallelization = true)]
public class GraphCollection { }

[Collection("graph")]
public class GraphTests : IClassFixture<GraphFixture>
{
    readonly GraphFixture _f;
    public GraphTests(GraphFixture f) => _f = f;

    async Task<string> Login(string username, string password)
    {
        var r = await _f.Client.PostAsJsonAsync("/api/auth/login", new { username, password });
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        using var doc = JsonDocument.Parse(await r.Content.ReadAsStringAsync());
        return doc.RootElement.GetProperty("token").GetString()!;
    }

    [Fact]
    public async Task Graph_Requires_Login_And_Extracts_Relations_And_Cypher()
    {
        Assert.Equal(HttpStatusCode.Unauthorized, (await _f.Client.GetAsync("/api/graph")).StatusCode);

        using (var scope = _f.Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDb>();
            var pInfra = new Project { Name = "Infrastructure" };
            var pIrc = new Project { Name = "IRC" };
            var amir = new Person { Name = "Amir Ekramian" };
            var mina = new Person { Name = "Mina Dadashi" };
            db.Projects.AddRange(pInfra, pIrc);
            db.People.AddRange(amir, mina);
            db.SaveChanges();

            var mtg = new Meeting { Title = "جلسه هم‌افزایی اسپرینت ۱۴", MeetingDate = "1405/08/25", ProjectId = pInfra.Id };
            mtg.Attendees.Add(amir);
            db.Meetings.Add(mtg);
            db.SaveChanges();

            db.Actions.AddRange(
                new ActionItem { Subject = "راه‌اندازی dayabus برای IRC", ProjectId = pInfra.Id, MeetingId = mtg.Id, OwnerId = amir.Id, AssigneeId = amir.Id, Sprint = "Sprint 14", CarriedOverFrom = "Sprint 13", AdoNotes = "همکار: Mina Dadashi" },
                new ActionItem { Subject = "استفاده از local map در IRC", ProjectId = pIrc.Id, Sprint = "Sprint 14" },
                new ActionItem { Subject = "استفاده از local map در Infrastructure", ProjectId = pInfra.Id, Sprint = "Sprint 14" }
            );
            db.SaveChanges();
        }

        var token = await Login("admin", "Admin@123");
        using var req = new HttpRequestMessage(HttpMethod.Get, "/api/graph");
        req.Headers.Add("X-Session-Token", token);
        var resp = await _f.Client.SendAsync(req);
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        var body = await resp.Content.ReadAsStringAsync();

        Assert.Contains("COLLABORATES_WITH", body);
        Assert.Contains("AFFECTS", body);
        Assert.Contains("CARRIED_OVER_FROM", body);
        Assert.Contains("ABOUT_TOPIC", body);
        Assert.Contains("PRODUCED", body);

        using var creq = new HttpRequestMessage(HttpMethod.Get, "/api/graph/cypher");
        creq.Headers.Add("X-Session-Token", token);
        var cresp = await _f.Client.SendAsync(creq);
        Assert.Equal(HttpStatusCode.OK, cresp.StatusCode);
        var cypher = await cresp.Content.ReadAsStringAsync();
        Assert.Contains("MERGE (:Meeting", cypher);
        Assert.Contains("[:AFFECTS]", cypher);
    }
}