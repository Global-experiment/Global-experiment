import { ReportLaunchButton } from "@/shared/report/ReportLauncher";
import { Button } from "@/shared/ui/Button";
import { STATISTICS_COPY } from "./copy";

/** The three rows under every statistic's sheet (Statistics.pdf p11, p32): they close the sheet before reporting. */
export function SheetActions({ onLaunch }: { onLaunch: () => void }) {
  const copy = STATISTICS_COPY.actions;
  return (
    <div className="mt-4 flex flex-col gap-2">
      <ReportLaunchButton kind="feedback" icon="lightbulb" fullWidth onLaunch={onLaunch}>
        {copy.feedback}
      </ReportLaunchButton>
      <ReportLaunchButton kind="issue" icon="new_releases" fullWidth onLaunch={onLaunch}>
        {copy.issue}
      </ReportLaunchButton>
      <Button href="/documentation" icon="insert_drive_file" fullWidth>
        {copy.documentation}
      </Button>
    </div>
  );
}
