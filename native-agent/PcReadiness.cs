using System;
using System.IO;
using System.Linq;
using System.Drawing.Printing;
using System.Text.RegularExpressions;

namespace KB.SmartPrint {
    internal static class PcReadiness {
        // Never guess between duplicate queues; preserve an explicitly selected,
        // still-installed queue, otherwise require an unambiguous model match.
        internal static string SelectQueue(string[] names, string preferred, bool isCanon) {
            var installed = names ?? new string[0];
            var saved = installed.FirstOrDefault(n => String.Equals(n, preferred, StringComparison.OrdinalIgnoreCase));
            if (!String.IsNullOrWhiteSpace(saved)) return saved;
            var matches = installed.Where(n => {
                if (String.IsNullOrWhiteSpace(n)) return false;
                string compact = Regex.Replace(n.ToLowerInvariant(), @"[^a-z0-9]", "");
                return isCanon ? compact.Contains("canon") && compact.Contains("6575") :
                    compact.Contains("epson") && compact.Contains("l3110");
            }).Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
            return matches.Length == 1 ? matches[0] : "";
        }

        private static string DescribeQueue(string selected, bool needDuplex) {
            if (String.IsNullOrWhiteSpace(selected)) return "not selected / multiple or no matching queues";
            try {
                var settings = new PrinterSettings { PrinterName = selected };
                if (!settings.IsValid) return "Windows queue unavailable";
                string state = SpoolerMonitor.ReadPrinterStatus(selected);
                return selected + " — " + state + (needDuplex ? (settings.CanDuplex ? ", duplex supported" : ", duplex unavailable") : "");
            } catch { return selected + " — status unavailable"; }
        }

        internal static string Describe(string canon, string epson, string engine) {
            bool word = false;
            try { word = Type.GetTypeFromProgID("Word.Application") != null; } catch { }
            return "Canon: " + DescribeQueue(canon, true) + Environment.NewLine +
                "Epson: " + DescribeQueue(epson, false) + Environment.NewLine +
                "PDF engine: " + (File.Exists(engine) ? "located" : "missing") + Environment.NewLine +
                "Microsoft Word: " + (word ? "registered" : "not found") + Environment.NewLine +
                "Local readiness only; no paper printed and no cloud jobs claimed.";
        }
    }
}
