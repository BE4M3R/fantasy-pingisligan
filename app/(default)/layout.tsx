import { DocumentLayout } from "@/app/document-layout";
import { PageRefresh } from "@/app/page-refresh";
import { PwaInstallProvider } from "@/app/pwa-install-provider";

export { metadata } from "@/app/document-layout";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <DocumentLayout language="sv">
      <PwaInstallProvider>
        <PageRefresh>{children}</PageRefresh>
      </PwaInstallProvider>
    </DocumentLayout>
  );
}
