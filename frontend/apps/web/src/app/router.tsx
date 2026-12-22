import { Navigate, createBrowserRouter } from 'react-router-dom';
import { LoginPage, RequireAuth } from '@/features/system/auth';
import { PageAccess, PermissionsProvider, useNavAccess } from './access';
import { COMPANY_NAME, LOGIN_PATH } from './config';
import { featureRoutes } from './featureRoutes';
import { AppShell } from './layout/AppShell';
import { flattenNav } from './nav';
import { NotFoundPage, PlaceholderPage } from './pages/PlaceholderPage';

// Mục chỉ mở hộp thoại (dialog) không có đường dẫn riêng.
const pageRoutes = flattenNav()
  .filter((entry) => !entry.dialog)
  .map((entry) => ({
    path: entry.path,
    element: (
      <PageAccess path={entry.path}>{featureRoutes[entry.path] ?? <PlaceholderPage />}</PageAccess>
    ),
  }));

function HomeRedirect() {
  const { homePath } = useNavAccess();
  return <Navigate to={homePath()} replace />;
}

export const router = createBrowserRouter([
  { path: LOGIN_PATH, element: <LoginPage companyName={COMPANY_NAME} defaultPath="/" /> },
  {
    path: '/',
    element: (
      <RequireAuth loginPath={LOGIN_PATH}>
        <PermissionsProvider>
          <AppShell />
        </PermissionsProvider>
      </RequireAuth>
    ),
    children: [
      { index: true, element: <HomeRedirect /> },
      ...pageRoutes,
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
