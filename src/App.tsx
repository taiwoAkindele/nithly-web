import { TooltipProvider } from '@/components/ui/tooltip';
import { ToastProvider } from '@/components/ui/toast';
import { StyleReferencePage } from '@/pages/style-reference/StyleReferencePage';

// Only the style reference exists until the design system is approved.
// Product screens come after that review.
export const App = () => {
  return (
    <TooltipProvider delayDuration={300}>
      <ToastProvider>
        <StyleReferencePage />
      </ToastProvider>
    </TooltipProvider>
  );
};
