import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findExactCustomerNameInTranscript,
  matchCustomer,
} from '../src/services/customerMatchService.js';

const CUSTOMERS = [
  { id: '1', name: 'Sharma Traders', contact_person: 'Rajesh Sharma', city: 'Bengaluru', aliases: ['Sharma Traders Bengaluru', 'शर्मा ट्रेडर्स', 'ಶರ್ಮಾ ಟ್ರೇಡರ್ಸ್'], outstanding_balance: 85000 },
  { id: '2', name: 'Sharma Hardware', contact_person: 'Suresh Sharma', city: 'Mysuru', aliases: ['Sharma Hardware Mysuru', 'शर्मा हार्डवेयर', 'ಶರ್ಮಾ ಹಾರ್ಡ್‌ವೇರ್'], outstanding_balance: 42500 },
  { id: '3', name: 'Patel Enterprises', contact_person: 'Mahesh Patel', city: 'Ahmedabad', aliases: ['Patel Enterprises Ahmedabad', 'पटेल एंटरप्राइजेज', 'ಪಟೇಲ್ ಎಂಟರ್‌ಪ್ರೈಸಸ್'], outstanding_balance: 120000 },
  { id: '4', name: 'Patel Building Materials', contact_person: 'Ramesh Patel', city: 'Hubballi', aliases: ['Patel Building', 'Patel Materials', 'पटेल बिल्डिंग मैटेरियल्स'], outstanding_balance: 64000 },
  { id: '5', name: 'Rao Electricals', contact_person: 'Venkatesh Rao', city: 'Bengaluru', aliases: ['Rao Electrical', 'राव इलेक्ट्रिकल्स'], outstanding_balance: 55000 },
  { id: '6', name: 'Rao Electronics', contact_person: 'Srinivas Rao', city: 'Mangaluru', aliases: ['Rao Electronic', 'राव इलेक्ट्रॉनिक्स'], outstanding_balance: 38000 },
  { id: '7', name: 'Sri Lakshmi Stores', contact_person: 'Lakshmi Narayanan', city: 'Tumakuru', aliases: ['Shree Lakshmi Stores'], outstanding_balance: 29000 },
  { id: '8', name: 'Sri Lakshmi Agencies', contact_person: 'Karthik Shetty', city: 'Bengaluru', aliases: ['Shree Lakshmi Agencies'], outstanding_balance: 76000 },
  { id: '9', name: 'Verma Medicals', contact_person: 'Anil Verma', city: 'Pune', aliases: ['Verma Medical', 'वर्मा मेडिकल्स'], outstanding_balance: 31500 },
  { id: '10', name: 'Varma Distributors', contact_person: 'Deepak Varma', city: 'Hyderabad', aliases: ['Varma Distributor'], outstanding_balance: 95000 },
  { id: '11', name: 'Mehta Textiles', contact_person: 'Kiran Mehta', city: 'Surat', aliases: ['Mehta Textile'], outstanding_balance: 110000 },
  { id: '12', name: 'Kumar Auto Parts', contact_person: 'Ravi Kumar', city: 'Chennai', aliases: ['Kumar Auto'], outstanding_balance: 47000 },
  { id: '13', name: 'Greenline Logistics', contact_person: 'Arun Nair', city: 'Kochi', aliases: ['Green Line Logistics'], outstanding_balance: 68000 },
  { id: '14', name: 'Cauvery Agro Tech', contact_person: 'Manjunath Gowda', city: 'Mandya', aliases: ['Kaveri Agro Tech', 'ಕಾವೇರಿ ಅಗ್ರೋ ಟೆಕ್'], outstanding_balance: 52000 },
];

test('Null or blank customer name returns missing status', () => {
  const res = matchCustomer(null, CUSTOMERS);
  assert.equal(res.status, 'missing');
  assert.equal(res.selectedCandidate, null);
  assert.equal(res.requiresSelection, true);
});

test('Unique normalized exact match takes priority over fuzzy matching', () => {
  const res = matchCustomer('  sharma traders.  ', CUSTOMERS);
  assert.equal(res.status, 'exact');
  assert.equal(res.selectedCandidate.name, 'Sharma Traders');
  assert.equal(res.requiresSelection, false);

  const raoElec = matchCustomer('Rao Electricals', CUSTOMERS);
  assert.equal(raoElec.status, 'exact');
  assert.equal(raoElec.selectedCandidate.name, 'Rao Electricals');
});

test('Multilingual exact aliases (Hindi Devanagari & Kannada) match cleanly', () => {
  const hi = matchCustomer('वर्मा मेडिकल्स', CUSTOMERS);
  assert.equal(hi.status, 'exact');
  assert.equal(hi.selectedCandidate.name, 'Verma Medicals');

  const kn = matchCustomer('ಕಾವೇರಿ ಅಗ್ರೋ ಟೆಕ್', CUSTOMERS);
  assert.equal(kn.status, 'exact');
  assert.equal(kn.selectedCandidate.name, 'Cauvery Agro Tech');
});

test('Shared surnames and incomplete names are flagged AMBIGUOUS and never auto-assigned', () => {
  for (const ambiguousInput of ['Sharma', 'Patel', 'Rao', 'Sri Lakshmi']) {
    const res = matchCustomer(ambiguousInput, CUSTOMERS);
    assert.equal(res.status, 'ambiguous', `Expected ambiguous for "${ambiguousInput}"`);
    assert.equal(res.selectedCandidate, null, `Must NOT auto-assign "${ambiguousInput}"`);
    assert.equal(res.requiresSelection, true);
    assert.ok(res.candidates.length >= 2);
  }
});

test('Contact person matches company in English and Indic scripts', () => {
  for (const name of ['Mahesh Patel', 'महेश पटेल', 'ಮಹೇಶ್ ಪಟೇಲ್']) {
    const res = matchCustomer(name, CUSTOMERS);
    assert.equal(res.status, 'exact', `Expected exact for "${name}"`);
    assert.equal(res.selectedCandidate.name, 'Patel Enterprises');
    assert.equal(res.selectedCandidate.id, '3');
    assert.match(res.message, /Mahesh Patel|contact-person|contact person/i);
  }
});

test('Devanagari and Kannada company aliases match unique companies', () => {
  assert.equal(matchCustomer('शर्मा ट्रेडर्स', CUSTOMERS).selectedCandidate.name, 'Sharma Traders');
  assert.equal(matchCustomer('ಶರ್ಮಾ ಟ್ರೇಡರ್ಸ್', CUSTOMERS).selectedCandidate.name, 'Sharma Traders');
});

test('Exact Hindi and Kannada contact names are found from transcript text', () => {
  const hindi = findExactCustomerNameInTranscript('महेश पटेल ने कहा payment tomorrow.', CUSTOMERS);
  const kannada = findExactCustomerNameInTranscript('ಮಹೇಶ್ ಪಟೇಲ್ ने कहा payment tomorrow.', CUSTOMERS);

  assert.equal(hindi?.customer.name, 'Patel Enterprises');
  assert.equal(hindi?.spokenName, 'Mahesh Patel');
  assert.equal(kannada?.customer.name, 'Patel Enterprises');
  assert.equal(kannada?.spokenName, 'Mahesh Patel');
});

test('Duplicate contact names remain ambiguous', () => {
  const duplicateCustomers = [
    { id: 'a', name: 'One Company', contact_person: 'Mahesh Patel', aliases: [] },
    { id: 'b', name: 'Two Company', contact_person: 'Mahesh Patel', aliases: [] },
  ];
  const res = matchCustomer('Mahesh Patel', duplicateCustomers);
  assert.equal(res.status, 'ambiguous');
  assert.equal(res.selectedCandidate, null);
  assert.equal(res.candidates.length, 2);
});

test('Identical customer names require explicit selection', () => {
  const duplicateCustomers = [
    { id: 'a', name: 'Same Name', contact_person: 'Person One', aliases: [] },
    { id: 'b', name: 'Same Name', contact_person: 'Person Two', aliases: [] },
  ];
  const res = matchCustomer('Same Name', duplicateCustomers);
  assert.equal(res.status, 'ambiguous');
  assert.equal(res.selectedCandidate, null);
  assert.equal(res.requiresSelection, true);
  assert.deepEqual(res.candidates.map((candidate) => candidate.id), ['a', 'b']);
});

test('Possible duplicate company and contact names are returned for confirmation', () => {
  const companyDuplicate = findExactCustomerNameInTranscript('Mahesh Patel', CUSTOMERS);
  assert.equal(companyDuplicate?.customer.name, 'Patel Enterprises');

  const aliasDuplicate = findExactCustomerNameInTranscript('पटेल एंटरप्राइजेज', CUSTOMERS);
  assert.equal(aliasDuplicate?.customer.name, 'Patel Enterprises');

  const unknown = findExactCustomerNameInTranscript('Unknown New Business', CUSTOMERS);
  assert.equal(unknown, null);
});

test('Unknown and partial customer names remain conservative', () => {
  assert.equal(matchCustomer('Quantum Mega Corp', CUSTOMERS).status, 'unmatched');
  assert.equal(matchCustomer('Mahesh Unknown', CUSTOMERS).status, 'unmatched');
});

test('Minor spelling error produces unverified SUGGESTED match, not exact', () => {
  const res = matchCustomer('Shrama Traders', CUSTOMERS);
  assert.equal(res.status, 'suggested');
  assert.equal(res.requiresConfirmation, true);
  assert.equal(res.selectedCandidate.name, 'Sharma Traders');
});

test('Uncertain spoken name never auto-selects a similar customer', () => {
  const res = matchCustomer('Surek', [
    { id: 'suresh', name: 'Suresh' },
    { id: 'surendra', name: 'Surendra' },
  ]);
  assert.notEqual(res.status, 'exact');
  assert.equal(res.requiresConfirmation, true);
  assert.equal(res.requiresSelection, true);
  assert.equal(res.selectedCandidate, null);
});

test('Unrelated name returns unmatched', () => {
  const res = matchCustomer('Quantum Mega Corp', CUSTOMERS);
  assert.equal(res.status, 'unmatched');
  assert.equal(res.selectedCandidate, null);
  assert.equal(res.requiresSelection, true);
});
