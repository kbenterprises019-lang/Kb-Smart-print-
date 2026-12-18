using System;
using System.Collections.Generic;

namespace KB.SmartPrint {
    internal static class ReleaseProtocol {
#if KB_PRODUCTION
        internal static readonly bool IsProductionBinary = true;
        internal static readonly bool ProductionBuild = SignedRelease.IsApproved();
#else
        internal static readonly bool IsProductionBinary = false;
        internal static readonly bool ProductionBuild = false;
#endif
        internal const int Version = 3;
        internal static bool IsApproved(IDictionary<string, object> response, string branchId) {
            object ok, branch, protocol, enabled;
            return response != null && !String.IsNullOrWhiteSpace(branchId)
                && response.TryGetValue("ok", out ok) && Object.Equals(ok, true)
                && response.TryGetValue("branchId", out branch) && Object.Equals(branch, branchId)
                && response.TryGetValue("protocolVersion", out protocol) && Object.Equals(protocol, Version)
                && response.TryGetValue("livePrintingEnabled", out enabled) && Object.Equals(enabled, true);
        }
        internal static void SelfCheck() {
            var response = new Dictionary<string, object> {
                {"ok", true}, {"branchId", "branch-a"}, {"protocolVersion", 3}, {"livePrintingEnabled", true}
            };
            if (!IsApproved(response, "branch-a") || IsApproved(response, "branch-b") || IsApproved(null, "branch-a"))
                throw new Exception("Release protocol branch gate regression.");
            response["livePrintingEnabled"] = false;
            if (IsApproved(response, "branch-a")) throw new Exception("Disabled release accepted.");
            response["livePrintingEnabled"] = true;
            response["protocolVersion"] = "3";
            if (IsApproved(response, "branch-a")) throw new Exception("Invalid release version accepted.");
            response["protocolVersion"] = 2;
            if (IsApproved(response, "branch-a")) throw new Exception("Old release version accepted.");
        }
    }
}
