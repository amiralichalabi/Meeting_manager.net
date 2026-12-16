using System.Text;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using MeetingManager.Api;
using MeetingManager.Data;

namespace MeetingManager.Core;

public static class KnowledgeGraph
{
    public sealed record GraphNode(string Id, string Type, string Label, Dictionary<string, object?> Meta);
    public sealed record GraphEdge(string Source, string Target, string Relation, string Label);
    public sealed record GraphPayload(List<GraphNode> Nodes, List<GraphEdge> Edges, Dictionary<string, object> Stats);

    static readonly Regex CollabRx = new(@"همکار(?:ان)?\s*[:：]\s*([^؛;\n\r()]+)", RegexOptions.Compiled);
    static readonly Regex ServerRx = new(@"سرور\s*[\d۰-۹]+(?:\.[\d۰-۹]+)+", RegexOptions.Compiled);
    static readonly Regex TopicRx = new(@"\b(local\s+map|dayabus|gateway|wrapper|elastic|pipeline|پایپ\s*لاین|اساسنامه|گمرک\s*غرب|پیامک|sms|api\s*version)\b", RegexOptions.IgnoreCase | RegexOptions.Compiled);

    static string Norm(string? s) => Regex.Replace((s ?? "").Trim(), @"\s+", " ");

    public static GraphPayload Build(AppDb db, User u)
    {
        var today = Jalali.Today();
        var nodes = new Dictionary<string, GraphNode>(StringComparer.Ordinal);
        var edgeSet = new HashSet<string>(StringComparer.Ordinal);
        var edges = new List<GraphEdge>();

        void AddNode(string id, string type, string label, Dictionary<string, object?>? meta = null)
        {
            if (!nodes.ContainsKey(id))
                nodes[id] = new GraphNode(id, type, label, meta ?? new());
        }

        void AddEdge(string src, string dst, string rel, string label)
        {
            if (src == dst || !nodes.ContainsKey(src) || !nodes.ContainsKey(dst)) return;
            var key = $"{src}|{dst}|{rel}";
            if (edgeSet.Add(key)) edges.Add(new GraphEdge(src, dst, rel, label));
        }

        var canProjects = Security.Has(db, u, "projects.view");
        var canActions = Security.Has(db, u, "actions.view");
        var canMeetings = Security.Has(db, u, "meetings.view");

        var allProjects = canProjects
            ? Views.ProjectQuery(db).Where(p => p.ArchivedAt == null && p.DeletedAt == null).OrderBy(p => p.Id).ToList()
            : new List<Project>();
        var projByName = new Dictionary<string, Project>(StringComparer.OrdinalIgnoreCase);
        foreach (var p in allProjects)
        {
            projByName[p.Name] = p;
            AddNode($"pr:{p.Id}", "project", p.Name, new()
            {
                ["status"] = p.Status,
                ["progress"] = p.Progress,
                ["manager"] = p.Manager?.Name ?? "",
            });
            if (p.Manager != null)
            {
                AddNode($"p:{p.Manager.Id}", "person", p.Manager.Name, new() { ["role"] = p.Manager.Role, ["department"] = p.Manager.Department });
                AddEdge($"p:{p.Manager.Id}", $"pr:{p.Id}", "MANAGES", "مدیر پروژه");
            }
        }

        var allPeople = db.People.Where(p => p.DeletedAt == null).ToList();
        var personByName = new Dictionary<string, Person>(StringComparer.OrdinalIgnoreCase);
        foreach (var p in allPeople) personByName[p.Name] = p;

        string EnsurePerson(Person? p, string? fallbackName = null)
        {
            if (p != null)
            {
                var id = $"p:{p.Id}";
                AddNode(id, "person", p.Name, new() { ["role"] = p.Role, ["department"] = p.Department });
                return id;
            }
            var name = Norm(fallbackName);
            if (name == "") return "";
            if (personByName.TryGetValue(name, out var existing))
                return EnsurePerson(existing);
            var extId = $"px:{name.ToLowerInvariant()}";
            AddNode(extId, "person", name, new() { ["role"] = "ذکرشده در یادداشت" });
            return extId;
        }

        string EnsureSprint(string? sprintName)
        {
            var sp = Norm(sprintName);
            if (sp == "") return "";
            var id = $"sp:{sp}";
            AddNode(id, "sprint", sp, new());
            return id;
        }

        var meetings = new List<Meeting>();
        if (canMeetings)
        {
            var q = db.Meetings.Where(m => m.DeletedAt == null).OrderByDescending(m => m.MeetingDate).ThenByDescending(m => m.Id);
            meetings = Views.LoadMeetings(db, q);
            foreach (var m in meetings)
            {
                var mid = $"m:{m.Id}";
                AddNode(mid, "meeting", m.Title, new()
                {
                    ["date"] = m.MeetingDate,
                    ["time"] = m.Time,
                    ["place"] = m.Place,
                    ["summary"] = m.Summary,
                    ["project"] = m.Project?.Name ?? "",
                });
                if (m.Project != null && canProjects)
                {
                    AddNode($"pr:{m.Project.Id}", "project", m.Project.Name, new() { ["status"] = m.Project.Status, ["progress"] = m.Project.Progress });
                    AddEdge(mid, $"pr:{m.Project.Id}", "BELONGS_TO", "مربوط به پروژه");
                }
                foreach (var att in m.Attendees)
                {
                    var pid = EnsurePerson(att);
                    AddEdge(pid, mid, "ATTENDED", "حضور در جلسه");
                }
            }
        }

        var topicLinks = new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);
        int crossProjectEdges = 0, carriedCount = 0, unassignedCount = 0;

        if (canActions)
        {
            var acts = Views.ActionQuery(db)
                .Where(a => a.ArchivedAt == null && a.DeletedAt == null)
                .OrderByDescending(a => a.Id)
                .ToList()
                .Where(a => Security.ActionAllowed(db, u, a))
                .ToList();

            foreach (var a in acts)
            {
                var aid = $"a:{a.Id}";
                var effStatus = Status.Effective(a, today);
                AddNode(aid, "action", a.Subject, new()
                {
                    ["status"] = effStatus,
                    ["progress"] = a.Progress,
                    ["priority"] = a.Priority,
                    ["sprint"] = a.Sprint,
                    ["carriedOverFrom"] = a.CarriedOverFrom,
                    ["due"] = a.Due,
                    ["adoNotes"] = a.AdoNotes,
                    ["project"] = a.Project?.Name ?? "",
                    ["assignee"] = a.AssigneePerson?.Name ?? a.OwnerPerson?.Name ?? "",
                });

                if (a.Project != null && canProjects)
                {
                    AddNode($"pr:{a.Project.Id}", "project", a.Project.Name, new() { ["status"] = a.Project.Status, ["progress"] = a.Project.Progress });
                    AddEdge(aid, $"pr:{a.Project.Id}", "BELONGS_TO", "پروژه اصلی");
                }

                if (a.MeetingId != null && nodes.ContainsKey($"m:{a.MeetingId}"))
                    AddEdge($"m:{a.MeetingId}", aid, "PRODUCED", "مصوبه جلسه");
                foreach (var lm in a.LinkedMeetings)
                    if (nodes.ContainsKey($"m:{lm.Id}"))
                        AddEdge($"m:{lm.Id}", aid, "PRODUCED", "مرتبط با جلسه");

                var mainPerson = a.AssigneePerson ?? a.OwnerPerson;
                if (mainPerson != null)
                {
                    var pid = EnsurePerson(mainPerson);
                    AddEdge(aid, pid, "ASSIGNED_TO", "مسئول");
                }
                else unassignedCount++;

                foreach (var col in a.Collaborators)
                {
                    var cid = EnsurePerson(col);
                    AddEdge(aid, cid, "COLLABORATES_WITH", "همکار");
                }

                // Parse collaborators from AdoNotes (e.g. "همکار: Mina Dadashi")
                if (!string.IsNullOrWhiteSpace(a.AdoNotes))
                {
                    foreach (Match m in CollabRx.Matches(a.AdoNotes))
                    {
                        foreach (var part in m.Groups[1].Value.Split(new[] { '،', ',', '/', '+' }, StringSplitOptions.RemoveEmptyEntries))
                        {
                            var cid = EnsurePerson(null, part);
                            if (cid != "") AddEdge(aid, cid, "COLLABORATES_WITH", "همکار (یادداشت)");
                        }
                    }
                }

                if (!string.IsNullOrWhiteSpace(a.Sprint))
                {
                    var spId = EnsureSprint(a.Sprint);
                    AddEdge(aid, spId, "IN_SPRINT", "اسپرینت");
                }
                if (!string.IsNullOrWhiteSpace(a.CarriedOverFrom))
                {
                    carriedCount++;
                    var prevSpId = EnsureSprint(a.CarriedOverFrom);
                    AddEdge(aid, prevSpId, "CARRIED_OVER_FROM", "منتقل از اسپرینت");
                }

                // Cross-project dependencies mentioned in Subject or AdoNotes
                var textBlob = $"{a.Subject} {a.AdoNotes} {a.Decision}";
                if (canProjects)
                {
                    foreach (var kv in projByName)
                    {
                        if (a.ProjectId == kv.Value.Id || kv.Key.Length < 3) continue;
                        if (Regex.IsMatch(textBlob, $@"(?<![\p{{L}}\p{{N}}]){Regex.Escape(kv.Key)}(?![\p{{L}}\p{{N}}])", RegexOptions.IgnoreCase))
                        {
                            var before = edges.Count;
                            AddEdge(aid, $"pr:{kv.Value.Id}", "AFFECTS", "وابسته به پروژه");
                            if (edges.Count > before) crossProjectEdges++;
                        }
                    }
                }

                // Shared topics extraction
                var foundTopics = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                foreach (Match tm in TopicRx.Matches(textBlob)) foundTopics.Add(Norm(tm.Value));
                foreach (Match sm in ServerRx.Matches(textBlob)) foundTopics.Add(Norm(sm.Value));
                foreach (var topic in foundTopics)
                {
                    if (!topicLinks.TryGetValue(topic, out var list)) topicLinks[topic] = list = new();
                    list.Add(aid);
                }
            }
        }

        // Only materialize shared topics that connect >= 2 actions
        foreach (var kv in topicLinks.Where(k => k.Value.Count >= 2))
        {
            var tid = $"t:{kv.Key.ToLowerInvariant()}";
            AddNode(tid, "topic", kv.Key, new() { ["count"] = kv.Value.Count });
            foreach (var aid in kv.Value)
                AddEdge(aid, tid, "ABOUT_TOPIC", "موضوع مشترک");
        }

        // Compute degree for every node & top hubs
        var degree = nodes.Keys.ToDictionary(k => k, _ => 0, StringComparer.Ordinal);
        foreach (var e in edges)
        {
            degree[e.Source]++;
            degree[e.Target]++;
        }
        foreach (var n in nodes.Values) n.Meta["degree"] = degree[n.Id];

        var byType = nodes.Values.GroupBy(n => n.Type).ToDictionary(g => g.Key, g => g.Count());
        var topHubs = nodes.Values
            .Where(n => n.Type is "person" or "project" or "meeting" or "topic")
            .OrderByDescending(n => degree[n.Id])
            .Take(6)
            .Select(n => new { id = n.Id, label = n.Label, type = n.Type, degree = degree[n.Id] })
            .ToList();

        var stats = new Dictionary<string, object>
        {
            ["nodeCount"] = nodes.Count,
            ["edgeCount"] = edges.Count,
            ["byType"] = byType,
            ["crossProjectEdges"] = crossProjectEdges,
            ["carriedOverCount"] = carriedCount,
            ["unassignedCount"] = unassignedCount,
            ["topHubs"] = topHubs,
        };

        return new GraphPayload(nodes.Values.ToList(), edges, stats);
    }

    static string CypherEsc(string s) => (s ?? "").Replace("\\", "\\\\").Replace("'", "\\'").Replace("\r", " ").Replace("\n", " ");

    public static string ToCypher(GraphPayload g)
    {
        var sb = new StringBuilder();
        sb.AppendLine("// Meeting Manager Pro — Knowledge Graph (Neo4j Cypher Export)");
        sb.AppendLine($"// Nodes: {g.Nodes.Count}, Edges: {g.Edges.Count}");
        sb.AppendLine();
        foreach (var n in g.Nodes)
        {
            var lbl = n.Type switch
            {
                "meeting" => "Meeting",
                "action" => "Action",
                "person" => "Person",
                "project" => "Project",
                "sprint" => "Sprint",
                "topic" => "Topic",
                _ => "Entity",
            };
            sb.AppendLine($"MERGE (:{lbl} {{id: '{CypherEsc(n.Id)}', name: '{CypherEsc(n.Label)}'}});");
        }
        sb.AppendLine();
        foreach (var e in g.Edges)
        {
            sb.AppendLine($"MATCH (a {{id: '{CypherEsc(e.Source)}'}}), (b {{id: '{CypherEsc(e.Target)}'}}) MERGE (a)-[:{e.Relation}]->(b);");
        }
        return sb.ToString();
    }
}