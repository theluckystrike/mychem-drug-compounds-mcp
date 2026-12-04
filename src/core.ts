import type { FetchText } from './types.js';

export const REPO = 'mychem-drug-compounds-mcp';
export const BUNDLE_URL = `https://mcp.zovo.one/buy/bundle?src=gh.${REPO}`;
export const CHECK_URL = 'https://www.mcpstamp.com/check/';
export const SERVICES_URL = 'https://www.mcpstamp.com/services/#audit';
export const FREE_SERVERS_URL = 'https://www.mcpstamp.com/free-servers/';

const API_BASE = 'https://mychem.info/v1';

export class InputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InputError';
  }
}

export function normalizeChemId(raw: string): string {
  const id = String(raw ?? '').trim().toUpperCase();
  if (!/^(?:[A-Z]{14}-[A-Z]{10}-[A-Z]|DB\d{5}|CHEMBL\d+|UNII-[A-Z0-9]{10}|CHEBI:\d+)$/.test(id)) {
    throw new InputError(
      `Invalid compound identifier "${raw}". Provide an InChIKey (e.g. "KTUFNOKKBVMGRW-UHFFFAOYSA-N"), DrugBank ID (e.g. "DB00619"), or ChEMBL ID (e.g. "CHEMBL941").`
    );
  }
  return id;
}

function clampLimit(n: number | undefined, def = 10, max = 30): number {
  if (n === undefined || Number.isNaN(n)) return def;
  return Math.max(1, Math.min(max, Math.floor(n)));
}

function normArray<T>(v: T | T[] | undefined | null): T[] {
  if (v === undefined || v === null) return [];
  return Array.isArray(v) ? v : [v];
}

export async function searchDrugsAndCompounds(
  fetchText: FetchText,
  args: { query: string; limit?: number }
) {
  const q = String(args.query ?? '').trim();
  if (q.length < 2) throw new InputError('Search query must be at least 2 characters.');
  const size = clampLimit(args.limit, 10, 30);
  const params = new URLSearchParams({
    q,
    fields: 'drugbank.id,drugbank.name,chembl.molecule_chembl_id,chembl.pref_name,chembl.max_phase,chembl.first_approval,pubchem.cid,unii.unii,unii.display_name',
    size: String(size),
  });
  const url = `${API_BASE}/query?${params.toString()}`;
  const raw = JSON.parse(await fetchText(url));
  const hits = Array.isArray(raw.hits) ? raw.hits : [];
  const compounds = hits.map((h: any) => ({
    id: h._id ?? null,
    name: h.drugbank?.name ?? h.chembl?.pref_name ?? h.unii?.display_name ?? null,
    drugbank_id: h.drugbank?.id ?? null,
    chembl_id: h.chembl?.molecule_chembl_id ?? null,
    pubchem_cid: h.pubchem?.cid ?? null,
    unii: h.unii?.unii ?? null,
    max_phase: h.chembl?.max_phase ?? null,
    first_approval: h.chembl?.first_approval ?? null,
  }));
  return {
    query: q,
    total_count: raw.total ?? compounds.length,
    returned_count: compounds.length,
    compounds,
    summary: `Found ${raw.total ?? compounds.length} compounds for "${q}" on MyChem.info (showing ${compounds.length}).`,
  };
}

export async function getCompoundAnnotation(fetchText: FetchText, args: { compound_id: string }) {
  const id = normalizeChemId(args.compound_id);
  const fields = 'drugbank,chembl.molecule_chembl_id,chembl.pref_name,chembl.max_phase,chembl.first_approval,chembl.atc_classifications,chembl.smiles,pubchem.cid,pubchem.molecular_formula,pubchem.molecular_weight,pubchem.inchikey,unii.unii,unii.rxcui,unii.smiles';
  const url = `${API_BASE}/chem/${encodeURIComponent(id)}?fields=${fields}`;
  const raw = JSON.parse(await fetchText(url));
  const doc = Array.isArray(raw) ? raw[0] : raw;
  const name = doc.drugbank?.name ?? doc.chembl?.pref_name ?? null;
  const inchikey = doc.pubchem?.inchikey ?? doc.drugbank?.inchi_key ?? doc._id ?? id;
  return {
    id: doc._id ?? id,
    inchikey,
    name,
    drugbank_id: doc.drugbank?.id ?? null,
    cas: doc.drugbank?.cas ?? null,
    chembl_id: doc.chembl?.molecule_chembl_id ?? null,
    pubchem_cid: doc.pubchem?.cid ?? null,
    unii: doc.unii?.unii ?? doc.drugbank?.unii ?? null,
    rxcui: doc.unii?.rxcui ?? null,
    max_phase: doc.chembl?.max_phase ?? null,
    first_approval: doc.chembl?.first_approval ?? null,
    atc_classifications: normArray(doc.chembl?.atc_classifications).slice(0, 6),
    molecular_formula: doc.pubchem?.molecular_formula ?? null,
    molecular_weight: doc.pubchem?.molecular_weight ?? null,
    smiles: doc.chembl?.smiles ?? doc.unii?.smiles ?? null,
    synonyms: normArray(doc.drugbank?.synonyms).slice(0, 10),
    summary: `${name ?? id} (InChIKey ${inchikey}): DrugBank=${doc.drugbank?.id ?? 'n/a'}, ChEMBL=${doc.chembl?.molecule_chembl_id ?? 'n/a'}, max_phase=${doc.chembl?.max_phase ?? 'n/a'}.`,
  };
}

export async function getDrugPharmacology(fetchText: FetchText, args: { query: string }) {
  const q = String(args.query ?? '').trim();
  if (q.length < 2) throw new InputError('Provide a drug name, InChIKey, DrugBank ID, or ChEMBL ID.');
  const params = new URLSearchParams({
    q,
    fields: 'drugbank.id,drugbank.name,chembl.molecule_chembl_id,chembl.pref_name,chembl.max_phase,chembl.first_approval,chembl.black_box_warning,chembl.atc_classifications,chembl.drug_indications,drugcentral.pharmacology_class,drugcentral.drug_use,drugcentral.approval',
    size: '3',
  });
  const url = `${API_BASE}/query?${params.toString()}`;
  const raw = JSON.parse(await fetchText(url));
  const hits = Array.isArray(raw.hits) ? raw.hits : [];
  const top = hits[0];
  if (!top) {
    return {
      query: q,
      found: false,
      summary: `No pharmacology record found on MyChem.info for "${q}".`,
    };
  }
  const indications = normArray(top.drugcentral?.drug_use?.indication)
    .map((i: any) => i?.concept_name)
    .filter(Boolean)
    .slice(0, 10);
  const chemblInd = normArray(top.chembl?.drug_indications)
    .map((i: any) => i?.mesh_heading)
    .filter(Boolean)
    .slice(0, 10);
  const pharmClasses = normArray(top.drugcentral?.pharmacology_class?.fda_epc)
    .map((c: any) => c?.description)
    .filter(Boolean)
    .slice(0, 8);
  const name = top.drugbank?.name ?? top.chembl?.pref_name ?? q;
  return {
    query: q,
    found: true,
    id: top._id ?? null,
    name,
    drugbank_id: top.drugbank?.id ?? null,
    chembl_id: top.chembl?.molecule_chembl_id ?? null,
    max_phase: top.chembl?.max_phase ?? null,
    first_approval: top.chembl?.first_approval ?? null,
    black_box_warning: Boolean(top.chembl?.black_box_warning),
    atc_classifications: normArray(top.chembl?.atc_classifications).slice(0, 6),
    fda_pharmacology_classes: pharmClasses,
    drugcentral_indications: indications,
    chembl_mesh_indications: chemblInd,
    approvals: normArray(top.drugcentral?.approval).slice(0, 5),
    summary: `${name} (${top.drugbank?.id ?? top.chembl?.molecule_chembl_id ?? top._id}): max_phase=${top.chembl?.max_phase ?? 'n/a'}, ${indications.length || chemblInd.length} indication(s), black_box=${Boolean(top.chembl?.black_box_warning)}.`,
  };
}

export async function getCompoundProperties(fetchText: FetchText, args: { query: string }) {
  const q = String(args.query ?? '').trim();
  if (q.length < 2) throw new InputError('Provide a compound name, InChIKey, or ChEMBL ID.');
  const params = new URLSearchParams({
    q,
    fields: 'drugbank.name,chembl.pref_name,chembl.molecule_properties,chembl.smiles,pubchem.cid,pubchem.molecular_formula,pubchem.molecular_weight,pubchem.xlogp,pubchem.topological_polar_surface_area,pubchem.hydrogen_bond_donor_count,pubchem.hydrogen_bond_acceptor_count,pubchem.rotatable_bond_count,pubchem.exact_mass,pubchem.smiles',
    size: '3',
  });
  const url = `${API_BASE}/query?${params.toString()}`;
  const raw = JSON.parse(await fetchText(url));
  const hits = Array.isArray(raw.hits) ? raw.hits : [];
  const top = hits[0];
  if (!top) {
    return {
      query: q,
      found: false,
      summary: `No physicochemical property record found for "${q}".`,
    };
  }
  const pc = top.pubchem ?? {};
  const mp = top.chembl?.molecule_properties ?? {};
  const name = top.drugbank?.name ?? top.chembl?.pref_name ?? q;
  return {
    query: q,
    found: true,
    id: top._id ?? null,
    name,
    pubchem_cid: pc.cid ?? null,
    molecular_formula: pc.molecular_formula ?? mp.full_molformula ?? null,
    molecular_weight: pc.molecular_weight ?? mp.full_mwt ?? null,
    exact_mass: pc.exact_mass ?? null,
    xlogp: pc.xlogp ?? mp.alogp ?? null,
    tpsa: pc.topological_polar_surface_area ?? mp.psa ?? null,
    hbd: pc.hydrogen_bond_donor_count ?? mp.hbd ?? null,
    hba: pc.hydrogen_bond_acceptor_count ?? mp.hba ?? null,
    rotatable_bonds: pc.rotatable_bond_count ?? mp.rtb ?? null,
    ro5_violations: mp.num_ro5_violations ?? null,
    qed_weighted: mp.qed_weighted ?? null,
    smiles: top.chembl?.smiles ?? pc.smiles?.canonical ?? null,
    summary: `${name}: formula=${pc.molecular_formula ?? mp.full_molformula ?? 'n/a'}, MW=${pc.molecular_weight ?? mp.full_mwt ?? 'n/a'}, XLogP=${pc.xlogp ?? mp.alogp ?? 'n/a'}, RO5 violations=${mp.num_ro5_violations ?? 'n/a'}.`,
  };
}

export async function searchDrugsByIndication(
  fetchText: FetchText,
  args: { indication: string; limit?: number }
) {
  const ind = String(args.indication ?? '').trim();
  if (ind.length < 2) throw new InputError('Indication keyword must be at least 2 characters.');
  const size = clampLimit(args.limit, 10, 30);
  const safeTerm = ind.replace(/["\\]/g, ' ').trim();
  const q = `chembl.drug_indications.mesh_heading:"${safeTerm}" OR drugcentral.drug_use.indication.concept_name:"${safeTerm}"`;
  const params = new URLSearchParams({
    q,
    fields: 'drugbank.id,drugbank.name,chembl.molecule_chembl_id,chembl.pref_name,chembl.max_phase,chembl.first_approval',
    size: String(size),
  });
  const url = `${API_BASE}/query?${params.toString()}`;
  const raw = JSON.parse(await fetchText(url));
  const hits = Array.isArray(raw.hits) ? raw.hits : [];
  const drugs = hits.map((h: any) => ({
    id: h._id ?? null,
    name: h.drugbank?.name ?? h.chembl?.pref_name ?? null,
    drugbank_id: h.drugbank?.id ?? null,
    chembl_id: h.chembl?.molecule_chembl_id ?? null,
    max_phase: h.chembl?.max_phase ?? null,
    first_approval: h.chembl?.first_approval ?? null,
  }));
  return {
    indication: ind,
    total_count: raw.total ?? drugs.length,
    returned_count: drugs.length,
    drugs,
    summary: `Found ${raw.total ?? drugs.length} drugs linked to indication "${ind}" (showing ${drugs.length}).`,
  };
}
