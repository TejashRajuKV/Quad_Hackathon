import { z } from 'zod';

export const reportRequest = z.strictObject({
  reportType: z.enum(['cybercrime_complaint', 'investigation_summary', 'family_warning', 'safe_reply', 'trusted_review']),
  caseContext: z.record(z.string(), z.unknown())
});

const drafts = {
  cybercrime_complaint: ['Cybercrime complaint draft',
    'I received a communication I would like to report. Below are excerpts from the material I received. I can provide the original records and confirm the dates, sender information and any money transferred.',
    'Review this draft and add only details you can confirm. Submit it yourself through the official reporting channel.'],
  investigation_summary: ['Investigation summary',
    'Review these excerpts and independently confirm the sender, the stated terms and any requested action.',
    'This summary includes caller-supplied case material.'],
  family_warning: ['Family warning',
    'I received a message that needs verification. Please pause before acting on any related request and find an official contact independently.',
    'Review before sharing. Remove personal details and avoid forwarding links.'],
  safe_reply: ['Safe reply draft',
    'Thank you for contacting me. I will verify the details through the organization’s published contact information before taking any action.',
    'This optional reply shares no personal details. If you suspect a scam, you can disengage without responding.'],
  trusted_review: ['Review request for someone you trust',
    'Could you help me check a suspicious contact? Please help me find the organization’s official contact information independently.',
    'Review before sharing. Keep account details, verification codes, attachments, and suspect links private.']
};

const protectiveActions = {
  payment_request: 'Please pause any payment until the request has been checked through an official channel.',
  otp_request: 'Keep one-time codes private.',
  password_request: 'Keep passwords private.',
  bank_data_request: 'Keep banking and card details private.',
  identity_document_request: 'Keep identity documents private.',
  app_install_request: 'Avoid installing apps sent by the contact.'
};

export function makeReport({ reportType, caseContext }) {
  const [title, intro, note] = drafts[reportType];
  const kinds = Array.isArray(caseContext.requestedActions) ? caseContext.requestedActions.slice(0, 20) : [];
  const actions = ['family_warning', 'trusted_review'].includes(reportType)
    ? [...new Set(kinds.filter((kind) => typeof kind === 'string' && Object.hasOwn(protectiveActions, kind)))]
      .map((kind) => protectiveActions[kind]) : [];
  if (reportType === 'safe_reply' && kinds.includes('payment_request')) {
    actions.push('I’ll check the fee policy through the organization’s official contact before making any payment.');
  }
  const excerpts = ['investigation_summary', 'cybercrime_complaint'].includes(reportType) &&
    Array.isArray(caseContext.evidence)
    ? caseContext.evidence.slice(0, 7).flatMap((entry, i) => {
      if (typeof entry?.extractedText !== 'string' || !entry.extractedText.trim()) return [];
      return [{ label: 'Evidence ' + (i + 1), text: entry.extractedText.trim().slice(0, 700) }];
    }) : [];
  return {
    reportType, title, draft: true, submitted: false,
    text: [intro, ...actions, ...excerpts.map(({ label, text }) => label + '\n' + text), note].join('\n\n'),
    excerpts,
    ...(reportType === 'cybercrime_complaint'
      ? { reporting: { portal: 'https://cybercrime.gov.in/', financialFraudHelpline: '1930' } } : {})
  };
}
