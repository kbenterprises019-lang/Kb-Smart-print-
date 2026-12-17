using System;
using System.IO;
using System.Diagnostics;

namespace KB.SmartPrint {
    public static class WordPreparation {
        public static void Prepare(string input, string output) {
            input = Path.GetFullPath(input); output = Path.GetFullPath(output);
            if (input.Contains("\"") || output.Contains("\"") || File.Exists(output))
                throw new ArgumentException("Invalid conversion paths.");
            var info = new ProcessStartInfo {
                FileName = System.Windows.Forms.Application.ExecutablePath,
                Arguments = "--convert-docx \"" + input + "\" \"" + output + "\"",
                UseShellExecute = false, CreateNoWindow = true
            };
            using (var process = Process.Start(info)) {
                if (process == null) throw new IOException("Conversion helper failed to start.");
                if (!process.WaitForExit(120000)) {
                    try { process.Kill(); process.WaitForExit(5000); } catch { }
                    throw new IOException("Word conversion timed out. Word process may require cleanup.");
                }
                if (process.ExitCode != 0 || !File.Exists(output) || new FileInfo(output).Length == 0)
                    throw new IOException("Word conversion failed.");
            }
        }
    }
}
