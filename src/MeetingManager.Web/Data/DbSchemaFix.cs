using System.Data;
using Microsoft.EntityFrameworkCore;

namespace MeetingManager.Data;

public static class DbSchemaFix
{
    public static void Ensure(WebApplication app)
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetService<AppDb>();
        if (db == null) return;

        var conn = db.Database.GetDbConnection();
        var shouldClose = conn.State != ConnectionState.Open;
        if (shouldClose) conn.Open();

        try
        {
            using (var checkTbl = conn.CreateCommand())
            {
                checkTbl.CommandText = "SELECT 1 FROM sqlite_master WHERE type='table' AND lower(name)='meetings'";
                if (checkTbl.ExecuteScalar() == null) return;
            }

            bool hasCategory = false;
            using (var pragma = conn.CreateCommand())
            {
                pragma.CommandText = "PRAGMA table_info(meetings)";
                using var reader = pragma.ExecuteReader();
                while (reader.Read())
                {
                    if (string.Equals(reader["name"]?.ToString(), "category", StringComparison.OrdinalIgnoreCase))
                    {
                        hasCategory = true;
                        break;
                    }
                }
            }

            if (!hasCategory)
            {
                using var alter = conn.CreateCommand();
                alter.CommandText = "ALTER TABLE meetings ADD COLUMN category TEXT NOT NULL DEFAULT ''";
                alter.ExecuteNonQuery();
            }
        }
        finally
        {
            if (shouldClose) conn.Close();
        }
    }
}