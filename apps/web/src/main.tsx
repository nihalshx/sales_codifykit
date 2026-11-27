import 'virtual:tokens.css';
import './styles/global.css';
import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Outlet, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HttpError } from './api/client';
import { ToastProvider } from './ui/toast';
import { AuthRedirects, RequireStaff } from './lib/auth';
import { Loading } from './ui/kit';
import Login from './pages/Login';
import Setup from './pages/Setup';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Leads = lazy(() => import('./pages/Leads'));
const Upload = lazy(() => import('./pages/Upload'));
const Team = lazy(() => import('./pages/Team'));
const Targets = lazy(() => import('./pages/Targets'));
const Reports = lazy(() => import('./pages/Reports'));
const Settings = lazy(() => import('./pages/Settings'));
const Account = lazy(() => import('./pages/Account'));
const NotFound = lazy(() => import('./pages/NotFound'));
const MobileApp = lazy(() => import('./m/App'));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: true,
      retry: (n, e) => !(e instanceof HttpError && e.status >= 400 && e.status < 500) && n < 2,
    },
  },
});

function Root() {
  return (
    <>
      <AuthRedirects />
      <Suspense fallback={<Loading />}>
        <Outlet />
      </Suspense>
    </>
  );
}

const staff = (el: React.ReactNode) => <RequireStaff>{el}</RequireStaff>;

const router = createBrowserRouter([
  {
    element: <Root />,
    children: [
      { path: '/login', element: <Login /> },
      { path: '/setup', element: <Setup /> },
      { path: '/', element: staff(<Dashboard />) },
      { path: '/leads', element: staff(<Leads />) },
      { path: '/leads/upload', element: staff(<Upload />) },
      { path: '/team', element: staff(<Team />) },
      { path: '/team/:id', element: staff(<Team />) },
      { path: '/targets', element: staff(<Targets />) },
      { path: '/reports', element: staff(<Reports />) },
      { path: '/settings', element: staff(<Settings />) },
      { path: '/account', element: staff(<Account />) },
      { path: '/m/*', element: <MobileApp /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
);
