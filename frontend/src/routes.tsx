import { useEffect } from "react";
import { Navigate, useNavigate, type RouteObject } from "react-router-dom";
import { useCollectionStore } from "./stores/collectionStore";
import { ErrorBoundary } from "./components/ui/ErrorBoundary";
import { Dashboard } from "./pages/Dashboard";
import { Meta } from "./pages/Meta";
import { Pokedex } from "./pages/Pokedex";
import { TeamBuilder } from "./pages/TeamBuilder";
import { MyTeams } from "./pages/MyTeams";
import { TopTeams } from "./pages/TopTeams";
import { Calculator } from "./pages/Calculator";
import { Lab } from "./pages/Lab";
import { Coach } from "./pages/Coach";
import { Docs } from "./pages/Docs";
import { Settings } from "./pages/Settings";
import { Learn } from "./pages/Learn";

/**
 * Child routes of the shell. Single source of truth: the hash router mounts
 * them once and `TabPanels` renders one of them per view tab.
 */
export const appRoutes: RouteObject[] = [
  { index: true, element: <Navigate to="/dashboard" replace /> },
  {
    path: "dashboard",
    element: (
      <ErrorBoundary>
        <Dashboard />
      </ErrorBoundary>
    ),
  },
  {
    path: "meta",
    element: (
      <ErrorBoundary>
        <Meta />
      </ErrorBoundary>
    ),
  },
  { path: "learn", element: <Learn /> },
  { path: "pokedex", element: <Pokedex /> },
  { path: "team-builder", element: <TeamBuilder /> },
  { path: "team-builder/:id", element: <TeamBuilder /> },
  { path: "my-teams", element: <MyTeams /> },
  { path: "box", element: <BoxRedirect /> },
  { path: "top-teams", element: <TopTeams /> },
  { path: "calculator", element: <Calculator /> },
  {
    path: "lab",
    element: (
      <ErrorBoundary>
        <Lab />
      </ErrorBoundary>
    ),
  },
  {
    path: "coach",
    element: (
      <ErrorBoundary>
        <Coach />
      </ErrorBoundary>
    ),
  },
  {
    path: "docs/*",
    element: (
      <ErrorBoundary>
        <Docs />
      </ErrorBoundary>
    ),
  },
  { path: "damage-calc", element: <Navigate to="/calculator" replace /> },
  { path: "settings", element: <Settings /> },
];

/** Old "Mi caja" route: opens the Pokédex on its box tab. */
function BoxRedirect() {
  const navigate = useNavigate();
  useEffect(() => {
    useCollectionStore.getState().setPokedexView("box");
    navigate("/pokedex", { replace: true });
  }, [navigate]);
  return null;
}
