import { z } from 'zod';

export const reportRequest = z.strictObject({
  reportType: z.enum(['cybercrime_complaint', 'investigation_summary', 'family_warning', 'safe_reply']),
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
    'This optional reply shares no personal details. If you suspect a scam, you can disengage without responding.']
};

export function makeReport({ reportType, caseContext }) {
  const [title, intro, note] = drafts[reportType];
  const excerpts = ['investigation_summary', 'cybercrime_complaint'].includes(reportType) &&
    Array.isArray(caseContext.evidence)
    ? caseContext.evidence.slice(0, 7).flatMap((entry, i) => {
      if (typeof entry?.extractedText !== 'string' || !entry.extractedText.trim()) return [];
      return [{ label: 'Evidence ' + (i + 1), text: entry.extractedText.trim().slice(0, 700) }];
    }) : [];
  return {
    reportType, title, draft: true, submitted: false,
    text: [intro, ...excerpts.map(({ label, text }) => label + '\n' + text), note].join('\n\n'),
    excerpts,
    ...(reportType === 'cybercrime_complaint'
      ? { reporting: { portal: 'https://cybercrime.gov.in/', financialFraudHelpline: '1930' } } : {})
  };
}
