import { AlertCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { isFeatureEnabled } from "@/lib/featureflag";
import type { BenchmarkData } from "@/types/models/benchmark";
import { getBenchmarkDetails } from "@/lib/api";
import { getAverageCostPerKm } from "./ExecutionInfoTabs";

interface CostEstimateSideNavItemProps {
  costEstimate?: string;
  serviceId: string;
  hasLicense?: boolean;
}

export const CostEstimateSideNavItem = ({
  costEstimate,
  serviceId,
  hasLicense = false,
}: CostEstimateSideNavItemProps) => {
  const [data, setData] = useState<BenchmarkData[]>();
  const [status, setStatus] = useState<string>("loading");

  const fetchData = async () => {
    setStatus("loading");
    try {
      const result = await getBenchmarkDetails(serviceId);
      if (result) {
        setData(result.data.filter(item => item.costs > 0 && item.area_size > 0));
        setStatus("success");
      } else {
        setData([]);
        setStatus("success");
      }
    } catch (error) {
      setStatus("error");
      console.error("Failed to fetch cost estimate data", error);
    }
  };

  useEffect(() => {
    fetchData();
  }, [serviceId]);

  let displayedCostEstimate = costEstimate ?? "-";

  if (status === "loading") {
    displayedCostEstimate = "Loading cost estimate data...";
  } else if (status === "error") {
    displayedCostEstimate = "Failed to load cost estimate data.";
  } else if (status === "success" && !data?.length) {
    displayedCostEstimate =
      costEstimate ?? "No recent cost estimate data found.";
  } else if (status === "success" && data?.length) {
    displayedCostEstimate = getAverageCostPerKm(data);
  }

  const isEnabled = isFeatureEnabled(window.location.href, "costAnalysis");

  return (
    <li data-testid="cost-estimate-sidenav">
      <div className="text-white mb-1 flex items-center gap-1">
        Cost estimation
        {hasLicense && isEnabled && (
          <a
            href="#license-pricing"
            title="A license fee is added to first runs of a region. See the License tab at the bottom of the page for details."
            aria-label="A license fee is added to first runs of a region. See the License tab at the bottom of the page for details."
            data-testid="license-cost-hint"
            onClick={() => document.getElementById("license-pricing")?.click()}
          >
            <AlertCircle className="w-4 h-4" />
          </a>
        )}
      </div>
      <div>{isEnabled ? displayedCostEstimate : costEstimate}</div>
    </li>
  );
};
