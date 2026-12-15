import { lazy, Suspense } from "react";
import { DeadlinesCard } from "@/components/home/deadlines-card";
import { DeskTestsCard } from "@/components/desk/tests-card";
import { ExamCountdown } from "@/components/viz/exam-countdown";
import { useSettings } from "@/hooks/useData";

/** The portal check's exam timetable card, loaded only while the check runs. */
const PortalExamsCard = lazy(() => import("@/components/portal-exams-card"));

/** Every deadline, under the next exam, then the Desk's tests with their windows: what Today's list opens. */
export default function Deadlines() {
  const portalCheck = useSettings().data?.portal_check ?? "off";
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="px-1 text-2xl font-extrabold tracking-tight lg:text-3xl">Deadlines</h1>
      <ExamCountdown />
      {portalCheck !== "off" && (
        <Suspense fallback={null}>
          <PortalExamsCard />
        </Suspense>
      )}
      <DeadlinesCard />
      <DeskTestsCard />
    </div>
  );
}
