using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;

namespace KB.SmartPrint {
    // Pure order contract: no Windows spooler, files, credentials, or network.
    // Validate the entire quoted order before downloading or submitting anything.
    internal sealed class OrderPlan {
        internal sealed class Document {
            public string Id, File, Printer, Paper, Range, SourceFile, Extension;
            public int Slots, Copies, TotalPages, SelectedPages;
            public long SizeBytes;
            public bool Color, Landscape, Duplex, ShortEdge;
        }

        internal static string Field(IDictionary<string, object> data, string key) {
            object value;
            return data.TryGetValue(key, out value) && value is string ? (string)value : "";
        }
        private static long Number(IDictionary<string, object> data, string key, long min, long max) {
            object raw;
            if (!data.TryGetValue(key, out raw) || raw == null || raw is bool || raw is string)
                throw new InvalidOperationException("Missing or invalid numeric order field: " + key);
            decimal n;
            try { n = Convert.ToDecimal(raw, CultureInfo.InvariantCulture); }
            catch { throw new InvalidOperationException("Invalid numeric order field: " + key); }
            if (n != decimal.Truncate(n) || n < min || n > max)
                throw new InvalidOperationException("Order field outside supported range: " + key);
            return (long)n;
        }
        private static int ParsePage(string value, int total) {
            int n;
            if (!Int32.TryParse(value, NumberStyles.None, CultureInfo.InvariantCulture, out n) || n < 1 || n > total)
                throw new InvalidOperationException("Page range outside quoted document.");
            return n;
        }
        internal static string NormalizeRange(string range, int total, int selected) {
            if (total < 1 || total > 2000 || selected < 1 || selected > total)
                throw new InvalidOperationException("Invalid quoted page count.");
            var set = new SortedSet<int>();
            if (String.IsNullOrWhiteSpace(range) || String.Equals(range.Trim(), "all", StringComparison.OrdinalIgnoreCase)) {
                for (int i = 1; i <= total; i++) set.Add(i);
            } else {
                foreach (var segment in range.Split(',')) {
                    var part = Regex.Replace(segment.Trim(), @"\s*-\s*", "-");
                    if (part.Length == 0) continue; // matches quote parser
                    if (!Regex.IsMatch(part, @"^[0-9]+(-[0-9]+)?$"))
                        throw new InvalidOperationException("Invalid quoted page range.");
                    var edges = part.Split('-');
                    int first = ParsePage(edges[0], total), last = edges.Length == 1 ? first : ParsePage(edges[1], total);
                    if (first > last) throw new InvalidOperationException("Reversed page range.");
                    for (int n = first; n <= last; n++) set.Add(n);
                }
            }
            if (set.Count != selected) throw new InvalidOperationException("Selected pages do not match the quote.");
            // Compact sorted, deduplicated ranges; never send an unbounded 'all'.
            var values = set.ToArray();
            var chunks = new List<string>();
            for (int i = 0; i < values.Length; ) {
                int start = values[i], end = start;
                while (++i < values.Length && values[i] == end + 1) end = values[i];
                chunks.Add(start.ToString(CultureInfo.InvariantCulture) +
                    (start == end ? "" : "-" + end.ToString(CultureInfo.InvariantCulture)));
            }
            return String.Join(",", chunks);
        }

        internal static List<Document> Parse(IDictionary<string, object> order, string branchId, string canon, string epson, IEnumerable<string> installedNames) {
            if (Field(order, "id").Length == 0 || Field(order, "branchId") != branchId ||
                Field(order, "paymentStatus") != "VERIFIED" || Field(order, "printStatus") != "PRINTING")
                throw new InvalidOperationException("Order is not an authorized claim for this branch.");
            if (!String.IsNullOrWhiteSpace(canon) && String.Equals(canon, epson, StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("Canon and Epson must use distinct Windows queues.");
            var docs = new List<Document>();
            var ids = new HashSet<string>(StringComparer.Ordinal);
            var installed = new HashSet<string>(installedNames, StringComparer.OrdinalIgnoreCase);
            object raw;
            if (!order.TryGetValue("documents", out raw) || !(raw is IEnumerable))
                throw new InvalidOperationException("Missing documents.");
            foreach (object value in (IEnumerable)raw) {
                var doc = value as IDictionary<string, object>;
                if (doc == null || !doc.ContainsKey("settings")) throw new InvalidOperationException("Invalid document.");
                var settings = doc["settings"] as IDictionary<string, object>;
                if (settings == null) throw new InvalidOperationException("Invalid print settings.");

                string id = Field(doc, "id"), ext = Path.GetExtension(Field(doc, "originalName")).ToLowerInvariant();
                if (String.IsNullOrWhiteSpace(id) || !ids.Add(id) || String.IsNullOrWhiteSpace(Field(doc, "storedFileName")))
                    throw new InvalidOperationException("Missing, duplicate or deleted document identity.");
                bool image = ext == ".jpg" || ext == ".jpeg" || ext == ".png";
                if (ext != ".pdf" && ext != ".docx" && !image)
                    throw new InvalidOperationException("Document conversion required before printing.");
                string paper = Field(settings, "paperSize"), mode = Field(settings, "colorMode"), sides = Field(settings, "sides");
                if ((paper != "A4" && paper != "A3") || (mode != "color" && mode != "bw") || (sides != "single" && sides != "double"))
                    throw new InvalidOperationException("Unknown print settings.");
                string route = Field(doc, "routedPrinterId");
                string expectedRoute = mode == "bw" ? "canon-ir-6575" : (paper == "A4" ? "epson-l3110" : "manual-counter");
                if (route != expectedRoute) throw new InvalidOperationException("Printer route disagrees with quoted settings.");
                string printer = route == "canon-ir-6575" ? canon : route == "epson-l3110" ? epson : "";
                if (String.IsNullOrWhiteSpace(printer) || !installed.Contains(printer))
                    throw new InvalidOperationException("Assigned printer unavailable or counter-assisted order.");
                bool duplex = sides == "double";
                if (route == "epson-l3110" && duplex)
                    throw new InvalidOperationException("Epson L3110 color duplex requires counter assistance.");
                int slots = (int)Number(settings, "pagesPerSheet", 1, 16);
                if (!PdfLayoutPreparation.SupportedSlots(slots))
                    throw new InvalidOperationException("Unsupported multi-up layout.");
                var orientation = Field(settings, "orientation");
                var detected = Field(settings, "detectedOrientation");
                var resolved = Field(doc, "resolvedOrientation");
                if ((orientation != "auto" && orientation != "portrait" && orientation != "landscape") ||
                    (detected != "portrait" && detected != "landscape") ||
                    resolved != (orientation == "auto" ? detected : orientation))
                    throw new InvalidOperationException("Orientation disagrees with quote.");
                string edge = Field(settings, "duplexEdge"), resolvedEdge = Field(doc, "resolvedDuplexEdge");
                if (edge != "auto" && edge != "long-edge" && edge != "short-edge")
                    throw new InvalidOperationException("Unknown duplex edge.");
                string expectedEdge = !duplex ? "none" : edge == "auto" ? (resolved == "landscape" ? "short-edge" : "long-edge") : edge;
                if (resolvedEdge != expectedEdge) throw new InvalidOperationException("Duplex edge disagrees with quote.");
                int copies = (int)Number(settings, "copies", 1, 500);
                int total = (int)Number(doc, "totalPages", 1, 2000), selected = (int)Number(doc, "selectedPagesCount", 1, total);
                if (image && total != 1) throw new InvalidOperationException("Image must have one quoted page.");
                string range = NormalizeRange(Field(settings, "pageRange"), total, selected);
                int impressions = PdfLayoutPreparation.Impressions(selected, slots);
                long sheets = (long)(duplex ? (impressions + 1) / 2 : impressions) * copies;
                if (Number(doc, "effectiveSheets", 1, 1000000) != sheets)
                    throw new InvalidOperationException("Physical sheet count disagrees with quote.");
                docs.Add(new Document {
                    Id = id, Extension = ext, Printer = printer, Paper = paper, Range = range,
                    Slots = slots, Copies = copies, TotalPages = total, SelectedPages = selected, SizeBytes = Number(doc, "sizeBytes", 1, 1073741824L),
                    Color = mode == "color", Landscape = resolved == "landscape", Duplex = duplex,
                    ShortEdge = resolvedEdge == "short-edge"
                });
            }
            if (docs.Count == 0) throw new InvalidOperationException("Empty order.");
            return docs;
        }
    }
}
