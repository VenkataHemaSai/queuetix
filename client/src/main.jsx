import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { UnsavedChangesProvider } from "./design/UnsavedChanges.jsx";
import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/plus-jakarta-sans/wght.css";
import { App } from "./App.jsx";
import { SessionProvider } from "./features/auth/session.jsx";
import "./styles.css";
import "./product.css";
import "./design/foundation.css";

const queries = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 20_000 } },
});

const router = createBrowserRouter([
  {
    path: "*",
    element: (
      <UnsavedChangesProvider>
        <App />
      </UnsavedChangesProvider>
    ),
  },
]);
createRoot(document.getElementById("root")).render(
  <QueryClientProvider client={queries}>
    <SessionProvider>
      <RouterProvider router={router} />
    </SessionProvider>
  </QueryClientProvider>,
);
