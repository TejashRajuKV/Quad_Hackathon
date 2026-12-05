import { matchesOfficialDomain, officialDomainFor } from './url.js';

const publicContacts = {
  'indiapost.gov.in': {
    source: { title: 'India Post contact directory', url: 'https://www.indiapost.gov.in/help%26Support/contactus' },
    phones: ['1800 266 6868'], emails: ['webinformationmanager@indiapost.gov.in']
  },
  'sbi.co.in': {
    source: { title: 'State Bank of India support directory', url: 'https://bank.sbi/documents/53471/53742/210224-English%2B-%2Bmodified%2Binteractive%2Bbooklet%2Bof%2Bproducts%2B%26%2BServices.pdf/382b2ce6-8668-fb6f-c5f7-b462bce0e3d1#page=53' },
    phones: ['1800 1234', '1800 2100'], emails: ['unauthorisedtransaction@sbi.co.in']
  }
};

const journeyStages = [
  ['vacancy', 'Initial contact or vacancy', /\b(?:job opening|job opportunity|vacancy|open position|hiring for|recruiting for|job title)\b/i],
  ['application', 'Application or screening', /\b(?:apply for|application form|send (?:your )?(?:cv|resume)|shortlisted|screening)\b/i],
  ['interview', 'Interview or assessment', /\b(?:interview|aptitude test|technical assessment)\b/i],
  ['offer', 'Offer and terms', /\b(?:offer letter|employment offer|offer of employment|appointment letter)\b/i],
  ['payment', 'Fee or payment request', /\b(?:registration fee|processing fee|onboarding fee|payable upfront|upfront payment)\b/i],
  ['onboarding', 'Onboarding or start date', /\b(?:joining date|start date|onboarding|report for work)\b/i]
];
const normalizePhone = (value) => value.replace(/\D/g, '').replace(/^(?:0091|91)(?=\d{10,11}$)/, '');

function contactComparison(organizations, emails, facts, references) {
  const officialWebsites = organizations.flatMap(({ value, evidenceIds }) => {
    const domain = officialDomainFor(value);
    if (!domain) return [];
    return [{ organization: value, domain, evidenceIds,
      source: references[domain]?.source ?? { title: value + ' website', url: 'https://' + domain } }];
  });
  if (officialWebsites.length !== 1) return { officialWebsites, officialContacts: [] };
  const [{ domain, source }] = officialWebsites;
  const reference = references[domain];
  const officialContacts = emails.map(({ evidenceId, email, registeredDomain }) => {
    const matches = reference?.emails?.includes(email.toLowerCase());
    const domainMatches = matchesOfficialDomain(registeredDomain, domain);
    return {
      evidenceId, type: 'email', observed: email,
      status: matches ? 'listed_contact' : domainMatches ? 'matches_domain' : registeredDomain ? 'differs_from_domain' : 'unverified',
      officialValue: matches ? email.toLowerCase() : domain, source,
      explanation: matches ? 'The address is listed by the organization. Sender control and affiliation still require verification.'
        : domainMatches ? 'The address uses the organization’s domain. The mailbox and sender remain unverified.'
          : registeredDomain ? 'The address uses a different domain. Ask the organization whether the sender is authorized.'
            : 'The sender domain could not be compared.'
    };
  });
  for (const { value, evidenceId } of facts.filter(({ field }) => field === 'phone')) {
    const contact = reference?.phones?.find((entry) => normalizePhone(entry) === normalizePhone(value));
    officialContacts.push({ evidenceId, type: 'phone', observed: value,
      status: contact ? 'listed_contact' : 'unverified', officialValue: contact ?? null, source,
      explanation: contact
        ? 'This number appears in the organization’s published contact details. Caller ID can still be spoofed.'
        : 'The evidence number was not confirmed by the available published reference. Use the official site to locate the right department.' });
  }
  return { officialWebsites, officialContacts };
}

export function buildCaseInsights({ evidence, facts, organizations, emails, urlChecks, flags, contradictions,
  scamType, references = publicContacts }) {
  const reliability = evidence.map(({ id: evidenceId, type, extractedText }) => {
    if (!extractedText.trim()) return { evidenceId, status: 'no_readable_content',
      explanation: 'The submitted item did not yield readable text. Check the original or provide a clearer copy.' };
    if (type === 'url') return { evidenceId, status: 'url_only',
      explanation: 'The submitted address supports link inspection. The page contents and sender remain unverified.' };
    if (['image', 'pdf', 'audio'].includes(type)) return { evidenceId, status: 'transcribed',
      explanation: 'The app transcribed this material. Compare the findings with the original before relying on them.' };
    return { evidenceId, status: 'submitted_text',
      explanation: 'Findings can be traced to this text. Its author and authenticity remain unverified.' };
  });
  const recruitment = scamType === 'recruitment_fraud' || evidence.some(({ extractedText }) =>
    /\b(?:job vacancy|job interview|offer letter|recruiter|hiring manager|recruiting for|employment offer)\b/i.test(extractedText));
  const recruitmentJourney = recruitment ? journeyStages.flatMap(([stage, label, pattern]) => {
    const mentions = evidence.flatMap(({ id: evidenceId, extractedText }) => {
      const match = pattern.exec(extractedText);
      if (!match) return [];
      const start = Math.max(0, match.index - 45);
      const end = Math.min(extractedText.length, match.index + match[0].length + 90);
      const statedDate = stage === 'onboarding'
        ? facts.find((fact) => fact.field === 'joining_date' && fact.evidenceId === evidenceId)?.value : null;
      return [{ evidenceId, excerpt: extractedText.slice(start, end).trim(), statedDate: statedDate ?? null }];
    });
    if (stage === 'payment') {
      for (const flag of flags.filter(({ kind }) => kind === 'payment_request')) {
        if (!mentions.some(({ evidenceId }) => evidenceId === flag.evidenceId)) {
          mentions.push({ evidenceId: flag.evidenceId, excerpt: flag.excerpt, statedDate: null });
        }
      }
    }
    return mentions.length ? [{ stage, label, mentions }] : [];
  }) : [];
  const recruitmentChecks = recruitment ? [
    { label: 'Vacancy and recruiter', status: 'unverified',
      explanation: 'Ask the organization’s hiring team to confirm the vacancy reference and recruiter.' },
    { label: 'Recruitment fees', status: flags.some(({ kind }) => kind === 'payment_request') ? 'needs_review' : 'no_request_observed',
      explanation: 'Confirm any fee policy with an independently located official contact before paying.' },
    { label: 'Consistency of offer terms',
      status: contradictions.some(({ field }) => ['salary', 'job_title', 'joining_date', 'registration_fee', 'procedure'].includes(field))
        ? 'conflicting_details' : 'needs_confirmation',
      explanation: 'Confirm the role, pay and joining conditions against the official offer.' }
  ] : [];
  const { officialWebsites, officialContacts } = contactComparison(organizations, emails, facts, references);
  const brandSignals = urlChecks.flatMap(({ evidenceId, hostname, indicators }) => indicators
    .filter(({ code }) => ['brand_lookalike', 'misleading_brand_reference', 'deceptive_subdomain', 'unicode_lookalike'].includes(code))
    .map(({ code, explanation }) => ({ evidenceId, hostname, code, explanation })));
  const hasPayment = flags.some(({ kind }) => kind === 'payment_request');
  const verificationQuestions = [
    recruitment ? 'Can your hiring team confirm the vacancy reference and the name of the assigned recruiter?'
      : 'Can your organization confirm that it sent this communication through this channel?',
    ...(hasPayment ? ['Does your organization request a fee for this step, and where is the policy published?'] : []),
    ...new Set(contradictions.map(({ field }) => 'Which ' + field.replaceAll('_', ' ') +
      ' is current, and can you confirm it through your published contact channel?')),
    ...(urlChecks.length ? ['What address should I reach by navigating from your official website?'] : [])
  ];
  return { reliability, recruitmentJourney, recruitmentChecks, officialWebsites, officialContacts, brandSignals, verificationQuestions };
}
