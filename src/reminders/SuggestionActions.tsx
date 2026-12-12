import { Button } from '@/components/ui/button';
import { LinkedRecord } from './ReminderActions';
import { ReminderDialog } from './ReminderEditor';
import type { Suggestion } from './maintenance';

export const SuggestionActions = ({
  suggestion,
  dismiss,
  showRecordLink = true,
}: {
  suggestion: Suggestion;
  dismiss: (suggestion: Suggestion) => void;
  showRecordLink?: boolean;
}) => (
  <div className="min-w-0 space-y-1">
    <p className="text-sm text-muted-foreground">{suggestion.reason}</p>
    <div className="flex flex-wrap gap-1">
      {showRecordLink && (
        <Button asChild variant="secondary" size="sm">
          <LinkedRecord source={suggestion.record.ref}>{suggestion.action}</LinkedRecord>
        </Button>
      )}
      {suggestion.offerReminder && (
        <ReminderDialog
          source={suggestion.record.ref}
          follow
          trigger={
            <Button variant="secondary" size="sm">
              Set reminder
            </Button>
          }
        />
      )}
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Dismiss suggestion for ${suggestion.record.name}`}
        onClick={() => dismiss(suggestion)}
      >
        Dismiss
      </Button>
    </div>
  </div>
);
