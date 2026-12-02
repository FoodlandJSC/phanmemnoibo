import { Navigate, createBrowserRouter } from 'react-router-dom';
import { DEFAULT_PATH } from './config';
import { featureRoutes } from './featureRoutes';
import { AppShell } from './layout/AppShell';
import { flattenNav } from './nav';
import { NotFoundPage, PlaceholderPage } from './pages/PlaceholderPage';

const pageRoutes = flattenNav().map((entry) => ({
  path: entry.path,
  element: featureRoutes[entry.path] ?? <PlaceholderPage />,
}));

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppShell />,
    children: [
      { index: true, element: <Navigate to={DEFAULT_PATH} replace /> },
      ...pageRoutes,
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
