// A draft's privacy settings: purpose, lawful basis, notice, retention and consent.
import { useState } from 'react';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { formLimits, retentionDefaults, type LawfulBasis } from '@/api/contracts/contracts';
import { type Draft } from './form-draft';
import { CheckField, panel, selectClass } from './builder-controls';

export const lawfulBasisLabels: Record<LawfulBasis, string> = {
  consent: 'Consent',
  contract: 'Contract',
  legal_obligation: 'Legal obligation',
  vital_interests: 'Vital interests',
  public_interest: 'Public interest or official authority',
  legitimate_interests: 'Legitimate interests',
};

const retentionChoices = [30, 90, 180, 365, 730] as const;

/** The privacy settings of a draft: why the data is collected and how long it is kept. */
export const PrivacyEditor = ({
  draft,
  onChange,
  disabled,
}: {
  draft: Draft;
  onChange: (draft: Draft) => void;
  disabled: boolean;
}) => {
  const { privacy } = draft;
  const setPrivacy = (changes: Partial<Draft['privacy']>) =>
    onChange({ ...draft, privacy: { ...privacy, ...changes } });
  const [policyText, setPolicyText] = useState(privacy.policyUrl ?? '');
  const policyValid = policyText === '' || /^https:\/\/[^\s<>"]+$/.test(policyText);

  return (
    <div className={panel}>
      <Field label="Purpose" hint="Why you’re collecting this information, in plain words.">
        {(control) => (
          <Textarea
            {...control}
            value={privacy.purpose}
            maxLength={formLimits.purpose}
            disabled={disabled}
            onChange={(event) => setPrivacy({ purpose: event.target.value })}
          />
        )}
      </Field>
      <Field
        label="Lawful basis"
        hint="Under the Nigeria Data Protection Act 2023. Ask your adviser if you’re unsure which applies."
      >
        {(control) => (
          <Select
            value={privacy.lawfulBasis ?? ''}
            disabled={disabled}
            onValueChange={(value) => setPrivacy({ lawfulBasis: value as LawfulBasis })}
          >
            <SelectTrigger {...control} className={selectClass}>
              <SelectValue placeholder="Choose a lawful basis" />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(lawfulBasisLabels) as LawfulBasis[]).map((basis) => (
                <SelectItem key={basis} value={basis}>
                  {lawfulBasisLabels[basis]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <Field
        label="Privacy notice"
        hint="Shown under the questions: who collects this, why, and how to ask about it."
      >
        {(control) => (
          <Textarea
            {...control}
            value={privacy.notice}
            maxLength={formLimits.notice}
            disabled={disabled}
            onChange={(event) => setPrivacy({ notice: event.target.value })}
          />
        )}
      </Field>
      <Field
        label="Privacy policy link"
        hint="Optional. A page on your website starting with https://."
        error={policyValid ? undefined : 'Enter a link that starts with https://.'}
      >
        {(control) => (
          <Input
            {...control}
            type="url"
            inputMode="url"
            autoCapitalize="none"
            spellCheck={false}
            value={policyText}
            maxLength={2048}
            disabled={disabled}
            onChange={(event) => {
              const next = event.target.value.trim();
              setPolicyText(next);
              if (next === '') setPrivacy({ policyUrl: null });
              else if (/^https:\/\/[^\s<>"]+$/.test(next)) setPrivacy({ policyUrl: next });
            }}
          />
        )}
      </Field>
      <Field
        label="Keep responses for"
        hint={`After this, responses are deleted. Unless your workspace sets its own, the default is ${retentionDefaults.acceptedDays} days.`}
      >
        {(control) => (
          <Select
            value={privacy.retentionDays === null ? 'default' : String(privacy.retentionDays)}
            disabled={disabled}
            onValueChange={(value) =>
              setPrivacy({ retentionDays: value === 'default' ? null : Number(value) })
            }
          >
            <SelectTrigger {...control} className={selectClass}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="default">Workspace default</SelectItem>
              {[
                ...new Set([
                  ...retentionChoices,
                  ...(privacy.retentionDays ? [privacy.retentionDays] : []),
                ]),
              ]
                .sort((a, b) => a - b)
                .map((days) => (
                  <SelectItem key={days} value={String(days)}>
                    {days.toLocaleString()} days
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <div className="space-y-4 border-t border-divider pt-4">
        <CheckField
          label="Ask for marketing consent"
          checked={privacy.marketingConsent !== null}
          disabled={disabled}
          onChange={(checked) =>
            setPrivacy({ marketingConsent: checked ? { purpose: '', wording: '' } : null })
          }
        />
        {privacy.marketingConsent && (
          <>
            <p className="text-sm text-muted-foreground">
              People see an unticked box. They don’t have to tick it to submit, and the exact
              wording is kept with each consent.
            </p>
            <Field label="What it’s for" hint="Such as Product news and offers.">
              {(control) => (
                <Input
                  {...control}
                  value={privacy.marketingConsent?.purpose ?? ''}
                  maxLength={formLimits.purpose}
                  disabled={disabled}
                  onChange={(event) =>
                    setPrivacy({
                      marketingConsent: {
                        purpose: event.target.value,
                        wording: privacy.marketingConsent?.wording ?? '',
                      },
                    })
                  }
                />
              )}
            </Field>
            <Field label="Wording beside the box">
              {(control) => (
                <Textarea
                  {...control}
                  value={privacy.marketingConsent?.wording ?? ''}
                  maxLength={formLimits.consentWording}
                  disabled={disabled}
                  onChange={(event) =>
                    setPrivacy({
                      marketingConsent: {
                        purpose: privacy.marketingConsent?.purpose ?? '',
                        wording: event.target.value,
                      },
                    })
                  }
                />
              )}
            </Field>
          </>
        )}
      </div>
    </div>
  );
};
