import { createBrowserRouter, RouterProvider } from 'react-router';
import { AppProviders } from '@/app-providers';
import { routes } from '@/routes';

const router = createBrowserRouter(routes);

export const App = () => {
  return (
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>
  );
};
