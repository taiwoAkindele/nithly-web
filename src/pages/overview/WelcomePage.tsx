import { FilePlus2Icon, KeyRoundIcon, NotebookPenIcon, PackagePlusIcon } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { useProfile } from '@/auth/session';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/layouts/page-header';
import { CreateCredential } from '@/pages/vaults/item-dialog';
import { credentialRef, instructionsPath, recordPath } from '@/records/model';
import { RecordDialog } from '@/records/record-form';
import { SettingsCard } from '@/pages/account/settings-layout';

/**
 * Optional first steps for a new account (Step 3F B9). Every action uses the
 * existing create flows, and nothing here is required: Skip goes to Home.
 */
export const WelcomePage = () => {
  const { name } = useProfile();
  const navigate = useNavigate();
  const openRecord = (path: string) => void navigate(path);

  return (
    <>
      <PageHeader
        title={`Welcome to Nithly, ${name.split(' ')[0] ?? name}`}
        description="Your Personal vault is ready. Start with whatever matters most, or skip for now."
      />
      <div className="flex max-w-2xl flex-col gap-4">
        <SettingsCard title="Add something first">
          <div className="grid gap-2 sm:grid-cols-2">
            <CreateCredential
              onSaved={(item) => openRecord(recordPath(credentialRef(item)))}
              trigger={
                <Button variant="secondary" className="justify-start">
                  <KeyRoundIcon aria-hidden /> Save a password
                </Button>
              }
            />
            <RecordDialog
              kind="document"
              onSaved={(record) => openRecord(recordPath(record))}
              trigger={
                <Button variant="secondary" className="justify-start">
                  <FilePlus2Icon aria-hidden /> Add a document
                </Button>
              }
            />
            <RecordDialog
              kind="asset"
              onSaved={(record) => openRecord(recordPath(record))}
              trigger={
                <Button variant="secondary" className="justify-start">
                  <PackagePlusIcon aria-hidden /> Record an asset
                </Button>
              }
            />
            <Button asChild variant="secondary" className="justify-start">
              <Link to={`${instructionsPath}/new`}>
                <NotebookPenIcon aria-hidden /> Write an instruction
              </Link>
            </Button>
          </div>
        </SettingsCard>

        <SettingsCard title="Good to know">
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong>Signing in</strong> uses your passkey. <strong>Unlocking</strong> uses your
              master password, which only you know. If you forget it, your{' '}
              <strong>recovery kit</strong> unlocks your vault.
            </li>
            <li>
              Adding a trusted person shares nothing by itself. You choose exactly what to share,
              and when.
            </li>
          </ul>
        </SettingsCard>

        <Button asChild variant="ghost" className="self-start">
          <Link to="/overview">Skip for now</Link>
        </Button>
      </div>
    </>
  );
};
