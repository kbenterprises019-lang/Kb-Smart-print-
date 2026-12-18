using System;
using System.Collections.Generic;
using System.Printing;

namespace KB.SmartPrint {
    internal static class OrderPlanSelfTest {
        private static void Check(bool condition, string message) {
            if (!condition) throw new Exception(message);
        }
        private static void Reject(Action action) {
            try { action(); } catch (InvalidOperationException) { return; }
            throw new Exception("Invalid order accepted.");
        }
        private static Dictionary<string, object> Document(string id, bool color) {
            return new Dictionary<string, object> {
                {"id", id}, {"storedFileName", "drive-id-" + id},
                {"originalName", color ? "photo.jpg" : "document.pdf"}, {"sizeBytes", color ? 500L : 524288000L},
                {"totalPages", color ? 1 : 4}, {"selectedPagesCount", color ? 1 : 4},
                {"effectiveSheets", color ? 1 : 4},
                {"routedPrinterId", color ? "epson-l3110" : "canon-ir-6575"},
                {"resolvedOrientation", color ? "portrait" : "landscape"},
                {"resolvedDuplexEdge", color ? "none" : "short-edge"},
                {"settings", new Dictionary<string, object> {
                    {"paperSize", "A4"}, {"colorMode", color ? "color" : "bw"},
                    {"sides", color ? "single" : "double"}, {"orientation", "auto"},
                    {"detectedOrientation", color ? "portrait" : "landscape"},
                    {"duplexEdge", "auto"}, {"copies", color ? 1 : 2},
                    {"pageRange", color ? "all" : "4,1-3,2"}, {"pagesPerSheet", 1}
                }}
            };
        }
        private static Dictionary<string, object> Order(params Dictionary<string, object>[] documents) {
            return new Dictionary<string, object> {
                {"id", "order-1"}, {"branchId", "branch-1"}, {"paymentStatus", "VERIFIED"},
                {"printStatus", "PRINTING"}, {"documents", documents}
            };
        }
        private static List<OrderPlan.Document> Parse(Dictionary<string, object> order) {
            return OrderPlan.Parse(order, "branch-1", "Canon queue", "Epson queue", new[] { "Canon queue", "Epson queue" });
        }
        private static SpoolerMonitor.JobSnapshot Job(int id, string name, PrintJobStatus status) {
            return new SpoolerMonitor.JobSnapshot { Id = id, Name = name, Status = status };
        }
        public static void Run() {
            var pdf = Document("pdf", false);
            var jpg = Document("jpg", true);
            var order = Order(pdf, jpg);
            var docs = Parse(order);
            Check(docs.Count == 2 && docs[0].Printer == "Canon queue" && docs[1].Printer == "Epson queue", "Mixed document routing failed.");
            Check(docs[0].Range == "1-4" && docs[0].Copies == 2 && docs[0].Duplex && docs[0].Landscape && docs[0].ShortEdge, "Duplex/order range failed.");
            Check(docs[1].Range == "1" && docs[1].Color && docs[0].SizeBytes == 524288000L, "Color/500 MiB quote failed.");
            Check(OrderPlan.NormalizeRange("8, 1 - 3, 2, 6-7", 8, 6) == "1-3,6-8", "Range normalization failed.");
            Reject(() => OrderPlan.NormalizeRange("1-7", 6, 6));
            Reject(() => OrderPlan.NormalizeRange("1,1", 3, 2));
            Reject(() => OrderPlan.NormalizeRange("3-1", 3, 3));
            Reject(() => Parse(Order(pdf, pdf)));
            order["paymentStatus"] = "AWAITING_PAYMENT"; Reject(() => Parse(order)); order["paymentStatus"] = "VERIFIED";
            order["branchId"] = "other-branch"; Reject(() => Parse(order)); order["branchId"] = "branch-1";
            pdf["effectiveSheets"] = 3; Reject(() => Parse(order)); pdf["effectiveSheets"] = 4;
            pdf["routedPrinterId"] = "epson-l3110"; Reject(() => Parse(order)); pdf["routedPrinterId"] = "canon-ir-6575";
            pdf["resolvedDuplexEdge"] = "long-edge"; Reject(() => Parse(order)); pdf["resolvedDuplexEdge"] = "short-edge";
            var config = (Dictionary<string, object>)pdf["settings"];
            config["pagesPerSheet"] = 4; Reject(() => Parse(order));
            pdf["effectiveSheets"] = 2; Check(Parse(order)[0].Slots == 4, "4-up quote rejected.");
            config["pagesPerSheet"] = 3; Reject(() => Parse(order));
            config["pagesPerSheet"] = 1; pdf["effectiveSheets"] = 4;
            Reject(() => OrderPlan.Parse(order, "branch-1", "Canon queue", "Canon queue", new[] { "Canon queue" }));
            jpg["totalPages"] = 2; Reject(() => Parse(order)); jpg["totalPages"] = 1;
            jpg["sizeBytes"] = 0; Reject(() => Parse(order)); jpg["sizeBytes"] = 500;
            Parse(order);

            // Simulated spooler: pre-existing job, short job during submission,
            // disappearance without completion, duplicate match, and error.
            var prior = new[] { Job(1, "unique.pdf", PrintJobStatus.Completed) };
            var track = new SpoolerMonitor.SubmissionEvidence(prior, "unique.pdf");
            track.Observe(prior); Check(!track.Confirmed, "Old job incorrectly accepted.");
            track.Observe(new[] { Job(2, "unique.pdf", PrintJobStatus.Spooling) });
            track.Observe(new SpoolerMonitor.JobSnapshot[0]); Check(!track.Confirmed, "Disappearance was treated as success.");
            track.Observe(new[] { Job(2, "unique", PrintJobStatus.Printed) });
            track.Observe(new SpoolerMonitor.JobSnapshot[0]); Check(track.Confirmed && !track.Ambiguous, "Explicit completion evidence lost.");
            track.Observe(new[] { Job(3, "unique.pdf", PrintJobStatus.Completed) });
            Check(track.Ambiguous && !track.Confirmed, "Duplicate match was accepted.");
            var failure = new SpoolerMonitor.SubmissionEvidence(prior, "unique.pdf");
            failure.Observe(new[] { Job(2, "unique.pdf", PrintJobStatus.Printed | PrintJobStatus.Error) });
            Check(!failure.Confirmed, "Failed job treated as complete.");
        }
    }
}
