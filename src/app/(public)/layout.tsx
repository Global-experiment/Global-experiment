import { ConsentProvider } from "@/shared/consent/ConsentProvider";
import { ReportLauncherProvider } from "@/shared/report/ReportLauncher";
import { ToastHost } from "@/shared/ui/toast";

/**
 * Public site: every "Send feedback" / "Report issue" entry point opens its
 * qualification sheet over the current page (see ReportLauncher). The
 * toast host shows "Link copied to clipboard" and the other public toasts.
 * The data-collection banner and Matomo (after Accept) live here, on public
 * pages only: the admin has its own layout and is never tracked.
 */
export default function PublicLayout({ children }: LayoutProps<"/">) {
  return (
    <ConsentProvider>
      <ReportLauncherProvider>
        {children}
        <ToastHost />
      </ReportLauncherProvider>
    </ConsentProvider>
  );
}
