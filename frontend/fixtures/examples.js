export const samples = [
  { id: 'recruitment', title: 'Unexpected job offer', channel: 'Email + messages', description: 'A promise of high pay, a contradictory offer letter, and a request for an upfront fee.' },
  { id: 'bank', title: 'Urgent KYC update', channel: 'SMS', description: 'A message says your account will be suspended unless you follow a link.' },
  { id: 'courier', title: 'Unexpected delivery fee', channel: 'SMS', description: 'A delivery message asks for a small payment to release a package.' },
  { id: 'routine', title: 'Recruitment follow-up', channel: 'Email', description: 'A recruiter schedules an interview and makes no payment or credential requests.' },
  { id: 'unknown', title: 'A message with little context', channel: 'WhatsApp', description: 'A short greeting gives you little information about the sender or their intention.' },
];

const cases = {
  recruitment: {
    scamType: 'recruitment_fraud', verdict: 'high_risk', riskIndex: 84,
    summary: 'The sender requested an upfront fee, and the advertised salary differs from the offer letter. The recruiter’s affiliation remains unverified.',
    riskBreakdown: { identity: 80, channel: 55, link: null, financial: 95, dataExposure: null, inconsistency: 90 },
    evidence: [
      { id: 'e1', type: 'text', name: 'Recruiter message', extractedText: 'Northwind Talent is recruiting a junior analyst. Salary: ₹12 lakh per year.' },
      { id: 'e2', type: 'pdf', name: 'Offer letter', extractedText: 'Northwind Talent · Junior Analyst · Annual compensation: ₹8 lakh.' },
      { id: 'e3', type: 'text', name: 'Follow-up email', extractedText: 'Send ₹2,999 as a registration fee before we can issue your joining date.' },
    ],
    entities: [
      { id: 'entity_org', type: 'organization', value: 'Northwind Talent', status: 'unverified', evidenceIds: ['e1', 'e2'] },
      { id: 'entity_payment', type: 'payment', value: '₹2,999 registration fee', status: 'suspicious', evidenceIds: ['e3'] },
    ],
    redFlags: [{ id: 'fee', title: 'Upfront payment requested', severity: 'high', excerpt: 'Send ₹2,999 as a registration fee', explanation: 'The fee is required before the sender will issue a joining date.', evidenceId: 'e3' }],
    contradictions: [{ id: 'salary', field: 'Annual salary', valueA: '₹12 lakh', valueB: '₹8 lakh', evidenceA: 'e1', evidenceB: 'e2', excerptA: 'Salary: ₹12 lakh per year.', excerptB: 'Annual compensation: ₹8 lakh.', severity: 'high', explanation: 'Two documents for the same role list different annual salaries.', verificationStep: 'Ask official HR to confirm the role and compensation in writing.' }],
    claims: [{ claim: 'The sender represents Northwind Talent', status: 'unverified', explanation: 'Both references to the company came from the sender.', sources: [] }],
    verificationPassport: [
      { label: 'Recruiter affiliation', status: 'unverified', explanation: 'The evidence does not establish an affiliation.' },
      { label: 'Salary terms', status: 'contradicted', explanation: 'The message and offer letter list different salaries.' },
      { label: 'Registration fee', status: 'suspicious', explanation: 'The sender requests payment before joining.' },
    ],
    graph: {
      nodes: [
        { id: 'entity_org', label: 'Northwind Talent', type: 'organization', status: 'unverified' },
        { id: 'e1', label: 'Recruiter message', type: 'document' },
        { id: 'e2', label: 'Offer letter', type: 'document' },
        { id: 'e3', label: 'Follow-up email', type: 'document' },
        { id: 'entity_payment', label: '₹2,999 fee', type: 'payment', status: 'suspicious' },
      ],
      edges: [
        { source: 'e1', target: 'entity_org', label: 'names organisation' },
        { source: 'e2', target: 'entity_org', label: 'names organisation' },
        { source: 'e3', target: 'entity_payment', label: 'requests payment' },
      ],
    },
    fraudCourt: {
      investigator: { findings: ['The message and offer letter disagree on salary.', 'The sender made an upfront fee a condition of joining.'] },
      defender: { findings: ['An outdated template could explain a salary mismatch.', 'There is no independent evidence about the sender’s affiliation.'] },
      judge: { verdict: 'high_risk', reasoning: 'The payment demand and inconsistent offer warrant pausing until official HR confirms the details independently.' },
    },
    financialExposure: { currency: 'INR', amount: 2999, requests: ['Registration fee'] },
    missingEvidence: ['Official job listing', 'Independent confirmation of recruiter affiliation'],
    counterfactuals: ['Written confirmation from independently contacted HR could clarify the vacancy and compensation.'],
    verificationSteps: ['Find the organisation’s official website yourself.', 'Ask official HR about the role, salary and fee policy.'],
    safetyActions: ['Do not send the registration fee.', 'Verify the vacancy and recruiter through official HR.'],
    insights: {
      recruitmentJourney: [
        { stage: 'vacancy', label: 'Initial contact or vacancy', mentions: [{ evidenceId: 'e1', excerpt: 'Northwind Talent is recruiting a junior analyst.' }] },
        { stage: 'offer', label: 'Offer and terms', mentions: [{ evidenceId: 'e2', excerpt: 'Annual compensation: ₹8 lakh.' }] },
        { stage: 'payment', label: 'Fee or payment request', mentions: [{ evidenceId: 'e3', excerpt: 'Send ₹2,999 as a registration fee before we can issue your joining date.' }] }
      ],
      recruitmentChecks: [
        { label: 'Vacancy and recruiter', status: 'unverified', explanation: 'Confirm the recruiter through official HR.' },
        { label: 'Consistency of offer terms', status: 'conflicting_details', explanation: 'Ask official HR which salary is current.' }
      ],
      verificationQuestions: ['Can you confirm the recruiter, annual salary, and whether there is a registration fee?']
    },
  },
  bank: {
    scamType: 'bank_kyc_fraud', verdict: 'high_risk', riskIndex: 88,
    summary: 'An urgent KYC request points to an unverified website and asks for a one-time password.',
    riskBreakdown: { identity: 75, link: 85, dataExposure: 92 },
    evidence: [{ id: 'e1', type: 'text', name: 'KYC text', extractedText: 'Account suspension today. Enter your OTP at https://verify-kyc.example to reactivate.' }],
    redFlags: [{ title: 'One-time password requested', severity: 'high', excerpt: 'Enter your OTP', evidenceId: 'e1' }],
    dataExposure: [{ type: 'One-time password', risk: 'An OTP could be used to gain access to your account.' }],
    missingEvidence: ['A matching notice in the official banking app'],
    verificationSteps: ['Open your bank’s official app or contact the phone number on your bank card.'],
    safetyActions: ['Avoid the supplied link.', 'Keep the one-time password private.'],
  },
  courier: {
    scamType: 'courier_fraud', verdict: 'suspicious', riskIndex: 67,
    summary: 'The unexpected text requests a delivery fee through an unverified link.',
    riskBreakdown: { channel: 60, link: 75, financial: 60 },
    evidence: [{ id: 'e1', type: 'text', name: 'Delivery text', extractedText: 'Delivery held. Pay ₹25 at https://parcel-release.example within two hours.' }],
    redFlags: [{ title: 'Unexpected delivery fee', severity: 'medium', excerpt: 'Pay ₹25', evidenceId: 'e1' }],
    financialExposure: { amount: 25, currency: 'INR', requests: ['Delivery release fee'] },
    verificationSteps: ['Check the original order and use the courier’s official tracking site.'],
    safetyActions: ['Pause payment until you confirm the delivery independently.'],
  },
  routine: {
    scamType: null, verdict: 'low_observed_risk', riskIndex: 18,
    summary: 'The message describes an ordinary interview and contains no payment or credential request. The sender’s affiliation is still unverified.',
    riskBreakdown: { financial: 5, dataExposure: 5 },
    evidence: [{ id: 'e1', type: 'text', name: 'Interview email', extractedText: 'Thanks for applying for the analyst vacancy. Please let us know when you can attend an introductory interview.' }],
    verificationSteps: ['Compare the message with the application you submitted and confirm the recruiter through the company’s official site.'],
    safetyActions: ['Use official company contact details to confirm the invitation.'],
  },
  unknown: {
    verdict: 'insufficient_evidence', riskIndex: null,
    summary: 'The greeting does not include enough information to assess the sender or their intention.',
    evidence: [{ id: 'e1', type: 'text', name: 'WhatsApp message', extractedText: 'Hi, are you available?' }],
    missingEvidence: ['Sender’s claimed identity', 'Full message or request', 'Any related screenshot, link or document'],
    safetyActions: ['Keep money and personal information private while the context is unclear.'],
  },
};

export function sampleResult(id) {
  if (!Object.hasOwn(cases, id)) throw new Error('This sample could not be found.');
  const sample = cases[id];
  // Match the production response shape without contacting the backend.
  return structuredClone({
    caseId: `demo_${id}`, scamType: null, riskBreakdown: {}, evidence: [], entities: [], redFlags: [],
    contradictions: [], claims: [], verificationPassport: [], graph: { nodes: [], edges: [] },
    fraudCourt: null, financialExposure: null, dataExposure: [], missingEvidence: [], counterfactuals: [],
    verificationSteps: [], safetyActions: [], sources: [], ...sample,
    limitations: ['Fictional evidence and prepared findings. No independent verification was performed.'],
    meta: {
      demo: true, verificationMode: 'limited', completedModules: [],
      unavailableModules: id === 'recruitment' ? [] : ['evidence_graph', 'fraud_court', 'verification_passport'],
    },
  });
}
