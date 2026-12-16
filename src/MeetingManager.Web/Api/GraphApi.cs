using System.Text;
using MeetingManager.Core;
using MeetingManager.Data;

namespace MeetingManager.Api;

public static class GraphApi
{
    public static void Map(WebApplication app)
    {
        app.MapGet("/api/graph", (HttpContext c, AppDb db) =>
        {
            var u = Security.Current(c, db);
            return Http.Ok(KnowledgeGraph.Build(db, u));
        });

        app.MapGet("/api/graph/cypher", (HttpContext c, AppDb db) =>
        {
            var u = Security.Current(c, db);
            var g = KnowledgeGraph.Build(db, u);
            var cypher = KnowledgeGraph.ToCypher(g);
            return Results.File(Encoding.UTF8.GetBytes(cypher), "text/plain; charset=utf-8", "meeting_knowledge_graph.cypher");
        });
    }
}