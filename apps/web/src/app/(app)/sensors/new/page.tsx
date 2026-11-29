import { Suspense } from "react";
import { AddSensor } from "@/components/screens/sensors";
import { PageLoader } from "@/components/ui/page-loader";

/** SN01–SN06: add a sensor (?space=<id> starts in that space). */
export default function Page() {
  return (
    <Suspense fallback={<PageLoader />}>
      <AddSensor />
    </Suspense>
  );
}
