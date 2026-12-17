using System;
using System.IO;
using System.Runtime.InteropServices;

namespace KB.SmartPrint {
    public static class WordConverter {
        // Run in a dedicated STA helper process under the signed-in shop user.
        // Caller must enforce a timeout and isolate untrusted document processing.
        public static void ConvertToPdf(string input, string output) {
            input = Path.GetFullPath(input);
            output = Path.GetFullPath(output);
            if (!File.Exists(input) || File.Exists(output) ||
                !String.Equals(Path.GetExtension(output), ".pdf", StringComparison.OrdinalIgnoreCase))
                throw new IOException("Invalid conversion paths.");
            // Legacy binary and macro-enabled formats require separate security review.
            if (!String.Equals(Path.GetExtension(input), ".docx", StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("Only DOCX is supported by this converter.");
            Type wordType = Type.GetTypeFromProgID("Word.Application");
            if (wordType == null) throw new InvalidOperationException("Microsoft Word is not installed.");
            dynamic word = null, documents = null, doc = null;
            try {
                word = Activator.CreateInstance(wordType);
                word.AutomationSecurity = 3; // Force disable macros.
                word.DisplayAlerts = 0;
                word.Visible = false;
                word.Options.UpdateLinksAtOpen = false;
                documents = word.Documents;
                doc = documents.Open(FileName: input, ConfirmConversions: false,
                    ReadOnly: true, AddToRecentFiles: false, Visible: false,
                    OpenAndRepair: false, NoEncodingDialog: true);
                doc.ExportAsFixedFormat(output, 17);
                if (!File.Exists(output) || new FileInfo(output).Length == 0)
                    throw new IOException("Word did not produce a PDF.");
            } finally {
                if (doc != null) {
                    try { doc.Close(false); } catch { }
                    Marshal.FinalReleaseComObject(doc);
                }
                if (documents != null) Marshal.FinalReleaseComObject(documents);
                if (word != null) {
                    try { word.Quit(false); } catch { }
                    Marshal.FinalReleaseComObject(word);
                }
            }
        }
    }
}
