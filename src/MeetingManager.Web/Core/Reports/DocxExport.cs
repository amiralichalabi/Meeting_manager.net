using DocumentFormat.OpenXml;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Wordprocessing;
using MeetingManager.Data;

namespace MeetingManager.Core;

/// <summary>Word reports styled to match PdfExport (A4 Landscape, #1E3A5F header, KPI cards, zebra rows, status colors, centered cells).</summary>
public static class DocxExport
{
    static string Font => Loc.En ? "Calibri" : "B Nazanin";

    const string Primary = "1E3A5F";
    const string TextMain = "1F2937";
    const string TextMuted = "64748B";
    const string BorderCol = "D5DCE6";
    const string ZebraCol = "F5F7FA";
    const string White = "FFFFFF";

    static string Fa(string? s) => Loc.En ? Loc.T(s) : Jalali.FaDigits(s ?? "");
    static string T(string? s) => Loc.T(s);
    static string StatusColor(string st) =>
        st == Status.Done ? "15803D" :
        st == ReportModel.InProgress ? "1D4ED8" :
        st == Status.Late ? "B91C1C" : "475569";

    static RunProperties Props(int halfPoints, bool bold, string color = TextMain)
    {
        var rp = new RunProperties(
            new RunFonts { Ascii = Font, HighAnsi = Font, ComplexScript = Font },
            new Color { Val = color },
            new FontSize { Val = halfPoints.ToString() },
            new FontSizeComplexScript { Val = halfPoints.ToString() }
        );
        if (bold) { rp.Append(new Bold()); rp.Append(new BoldComplexScript()); }
        if (!Loc.En) rp.Append(new RightToLeftText());
        return rp;
    }

    static Paragraph Para(string text, int halfPoints, bool bold, JustificationValues just, string color = TextMain, int spaceBefore = 0, int spaceAfter = 0)
    {
        var pp = new ParagraphProperties();
        if (!Loc.En) pp.Append(new BiDi());
        pp.Append(new Justification { Val = just });
        pp.Append(new SpacingBetweenLines { Before = spaceBefore.ToString(), After = spaceAfter.ToString(), Line = "260", LineRule = LineSpacingRuleValues.Auto });
        var p = new Paragraph(pp);
        p.Append(new Run(Props(halfPoints, bold, color), new Text(OfficeText.Clean(text)) { Space = SpaceProcessingModeValues.Preserve }));
        return p;
    }

    static TableCellMargin CellPad(int top = 80, int bottom = 80, int left = 90, int right = 90) =>
        new(
            new TopMargin { Width = top.ToString(), Type = TableWidthUnitValues.Dxa },
            new BottomMargin { Width = bottom.ToString(), Type = TableWidthUnitValues.Dxa },
            new LeftMargin { Width = left.ToString(), Type = TableWidthUnitValues.Dxa },
            new RightMargin { Width = right.ToString(), Type = TableWidthUnitValues.Dxa }
        );

    static Table MakeKpiTable((string Label, string Value)[] items)
    {
        var t = new Table();
        var borders = new TableBorders(
            new TopBorder { Val = BorderValues.Single, Size = 4, Color = BorderCol },
            new BottomBorder { Val = BorderValues.Single, Size = 4, Color = BorderCol },
            new LeftBorder { Val = BorderValues.Single, Size = 4, Color = BorderCol },
            new RightBorder { Val = BorderValues.Single, Size = 4, Color = BorderCol },
            new InsideVerticalBorder { Val = BorderValues.Single, Size = 4, Color = BorderCol },
            new InsideHorizontalBorder { Val = BorderValues.None }
        );
        var props = new TableProperties(borders, new TableWidth { Width = "5000", Type = TableWidthUnitValues.Pct });
        if (!Loc.En) props.Append(new BiDiVisual());
        t.Append(props);

        var tr = new TableRow();
        foreach (var (label, value) in items)
        {
            var tc = new TableCell(
                new TableCellProperties(
                    new TableCellWidth { Width = (5000 / items.Length).ToString(), Type = TableWidthUnitValues.Pct },
                    new TableCellVerticalAlignment { Val = TableVerticalAlignmentValues.Center },
                    new Shading { Fill = White, Val = ShadingPatternValues.Clear },
                    CellPad(100, 100, 100, 100)
                ),
                Para(value, 28, true, JustificationValues.Center, Primary, 0, 20),
                Para(T(label), 16, false, JustificationValues.Center, TextMuted, 0, 0)
            );
            tr.Append(tc);
        }
        t.Append(tr);
        return t;
    }

    static Table MakeTable(string[] heads, IEnumerable<string[]> rows, int statusColIndex = -1, Func<int, string>? statusColorAt = null)
    {
        var t = new Table();
        var borders = new TableBorders(
            new TopBorder { Val = BorderValues.Single, Size = 4, Color = BorderCol },
            new BottomBorder { Val = BorderValues.Single, Size = 4, Color = BorderCol },
            new LeftBorder { Val = BorderValues.None },
            new RightBorder { Val = BorderValues.None },
            new InsideHorizontalBorder { Val = BorderValues.Single, Size = 4, Color = BorderCol },
            new InsideVerticalBorder { Val = BorderValues.None }
        );
        var props = new TableProperties(borders, new TableWidth { Width = "5000", Type = TableWidthUnitValues.Pct });
        if (!Loc.En) props.Append(new BiDiVisual());
        t.Append(props);

        // Header row
        var headRow = new TableRow(new TableRowProperties(new TableHeader()));
        foreach (var h in heads)
        {
            headRow.Append(new TableCell(
                new TableCellProperties(
                    new TableCellVerticalAlignment { Val = TableVerticalAlignmentValues.Center },
                    new Shading { Fill = Primary, Val = ShadingPatternValues.Clear },
                    CellPad(90, 90, 80, 80)
                ),
                Para(T(h), 18, true, JustificationValues.Center, White)
            ));
        }
        t.Append(headRow);

        // Data rows with zebra striping
        int idx = 0;
        foreach (var r in rows)
        {
            bool zebra = (idx + 1) % 2 == 0;
            string bg = zebra ? ZebraCol : White;
            var tr = new TableRow();
            for (int c = 0; c < r.Length; c++)
            {
                bool isStatus = (c == statusColIndex && statusColorAt != null);
                string col = isStatus ? statusColorAt!(idx) : TextMain;
                tr.Append(new TableCell(
                    new TableCellProperties(
                        new TableCellVerticalAlignment { Val = TableVerticalAlignmentValues.Center },
                        new Shading { Fill = bg, Val = ShadingPatternValues.Clear },
                        CellPad(80, 80, 80, 80)
                    ),
                    Para(r[c], 18, isStatus, JustificationValues.Center, col)
                ));
            }
            t.Append(tr);
            idx++;
        }
        return t;
    }

    static byte[] Build(Action<Body> fill, string footerText = "Meeting Manager Pro")
    {
        using var ms = new MemoryStream();
        using (var doc = WordprocessingDocument.Create(ms, WordprocessingDocumentType.Document))
        {
            var main = doc.AddMainDocumentPart();

            // Footer matching PdfExport.cs
            var footerPart = main.AddNewPart<FooterPart>();
            var fPp = new ParagraphProperties(new Justification { Val = JustificationValues.Center });
            var fPara = new Paragraph(fPp);
            fPara.Append(new Run(Props(16, false, TextMuted), new Text(footerText + "  ·  ") { Space = SpaceProcessingModeValues.Preserve }));
            fPara.Append(new Run(Props(16, false, TextMuted), new FieldChar { FieldCharType = FieldCharValues.Begin }));
            fPara.Append(new Run(Props(16, false, TextMuted), new FieldCode(" PAGE ")));
            fPara.Append(new Run(Props(16, false, TextMuted), new FieldChar { FieldCharType = FieldCharValues.Separate }));
            fPara.Append(new Run(Props(16, false, TextMuted), new Text("1")));
            fPara.Append(new Run(Props(16, false, TextMuted), new FieldChar { FieldCharType = FieldCharValues.End }));
            footerPart.Footer = new Footer(fPara);
            footerPart.Footer.Save();
            var footerRefId = main.GetIdOfPart(footerPart);

            var body = new Body();
            fill(body);

            // A4 Landscape with 24pt (480 twips) margins matching PdfExport.cs
            var secPr = new SectionProperties(
                new FooterReference { Type = HeaderFooterValues.Default, Id = footerRefId },
                new PageSize { Width = 16838U, Height = 11906U, Orient = PageOrientationValues.Landscape },
                new PageMargin { Top = 480, Right = 480, Bottom = 480, Left = 480, Header = 240, Footer = 240, Gutter = 0U }
            );
            if (!Loc.En) secPr.Append(new BiDi());
            body.Append(secPr);

            main.Document = new Document(body);
            main.Document.Save();
        }
        return ms.ToArray();
    }

    static string Join(ActionItem a) => string.Join(Loc.Sep, a.Collaborators.Select(p => p.Name));

    public static byte[] Actions(IList<ActionItem> acts)
    {
        var model = ReportModel.Actions(acts);
        var align = Loc.En ? JustificationValues.Left : JustificationValues.Right;
        return Build(body =>
        {
            body.Append(Para(T(model.Title), 36, true, align, Primary, 0, 40));
            body.Append(Para(Fa($"تاریخ تهیه: {model.PreparedDate}" + (model.PreparedBy != "" ? $"  ·  تهیه‌کننده: {model.PreparedBy}" : "")), 18, false, align, TextMuted, 0, 120));

            body.Append(MakeKpiTable(new[]
            {
                ("کل اقدامات", Fa(model.Kpis.Total.ToString())),
                ("انجام شده", Fa(model.Kpis.Done.ToString())),
                ("در حال انجام", Fa(model.Kpis.InProgress.ToString())),
                ("عقب‌افتاده", Fa(model.Kpis.Late.ToString())),
                ("میانگین پیشرفت", Fa(model.Kpis.AvgProgress + "%"))
            }));

            body.Append(Para("", 10, false, JustificationValues.Center, TextMain, 0, 120));

            var heads = new[] { "ردیف", "موضوع", "پروژه", "مسئول اصلی", "همکاران", "مهلت", "پیشرفت", "وضعیت" };
            var rows = model.Rows.Select(r => new[]
            {
                Fa(r.Index.ToString()), r.Subject, r.Project, r.Owner, r.Collaborators,
                Fa(r.Due), Fa(r.Progress + "%"), T(r.Status)
            }).ToList();

            body.Append(MakeTable(heads, rows, statusColIndex: 7, statusColorAt: i => StatusColor(model.Rows[i].Status)));
        });
    }

    public static byte[] Meetings(IList<Meeting> meetings)
    {
        var today = Jalali.Today();
        var align = Loc.En ? JustificationValues.Left : JustificationValues.Right;
        return Build(body =>
        {
            body.Append(Para(T(ReportModel.MeetingsTitle), 36, true, align, Primary, 0, 40));
            body.Append(Para(Fa($"تاریخ تهیه: {today}  ·  تعداد جلسات: {meetings.Count}"), 18, false, align, TextMuted, 0, 140));

            foreach (var m in meetings)
            {
                body.Append(Para(m.Title ?? "", 26, true, align, TextMain, 140, 40));

                var meta = new List<string> { $"تاریخ: {m.MeetingDate}" };
                if (!string.IsNullOrEmpty(m.Time)) meta.Add($"ساعت: {m.Time}");
                if (!string.IsNullOrEmpty(m.Place)) meta.Add($"محل: {m.Place}");
                if (!string.IsNullOrEmpty(m.Project?.Name)) meta.Add($"پروژه: {m.Project!.Name}");
                body.Append(Para(Fa(string.Join("  ·  ", meta)), 18, false, align, TextMuted, 0, 40));

                if (m.Attendees.Count > 0)
                    body.Append(Para(T("حاضران: ") + string.Join(Loc.Sep, m.Attendees.Select(p => p.Name)), 18, false, align, TextMain, 0, 30));

                var summary = string.IsNullOrEmpty(m.Summary) ? (m.Description ?? "") : m.Summary;
                if (!string.IsNullOrWhiteSpace(summary))
                    body.Append(Para(summary.Trim(), 18, false, align, TextMain, 0, 80));

                var acts = Api.Views.MeetingActions(m)
                    .OrderBy(a => a.Sprint == "" ? "~" : a.Sprint, StringComparer.Ordinal)
                    .ThenBy(a => a.Id)
                    .ToList();

                if (acts.Count > 0)
                {
                    var statuses = acts.Select(a => Status.Effective(a, today)).ToList();
                    var heads = new[] { "ردیف", "موضوع", "تصمیم", "اسپرینت", "مسئول اصلی", "همکاران", "مهلت", "وضعیت / پیشرفت" };
                    var rows = acts.Select((a, i) => new[]
                    {
                        Fa((i + 1).ToString()), a.Subject ?? "", a.Decision ?? "",
                        string.IsNullOrEmpty(a.Sprint) ? "—" : a.Sprint,
                        a.OwnerPerson?.Name ?? "", Join(a), Fa(a.Due ?? ""),
                        Fa($"{T(statuses[i])} / {a.Progress}%")
                    }).ToList();

                    body.Append(MakeTable(heads, rows, statusColIndex: 7, statusColorAt: i => StatusColor(statuses[i])));
                }
                body.Append(Para("", 12, false, JustificationValues.Center, TextMain, 0, 100));
            }
        });
    }
}