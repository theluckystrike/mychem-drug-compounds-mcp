import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getCompoundAnnotation,
  getCompoundProperties,
  getDrugPharmacology,
  InputError,
  normalizeChemId,
  searchDrugsAndCompounds,
  searchDrugsByIndication,
} from '../dist/core.js';
import { createServer, TOOL_INFO } from '../dist/tools.js';

const MOCK = {
  'https://mychem.info/v1/query?q=imatinib&fields=drugbank.id%2Cdrugbank.name%2Cchembl.molecule_chembl_id%2Cchembl.pref_name%2Cchembl.max_phase%2Cchembl.first_approval%2Cpubchem.cid%2Cunii.unii%2Cunii.display_name&size=5': JSON.stringify({
    total: 3,
    hits: [
      {
        _id: 'KTUFNOKKBVMGRW-UHFFFAOYSA-N',
        drugbank: { id: 'DB00619', name: 'Imatinib' },
        chembl: { molecule_chembl_id: 'CHEMBL941', pref_name: 'IMATINIB', max_phase: 4, first_approval: 2001 },
        pubchem: { cid: 5291 },
        unii: { unii: 'BKJ8M8G5HI' },
      },
    ],
  }),
  'https://mychem.info/v1/chem/KTUFNOKKBVMGRW-UHFFFAOYSA-N?fields=drugbank,chembl.molecule_chembl_id,chembl.pref_name,chembl.max_phase,chembl.first_approval,chembl.atc_classifications,chembl.smiles,pubchem.cid,pubchem.molecular_formula,pubchem.molecular_weight,pubchem.inchikey,unii.unii,unii.rxcui,unii.smiles': JSON.stringify({
    _id: 'KTUFNOKKBVMGRW-UHFFFAOYSA-N',
    drugbank: { id: 'DB00619', name: 'Imatinib', cas: '152459-95-5', synonyms: ['STI-571'] },
    chembl: { molecule_chembl_id: 'CHEMBL941', pref_name: 'IMATINIB', max_phase: 4, first_approval: 2001, atc_classifications: ['L01EA01'] },
    pubchem: { cid: 5291, molecular_formula: 'C29H31N7O', molecular_weight: 493.6, inchikey: 'KTUFNOKKBVMGRW-UHFFFAOYSA-N' },
    unii: { unii: 'BKJ8M8G5HI', rxcui: '282388' },
  }),
  'https://mychem.info/v1/query?q=imatinib&fields=drugbank.id%2Cdrugbank.name%2Cchembl.molecule_chembl_id%2Cchembl.pref_name%2Cchembl.max_phase%2Cchembl.first_approval%2Cchembl.black_box_warning%2Cchembl.atc_classifications%2Cchembl.drug_indications%2Cdrugcentral.pharmacology_class%2Cdrugcentral.drug_use%2Cdrugcentral.approval&size=3': JSON.stringify({
    total: 1,
    hits: [
      {
        _id: 'KTUFNOKKBVMGRW-UHFFFAOYSA-N',
        drugbank: { id: 'DB00619', name: 'Imatinib' },
        chembl: { molecule_chembl_id: 'CHEMBL941', max_phase: 4, first_approval: 2001, black_box_warning: false, drug_indications: [{ mesh_heading: 'Leukemia' }] },
        drugcentral: { pharmacology_class: { fda_epc: [{ description: 'Kinase Inhibitor' }] }, drug_use: { indication: [{ concept_name: 'Chronic myeloid leukemia' }] } },
      },
    ],
  }),
  'https://mychem.info/v1/query?q=imatinib&fields=drugbank.name%2Cchembl.pref_name%2Cchembl.molecule_properties%2Cchembl.smiles%2Cpubchem.cid%2Cpubchem.molecular_formula%2Cpubchem.molecular_weight%2Cpubchem.xlogp%2Cpubchem.topological_polar_surface_area%2Cpubchem.hydrogen_bond_donor_count%2Cpubchem.hydrogen_bond_acceptor_count%2Cpubchem.rotatable_bond_count%2Cpubchem.exact_mass%2Cpubchem.smiles&size=3': JSON.stringify({
    total: 1,
    hits: [
      {
        _id: 'KTUFNOKKBVMGRW-UHFFFAOYSA-N',
        drugbank: { name: 'Imatinib' },
        pubchem: { cid: 5291, molecular_formula: 'C29H31N7O', molecular_weight: 493.6, xlogp: 3.0, topological_polar_surface_area: 86.3, hydrogen_bond_donor_count: 2, hydrogen_bond_acceptor_count: 7, rotatable_bond_count: 7 },
        chembl: { molecule_properties: { num_ro5_violations: 0, qed_weighted: 0.39 } },
      },
    ],
  }),
  'https://mychem.info/v1/query?q=chembl.drug_indications.mesh_heading%3A%22leukemia%22+OR+drugcentral.drug_use.indication.concept_name%3A%22leukemia%22&fields=drugbank.id%2Cdrugbank.name%2Cchembl.molecule_chembl_id%2Cchembl.pref_name%2Cchembl.max_phase%2Cchembl.first_approval&size=5': JSON.stringify({
    total: 779,
    hits: [
      { _id: 'KTUFNOKKBVMGRW-UHFFFAOYSA-N', drugbank: { id: 'DB00619', name: 'Imatinib' }, chembl: { molecule_chembl_id: 'CHEMBL941', max_phase: 4, first_approval: 2001 } },
    ],
  }),
};

const mockFetch = async (url) => {
  if (MOCK[url]) return MOCK[url];
  throw new Error(`Unexpected mock URL: ${url}`);
};

test('normalizeChemId accepts InChIKey, DrugBank, and ChEMBL IDs', () => {
  assert.equal(normalizeChemId('ktufnokkbvmgrw-uhfffaoysa-n'), 'KTUFNOKKBVMGRW-UHFFFAOYSA-N');
  assert.equal(normalizeChemId('db00619'), 'DB00619');
  assert.equal(normalizeChemId('chembl941'), 'CHEMBL941');
  assert.throws(() => normalizeChemId('not valid!'), InputError);
});

test('searchDrugsAndCompounds parses drug hits', async () => {
  const res = await searchDrugsAndCompounds(mockFetch, { query: 'imatinib', limit: 5 });
  assert.equal(res.compounds[0].drugbank_id, 'DB00619');
  assert.equal(res.compounds[0].max_phase, 4);
});

test('getCompoundAnnotation extracts identifiers and formula', async () => {
  const res = await getCompoundAnnotation(mockFetch, { compound_id: 'KTUFNOKKBVMGRW-UHFFFAOYSA-N' });
  assert.equal(res.molecular_formula, 'C29H31N7O');
  assert.equal(res.rxcui, '282388');
});

test('getDrugPharmacology extracts FDA classes and indications', async () => {
  const res = await getDrugPharmacology(mockFetch, { query: 'imatinib' });
  assert.equal(res.found, true);
  assert.deepEqual(res.fda_pharmacology_classes, ['Kinase Inhibitor']);
});

test('getCompoundProperties returns Lipinski RO5 metrics', async () => {
  const res = await getCompoundProperties(mockFetch, { query: 'imatinib' });
  assert.equal(res.ro5_violations, 0);
  assert.equal(res.molecular_weight, 493.6);
});

test('searchDrugsByIndication queries ChEMBL and DrugCentral', async () => {
  const res = await searchDrugsByIndication(mockFetch, { indication: 'leukemia', limit: 5 });
  assert.equal(res.total_count, 779);
  assert.equal(res.drugs[0].name, 'Imatinib');
});

test('createServer registers 5 tools', () => {
  const server = createServer(mockFetch);
  assert.ok(server);
  assert.equal(TOOL_INFO.length, 5);
});
