import { Share2Icon } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';

export const ShareLink = ({ id }: { id: string }) => (
  <Button asChild variant="secondary">
    <Link to={'/people/share?record=' + encodeURIComponent(id)}>
      <Share2Icon aria-hidden /> Share
    </Link>
  </Button>
);
