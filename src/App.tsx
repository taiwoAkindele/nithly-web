import { createBrowserRouter, RouterProvider } from 'react-router';
import { marketingRoutes } from '@/marketing/routes';

const router = createBrowserRouter(marketingRoutes);

export const App = () => {
  return <RouterProvider router={router} />;
};
