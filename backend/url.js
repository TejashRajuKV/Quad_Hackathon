import { isIP } from 'node:net';
import { domainToUnicode } from 'node:url';
import { getDomain } from 'tldts';
import { invalid } from './errors.js';

const brands = new Map(Object.entries({
  google: 'google.com', microsoft: 'microsoft.com', amazon: 'amazon.com',
  flipkart: 'flipkart.com', infosys: 'infosys.com', wipro: 'wipro.com',
  accenture: 'accenture.com', tcs: 'tcs.com', hdfcbank: 'hdfcbank.com',
  icicibank: 'icicibank.com', sbi: 'sbi.co.in', indiapost: 'indiapost.gov.in',
  dhl: 'dhl.com', fedex: 'fedex.com', linkedin: 'linkedin.com'
}));
const shorteners = new Set(['bit.ly', 'tinyurl.com', 't.co', 'ow.ly', 'is.gd', 'cutt.ly', 'rb.gy']);
const brandAliases = new Map([
  ['statebankofindia', 'sbi'], ['tataconsultancyservices', 'tcs'],
  ['amazonwebservices', 'amazon'], ['indianpost', 'indiapost'],
  ['infosystechnologies', 'infosys'], ['wiprotechnologies', 'wipro']
]);
const alternateOfficialHosts = new Map([['sbi.co.in', ['bank.sbi']]]);

export function matchesOfficialDomain(hostname, domain, allowSubdomains = false) {
  if (!hostname || !domain) return false;
  const host = hostname.replace(/^www\.|\.$/g, '');
  return [domain, ...(alternateOfficialHosts.get(domain) || [])].some((official) =>
    host === official || allowSubdomains && host.endsWith('.' + official));
}

export function officialDomainFor(name) {
  const key = name.toLowerCase().replace(/\b(?:pvt|private|ltd|limited|inc|corp|corporation|llp)\b/g, '')
    .replace(/[^a-z]/g, '');
  return brands.get(brandAliases.get(key) || key) || null;
}
const confusables = { а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', х: 'x', у: 'y', і: 'i', ј: 'j',
  ѕ: 's', ԁ: 'd', ӏ: 'l', α: 'a', ο: 'o', ρ: 'p', ε: 'e', ι: 'i', ν: 'v', ı: 'i' };
const skeleton = (label) => [...label.normalize('NFKC').toLowerCase()]
  .map((letter) => confusables[letter] || letter).join('');

function oneEdit(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  const offset = [...a].findIndex((letter, i) => letter !== b[i]);
  if (offset < 0) return b.length === a.length + 1;
  if (a.length === b.length) {
    return a.slice(offset + 1) === b.slice(offset + 1) ||
      (a[offset] === b[offset + 1] && a[offset + 1] === b[offset] &&
       a.slice(offset + 2) === b.slice(offset + 2));
  }
  return a.slice(offset + (a.length > b.length ? 1 : 0)) ===
    b.slice(offset + (b.length > a.length ? 1 : 0));
}

export function parseWebUrl(value) {
  if (typeof value !== 'string' || value.length > 4096 || /[\s\\\p{Cc}\p{Cf}]/u.test(value)) {
    throw invalid('Enter a valid HTTP or HTTPS URL.');
  }
  const input = value.startsWith('//') ? 'https:' + value :
    (/^[\w+.-]+:\/\//.test(value) || /^(?:javascript|data|file|mailto):/i.test(value))
      ? value : 'https://' + value;
  let url;
  try {
    url = new URL(input);
  } catch {
    throw invalid('Enter a valid HTTP or HTTPS URL.');
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw invalid('Only HTTP and HTTPS URLs are supported.');
  return url;
}

export const siteDomain = (hostname) =>
  getDomain(hostname, { allowPrivateDomains: true }) || null;

export function inspectUrl(value, displayedUrl) {
  const url = parseWebUrl(value);
  const hostname = url.hostname.replace(/\.$/, '');
  const registeredDomain = siteDomain(hostname);
  const indicators = [];
  const add = (code, severity, explanation) => indicators.push({ code, severity, explanation });
  const unicode = domainToUnicode(hostname);
  const label = skeleton(domainToUnicode(registeredDomain || hostname).split('.')[0]);
  if (url.username || url.password) add('embedded_credentials', 'high', 'Text before @ is account information. The host after @ is the destination.');
  if (isIP(hostname.replace(/^\[|\]$/g, ''))) add('ip_address', 'medium', 'The link points directly to an IP address.');
  if (shorteners.has(registeredDomain)) add('shortener', 'medium', 'The shortened link hides the destination.');
  if (hostname.includes('xn--')) add('punycode', 'low', 'The domain uses an internationalized encoding. Check the spelling independently.');
  if (skeleton(unicode) !== unicode.toLowerCase() && /[^\x00-\x7f]/.test(unicode)) {
    add('unicode_lookalike', 'medium', 'Some domain characters resemble letters from another alphabet.');
  }
  if (url.port) add('unusual_port', 'low', 'The link uses a non-default network port.');
  if (/^http:\/\//i.test(value)) add('plain_http', 'low', 'The submitted URL explicitly uses unencrypted HTTP.');
  if (hostname.split('.').length >= 5 || /%[0-9a-f]{2}/i.test(url.pathname) && url.pathname.length > 100) {
    add('unusual_structure', 'low', 'The link structure can make the destination harder to read.');
  }

  for (const [brand, official] of brands) {
    if (matchesOfficialDomain(hostname, official, true)) continue;
    if (hostname.includes(official + '.')) {
      add('deceptive_subdomain', 'high', 'The familiar domain appears before the actual registered domain.');
      break;
    }
    if (label === brand || oneEdit(label, brand)) {
      add('brand_lookalike', label === brand ? 'medium' : 'high',
        'The registered domain resembles a known brand name. Check who owns it independently.');
      break;
    }
    const brandToken = new RegExp('(?:^|[.\\/_-])' + brand + '(?:$|[.\\/_-])', 'i');
    if (brandToken.test(hostname + url.pathname)) {
      add('misleading_brand_reference', 'medium', 'The URL includes a brand name on a different domain.');
      break;
    }
  }

  if (displayedUrl && parseWebUrl(displayedUrl).host !== url.host) {
    add('display_destination_mismatch', 'high', 'The visible link shows a different host from its actual destination.');
  }
  return {
    hostname, registeredDomain, indicators,
    verdict: indicators.some(({ severity }) => severity === 'high' || severity === 'medium')
      ? 'suspicious' : 'insufficient_evidence',
    limitations: ['The destination was not visited. Ownership, redirects, HTTPS availability and page content were not verified.']
  };
}
