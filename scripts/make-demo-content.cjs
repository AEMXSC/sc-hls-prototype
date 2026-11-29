// Writes the fictional healthcare demo records into content/. Run once; edit the JSON after.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '../content');
const w = (p, schemaName, data) => {
  const file = path.join(root, p);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify({ metadata: { schemaName }, data }, null, 2)}\n`);
};
const demo = '<p><em>Fictional product for demonstration only. Not medical advice.</em></p>';

w('records/drugs/corvanta.json', 'drug', {
  name: 'Corvanta',
  genericName: 'relvastatin calcium',
  ndc: '70123-401',
  drugClass: 'HMG-CoA reductase inhibitor (statin)',
  dosageForm: 'Tablet',
  prescriptionStatus: 'Prescription only',
  therapeuticAreas: ['therapeutic-area:cardiology', 'therapeutic-area:metabolic'],
  image: '',
  imageAlt: 'Corvanta 20 mg tablet bottle',
  summary: `<p>Corvanta lowers LDL cholesterol when diet and exercise alone are not enough.</p>${demo}`,
  safetyInfo: '/safety-info/corvanta-isi',
  medicationGuide: '/medication-guides/corvanta',
  sections: [
    { type: 'stat', value: '38%', label: 'average LDL reduction at 12 weeks in clinical studies', footnote: 'Fictional figure for demonstration.' },
    { type: 'benefit', heading: 'One tablet, once a day', text: '<p>With or without food, at any time of day.</p>' },
    { type: 'quote', quote: 'My numbers came down within three months.', attribution: 'Patient, fictional testimonial' },
  ],
});
w('records/drugs/respiliq.json', 'drug', {
  name: 'Respiliq',
  genericName: 'tavoterol inhalation powder',
  ndc: '70123-512',
  drugClass: 'Long-acting beta2-adrenergic agonist (LABA)',
  dosageForm: 'Inhaler',
  prescriptionStatus: 'Prescription only',
  therapeuticAreas: ['therapeutic-area:respiratory'],
  image: '',
  imageAlt: 'Respiliq inhaler',
  summary: `<p>Respiliq is a once-daily maintenance inhaler for adults with asthma.</p>${demo}`,
  safetyInfo: '/safety-info/respiliq-isi',
  medicationGuide: '/medication-guides/respiliq',
  sections: [
    { type: 'benefit', heading: 'Once daily, every day', text: '<p>One inhalation keeps working for 24 hours.</p>' },
    { type: 'stat', value: '1×', label: 'a day, with your inhaled corticosteroid' },
  ],
});

w('records/safety-info/corvanta-isi.json', 'safety-info', {
  title: 'Corvanta Important Safety Information',
  drug: '/drugs/corvanta',
  version: '3.1',
  effectiveDate: '2026-10-01',
  boxedWarning: '',
  indication: '<p>Corvanta is indicated as an adjunct to diet to reduce LDL-C in adults with primary hyperlipidemia.</p>',
  contraindications: '<ul><li>Active liver disease</li><li>Pregnancy and breastfeeding</li><li>Hypersensitivity to any component</li></ul>',
  warnings: '<p><strong>Muscle effects:</strong> report unexplained muscle pain or weakness promptly. <strong>Liver:</strong> check enzymes before starting.</p>',
  adverseReactions: `<p>Headache, muscle aches, nausea and joint pain (2% or more).</p>${demo}`,
});
w('records/safety-info/respiliq-isi.json', 'safety-info', {
  title: 'Respiliq Important Safety Information',
  drug: '/drugs/respiliq',
  version: '2.0',
  effectiveDate: '2026-09-15',
  boxedWarning: '<p><strong>Do not use Respiliq alone to treat asthma.</strong> Use only with an inhaled corticosteroid.</p>',
  indication: '<p>Respiliq is indicated for once-daily maintenance treatment of asthma in adults, with an inhaled corticosteroid.</p>',
  contraindications: '<ul><li>Relief of acute bronchospasm</li><li>Severe hypersensitivity to milk proteins</li></ul>',
  warnings: '<p>Do not start during a rapidly worsening episode. Seek help if your breathing gets worse.</p>',
  adverseReactions: `<p>Throat irritation, headache and tremor (3% or more).</p>${demo}`,
});

w('records/medication-guides/corvanta.json', 'medication-guide', {
  title: 'Medication Guide: Corvanta',
  drug: '/drugs/corvanta',
  effectiveDate: '2026-10-01',
  mostImportant: '<p>Call your doctor right away if you have muscle pain, tenderness or weakness you cannot explain.</p>',
  whatIsIt: '<p>Corvanta is a prescription medicine that lowers "bad" cholesterol.</p>',
  howToTake: '<ul><li>Take one tablet once a day, with or without food.</li><li>Do not stop without talking to your doctor.</li></ul>',
  sideEffects: `<p>The most common side effects are headache, muscle aches and nausea.</p>${demo}`,
});
w('records/medication-guides/respiliq.json', 'medication-guide', {
  title: 'Medication Guide: Respiliq',
  drug: '/drugs/respiliq',
  effectiveDate: '2026-09-15',
  mostImportant: '<p>Respiliq is not a rescue inhaler. Always carry your rescue inhaler.</p>',
  whatIsIt: '<p>Respiliq is a prescription medicine used once a day to help control asthma.</p>',
  howToTake: '<ul><li>One inhalation once a day, at the same time each day.</li><li>Rinse your mouth after use.</li></ul>',
  sideEffects: `<p>The most common side effects are sore throat, headache and shaking.</p>${demo}`,
});

w('records/providers/amara-okafor.json', 'provider', {
  name: 'Amara Okafor',
  credentials: 'MD, FACC',
  npi: '0000000017',
  specialties: ['specialty:cardiology', 'specialty:preventive-cardiology'],
  photo: '',
  bio: '<p>Dr. Okafor leads the lipid clinic and focuses on preventing heart disease in families with high cholesterol.</p><p><em>Fictional profile for demonstration.</em></p>',
  acceptingNewPatients: true,
  languages: ['English', 'French'],
  locations: [{
    name: 'Lakeside Heart Center', streetAddress: '200 First Street SW', city: 'Rochester', region: 'MN', postalCode: '55905', telephone: '507-555-0100',
  }],
  prescribes: ['/drugs/corvanta'],
});
w('records/providers/lucas-brennan.json', 'provider', {
  name: 'Lucas Brennan',
  credentials: 'MD',
  npi: '0000000025',
  specialties: ['specialty:pulmonology'],
  photo: '',
  bio: '<p>Dr. Brennan treats adults with asthma and COPD and runs the pulmonary rehabilitation program.</p><p><em>Fictional profile for demonstration.</em></p>',
  acceptingNewPatients: false,
  languages: ['English', 'Spanish'],
  locations: [
    {
      name: 'Northside Lung Clinic', streetAddress: '15 Elm Avenue', city: 'Phoenix', region: 'AZ', postalCode: '85004', telephone: '480-555-0142',
    },
    {
      name: 'Valley Respiratory Care', streetAddress: '900 Mesa Drive', city: 'Scottsdale', region: 'AZ', postalCode: '85251', telephone: '480-555-0177',
    },
  ],
  prescribes: ['/drugs/respiliq'],
});

const gov = (p, d) => w(`governance/${p}.json`, 'hls-governance', d);
gov('drugs/corvanta', {
  owner: 'Cardio brand team', mlrStatus: 'Approved', jobCode: 'CRV-10421', approvedOn: '2026-09-28', expiresOn: '2027-09-28', audience: 'Both', regions: ['US'], reviewers: ['Medical: J. Patel', 'Legal: R. Chen', 'Regulatory: M. Silva'],
});
gov('drugs/respiliq', {
  owner: 'Respiratory brand team', mlrStatus: 'In MLR review', jobCode: 'RSQ-20877', audience: 'Both', regions: ['US', 'CA'], reviewers: ['Medical: A. Novak'], notes: 'Waiting on regulatory sign-off for the CA label.',
});
gov('safety-info/corvanta-isi', {
  owner: 'Regulatory affairs', mlrStatus: 'Approved', jobCode: 'CRV-10422', approvedOn: '2026-09-28', expiresOn: '2027-03-31', audience: 'Both', regions: ['US'], reviewers: ['Regulatory: M. Silva'], notes: 'ISI v3.1 follows the October label update.',
});
gov('safety-info/respiliq-isi', {
  owner: 'Regulatory affairs', mlrStatus: 'Approved', jobCode: 'RSQ-20878', approvedOn: '2026-09-10', expiresOn: '2026-12-15', audience: 'Both', regions: ['US'], reviewers: ['Regulatory: M. Silva'], notes: 'Expires mid-December: renewal review booked.',
});
gov('medication-guides/corvanta', {
  owner: 'Patient education', mlrStatus: 'Approved', jobCode: 'CRV-10430', approvedOn: '2026-09-30', expiresOn: '2027-09-30', audience: 'Patients', regions: ['US'], reviewers: ['Medical: J. Patel'],
});
gov('medication-guides/respiliq', {
  owner: 'Patient education', mlrStatus: 'Draft', audience: 'Patients', regions: ['US'], notes: 'Plain-language pass pending.',
});
gov('providers/amara-okafor', {
  owner: 'Physician directory', mlrStatus: 'Approved', approvedOn: '2026-08-01', audience: 'Patients', regions: ['US'], reviewers: ['Credentialing: K. Ito'], notes: 'Credentials re-verified annually.',
});
gov('providers/lucas-brennan', {
  owner: 'Physician directory', mlrStatus: 'Approved', approvedOn: '2026-08-01', audience: 'Patients', regions: ['US'], reviewers: ['Credentialing: K. Ito'],
});
