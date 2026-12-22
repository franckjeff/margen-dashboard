import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { AuthProvider } from "./auth/AuthProvider";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { ConfirmProvider } from "./components/Confirm";
import { NoticeProvider } from "./components/Notice";
import { watchBack } from "./lib/backGuard";
import { isExpected, logBackgroundErrors, logError } from "./lib/errorLog";
import { dropFreshMark } from "./lib/newVersion";
import { startViewAs } from "./lib/viewAs";
import "./styles.css";

logBackgroundErrors();
watchBack();
dropFreshMark();

const queryClient = new QueryClient({
  // Every failed load or save is logged for admins, except the ones the user can fix themselves.
  queryCache: new QueryCache({ onError: (error) => isExpected(error) || logError("database", error) }),
  mutationCache: new MutationCache({ onError: (error) => isExpected(error) || logError("database", error) }),
  defaultOptions: {
    queries: {
      // Data counts as fresh for 30 seconds; after that, coming back to the tab or a page
      // refetches it in the background, so changes made by other users show up.
      staleTime: 30_000,
      retry: 1,
    },
  },
});

const root = createRoot(document.getElementById("app")!);
const render = () =>
  root.render(
    <StrictMode>
      <ErrorBoundary whole>
        <QueryClientProvider client={queryClient}>
          <NoticeProvider>
            <ConfirmProvider>
              <AuthProvider>
                <App />
              </AuthProvider>
            </ConfirmProvider>
          </NoticeProvider>
        </QueryClientProvider>
      </ErrorBoundary>
    </StrictMode>,
  );

// A tab opened by View as first signs in as that user (src/lib/viewAs.ts); every other tab starts straight away.
startViewAs().then(
  (problem) => {
    if (problem === null) render();
    else if (problem) root.render(<p className="loading">{problem}</p>);
  },
  () => root.render(<p className="loading">Couldn&apos;t open the view.</p>),
);
