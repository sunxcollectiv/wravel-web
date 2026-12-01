import { createBrowserRouter } from "react-router";
import { Chrome } from "./chrome";
import { DeleteAccount } from "./pages/delete-account/DeleteAccount";
import { Landing } from "./pages/landing/Landing";
import { NotFound } from "./pages/NotFound";
import { Privacy } from "./pages/privacy/Privacy";
import { Support } from "./pages/support/Support";

/**
 * The route tree. Pages are grouped by the chrome they get: everything under
 * the `Chrome` layout route has the site header and footer. A route that wants
 * no chrome (or a different one) goes under its own layout group instead, e.g.
 *   { element: <BareChrome />, children: [{ path: "embed/:id", element: ... }] }
 */
export const router = createBrowserRouter([
  {
    element: <Chrome />,
    children: [
      { index: true, element: <Landing /> },
      { path: "support", element: <Support /> },
      { path: "privacy", element: <Privacy /> },
      { path: "delete-account", element: <DeleteAccount /> },
      { path: "*", element: <NotFound /> },
    ],
  },
]);
