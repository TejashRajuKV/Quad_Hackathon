import { evidenceGraph } from './graph.js';
import { api } from './api.js';
import { redactText } from './privacy.js';
import { array, badge, detail, h, human, label, list, paintIcons, sourceList } from './ui.js';

const riskAreas = { identity: 'Identity', channel: 'Contact channel', link: 'Links', financial: 'Financial', dataExposure: 'Personal data', inconsistency: 'Inconsistencies' };
const score = value => Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
const empty = message => h('p', { class: 'muted' }, message);

function card(title, ...content) {
  return h('article', { class: 'panel result-card' }, h('h2', {}, title), content);
}

function overview(data) {
  const value = score(data.riskIndex);
  const breakdown = h('div', { class: 'score-grid' }, Object.entries(riskAreas).map(([key, title]) => {
    const index = score(data.riskBreakdown?.[key]);
    return h('div', { class: 'score-item' }, h('strong', {}, title), index == null ? empty('Not assessed')
      : h('div', { class: 'score-meter' }, h('meter', { min: 0, max: 100, value: index, 'aria-label': `${title} risk index` }), h('span', {}, String(index))));
  }));
  return [h('div', { class: 'verdict-panel' }, h('div', {}, badge(data.verdict ?? 'insufficient_evidence'),
    h('h2', {}, data.scamType ? human(data.scamType) : 'Contact assessment'), h('p', {}, data.summary ?? 'The service did not return a case summary.')),
  h('div', { class: 'verdict-index' }, h('span', {}, value == null ? '—' : String(value)), h('small', {}, value == null ? 'Risk index unavailable' : 'Risk index out of 100'))),
  card('What to do now', list(data.safetyActions, 'No case-specific actions are available.'), h('a', { href: '#protection' }, 'Open the protection centre')),
  card('Risk breakdown', empty('These scores are heuristic indicators. They do not measure the probability of fraud or guarantee safety.'), breakdown),
  card('What could change this assessment?', list(data.counterfactuals, 'No additional verification scenario was provided.'),
    h('h3', {}, 'What’s missing'), list(data.missingEvidence, 'No missing evidence was listed.')),
  card('Verification limitations', list(data.limitations, 'No case-specific limitations were provided.'),
    data.meta?.verificationMode ? empty(`Verification mode: ${human(data.meta.verificationMode)}`) : null,
    array(data.meta?.unavailableModules).length ? h('div', {}, h('h3', {}, 'Unavailable modules'), list(data.meta.unavailableModules.map(human))) : null)];
}

function evidenceSection(data) {
  const items = array(data.evidence);
  const flags = array(data.redFlags);
  const names = new Map(items.map(item => [item.id, item.name ?? human(item.type)]));
  const reliability = new Map(array(data.insights?.reliability).map(item => [item.evidenceId, item.explanation]));
  const select = h('select', { id: 'evidence-filter' }, h('option', { value: '' }, 'All types'),
    [...new Set(items.map(item => item.type).filter(Boolean))].map(type => h('option', { value: type }, human(type))));
  const evidenceList = h('div', { class: 'stack', 'aria-live': 'polite' });
  function renderEvidence() {
    const visible = items.filter(item => !select.value || item.type === select.value);
    evidenceList.replaceChildren(...(visible.length ? visible.map(item => {
      const excerpts = flags.filter(flag => flag.evidenceId === item.id && typeof flag.excerpt === 'string' && flag.excerpt).map(flag => flag.excerpt);
      let text = typeof item.extractedText === 'string' ? item.extractedText : '';
      const parts = [];
      // Preserve the complete excerpt without creating thousands of elements for repeated short flags.
      for (let count = 0; text && count < 40; count++) {
        let match;
        for (const excerpt of excerpts) {
          const index = text.indexOf(excerpt);
          if (index >= 0 && (!match || index < match.index || index === match.index && excerpt.length > match.excerpt.length)) {
            match = { excerpt, index };
          }
        }
        if (!match) break;
        parts.push(text.slice(0, match.index), h('mark', {}, match.excerpt));
        text = text.slice(match.index + match.excerpt.length);
      }
      if (text) parts.push(text);
      return h('article', { class: 'subcard' }, h('h3', {}, item.name ?? (human(item.type) || 'Evidence item')),
        parts.length ? h('p', { class: 'excerpt' }, parts) : empty('No text was extracted for this item.'),
        reliability.has(item.id) ? empty(reliability.get(item.id)) : null);
    }) : [empty('No evidence items are available for this filter.')]));
  }
  select.addEventListener('change', renderEvidence);
  renderEvidence();

  return [card('Warning signs', flags.length ? h('div', { class: 'stack' }, flags.map(flag => h('article', { class: 'subcard' }, h('div', { class: 'item-heading' }, h('h3', {}, flag.title ?? 'Warning sign'), flag.advisory ? badge('advisory') : flag.severity ? badge(flag.severity) : null),
    flag.excerpt ? h('blockquote', {}, flag.excerpt) : null, flag.explanation ? h('p', {}, flag.explanation) : null, names.has(flag.evidenceId) ? h('small', {}, `Evidence: ${names.get(flag.evidenceId)}`) : null))) : empty('No case-specific warning signs were returned.')),
  card('Submitted evidence', items.length ? h('div', { class: 'filter' }, h('label', { for: 'evidence-filter' }, 'Evidence type'), select) : null, evidenceList),
  card('Extracted names and identifiers', array(data.entities).length ? h('div', { class: 'stack' }, array(data.entities).map(item => h('div', { class: 'subcard item-heading' },
    h('div', {}, h('strong', {}, item.value ?? 'Unnamed entity'), h('p', { class: 'muted' }, [human(item.type), ...array(item.evidenceIds).map(id => names.get(id)).filter(Boolean)].filter(Boolean).join(' · '))), badge(item.status ?? 'unverified')))) : empty('No entities were extracted.')),
  array(data.requestedActions).length ? card('What the sender asked for', list(data.requestedActions.map(human))) : null,
  array(data.urlChecks).length ? card('Link inspection', array(data.urlChecks).map(item => h('div', { class: 'subcard' },
    h('div', { class: 'item-heading' }, h('h3', {}, item.hostname ?? 'Link'), badge(item.verdict ?? 'insufficient_evidence')),
    item.registeredDomain ? empty(`Registered domain: ${item.registeredDomain}`) : null, list(item.indicators),
    item.reputation?.source ? sourceList([item.reputation.source]) : null, list(item.limitations)))) : null,
  array(data.qrCodes).length ? card('QR code findings', array(data.qrCodes).map(item => h('article', { class: 'subcard' },
    h('h3', {}, `${human(item.type)} from ${names.get(item.evidenceId) ?? 'evidence'}`), h('p', { class: 'excerpt' }, item.payload),
    item.inspection?.explanation ? empty(item.inspection.explanation) : null, list(item.inspection?.indicators)))) : null,
  array(data.upiChecks).length ? card('UPI identifier checks', array(data.upiChecks).map(item => h('article', { class: 'subcard' },
    h('strong', {}, item.identifier), empty(item.explanation)))) : null];
}

function identity(data) {
  const renderEntries = (entries, fallback) => array(entries).length ? h('div', { class: 'stack' }, array(entries).map(item => h('article', { class: 'subcard' },
    h('div', { class: 'item-heading' }, h('h3', {}, item.claim ?? item.label ?? 'Claim'), badge(item.status ?? 'unverified')),
    item.explanation ? h('p', {}, item.explanation) : null, data.meta?.demo === true ? null : sourceList(item.sources)))) : empty(fallback);
  const citations = data.meta?.demo === true ? null : sourceList(data.sources);
  const insights = data.insights ?? {};
  const contacts = array(insights.officialContacts);
  return [card('Contact Verification Passport', empty('Review the verification status of each claim before relying on the sender’s identity.'),
    renderEntries(data.verificationPassport, 'No passport entries are available.')),
  card('Claim vs Reality', renderEntries(data.claims, 'No specific claims were returned.')),
  card('Independent verification', list(data.verificationSteps, 'No case-specific verification steps were provided.'),
    h('h3', {}, 'Questions to ask'), list(insights.verificationQuestions, 'No case-specific questions were provided.'),
    h('h3', {}, 'Verification sources'), citations ?? empty('No linked independent sources are available.')),
  array(insights.officialWebsites).length ? card('Official websites', array(insights.officialWebsites).map(item =>
    h('article', { class: 'subcard' }, h('h3', {}, item.organization), empty(item.domain),
      data.meta?.demo === true ? null : sourceList([item.source])))) : null,
  card('Official contact comparison', contacts.length ? contacts.map(item => h('article', { class: 'subcard' },
    h('div', { class: 'item-heading' }, h('h3', {}, item.observed), badge(item.status)),
    item.officialValue ? h('p', {}, 'Published reference: ', item.officialValue) : null,
    empty(item.explanation), data.meta?.demo === true ? null : sourceList([item.source])))
    : empty('No submitted contact could be compared with the available official references.')),
  array(insights.brandSignals).length ? card('Brand impersonation signals', array(insights.brandSignals).map(item =>
    h('article', { class: 'subcard' }, h('h3', {}, item.hostname), empty(item.explanation)))) : null,
  array(data.emailDomains).length ? card('Sender email domains', array(data.emailDomains).map(item => h('div', { class: 'subcard' },
    h('strong', {}, item.email ?? item.hostname ?? 'Email address'), empty(`Registered domain: ${item.registeredDomain ?? 'Unknown'}`),
    item.publicProvider ? empty('This address uses a public email provider.') : null))) : null];
}

function recruitment(data) {
  const names = new Map(array(data.evidence).map(({ id, name }) => [id, name]));
  const stages = array(data.insights?.recruitmentJourney);
  const checks = array(data.insights?.recruitmentChecks);
  return [card('Recruitment journey', empty('Stages are shown in typical hiring order. The excerpts show what was mentioned.'),
    stages.length ? h('ol', { class: 'stack journey-list' }, stages.map(stage => h('li', { class: 'subcard' },
      h('h3', {}, stage.label), array(stage.mentions).map(item => h('div', {},
        h('small', {}, [names.get(item.evidenceId) ?? item.evidenceId, item.statedDate && 'Date in evidence: ' + item.statedDate].filter(Boolean).join(' · ')),
        h('blockquote', {}, item.excerpt)))))) : empty('No recruitment stages were identified.')),
  card('Recruitment process checks', checks.length ? checks.map(item => h('article', { class: 'subcard' },
    h('div', { class: 'item-heading' }, h('h3', {}, item.label), badge(item.status)), empty(item.explanation)))
    : empty('No recruitment process checks were returned.'))];
}

function assistant(data) {
  if (data.meta?.demo === true) return [card('Investigation assistant',
    empty('Run an investigation to ask about your own evidence.'), list(data.verificationSteps))];
  const input = h('textarea', { id: 'assistant-question', rows: 3, maxlength: '1200', required: '' });
  const submit = h('button', { type: 'submit', class: 'button primary' }, 'Ask assistant');
  const answer = h('p', { class: 'excerpt', role: 'status' });
  const form = h('form', { class: 'stack' }, h('label', { for: 'assistant-question' }, 'Your question'), input, submit, answer);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const question = input.value.trim();
    if (!question || submit.disabled) return;
    submit.disabled = true;
    answer.textContent = 'Checking the evidence…';
    try {
      const evidence = array(data.evidence).filter(item => typeof item.extractedText === 'string')
        .map(item => ({ id: item.id, extractedText: redactText(item.extractedText.slice(0, 3600)).text }));
      const result = await api.assistant(redactText(question).text, { evidence });
      answer.textContent = result.answer ?? 'No answer was returned.';
    } catch (error) {
      answer.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  });
  return [card('Investigation assistant', empty('Your question and short evidence excerpts are sent to the AI provider. Review the evidence for private information first.'), form)];
}

function contradictions(data) {
  const items = array(data.contradictions);
  const evidence = new Map(array(data.evidence).map(item => [item.id, item]));
  const side = (item, key) => {
    const source = evidence.get(item[`evidence${key}`]);
    const excerpt = item[`excerpt${key}`] ?? item[`supportingExcerpt${key}`] ?? source?.extractedText;
    return h('div', { class: 'comparison-side', role: 'group',
      'aria-label': `Evidence ${key}: ${source?.name ?? item[`evidence${key}`] ?? 'Unnamed source'}` },
    h('small', {}, source?.name ?? item[`evidence${key}`] ?? `Evidence ${key}`),
    h('strong', {}, item[`value${key}`] ?? 'Value unavailable'), excerpt ? h('blockquote', {}, excerpt) : null);
  };
  return [card('Contradiction centre', items.length ? h('div', { class: 'stack' }, items.map(item => h('article', { class: 'subcard' },
    h('div', { class: 'item-heading' }, h('h3', {}, item.field ?? 'Conflicting detail'), item.severity ? badge(item.severity) : null),
    h('div', { class: 'comparison' }, side(item, 'A'), side(item, 'B')), item.explanation ? h('p', {}, item.explanation) : null,
    item.verificationStep || item.recommendedVerificationStep ? h('p', {}, h('strong', {}, 'How to verify '), item.verificationStep ?? item.recommendedVerificationStep) : null)))
    : empty('No conflicting details were reported. Check the available evidence and any verification limitations.'))];
}

function court(data) {
  const court = data.fraudCourt;
  if (!court || !(court.investigator || court.defender || court.judge)) return [card('AI Fraud Court', empty('An advisory review is unavailable for this case.'))];
  const role = (name, prompt, findings) => h('article', { class: 'subcard' }, h('h3', {}, name), empty(prompt), list(findings, 'No findings were returned.'));
  return [card('AI Fraud Court', empty('An advisory review of the evidence, including reasonable alternative explanations.'),
    h('div', { class: 'comparison' }, role('Investigator', 'What raises concern?', court.investigator?.findings), role('Defender', 'What else could explain it?', court.defender?.findings)),
    h('article', { class: 'subcard judge' }, h('div', { class: 'item-heading' }, h('h3', {}, 'Judge’s assessment'), court.judge?.verdict ? badge(court.judge.verdict) : null),
      h('p', {}, court.judge?.reasoning ?? 'No assessment was returned.'), list(court.judge?.considerations),
      array(court.judge?.unresolvedClaims).length ? h('strong', {}, 'Unresolved claims') : null, list(court.judge?.unresolvedClaims),
      array(court.judge?.recommendedActions).length ? h('strong', {}, 'How to verify') : null, list(court.judge?.recommendedActions)))];
}

function protection(data) {
  const financial = data.financialExposure;
  let amount;
  if (Number.isFinite(financial?.amount)) {
    try { amount = new Intl.NumberFormat('en-IN', { style: 'currency', currency: financial.currency }).format(financial.amount); }
    catch { amount = [financial.amount, financial.currency].filter(value => value != null).join(' '); }
  }
  return [card('Immediate protection', list(data.safetyActions, 'No case-specific actions are available.'), h('a', { href: '#protection' }, 'Open urgent safety and reporting steps')),
    card('Financial exposure', amount ? h('p', {}, h('strong', {}, amount), ' in identified payment requests.') : empty('No financial amount was assessed.'), list(financial?.requests)),
    card('Personal data exposure', list(data.dataExposure, 'No specific personal data exposure was reported.'))];
}

function reporting(data) {
  const demo = data.meta?.demo === true;
  const actions = array(data.safetyActions).map(detail).filter(Boolean);
  const lines = [demo ? 'FICTIONAL SAMPLE • Prepared findings' : 'First Contact Check • Investigation summary',
    `Assessment: ${label(data.verdict ?? 'insufficient_evidence')}`, data.summary,
    ...actions.map(value => `Suggested action: ${value}`), ...array(data.limitations).map(value => `Limitation: ${detail(value)}`)].filter(Boolean);
  const summary = h('textarea', { id: 'report-summary', rows: 8, 'aria-label': 'Editable investigation summary', spellcheck: 'true' });
  summary.value = lines.join('\n');
  const status = h('p', { class: 'muted', role: 'status' });
  const action = (name, handler) => {
    const button = h('button', { type: 'button', class: 'button secondary' }, name);
    button.addEventListener('click', handler);
    return button;
  };
  const copy = action('Copy summary', async () => {
    try { await navigator.clipboard.writeText(summary.value); status.textContent = 'Summary copied.'; }
    catch { summary.focus(); summary.select(); status.textContent = 'Summary selected. Use your device’s copy command.'; }
  });
  const download = action('Download text', () => {
    const url = URL.createObjectURL(new Blob([summary.value], { type: 'text/plain;charset=utf-8' }));
    const link = h('a', { href: url, download: demo ? 'fictional-case-summary.txt' : 'investigation-summary.txt' });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = 'Summary download started.';
  });
  const print = action('Print / save as PDF', () => {
    const page = h('article', { class: 'print-summary' }, h('h1', {}, demo ? 'Fictional case summary' : 'Investigation summary'), h('p', {}, summary.value));
    document.body.append(page);
    try { window.print(); } finally { page.remove(); }
  });
  const share = navigator.share ? action('Share summary', async () => {
    try { await navigator.share({ title: demo ? 'Fictional case summary' : 'Investigation summary', text: summary.value }); status.textContent = 'Summary shared.'; }
    catch (error) { if (error.name !== 'AbortError') status.textContent = 'Sharing was unavailable. You can copy or download the summary.'; }
  }) : null;
  const draft = demo ? null : action('Start complaint draft', async () => {
    const template = 'Cybercrime complaint draft\nDate and time of contact: [add if known]\nHow I was contacted: [add channel]\nSender’s claimed identity: [add if known]\nWhat I received: [describe the original evidence]\nWhat I did or shared: [describe what happened]\nAmount sent or lost, if any: [enter amount or none]\nSupporting references: [add if relevant]';
    draft.disabled = true;
    try {
      const evidence = array(data.evidence).filter(item => item.type !== 'url' && typeof item.extractedText === 'string')
        .map(item => ({ extractedText: redactText(item.extractedText.slice(0, 700)).text }));
      const prepared = await api.report('cybercrime_complaint', { evidence });
      const excerpts = array(prepared.excerpts).filter(item => typeof item?.text === 'string')
        .map((item, index) => `Evidence ${index + 1}\n${item.text}`);
      summary.value = [template, ...excerpts].join('\n\n');
      status.textContent = 'Draft ready to edit. Review every detail before submitting it yourself.';
    } catch {
      summary.value = template;
      status.textContent = 'An editable template is ready. Add the details you can confirm.';
    } finally {
      draft.disabled = false;
    }
    summary.focus();
  });
  const prepareDraft = (name, reportType, preview) => {
    const button = action(name, async () => {
      button.disabled = true;
      try {
        const result = demo ? { text: 'FICTIONAL SAMPLE\n\n' + preview }
          : await api.report(reportType, { requestedActions: data.requestedActions ?? [] });
        summary.value = result.text ?? '';
        summary.focus();
        status.textContent = 'Draft ready. Review it before copying or sharing.';
      } catch (error) {
        status.textContent = error.message;
      } finally {
        button.disabled = false;
      }
    });
    return button;
  };
  const family = prepareDraft('Create family alert', 'family_warning',
    'I received a message that needs verification. Please pause before acting and find an official contact independently.');
  const review = prepareDraft('Ask a trusted person', 'trusted_review',
    'Could you help me check a suspicious contact and find the organization’s official information independently?');
  const reply = prepareDraft('Draft a safe reply', 'safe_reply',
    'Thank you. I’ll check the details through the organization’s official contact channels before I act.');
  return [card('Download or share a summary', empty('Review and remove any private information before sharing.'), summary,
    h('div', { class: 'actions report-actions' }, copy, download, print, share, draft), status),
  card('Prepare a message', empty('Review the draft and choose how to use it. A draft is never sent automatically.'), h('div', { class: 'actions' }, family, review, reply)),
  card('Report cyber fraud in India', h('p', {}, 'For financial cyber fraud, call ', h('a', { href: 'tel:1930' }, '1930'), '.'),
    h('a', { class: 'button secondary', href: 'https://cybercrime.gov.in/', target: '_blank', rel: 'noopener noreferrer' }, 'Open official reporting portal', h('span', { 'data-icon': 'external' })))];
}

export function renderResults(target, data) {
  const sections = [
    ['overview', 'Overview', () => overview(data)], ['evidence', 'Evidence', () => evidenceSection(data)],
    ['identity', 'Identity verification', () => identity(data)], ['contradictions', 'Contradictions', () => contradictions(data)],
    ['graph', 'Evidence graph', () => [card('Evidence graph', evidenceGraph(data.graph, data.evidence, data.entities))]],
    ['court', 'AI Fraud Court', () => court(data)], ['safety', 'Protection', () => protection(data)], ['reports', 'Reports', () => reporting(data)],
    ...(data.scamType === 'recruitment_fraud' || array(data.insights?.recruitmentChecks).length
      ? [['journey', 'Recruitment journey', () => recruitment(data)]] : []),
    ['assistant', 'Assistant', () => assistant(data)],
  ];
  const tabs = h('div', { class: 'result-tabs', role: 'tablist', 'aria-label': 'Investigation sections' });
  const panels = h('div', { class: 'result-panels' });
  const tabButtons = [];
  const tabPanels = [];

  function activate(index, focus = false) {
    tabButtons.forEach((tab, position) => {
      tab.tabIndex = position === index ? 0 : -1;
      tab.setAttribute('aria-selected', String(position === index));
      tabPanels[position].hidden = position !== index;
    });
    if (focus) tabButtons[index].focus();
  }

  sections.forEach(([key, title, render], index) => {
    const tab = h('button', { type: 'button', role: 'tab', id: `tab-${key}`, 'aria-controls': `panel-${key}` }, title);
    const panel = h('section', { role: 'tabpanel', id: `panel-${key}`, 'aria-labelledby': `tab-${key}`, tabindex: '0', class: 'stack' }, render());
    tab.addEventListener('click', () => activate(index));
    tab.addEventListener('keydown', event => {
      const next = { ArrowLeft: (index + sections.length - 1) % sections.length, ArrowRight: (index + 1) % sections.length, Home: 0, End: sections.length - 1 }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      activate(next, true);
    });
    tabButtons.push(tab);
    tabPanels.push(panel);
    tabs.append(tab);
    panels.append(panel);
  });
  activate(0);
  const demo = data.meta?.demo === true ? h('p', { class: 'notice demo-notice' }, h('span', { 'data-icon': 'file' }), 'Fictional sample. The evidence and findings were prepared for demonstration.') : null;
  target.replaceChildren(...[demo, tabs, panels].filter(Boolean));
  paintIcons(target);
}
